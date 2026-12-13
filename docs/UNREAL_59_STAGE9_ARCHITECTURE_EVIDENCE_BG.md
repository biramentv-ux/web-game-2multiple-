# Unreal Stage 9 — individual building evidence & source-tag architecture QA (13.12.2026)

**QA-only, Draft PR stacked on Stage 8 #82.** Requires #82 -> #81 -> #80 -> #75 -> #74 -> #73 -> #72. Do not merge out of order or deploy to live GitHub Pages.

## What was actually verified

All **470** original audited Plovdiv urban OSM tiles (Geofabrik Bulgaria snapshot 2026-12-01, license **ODbL-1.0**, source graph SHA-256 `daa5ca75621997e344ebfe434193008591bc07bf5061b46070a5da5489a9ca14`) were reread with each tile's manifest byte count and hash. No source tile/road graph was edited.

Generated a deterministic, SHA-pinned, compressed catalog containing **22,510 individual OSM building records**, each with OSM way ID, original footprint hash, tile, building category, height and height provenance, roof tags, tagged facade material and tagged facade/roof color:

| Height evidence class | Building count | Meaning |
| --- | ---: | --- |
| `osm-height-tag` | 52 | Height written by an OSM contributor. **Not verified by an independent survey.** |
| `levels-estimate` | 1,520 | Derived from reported floor count using a generic 3.1 m/floor. **Estimated.** |
| `visual-estimate` | 20,938 | Generic fallback, mostly 9.5 m. **Estimated.** |
| Independently geodetically verified | **0** | No authorized measured external building-height dataset was obtained. |

Additionally, **19 source-tagged gabled roofs**, **83 source-tagged appearances**, **50 facade RGB tags** and **10 roof RGB tags** were found. Realistic roof ridges cannot be inferred safely from `roof:shape=gabled` alone without valid source direction/survey; the old flat preview roof is preserved for those.

Catalog artifacts:

- `unreal/DyrakRacingUE/Content/OSM/Plovdiv/ArchitectureEvidence/building_evidence.jsonl.gz` (22,510 rows, SHA-256 `7fb0a90b6d86cf694e1ff1ebb39d6c71de1a0779806508abc04a02a6fb45ca16`).
- `ArchitectureEvidence/manifest.json`: source graph and snapshot hashes, statistics, source dataset hash.
- `ArchitectureEvidence/surveyed_height_claims.json`: **empty** survey claim registry, rejects unlicensed, unreviewed and contradictory future claims.
- `docs/evidence/plovdiv-architecture-survey-priorities-200.csv`: deterministic top 200 field survey priorities, including all **52** OSM height tags and all **19** source roof shapes. SHA-256 `a7aaa7e368a83c36dc58b1d51d0ee45d7399c8d5ab0e676bba4177ad2d013392`. **This is a work queue, not measurements.**

Reproduce verification in repository root:

```bash
node unreal/tools/export_plovdiv_architecture_evidence.cjs --check
node unreal/tools/plan_plovdiv_architecture_surveys.cjs --check
node unreal/tools/export_verified_plovdiv_city.cjs --check
node --test tests/unreal_plovdiv_architecture_evidence.test.js
```

## Actual native Unreal implementation

