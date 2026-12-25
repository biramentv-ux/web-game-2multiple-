# Dyrak Racing 0.15: OSM-derived facade appearance and local spatial reflection probes

**Production goal:** A measurable improvement to the existing first-party Three.js/WebGL visual system, without adding fabricated road links, third-party game assets, undocumented map assumptions or changes to server-authoritative gameplay.

## Sofia facade authenticity

- Source-bound importer now accepts explicitly tagged `building:material`, `building:colour`/`building:color`, and `roof:colour`/`roof:color`, with strict allowlists. Untrusted arbitrary CSS strings are discarded.
- Exactly **569** OSM buildings in the unchanged authenticated Geofabrik 2026-12-01 snapshot have at least one supported visual tag. These tags tint existing OSM building footprints. Unsupported or absent tags keep a procedural fallback and are **not represented as measured facade detail**.
- High/Ultra geometry adds inexpensive batched cornice-like facade strips along *existing* building edges; these are visually approximated architecture, not cadastral window and cornice measurements. Existing tagged gabled/skillion roof geometry, 103,041 real OSM footway segments, trees, lamps and Copernicus DSM preview remain unmodified.
- The PBF SHA-256, road graph origin, source attribution and all tile hash checks remain intact. Motor-vehicle edges, bridge separation, directed OSM turn restrictions and collisions are untouched.

## Reflections actually sample loaded city geometry

- `public/sofia_spatial_reflections.js` uses a **Three.js CubeCamera + WebGLCubeRenderTarget**, capturing the currently streamed real Sofia building/road meshes around the player in six directions. The player's own car is temporarily excluded; other world geometry is captured. This is a true **local scene-aware reflection probe**, unlike the previous 2D drawn horizon.
- The captured cube texture is assigned to `scene.environment`, so physically based vehicle and rainy asphalt materials sample actual nearby scene light and building forms.
- **No ray tracing or per-pixel screen-space reflections.** This is a low-resolution approximate specular reflection, not a physically exact planar reflection of a specific puddle.
- PC High: 64px cube, interval at least 7.5s, refresh after ~24m movement. PC Ultra: 128px cube, at least 4.5s interval, refresh after ~14m. Low, Medium and coarse-pointer phones do not allocate a cube probe.
- If the measured P95 frame time exceeds 11ms on High or 14ms on Ultra, cube updates pause. Environment capture never sends images to a server. Three.js render targets are explicitly disposed when switching map or quality.
- Day, dusk, night and rain lighting continue to respect the room's simulated weather. A mode switch invalidates the probe before the next capture, avoiding stale sky colors.

## Quality assurance

- `npm run check`, `npm run geo:qa`, `npm test`: include new OSM tagged appearance validation, real streetscape SHA, deterministic batch geometry, probe policy and renderer lifecycle checks.
- Short **RTX 3090 / Edge D3D11** High 1440×900 night + rain QA: two successful scene probe captures; no JS exceptions; latest sampled probe capture around **3.1ms CPU** and around **240 FPS average** in the short test. These are **not GPU timestamp benchmarks**, 10-car stress results or 30-minute endurance measurements.
- Retains desktop physical W forward, S reverse, A left, D right, Space brake and the independent mobile touch wheel, R reverse and brake.
- Hardware testing on iOS/Android and 10-car LTE/WiFi 30-minute tests remain release acceptance gaps, not completed tasks.

## Honest limits and next work

OSM tags cover only 569 of 101,400 buildings, and their heights/details are frequently missing. No photogrammetric facade dataset, measured balconies/rooflines, ray-traced GI, SSR pass, custom branded vehicles or AAA-grade geometry is supplied. The remaining facades are original, plausible procedural interpretations. The goal is to **approach** a modern city driving game's scene quality gradually, not to claim verified AAA parity.

**Source licensing:** © OpenStreetMap contributors (ODbL), Geofabrik Bulgaria 2026-12-01; Copernicus GLO-30 DSM preview retains its mandatory attribution. Do not edit DNS, protected main rules, other projects or the Vercel billing plan during release.
