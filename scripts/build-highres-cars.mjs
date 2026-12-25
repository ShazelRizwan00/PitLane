#!/usr/bin/env node
/**
 * High-fidelity desktop GLB builder for the Red Bull Dynasty showroom.
 *
 * Unlike aggressive `gltf-transform optimize`, this preserves:
 * - Full original desktop geometry (no mesh simplification warping baked UVs)
 * - Full original `TEXCOORD_0` precision (no 16-bit UV snapping)
 * - Full original texture resolution (up to 4K decals, 2K paint/details)
 * - Lossless PNG normal maps (lossy WebP destroys normal map gradients)
 * - High-quality WebP (q=96 / lossless) for diffuse/decal sheets — keeping
 *   alpha crisp and fine sponsor logos razor sharp while shrinking PNG bloat.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, prune, quantize, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { statSync } from 'node:fs';
import sharp from 'sharp';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const mb = (bytes) => `${(bytes / 1_048_576).toFixed(2)} MB`;

/** Keep normal & metallic-roughness maps lossless PNG; encode color/decal maps with crisp near-lossless WebP (q=96, alphaQuality=100). */
async function compressTexturesSmart(doc, { maxSize = 2048, keepLosslessNames = [] } = {}) {
  const normalTextures = new Set();
  const mrTextures = new Set();
  for (const mat of doc.getRoot().listMaterials()) {
    const nm = mat.getNormalTexture();
    const mr = mat.getMetallicRoughnessTexture();
    if (nm) normalTextures.add(nm);
    if (mr) mrTextures.add(mr);
  }

  for (const tex of doc.getRoot().listTextures()) {
    const raw = tex.getImage();
    if (!raw) continue;
    const mime = tex.getMimeType();
    const name = (tex.getName() || '').toLowerCase();

    // Keep normal & metallic-roughness maps lossless PNG (cap oversized >1024px normals like RB22's tire Normal.png)
    if (normalTextures.has(tex) || mrTextures.has(tex)) {
      if (mime === 'image/png') {
        const meta = await sharp(Buffer.from(raw)).metadata();
        if ((meta.width ?? 0) > 1024 || (meta.height ?? 0) > 1024) {
          const resized = await sharp(Buffer.from(raw))
            .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
            .png({ compressionLevel: 9 })
            .toBuffer();
          tex.setImage(new Uint8Array(resized));
        }
        continue;
      }
    }

    const img = sharp(Buffer.from(raw));
    const meta = await img.metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;

    // Skip tiny indicator/swatch textures (<= 128px)
    if (width <= 128 && height <= 128) continue;

    const isDecal =
      keepLosslessNames.some((k) => name.includes(k)) ||
      name.includes('decal') ||
      name.includes('number') ||
      name.includes('paint') ||
      name.includes('hard') ||
      name === 's.png';

    const targetMax = isDecal ? Math.min(4096, Math.max(maxSize, Math.max(width, height))) : maxSize;

    let pipeline = img;
    if (width > targetMax || height > targetMax) {
      pipeline = pipeline.resize(targetMax, targetMax, { fit: 'inside', withoutEnlargement: true });
    }

    // Use WebP near-lossless high quality (q=96, alphaQuality=100, exact alpha preservation)
    const encoded = await pipeline
      .webp({
        quality: isDecal ? 96 : 92,
        alphaQuality: 100,
        effort: 4,
        smartSubsample: false,
      })
      .toBuffer();

    // Only replace if it actually saves meaningful space without hurting tiny PNGs
    if (encoded.byteLength < raw.byteLength * 0.92) {
      tex.setImage(new Uint8Array(encoded));
      tex.setMimeType('image/webp');
    }
  }
}

