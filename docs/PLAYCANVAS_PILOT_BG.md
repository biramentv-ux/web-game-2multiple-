# PlayCanvas renderer pilot (2026-12-08)

Status: **Experimental visual mode accessible from the race lobby; not the gameplay renderer**.
Original baseline `54d8132b4b8058a7a693cecf75bb424eaab2759e`.
Security baseline `df3cfe85bd82e2fc16d2af78e38ea5d95307d7df`.
Branch: `feat/playcanvas-web-preview-v1`.

## Objective and boundary

Evaluate PlayCanvas 2.24.3 for a web-first 3D renderer for Dyrak Racing.
The new page `/playcanvas_preview.html` renders only **synthetic demonstration
geometry** (road, buildings, stationary car) with PBR materials, lighting
and Low/Medium/High/Ultra visual profiles. It does **not** show real Sofia
or Plovdiv geodata, or provide playable car controls, collisions, OSM topology,
WebSocket multiplayer, physics or networking. These are unchanged.

The PlayCanvas Engine is MIT licensed; see
https://github.com/playcanvas/engine/blob/main/LICENSE and source notices
in the locally built vendor bundle. Engine version is exactly pinned in
`package.json` and `package-lock.json`. No external model, image or map
assets are required. Bundle uses `esbuild` at install time and is copied into
the same static Pages artifact as existing first-party assets. The lab is linked from the main lobby, with explicit text that this
is not an active race. Three.js remains the authoritative visualizer
for the actual gameplay until a separately reviewed PlayCanvas adapter
passes OSM, controller, vehicle and multiplayer parity gates.

## Reproducible checks

```powershell
npm.cmd ci
npm.cmd run assets:playcanvas:build
node --test tests/playcanvas_preview.test.js tests/graphics_compatibility_contract.test.js
npm.cmd run check
npm.cmd test
npm.cmd run pages:build
```

Record exact SHA, Node/npm version and exit codes. Browser acceptance
requires Chrome/Edge desktop and physical Safari iOS/Chrome Android:
render canvas, WebGPU->WebGL2 fallback, profile switching, reduced-motion,
accessible controls, FPS/95th-percentile frame time, CPU, GPU and memory,
with evidence. This lab's FPS counter is approximate and **not** a
validated performance benchmark.

## Next stages / gate

- P0: baseline regression, license and dependency audit. Security PR #66
  (ws 8.23.1) and PR #67 (tar/glob/minimatch) are merged. All npm
  dependency audit severities checked locally with zero vulnerabilities.
  The engine is not yet a production race renderer.
- P1: gated renderer quality profile comparison, browser screenshots,
  real desktop and mobile FPS, frame time, GPU/CPU/RAM capture.
- P2: design a **read-only OSM scene adapter** mapping existing world data
  to a PlayCanvas visualization. Never reproject or regenerate road physics.
  Server authoritative 60 Hz simulation and input packets remain unchanged.
- P3: signed reproducible release candidate, 10 real phone clients ×
  30 minutes soak, reconnect/loss tests, full CI and independent security
  review. Do not claim completion until evidence exists.

Only the standalone visual preview is eligible for main after CI passes;
no manual GitHub Pages/DNS setting changes are required or allowed.
The full 6 Dec technical audit is not available here, so this checkpoint
tracks confirmed requirements only.

## Local verification, 8 December 2026

- `npm run check`: **PASS**.
- `npm test`: **278/278 PASS** on original baseline; after security merge
  the default concurrent local run failed due to Node memory pressure,
  then `node --test --test-concurrency=2` **278/278 PASS** (73 sec).
- `node --test tests/playcanvas_preview.test.js tests/graphics_compatibility_contract.test.js`: **8/8 PASS**, including MIT notice and Pages link checks.
- `npm run pages:build`: **PASS**, project-scoped output.
- Headless Google Chrome on Windows: **PASS**, WebGL 2.0 software fallback,
  preview page initialized; this does not prove real RTX GPU FPS.
- PlayCanvas bundle: 1,223,589 bytes; MIT notice 1,064 bytes.
- `npm audit --audit-level=moderate`: **PASS**, zero vulnerabilities after
  PR #66/#67 merge. CI for the updated PlayCanvas head must pass before merge.
  Independent production security review remains outstanding.
- **Not tested:** real Android/iOS device, actual WebGPU hardware,
  screenshots and 95th-percentile GPU/frame times, OSM scene adapter.
