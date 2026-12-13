# Unreal Stage 7 — OSM-anchored 3D Plovdiv streetscape (13.12.2026)

**Branch:** `feat/unreal-stage7-plovdiv-procedural-streetscape`, stacked on Stage 6 PR #80, then Stage 5 #75 → Stage 4 #74 → Stage 3 #73 → Stage 2 #72. **Draft QA only. No merge to main until all gates pass.**

## Scope and implementation

- Native Unreal 5.9 Preview 2 C++ module `DyrakPlovdivVisuals` is called only by verified Plovdiv tiles. The original, unchanged Sofia actor path bypasses this renderer.
- Building footprint points come directly from original audited OSM tile JSON. For concave simple outlines, deterministic ear-clipping triangulates roofs; facades follow the exact source perimeter. Invalid contours, nonfinite/out-of-bounds inputs, unsupported heights and polygon triangulation failures are rejected, **not silently replaced by boxes or convex hulls**.
- A building's first source vertex determines a single owner tile across overlapping tiles, avoiding duplicated meshes and z-fighting. The Stage 6 3×3 Center window contains **3,037 original building occurrences, 2,951 deterministic first-vertex owners, 102 source trees, 14 original lamps**. These are counts of data candidates, not claimed accepted/drawn triangle counts.
- Building height uses source `osm-height-tag` when present; elsewhere `levels-estimate` or `visual-estimate`. These estimated heights are **not verified survey measurements**. Vertical placement samples the separate Copernicus GLO-30 **DSM, not DTM**; ground/deck alignment and bridge clearance cannot be claimed exact.
- Tree and lamppost positions are actual audited OSM coordinates. Tree trunks/canopies and streetlight shafts/light caps use original, lightweight deterministic procedural shapes, **not photographic 3D scans or plant species models**.
- Six originally authored PBR materials: `M_CityFacade`, `M_CityRoof`, `M_CityLeaves`, `M_CityTrunk`, `M_CityMetal`, `M_CityGlow`. Lighting includes emissive warm lamp caps and **at most one movable shadowless point light per active tile**, with a 9 m attenuation radius, to limit GPU overhead. This is a preview, not production lighting.
- Aggregated `UProceduralMeshComponent` sections per tile, vertex normals/UVs, no collision sections, no overlap events, no navigation mesh or physics meshes. Original OSM/GPS/world coordinates, multiplayer and web gameplay are untouched. QA level remains optional.

## Real Windows native validation

- Verified workstation: DyrakARMYS / RTX 3090 24 GiB VRAM / UE 5.9 Preview 2.
- Stage 7 native `Build.bat DyrakRacingUEEditor Win64 Development`: **Succeeded**, real compiled DLL. Both existing UE editors PID 10040 and 21196 remained running; no restart.
- Center 3×3 source / native geometry / PBR contract: `node --test tests/unreal_plovdiv_streetscape_contract.test.js` **5/5 PASS** after recognizing source `osm-height-tag`.
- Stage 5 verified export and original 470 source cells are unchanged. Git status scoped to `unreal/`, `tests/` and `docs/`. Full regression, exact-head CI and runtime GPU measurements are separate gates.

## Remaining production limitations

The six PBR assets have been compiled with an actual Unreal renderer, and real Stage 7 PIE captures and P50/P95/P99 frame timings are recorded below. An independent visual review and an isolated Low/Medium/High/Ultra benchmark are still required. Preview lacks facade texture scans, window/roof detail, accurate ground elevation, World Partition/HLOD and 10-device network soak. This native QA system is **not the production multiplayer game** and does not provide GTA 6 parity. Attribution: © OpenStreetMap contributors (ODbL 1.0); Copernicus DSM is separate.

## Live Unreal Stage 7 PIE proof, 13 Dec 2026

**UE 5.9 Preview 2**, Stage 7 editor PID 22944, MCP only on loopback 127.0.0.1:8002; original editors PID 10040 and 21196 remained open. The editor loaded the saved Stage 6 QA map `/Game/QA/PlovdivCenter_VisualOnly`, executed actual PIE and logged the following nine **original Plovdiv OSM/DSM cells**, with zero rejected buildings:

| Cell | Native 3D buildings | Roof tris | Source trees | Source lamps |
| --- | ---: | ---: | ---: | ---: |
| -1:-2 | 251 | 683 | 1 | 0 |
| -1:-1 | 262 | 714 | 8 | 1 |
| -1:0 | 460 | 1404 | 68 | 0 |
| 0:-2 | 232 | 773 | 0 | 0 |
| 0:-1 | 236 | 920 | 20 | 11 |
| 0:0 | 390 | 1347 | 3 | 1 |
| 1:-2 | 454 | 1245 | 0 | 0 |
| 1:-1 | 160 | 621 | 0 | 0 |
| 1:0 | 506 | 1523 | 2 | 1 |
| **Total** | **2951** | **9230** | **102** | **14** |

Unreal script `unreal/tools/create_plovdiv_streetscape_pbr.py` successfully compiled and saved **six original PBR .uasset materials**, with no material compilation errors, via a separate `-run=pythonscript -AllowCommandletRendering` execution. Editor log has no `Dyrak streetscape QA material unavailable` messages.

**Exact screenshots, from the real UE PIE world (not generated images):**

- [Center 3×3 1280×720](evidence/unreal-stage7-plovdiv-3x3.png), SHA-256 `eb991bc75c100320ad26d9317fef9ee59550f5fafe945618d38739c1b567c421`.
- [Closer city view 1280×720](evidence/unreal-stage7-plovdiv-streetview.png), SHA-256 `3ee6f7c22463d56b0dedcae4f2f91a637d8ecd3f817e2367f7aa5a9dbfddfea6`.

**Measured UE native runtime performance**, exact scene / steady camera, Windows DyrakARMYS RTX 3090, during **19.815857 seconds** of Unreal CSV profiling at 2339 frames; first 120 frames excluded from reductions (2219 frame samples). Raw source is [compressed 4.13 MB Unreal CSV capture](evidence/unreal-stage7-plovdiv-profile-2339frames.csv.gz), gzip SHA-256 `67039c92ebf9729782fc98a51fbde99aa2f9a98c45402f3cae11125a9bf7556a`.

| Stat | Average | P50 | P95 | P99 |
| --- | ---: | ---: | ---: | ---: |
| FrameTime (ms) | 8.3994 | 8.3342 | 8.6054 | 10.2624 |
| GameThreadTime (ms) | 6.0944 | 5.8728 | 7.9288 | 9.6743 |
| RenderThreadTime (ms) | 6.5446 | 6.2775 | 8.5356 | 10.1508 |
| GPUTime (ms) | 4.7067 | 4.5600 | 5.6348 | 7.8543 |

Mean frame time corresponds to approx **119 fps in this recorded static QA PIE**, not a production FPS guarantee. Other two Unreal Editor instances were open, no native physics/network or real device simulation was exercised, and this is not an independent/isolated Low/Med/High/Ultra benchmark. The preview has visible simple massed roofs/facades but is **NOT photorealistic 3D**, lacks true facade photography, measured building heights, DTM and per-building collision, and has inherited warnings for translucent CarConcept parts with Nanite.

**Regression gates:** dedicated Stage 7 source-and-artifact tests and Unreal C++ compilation passed. Audit and exact-head GitHub Actions status must be verified before any merge. No production main/render pipeline changes in this branch.
