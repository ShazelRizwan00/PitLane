# Credits

## 3D car model

**“2026 Mercedes W17”** by **Dave Love**
Source: <https://sketchfab.com/3d-models/2026-mercedes-w17-b806f1e70aa343219e7158169549b97b>
Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

Unoptimised source kept at `art-source/models/2026_mercedes_w17.glb` (19.77 MB,
not served). Only the optimised derivatives ship:

| File | Size | Triangles | Used by |
| --- | --- | --- | --- |
| `public/models/f1.glb` | 6.6 MB | 267,690 | ≥769 px viewports |
| `public/models/f1-mobile.glb` | 2.0 MB | 58,297 | ≤768 px viewports |

Modifications for this project:

- meshes flattened and joined, then pruned (29 meshes / 29 materials preserved by name)
- quantized to 16-bit positions/normals (`KHR_mesh_quantization`, decoded natively by three.js)
- tangents and the unused second UV set stripped; three.js derives the TBN per pixel
- textures re-encoded to WebP, capped at 1024 px (desktop) / 512 px (mobile)
- mobile LOD additionally simplified with meshoptimizer (`--simplify-error 0.001`)
- scene graph normalised at runtime (axis conversion, scale to 5.6 m, grounding)
- used as the hero showpiece; the livery is the model's own, not recoloured

The car is a **2026** car, so it matches the championship data on the site. The
livery carries George Russell's #63 while the standings leader card may show the
other Mercedes driver; the asset is shown as authored rather than re-badged.

The licence requires attribution: keep the credit line in the site footer and
the hero caption, or the asset must be removed.

### 2021 Red Bull Racing RB16B & 2023 Oracle Red Bull Racing RB19

User-supplied GLB assets kept untouched in `New Models/` (not served):
- `New Models/RB16b/source/rb16.glb` → `public/models/rb16b.glb` (desktop) & `public/models/rb16b-mobile.glb` (mobile)
- `New Models/RB19/oracle_red_bull_f1_car_rb19_2023.glb` → `public/models/rb19.glb` (desktop) & `public/models/rb19-mobile.glb` (mobile)

Optimised with `gltf-transform` (joined meshes, quantized geometry, stripped unused vertex attributes, WebP textures capped at 1024 px desktop / 512 px mobile) for the three-car Red Bull Dynasty 3D showroom alongside the RB22.

### 2026 Oracle Red Bull Racing RB22

User-supplied 2026 RB22 GLB (`art-source/models/2026_redbull_rb22.glb`, not served),
optimised with `gltf-transform` into `public/models/rb22.glb` (desktop LOD) and
`public/models/rb22-mobile.glb` (mobile LOD) for the dual-car AI Arena, Live
Telemetry Tunnel, and Hero chassis switcher.

## Code-only alternatives

The procedural car in `src/scene/F1Car.tsx` is original work, built from
primitives, and ships as the fallback when no GLB is present.

## Data

- [Jolpica F1 API](https://github.com/jolpica/jolpica-f1) — Ergast-compatible
  results, standings and calendars.
- [OpenF1](https://openf1.org/) — session timing, laps, car data, stints,
  weather.

Formula 1, team names, driver names and sponsor marks are trademarks of their
respective owners. PitLane is an unofficial fan project.
