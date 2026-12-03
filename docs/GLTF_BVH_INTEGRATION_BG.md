# Dyrak Racing: glTF Transform + three-mesh-bvh integration

## What works

**glTF Transform** is an explicit, offline-only asset optimization step. It
runs only when a developer executes `npm run assets:optimize`. Runtime never
downloads models from glTF Transform or an external CDN. It does not import
unverified licensed models automatically. The CC0 urban pack remains empty
until actual models and their provenance are approved.

**three-mesh-bvh** is pinned to 0.9.18 and bundled locally with esbuild.
It is loaded on demand **only on desktop High/Ultra** and accelerates
raycasts on selected static batches of existing OSM building facades.
This currently prevents the chase camera from passing through those
facades. It does **not** replace server-authoritative car physics,
raycast wheel suspension, OpenStreetMap road layout, hitboxes or
network snapshots. Three.js remains pinned to the original 0.180.0
and is externalized from the BVH browser module.

## Installation and build

```bash
npm install
npm run vendor:bvh
npm run check
npm run geo:qa
npm test
```

`postinstall` generates `public/vendor/three-mesh-bvh.module.js`. This is a
first-party hosted browser module, not a third-party live script. The same
file is copied to `mobile/www/vendor` by `npm run mobile:bundle`.
The vendor module is generated from pinned dependencies and excluded
from Git; CI and production hosts must run package installation with
scripts enabled.

## Optimize local licensed models

Only source and output under `public/assets/urban/` are accepted.
Never overwrite the source GLB or another existing output. For example:

```bash
npm run assets:optimize -- public/assets/urban/street-tree-source.glb public/assets/urban/street-tree-optimized.glb
npm run assets:qa
```

The optimizer uses glTF Transform's deduplication / cleanup and WebP
textures, with **no Draco, Meshopt or BasisU runtime decoder requirement**.
The result must be standalone GLB v2 (no external texture or buffer URLs),
static (no animations/skins), at most 12,000 triangles and 2 MiB.
Inspect the printed source and target SHA-256, byte sizes and visual
appearance before adding the optimized model to the manifest. Source GLB
can be up to 16 MiB. The build remains blocked if a required decoder is
introduced; quality changes must be reviewed visually.

Urban assets remain optional and must be explicitly source-checked with
author, origin URL and verified CC0 rights before being committed. A
scene with proprietary or unverified rights is not automatically
made CC0 by converting its format.

## BVH performance and memory

- High: at most 8 indexed OSM cells, Ultra: at most 12.
- Only a qualifying static facade batch (250–40,000 triangles per tile).
- Build is deferred and staggered while assets stream, and deleted when
  the matching OSM cell is evicted or when changing scenes.
- Camera raycasts are limited to roughly 10 Hz rather than every frame,
  with a clearance margin to keep the camera in front of actual surfaces.
- Low, Medium, coarse-pointer phones, and the cockpit camera mode
  skip BVH correction. No globally patched Mesh/Geometry prototypes.
- Fallback to the original camera when an optional bundle cannot load.

## QA and limitations

CI checks an actual browser-served BVH vendor bundle, a Capacitor copy,
a real Three.js vs BVH intersection comparison, correct cleanup, and a
real glTF Transform round-trip with a local GLB test fixture.
No benchmark is implied by these unit tests. Performance must still be
measured on desktop and real Android/iOS hardware with 10-player
sessions, especially before changing mobile graphics presets.

Map assets and legal notices retain their original upstream
licences: OpenStreetMap ODbL and Copernicus GLO-30 terms are distinct
from CC0 model licensing. No DNS/hosting access to other projects is changed.
