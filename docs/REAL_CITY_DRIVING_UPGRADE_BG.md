# Dyrak Racing · Real City & Driving Upgrade · Etap 1

Status: **source implementation, pending PR CI / live deployment**. Not a
manufacturer-grade vehicle simulator, not a 3D map survey, not a certified
physical-device benchmark.

## Installed in this increment

1. **Independent tire approximation** in `src/tire_dynamics.js`, shared by
   arcade `suspensionStep()` and measured-DSM Sofia `physics6dof.integrate()`.
   Four server-owned tire states track heat, wear and load/slip efficiency.
   The same 60 Hz simulation advances all state; clients cannot submit tire
   temperatures or adjust tire wear. The existing rain/snow multipliers in
   `race.stepPlayer` still apply; they are not counted twice.
2. **Mobile / distance LOD**. `public/car_lod_policy.js` chooses inexpensive
   3D car meshes for non-local racers/NPCs on touch displays and low quality;
   on desktop it uses camera distance and hysteresis. Player's own original
   detailed 3D model stays unchanged. `buildLiteCar` uses reduced wheel
   tessellation and no clearcoat/interior or shadow emitters. Wheel animation
   and police lights remain functional. Switching frees the previous mesh.
   Physics, collision dimensions and network packets are unchanged.
   **Khronos CarConcept remains a separate opt-in high-resolution GLB in the
   Visual Lab; this increment does not claim that 213k-triangle GLB became LOD.**
3. **Local graphic QA**. The lobby includes a user-triggered JSON export with
   rolling FPS, frame P95, draw calls, triangle estimates, pixel ratio,
   selected maps and graphics presets. It keeps at most 5 minutes of
   aggregate samples and uploads *nothing*. It intentionally excludes
   user identity, precise location, GPU identifiers and browser user agent.
   Renderer stats represent draw-call/triangle estimates from Three.js, not
   measured VRAM or GPU time. `actualDeviceVerification=false`.
4. **Regression QA** for both physics solvers, tire state bounds, fixed
   stepping, reverse and brakes, LOD hysteresis, lower-detail geometry and
   no-upload frame reports; new modules are added to source syntax checks,
   PWA shell, and GitHub Pages packaging.

## Plovdiv: separate release gate

The independent source-data branch has actual geodata artifacts:
`feat/plovdiv-verified-osm-import-20261203`, draft PR #36. Its own QA sidecar
reports 31 533 nodes, 61 210 directed edges, 470 OSM cells, a connected
route between Center, Trakia, Karshiyaka and Komatevo and a 703×327 cell
GLO-30 DSM crop. QA records `validForRoadDeck=false` and
`validForBridgeClearance=false`, because 30 m DSM is not surveyed road deck
data. A source `geodata import` workflow passed at `e7872c5`; the newer
draft PR head is `396fbb9`, which must be checked independently and merged
only after successful required QA on the current main base.

The 3D runtime PR #35 currently targets the geodata branch, **not main**;
it must be rebased, integration tests must pass, and licensing/bridge
constraints must be rechecked before a Plovdiv card is exposed publicly.
Do not invent a Plovdiv city from Sofia coordinates or enable an unverified
map merely to make the menu look complete.

## Acceptance checklist after release

- Compare 10-player 60 Hz deterministic simulation with pre-upgrade
  reference traces. Measure tire-temperature and wear curves (currently
  tuned as gameplay approximation).
- Chrome / Safari / Android Chrome inspect actual FPS/P95 export on
  real iPhone and Android; test mobile car LOD visual transitions
  and low graphics profile.
- Profile draw calls and triangles with 10 racers, 30 min each;
  measure thermal throttling and battery depletion externally.
- Validate one active multiplayer server instance, reconnect, code/QR,
  and CORS when GitHub Pages and Render have **identical commit SHA**.
- Confirm real Plovdiv routing, roads, tile hashes and individual
  third-party license attributions before displaying map.
- Do not modify DNS, other Render services, Vercel projects or unrelated
  GitHub Pages configuration.

The test suite can provide regression evidence, not physical-device
certification.
