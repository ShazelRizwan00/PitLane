#!/usr/bin/env node
/**
 * Post-optimisation attribute stripper for the hero car GLBs.
 *
 * `gltf-transform optimize` keeps vertex TANGENT and secondary UV sets, which
 * cost ~20 bytes per vertex on a 189k-vertex car (≈4 MB). three.js derives a
 * per-pixel TBN when TANGENT is absent, so normal mapping still works and the
 * stage gets a much smaller download and VRAM footprint.
 *
 * Usage: node scripts/strip-attributes.mjs <file.glb> [...more.glb]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { statSync } from 'node:fs';

const DROP = ['TANGENT', 'TEXCOORD_1', 'TEXCOORD_2', 'TEXCOORD_3'];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

for (const file of process.argv.slice(2)) {
  const before = statSync(file).size;
  const doc = await io.read(file);
  let stripped = 0;

  for (const mesh of doc.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      for (const semantic of DROP) {
        if (primitive.getAttribute(semantic)) {
          primitive.setAttribute(semantic, null);
          stripped += 1;
        }
      }
    }
  }

  await doc.transform(prune());
  await io.write(file, doc);
  const after = statSync(file).size;
  const mb = (bytes) => `${(bytes / 1_048_576).toFixed(2)} MB`;
  console.log(
    `${file}: dropped ${stripped} attribute(s), ${mb(before)} → ${mb(after)}`
  );
}
