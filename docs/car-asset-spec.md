# Car asset spec

What the hero stage accepts today, and what makes a supplied model look right on
the showroom floor.

## Shipped asset

`public/models/f1.glb` + `public/models/f1-mobile.glb` — **“2026 Mercedes W17”
by Dave Love**, licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
source on
[Sketchfab](https://sketchfab.com/3d-models/2026-mercedes-w17-b806f1e70aa343219e7158169549b97b).

| Property | `f1.glb` (desktop) | `f1-mobile.glb` |
| --- | --- | --- |
| Size | 6.6 MB | 2.0 MB |
| Triangles | 267,690 | 58,297 |
| Vertices uploaded | 188,829 | 59,201 |
| Textures | 25 WebP images, ≤1024 px | 25 WebP images, ≤512 px |
| Meshes / materials | joined, materials kept by name | joined, materials kept by name |

| Property | Value |
| --- | --- |
| Source file | `art-source/models/2026_mercedes_w17.glb` (19.77 MB, kept out of `public/` so it is not served) |
| Extensions | `EXT_texture_webp`, `KHR_mesh_quantization`, `KHR_materials_clearcoat`, `KHR_materials_specular` — all supported by three.js `GLTFLoader`, no decoder script needed |
| Source bounds | 1.92 × 5.39 × 1.20 m, Z-up (Sketchfab export) |

It is a **2026** car, matching the 2026 championship data on the site.
Attribution is required by the licence and lives in the site footer, the hero
caption, `CREDITS.md` and `CAR_MODEL_CREDIT` in `src/scene/modelMode.ts`.

### How the two LODs are produced

```bash
# desktop: full geometry, quantized, WebP @1024
npx gltf-transform optimize art-source/models/2026_mercedes_w17.glb public/models/f1.glb \
  --compress quantize --texture-compress webp --texture-size 1024 --simplify false --palette false

# mobile: simplified geometry, quantized, WebP @512
npx gltf-transform optimize art-source/models/2026_mercedes_w17.glb public/models/f1-mobile.glb \
  --compress quantize --texture-compress webp --texture-size 512 --simplify true --simplify-error 0.001 --palette false

# both: drop TANGENT + the unused second UV set (~20 bytes/vertex) and re-pack
node scripts/strip-attributes.mjs public/models/f1.glb public/models/f1-mobile.glb
```

Deliberately **not** applied: Draco and meshopt compression — both need a
decoder wasm in the bundle. Quantization + WebP load with the stock
`GLTFLoader`. `--palette false` keeps the material names (`mercedes_paint`,
`mercedes_decals`, `rear_light_2`, `discs`, `sidewall`, `mercedes_number_63`)
that the stage uses to pick bloom targets.

### Runtime normalisation

`prepareCar()` in `src/scene/HeroScene.tsx` makes any replacement work:

1. detects the length axis and converts Z-up sources to Y-up
2. scales the length to 5.6 m
3. centres on X/Z and rests the model on the floor
4. decides which end is the nose by comparing the X span at each end — the front
   wing is wider than the rear wing — and yaws accordingly

The 2026 cars have a narrower front wing than the previous generation, so the
heuristic keeps a 5 cm tolerance before it flips. The resolved direction is
reported as `__PITLANE_CAR_INFO__.frontAtPlusZ` for the audit script.

## Format

| Format | Status | Notes |
| --- | --- | --- |
| **`.glb`** (glTF 2.0 binary) | **Required** | Single file, textures embedded. Drop at `public/models/f1.glb`. |
| `.gltf` + `.bin` + textures | Accepted | Send the whole folder; the loader path changes to `/models/f1.gltf`. |
| `.fbx`, `.obj` | Convert first | No PBR fidelity, extra loaders. Export GLB from Blender instead. |
| `.blend`, `.max`, `.c4d`, `.usdz`, `.step` | Not supported | Authoring/CAD formats. Export GLB. |

Export settings (Blender): **File → Export → glTF 2.0**, format `glTF Binary
(.glb)`, include *Selected Objects* only, `+Y Up` on, apply modifiers, and
"Images: Automatic" so textures embed.

Compression: **do not use Draco or KTX2/BasisU** — those decoders are not wired
into the bundle. WebP, PNG and JPG textures plus (optionally) quantized geometry
is what loads today. If your file only exists with Draco, say so and the decoder
will be added.

## Scene requirements

- **One car, nothing else.** No ground plane, backdrop, lights, cameras or
  rigging — the stage supplies its own floor, environment and three-point rig,
  and duplicates look wrong.
- **Y-up, metres, roughly real size** (2026 car ≈ 5.6 m long, 2.0 m wide).
  Scale and ground contact are normalised on load, but consistent units keep the
  wheels and wings proportional.
- **Centred near the origin**, wheels resting around `y = 0`.
- **Forward direction** as exported; orientation is corrected on load, so do not
  pre-rotate to guess.

## Materials

- PBR metallic-roughness. Clearcoat is welcome — the stage renders a procedural
  `Lightformer` studio (`StudioEnvironment.tsx`) plus ACES tone mapping, so
  clearcoat and metal actually have something to reflect.
- Keep material **names** stable if you want bloom targeting: the composer
  isolates emissives by comparing material names against a small allowlist
  (`rear_light_2`, `discs`).
- **Separate materials** for `body`, `carbon`, `wheels`, `accent`/stripes if you
  want the livery recoloured per constructor. One merged material means the
  livery is baked and static.
- Textures ≤ 2048², power of two, WebP or PNG/JPG. No parallax, no baked
  lighting, no alpha-matted backgrounds.

## Naming (optional, for later animation)

`Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`, `SteeringWheel`, `DRS_Flap`,
`Halo`. Not required for the static hero, but it saves a rename pass when wheel
rotation or DRS motion is added.

## Budget

| Metric | Target | Hard ceiling |
| --- | --- | --- |
| Triangles (desktop / mobile) | 200k–270k / ≤90k | 300k / 120k |
| File size desktop | ≤ 7 MB | 8 MB |
| File size mobile | ≤ 3 MB | 3.5 MB |
| Textures | ≤1024 px (desktop), ≤512 px (mobile) | 2k |
| Draw calls | ≤ 140 | 200 |

The car loads on the landing page, so mobile data is the binding constraint —
hence the separate `f1-mobile.glb` chosen by `resolveCarLod()` and the
`npm run audit:hero` check that asserts the right file was fetched per viewport.

## What happens on drop-in

1. `public/models/f1.glb` present + `VITE_CAR_MODEL=auto` (default) → the stage
   uses the GLB, and falls back to the procedural car if parsing fails.
2. The model is centred, scaled to the stage, grounded and rotated to face the
   camera path.
3. Lighting, exposure and camera keyframes are tuned against the real
   proportions; `npm run audit:hero` screenshots catch a clipped or floating car.
4. Livery switching is kept only if the model exposes separable paint materials;
   otherwise the baked Mercedes livery is shown as-is.

## Rights

F1, Mercedes-AMG Petronas and Pirelli marks are trademarks. Use a model you are
licensed to use (own work, purchased licence, or a CC-BY asset with attribution
displayed in the footer). The shipped W17 is CC BY 4.0 by Dave Love.