- Native Unreal 5.9 C++ and native material commandlet both completed **successfully** on **DyrakARMYS / NVIDIA RTX 3090 24 GB**, with preexisting Unreal Editors kept alive.
- Added per-vertex source RGB color support in the optional procedural facade/roof mesh: tagged colors are taken directly from OSM `building:colour` and `roof:colour` (via the source-normalized `appearance` object), not inferred from unrelated photos.
- Two new compiled native PBR materials, `M_OSMTaggedFacade` and `M_OSMTaggedRoof`, multiply original OSM-tagged vertex tint with separately licensed Stage 8 Poly Haven CC0 plaster/roof texture sets. No runtime network downloads.
- New optional, fail-closed `ADyrakPlovdivVisualStreamer` manual QA cell selection, which only activates if the requested 512 m original source tile exists; no changed GPS, road geometry, physics, collision or multiplayer.
- Created a **real native Unreal QA level**, `/Game/QA/PlovdivTaggedAppearance_VisualOnly`, pinning source cell **-1:-3** with streaming radius 0. Real Unreal Play-In-Editor log: **91 3D buildings, 290 roof triangles, 14 trees, 5 lamps, 0 rejected buildings**; **1 explicit OSM height tag, 7 source material tags, 8 tagged facade colors**, independently surveyed **0**.
- Native Level file .umap SHA-256 `09366834f3d6769bdfd14298f49c4c056a4c601eb855cf7288c1687343c3a004`. All 5 Unreal Editors (old and new) remained running during the QA.

## Real Unreal screenshots and performance evidence

- [OSM-tagged architecture QA 1280x720](evidence/unreal-stage9-tagged-architecture-overview.png), SHA-256 `31081d1af8c0ba933f786cd2d5f868e578afa272f8bff282104c4f8f91e4bf8b`.
- [Closer view of the same original OSM tile](evidence/unreal-stage9-tagged-facades-closeup.png), SHA-256 `4038b95472a6bbfceec7fc542ddf9696995a509f54b7befe961f95c2b9c2cd88`.
- [Unreal CSV source profiler 2320 frames](evidence/unreal-stage9-tagged-architecture-2320frames.csv.gz), gzip SHA-256 `ae56da6dcd6a876b1be8ed05cb963466dd926bc08b153f2ca1e651b98350c1c7`.

**Measured UE 5.9 single QA-cell static scene, 19.516 s / 2,320 frames**, first 120 frames excluded = 2,200 frames. All five editors were running, so this is not a controlled comparison with Stage 8 (nine-cell) results.

| Stat | Average | P50 | P95 | P99 |
| --- | ---: | ---: | ---: | ---: |
| FrameTime (ms) | 8.4099 | 8.3340 | 8.5354 | 10.2670 |
| GameThreadTime (ms) | 6.0060 | 5.6696 | 7.9645 | 9.8171 |
| RenderThreadTime (ms) | 6.3521 | 5.8855 | 8.6985 | 10.4024 |
| GPUTime (ms) | 4.6129 | 4.3425 | 6.6919 | 8.3827 |

Mean frame time corresponds to approx **119 FPS in this QA-only static scene**, **not full online driving**, 10-client multiplayer or a mobile/device guarantee.

## What is still needed for a truthfully accurate 3D digital twin

A complete per-building true 3D survey was **not possible from the currently available, legally reusable files**. Verifiable next inputs are: (1) licensed cadastral building IDs and matched footprint survey, (2) ground-classified LiDAR / photogrammetry with accuracy, date, and vertical datum, (3) authorized individual building photographs/elevations/roof direction, (4) independent review of geometry, bridges and terrain. Existing live projects include the Plovdiv Energy Agency's [Renovation Twin](https://build-up.ec.europa.eu/en/resources-and-tools/articles/plovdivs-renovation-twin-digital-game-changer-home-renovations) and the Bulgarian [INSPIRE geoportal](https://inspire.egov.bg/), but **no bulk rights or building-height survey import have been confirmed**. Nothing from these services was copied into game assets. A historic architecture project reports 3D models of 30 Plovdiv heritage sites; reuse permissions have not been verified either.

**Safeguards:** city visuals remain static and noncolliding. None of the city's authoritative road network, GPS, bridge deck logic, multiplayer WS state, racing physics, mobile input, server, main/public renderer or GitHub Pages was modified. Geographic data © OpenStreetMap contributors (ODbL 1.0); Poly Haven CC0 PBR assets separately documented. Stage 9 only provides provenance, source-aligned visual details and a reproducible path to future independently surveyed improvements.