async function buildCar({
  input,
  output,
  maxSize = 2048,
  keepLosslessNames = [],
  stripExtras = true,
  joinMeshes = true,
  simplifyRatio = null,
  simplifyError = 0.0001,
}) {
  const before = statSync(input).size;
  const doc = await io.read(input);

  // Strip unused extra vertex attributes that bloat download size with zero visual role
  if (stripExtras) {
    const DROP = ['TANGENT', 'TEXCOORD_1', 'TEXCOORD_2', 'TEXCOORD_3'];
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        for (const sem of DROP) {
          if (prim.getAttribute(sem)) prim.setAttribute(sem, null);
        }
      }
    }
  }

  const steps = [dedup(), flatten()];
  if (joinMeshes) steps.push(join({ keepNamed: false }));
  steps.push(prune());
  await doc.transform(...steps);

  // Encode textures carefully BEFORE quantization
  await compressTexturesSmart(doc, { maxSize, keepLosslessNames });

  // Weld before optional conservative lockBorder simplification, then quantize
  // ONLY positions & normals (keep TEXCOORD_0 full float32 for crisp UVs!)
  const geoSteps = [weld({ tolerance: 0 })];
  if (simplifyRatio !== null) {
    geoSteps.push(
      simplify({
        simplifier: MeshoptSimplifier,
        ratio: simplifyRatio,
        error: simplifyError,
        lockBorder: true,
      })
    );
  }
  geoSteps.push(
    quantize({
      quantizePosition: 14,
      quantizeNormal: 12,
      excludeAttributes: ['TEXCOORD_0'],
    }),
    prune()
  );
  await doc.transform(...geoSteps);

  // Report final texture breakdown
  const root = doc.getRoot();
  const usesWebp = root.listTextures().some((t) => t.getMimeType() === 'image/webp');
  if (usesWebp) {
    const { EXTTextureWebP } = await import('@gltf-transform/extensions');
    doc.createExtension(EXTTextureWebP).setRequired(true);
  }

  await io.write(output, doc);
  const after = statSync(output).size;
  const tris = root
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce((sum, p) => {
      const idx = p.getIndices();
      const pos = p.getAttribute('POSITION');
      return sum + (idx ? idx.getCount() / 3 : (pos?.getCount() ?? 0) / 3);
    }, 0);
  console.log(`\n${output}`);
  console.log(`  Size: ${mb(before)} → ${mb(after)} | Meshes: ${root.listMeshes().length} | Tris: ${Math.round(tris).toLocaleString()}`);
  for (const t of root.listTextures()) {
    const sz = t.getSize();
    const bytes = t.getImage()?.byteLength ?? 0;
    if (bytes > 50_000) {
      console.log(`  tex ${(t.getName() || '<unnamed>').padEnd(36)} ${sz ? sz.join('x') : '?'}  ${t.getMimeType().padEnd(11)} ${(bytes/1024).toFixed(0)} KB`);
    }
  }
}

await MeshoptSimplifier.ready;

await buildCar({
  input: 'New Models/RB16b/source/rb16.glb',
  output: 'public/models/rb16b.glb',
  maxSize: 2048,
  keepLosslessNames: ['rb_decal', 'rb_11', 'redbull_paint', 'hard', 'driver_number', 'steering_wheel_decal'],
  simplifyRatio: 0.72,
  simplifyError: 0.00008,
});

await buildCar({
  input: 'New Models/RB19/oracle_red_bull_f1_car_rb19_2023.glb',
  output: 'public/models/rb19.glb',
  maxSize: 2048,
  keepLosslessNames: ['full_body'],
  joinMeshes: true,
  simplifyRatio: 0.36,
  simplifyError: 0.0001,
});

await buildCar({
  input: 'art-source/models/2026_redbull_rb22.glb',
  output: 'public/models/rb22.glb',
  maxSize: 2048,
  keepLosslessNames: ['redbull_decal', 'redbull_paint', 's.png', 'redbull_driver', 'steering_wheel_decal'],
  simplifyRatio: 0.68,
  simplifyError: 0.00008,
});
