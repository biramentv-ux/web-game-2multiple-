# SOFIA OSM: real-data implementation and release gates (2026-12-03)

**Update (same day):** This document describes the initial import milestone. The latest status, including 1970 imported restrictions, 392 via-way relations, 6DoF physics and tagged-lane routing, is in [SOFIA_6DOF_LANE_ENGINE_BG.md](SOFIA_6DOF_LANE_ENGINE_BG.md). Earlier baseline restriction counts below are historical and must not be used as current metrics.

## Source of truth, licensing and provenance
- Motor-vehicle street graph: **real OSM Bulgaria PBF** via Geofabrik snapshot **2026-12-01**: https://download.geofabrik.de/europe/bulgaria/bulgaria-261201.osm.pbf
- Maps: **© OpenStreetMap contributors**, Open Database License (ODbL 1.0): https://www.openstreetmap.org/copyright and https://opendatacommons.org/licenses/odbl/1-0/.
- The game shows visible map credit. Treat the derived map as an ODbL Derivative Database; retain provenance and make the required derived data/share-alike information available before any public release. The project's Apache software license does not replace ODbL for the map/database.
- Terrain measurements: Copernicus GLO-30 **DSM**, not DTM and not verified surveyed deck heights; public AWS COG tile N42 E023: https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N42_00_E023_00_DEM/Copernicus_DSM_COG_10_N42_00_E023_00_DEM.tif.
- Required attribution: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Dataset terms: https://registry.opendata.aws/copernicus-dem/
- Source file SHA-256 values are embedded in generated JSON. Original national PBF and raw GeoTIFF remain OFF the git repository. Compressed OSM/DSM subsets and QA records are versioned.
- Coordinates: original WGS84 positions; one fixed local projection origin at 42.6977 N, 23.3219 E; tiles 512m. No per-tile origin reset and NO synthetic road links.

## Verified imported data
- 127022 actual OSM nodes, 239988 directed motor-vehicle segments, 1119 nonempty cells, 15529 cross-cell segments.
- 1578 imported via-node OSM turn restrictions; **1359 still unsupported restrictions**, including via-way and unrecognized structures. Complex and conditional restrictions remain a release blocker.
- 0 invalid road edges, 0 tile assignment mismatches. **1091** strongly connected components (largest 124718 nodes). Real disconnected streets remain disconnected.
- Ordered district routing: 12/12 Center, Lozenets, Mladost and Lyulin anchor pairs reachable via directed OSM graph and currently imported restrictions. SCC analysis covers every imported node; 12 landmark pair routes do NOT prove all-pairs reachability.
- DEM: 492844/492844 valid source samples in crop, 100% raster sample coverage, EGM2008 elevation, 30m grid. This does not certify surveyed bridge clearance, asphalt elevation, precise terrain or flood modeling.

## Integrated preview
- Real OSM importer, directed road graph, fixed global origin, deterministic tiles and SCC/route QA.
- Server-authoritative continuous player coordinates, per-client WebSocket cell interest/asset streaming. Existing room and 256-bit resume-token identity retained across tile changes and reconnect.
- Three.js real OSM roads. Bridge/tunnel deck geometry WITHHELD if surveyed heights are absent. No invented overpass plane or false road link.
- Measured Copernicus DSM sampler, QA endpoint /api/osm/sofia/terrain and visible source attribution.
- Eight deterministic AI traffic vehicles, transitions using legal directed OSM ways, simplified lane-count information, nonconflicting **invented arcade** signal phases, stop lines and same-edge queuing. NOT Sofia's actual signal timings, actual lane survey or a comprehensive city traffic simulator.
- Four independent wheel triangle raycast and 3D polygon prism collision query primitives tested with synthetic geometry fixtures. Production game physics still uses simplified planar four-spring model, NOT surveyed 6DoF bridge collision meshes.

## Automated and measured
- Focused OSM test suite: 12 passing tests, covering real OSM provenance, 12 routes, 10 local simultaneous WS cars crossing cells while retaining room/player ID, reconnect, terrain sampling, AI directed turns and obstacle query fixtures.
- 10-car measured 60Hz CPU microbenchmark on real Sofia roads, 1000 frames after 200 warmup: p95 ~1.00ms vs 16.67ms tick budget on DyrakARMYS. NOT a complete network/render/thermal/endurance run.

## RELEASE BLOCKERS (must be proven before shipping)
1. Complex OSM via-way, conditional, access, turn and lane restrictions on every playable route. Never silently infer that all turns are legal.
2. Actual bridge/tunnel geometry: licensed surveyed road deck and undersurface, thickness, clearance, vertical datum check, cross-level 3D mesh collisions. Do not invent bridge heights from OSM layer tags or 30m DSM samples.
3. Full 3D terrain/physics: licensed DTM and deck meshes, four-wheel cast against triangle world, tested 6DoF or equivalent chassis, polygonal obstacle rigid collisions; remeasure 60Hz budget with this workload.
4. Directed lane graph and verified intersection geometry with deterministic safe phases and collision rules. Arcade signal phases are not real city schedules.
5. Real-device acceptance: **10 real iOS/Android phones simultaneously for 30 minutes**, mixed LTE/WiFi, FPS, thermal, latency/jitter, packet loss, sleep/resume, reconnection. Record exact SHA, devices and evidence. CI and simulators are NOT sufficient.
6. Distributed room persistence / host failover; current server only keeps state in one Node process.
7. Legal ODbL derived database distribution review, Copernicus licence review and full in-app source acknowledgement.

## Reproduction (Node 22+)
- Install: npm install
- Import OSM: node scripts/import_osm_pbf.cjs PATH_TO_BULGARIA_PBF
- Import DEM: node scripts/import_copdem.mjs PATH_TO_COPERNICUS_TIF
- QA: npm run geo:qa
- Benchmark: node scripts/benchmark_sofia_physics.cjs
- Test: npm run check and npm test
- Run: npm start and choose SOFIA OSM / Free Roam.

These are reviewed development increments, NOT production release approval.

