# Dyrak Racing Sofia: 6DoF physics + OSM restriction and lane graph (2026-12-03)

## Implementation scope (development milestone, not production release)
Branch: feature/sofia-6dof-osm-turn-lanes. This extends PR #24 and targets its feature branch, not main. Real-world map mode: sofia-osm, forced Free Roam preview.

### Integrated six-degree-of-freedom chassis
- src/osm/physics6dof.js is used **in the actual server stepVehicle()** for Sofia. Dynamic world x/y/z velocity, yaw/roll/pitch and angular rates, gravity, independent wheel contact, spring and damping, load transfer, steering yaw dynamics and terrain slope forces. Original procedural maps retain the earlier arcade engine.
- Four wheel ground queries use triangle raycasts against measured Copernicus GLO-30 DSM cells in src/osm/surface_world.js. This is a true measured source raster at 30m sampling resolution but **DSM is not DTM and is not accurately surveyed road deck geometry**.
- public/osm_world.js renders real OSM segments plus streamed, measured-terrain grid tiles. Client visuals use authoritative car Y, roll and pitch; the server decides contact and velocity.
- Real polygonal 3D obstacles and measured bridge meshes are supported as an OPTIONAL external surveyed mesh manifest with licence, provenance and vertical datum validation; none is included or claimed surveyed. OSM bridge/layer tags alone are not valid height measurements. Without surveyed bridge geometry, driving over unverified elevated road decks is blocked rather than fabricated.
- Multiplayer car collision broad phase remains a 2D impulse solver, now with separate vertical strata to avoid false cross-level hits. It is not a full verified 6DoF rigid-body contact manifold between cars.
- The alternative model is custom JS physics, not a third-party experimentally validated industry rigid-body stack. Additional friction tuning, tyre forces, harsh-surface robustness, energy conservation, numerical stability, frame rates and obstacle QA remain.

### OSM route restrictions
- Source: real Geofabrik OSM Bulgaria extract (2026-12-01), with ODbL attribution.
- Current graph: 127022 real road nodes, 239988 directed edges, 1119 real cells; 1970 imported restrictions, including 392 via-way restrictions. 12/12 landmark routes among Center, Lozenets, Mladost and Lyulin remain reachable, while disconnections are preserved.
- src/osm/restriction_engine.js preserves state across via-way chains (no_* and only_*), supports original via-node relations and motorcar exceptions; no invented links. Unknown time conditions are treated conservatively. Supports a simple Europe/Sofia weekday+time conditional subset; conditional relation patterns outside that subset require more work.
- 0 unsupported restrictions in the filtered imported graph DOES NOT mean complete OSM restriction coverage: relations outside the bounding box, missing permitted ways, conditional/mode-specific combinations and incomplete OSM tags may still lack legal routing information.
- src/osm/lane_graph.js reads directional lanes:forward/backward, turn:lanes and change:lanes, computes actual node-to-node manoeuvre candidates from OSM way geometry and legal transitions, and labels each unsurveyed lane-to-lane connection as explicitGeometry:false.
- Only 4857 of 239988 directed edges currently have explicit turn:lanes data. This is NOT a complete surveyed lane graph for Sofia. Unmarked turns keep unknown-confidence metadata.
- src/osm/traffic.js runs deterministic same-edge 6m queues, stop line and one-car-per-intersection-step reservation. Signal phases are entirely fictional arcade timing, NOT real Sofia traffic light schedules.

### Validation
- npm run geo:qa: deterministic crossing tiles, route restrictions, no-/only-via-way tests, turn-lane direction and lane-change gate, DST-aware Sofia time checks, 10 local WebSocket drivers across tile edges preserving room/ID/reconnect, DSM measured sample coverage, wheel-triangle raycast tests, gravity/heave, polygonal obstacle and bridge survey fail-closed tests.
- npm run check checks new modules and browser map renderer syntax.
- node scripts/benchmark_sofia_physics.cjs runs 10 cars, 60Hz, 200 warmup + 1000 measured steps on DyrakARMYS. The generated benchmark JSON provides actual measured mean, p95 and p99. This is a CPU microbenchmark, NOT real phone FPS or 30-minute endurance.

### Required before production
1. Independent licensed road-deck geometry for every elevated road and tunnel cross-level, plus measured underside, clearance, bridge thickness and terrain gap with same vertical CRS. Pure OSM layer tags and 30m DSM samples are insufficient.
2. Detailed driving lane graph with connectivity lane relations or surveyed markings and full OSM conditional and vehicle-category access semantics, not just turn:lanes candidates.
3. Full 3D rigid car-to-car and NPC contact solver, signed angular momentum and calibrated 6DoF wheel/raycast tuning, deterministic cross-level collision testing and professional 60Hz benchmark with all subsystems.
4. Actual 10 iOS/Android phones, 30 min each in one room, mixed LTE/WiFi, FPS, heat, power, packet loss, latency/jitter, sleep/resume, reconnect, code-signed build logs, OS versions and exact commit SHA.
5. ODbL derived-data share-alike and Copernicus redistribution/credit legal signoff.

**Release: blocked by missing bridge survey, full lane mapping and physical-device evidence. Do not merge as production certified.**
