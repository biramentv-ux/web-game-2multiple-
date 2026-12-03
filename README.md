# Dyrak Racing Multiplayer 🏎️

**Original mobile-first 3D arcade racing game** for **2–10 human players** who join the same private room by six-digit code or QR. The browser client runs on iPhone, Android and desktop.

Original game inspired by arcade street racing, **not** an EA / NFS Most Wanted clone. No copyrighted NFS tracks, cars, models, soundtrack, source or trademarks are included.

## Features

| Category | Current source implementation |
|---|---|
| Capacity | Host selects **2–10** players per room; join limit enforced server-side; can race with any number from 2 up to that limit |
| Invite | Cryptographically random six-digit code; shareable join URL; server-generated SVG QR |
| Maps | **Neon Harbor** (city waterfront), **Red Canyon** (desert), **Industrial Night** (industrial district), **Alpine Pass** (mountain road), **Metro Core** (open urban road network) |
| Tracks | Five original map environments including Metro Core with **49 intersections and 84 navigable road links**. Circuit mode: 2 laps/4 ordered gates per lap. |
| Game modes | Circuit (2 laps), Sprint (1 lap), Time Attack (1 lap / 180s limit), arcade 500m distance Drag, prototype Pursuit/escape and Free Roam. |
| Garage | 3 original models, 10 paint colours, 4 handling presets, engine/tires/brakes upgrade trees (0–3). Browser-local demo credits, XP, wins and purchases; server validates loadout bounds. |
| Race | 60 Hz server simulation, 15 Hz snapshots, simplified independent four-corner spring/damper ground contact, weight transfer, impulse-based player-car collision and host rematch |
| Controls | Touch steering, gas, brake, nitro, drift, focus steering assist, camera, optional gyroscope; desktop WASD/arrows/Shift/Space/E |
| Hosting | One Node service for static files, QR endpoints, APIs, WebSocket rooms; Render deployment, automatic Git push deployments |
| QA | Unit tests for five maps, garage upgrades, six rule sets, pursuit escape/bust/roadblock and authoritative 10-player WebSocket + reward snapshots. |

## Public URL

If deployed: **https://dyrak-racing-multiplayer.onrender.com**.

1. Open the URL on mobile or desktop.
2. Enter nickname; choose a map, capacity (2–10), Circuit / Pursuit / Free Roam, garage and graphics quality; tap **СЪЗДАЙ СЕСИЯ**.
3. Share the code/QR link. Friends open the same link, or enter the 6-digit code.
4. When at least two players join, the host taps **СТАРТИРАЙ СЪСТЕЗАНИЕТО**.
5. All players start together in the same game world, on the same map, seeing all other players and AI vehicles.

The default interface proposes capacity 10; hosts can select any limit between 2 and 10. **10 is a hard server-side ceiling, not 10 AI racers or 10 separate local games.**

## Local development

Node.js 22+ (Capacitor 8 tooling; the Node backend itself remains Node-compatible):

```bash
npm install
npm run check
npm test
npm start
```

Open http://localhost:3000. For phones sharing Wi-Fi, use the host computer's LAN IP instead of localhost and permit inbound TCP 3000. Internet play requires a long-lived WebSocket server with HTTPS; GitHub Pages alone cannot host the backend.

Public server variables: `PORT` (assigned by hosting platform), optional `PUBLIC_ORIGIN` (exact HTTPS origin used in QR links). The supplied `render.yaml` and README use Render as an example.

## Data-flow and boundaries

- `src/maps.js`: track geometry, checkpoints, city-aware road collision, spawns and tuning.
- `src/city.js`: deterministic 7×7 city graph, 49 junctions, 84 bidirectional links and AI navigation.
- `src/race.js`: rules, garage, finish validation, NPC traffic/police heat and simplified contact response.
- `src/vehicle_engine.js`: original Dyrak Drive handling, throttle, brake, drag, grip, drift, bounded nitro/focus and road guardrails.
- `src/suspension.js`: independent four-corner analytical vertical ground probes, chassis heave/roll/pitch, spring/damper forces, dynamic loads and differential traction.
- `src/collisions.js`: simplified 2D momentum collision impulses.
- `src/race_modes.js`: authoritative lap/distance/timing and race ranking rules for six modes.
- `src/pursuit.js`: chase/search/escaped/busted police states, heat and finite roadblock dispatch.
- `src/garage.js`: original three-car catalogue, bounded tuning loadouts, part prices and race reward rules.
- `server.js`: room creation/join, 10-seat capacity, host controls, 60 Hz fixed-step simulation, 15 Hz snapshots and QR endpoint.
- `public/index.html`: lobby, map selection, capacity, garage, 10-seat roster and race HUD.
- `public/game.js`: Three.js world, cameras, WSS snapshots, radar/HUD, driving input and opt-in Web Audio.
- `public/graphics.js`: original 3D coupe, animated independent wheel suspension, police roadblock obstacles, asphalt and minimap.
- `public/career.js`: **device-only localStorage progress** (credits, XP, wins, unlocked cars and parts); no authenticated cloud profile.
- `public/city_world.js`: original city streets, intersection visuals, four districts, instanced towers and mobile graphic presets.
- `tests/`: unit and 11-WebSocket integration scenarios.

## Security, performance and acknowledged limitations

This is an **alpha**, not an independently certified iOS/Android production release.

- No shared persistence or handoff of an active race between servers. **Run one service instance** until room-routing/distributed simulation exists.
- Six-digit codes are convenience pairing, **not an identity or security boundary**. Joining the lobby requires knowing the code; rate limits are rudimentary. Never use codes as a substitute for proper accounts, moderation and authenticated invites.
- Active races do not support new entrants after the start. Returning drivers can recover their existing seat with the session token, even if the old connection has not yet been detected as lost. Closed connections reserve the seat for 45 seconds; server restarts cannot restore it.
- Police have prototype chase/search/escape/bust and simplified barrier dispatch, but **not** realistic multi-unit tactics, search grids, police radio, career missions or authoritative city-wide strategic AI. Traffic is scripted; car collisions use 2D circular contact impulses, not full mesh collision or a 3D rigid-body solver.
- Garage now has three original vehicles and upgrades, but **purchases/progress live in localStorage only**. The server bounds vehicle IDs and upgrade levels, NOT ownership or credits. This is a casual demo economy, not anti-cheat-safe ranked progression or durable multi-device accounts.
- Worlds are original procedural circuits and a prototype connected urban grid; these are **not** recreations of any copyrighted commercial map.
- Opt-in engine sound is a minimal browser oscillator, not a recorded sound engine. No advanced vehicle damage mesh, full AI career mode, backend analytics, lag compensation, anti-cheat, accessibility/device matrix or guaranteed 60fps across all mobile phones.
- Public Render free-tier hosting can sleep or pause when idle, introducing cold-start delays. Ten-player mobile performance needs device/network load tests; automated tests alone do not certify it.

## Follow-up development priorities

1. Expand Phase 3 into actual road-mesh raycasts, tire contact patches, independent inertia/differential torque curves and measured wheel/body collision geometry.
2. Extend city phase 2 with chunk streaming, junction traffic priorities, signs, structural collisions and richer environments.
2. Vehicle physics phase 3: four-wheel suspension/tire models, realistic obstacles, telemetry tuning and deterministic replays.
2. Multiple race modes: sprint / lap variants / team pursuit / optional AI opponents.
3. Pursuit system: heat levels, roadblocks, escaping and multiplayer police events.
4. Garage progression: upgrade parts, original vehicle bodies, saved configurations.
5. Full original explorable city, intersection-aware traffic and custom race editor.
6. Non-guessable lobby invitations, persistent matchmaking, anti-cheat and real-device network testing.
7. Device QA on iOS Safari/Android Chrome and production operation with HTTPS/observability.

See [пълния поетапен инженерeн план](docs/ENGINE_ROADMAP_BG.md) for release gates. All assets must remain original or properly licensed. Repository code is Apache-2.0; third-party dependencies retain their own licenses.

## Phase 4–6 additional features (v0.6 alpha)

**Six multiplayer modes** can be chosen from the lobby: Circuit (2 laps), Sprint (1 lap), Time Attack (1 lap, 180-second shared limit), Drag (cumulative 500 meters travelled rather than a dedicated straight drag strip), Pursuit (escape from police or complete the track), Free Roam (no timed finish). Finish time, winner and results come from authoritative server simulation.

**Police** use per-driver heat, chasing, searching, escaping and busted states. At higher heat the server deploys one temporary static roadblock, broadcast to all racers. The implementation is a lightweight arcade state machine, not a full police game.

**Career demo**: three original names/vehicle stat groups (Street Fox, Iron V8, Aero R), 0–3 upgrades to engine, tires and brakes, local credits/XP/win counts, plus server-issued race-finish rewards. The browser records purchased items in localStorage, but credits/ownership are not protected from tampering. Do not use this economy for real-money, fair ranked competition or cross-device persistent accounts.

**Remaining**: account system, durable database saves, secure server-authoritative ownership, time-trial leaderboards, licensed audio, comprehensive 3D police AI, roadblocks with full collision shapes, dedicated drag track, online anticheat, 10-phone thermal and network QA.

## Stage 7–9: reconnect, native-ready packaging and professional settings (v0.7)

**Multiplayer reconnect**: disconnects retain the driver and car slot for 45 seconds, with an isolated random 256-bit recovery token kept in browser sessionStorage, rotated on each successful recovery. A WebSocket ping/pong exchange measures RTT and jitter; client input frames carry strictly increasing sequence IDs. Visual steering prediction is a bounded **120ms extrapolation**, not physics rollback or correction. Accounts, durable rooms, distributed hosting and robust ranked anti-cheat are **not** implemented.

**Mobile**: touch and gyroscope remain available, with newly supported Gamepad API sticks/triggers, live FPS/ping/jitter metrics and adaptive pixel ratio at low FPS. The PWA worker caches only same-origin game-shell resources, never room data or tokens. Multiplayer needs a live WSS backend even if the shell loads offline.

**Native wrapper scaffold**: Capacitor 8 project config + `npm run mobile:bundle` which locally packages HTML/JS/Three.js and sets an HTTPS/WSS backend URL. Native Android/iOS projects require `npm run mobile:add:android` or `npm run mobile:add:ios` with the platform SDKs installed; no signed native binaries were created. A remote `server.url` is deliberately **not used** for the packaged app. See [BG native build instructions and 10-device QA gates](docs/MOBILE_RELEASE_QA_BG.md).

**Audio/localisation**: optional, original procedural engine/skid/siren audio with a volume slider and BG/EN primary UI labels. This is not a professional mastered soundtrack or complete bilingual catalogue.

Release gates remain: production server authentication and anti-cheat, durable cloud career, iOS/Android real-device QA, profiling 10 racers for 30 minutes, signing, rights/privacy review and App Store/Google Play approval.

## v0.8: Estella-inspired selective atmosphere integration

After reviewing [Estella](https://github.com/esengine/estella) (Apache-2.0) we selectively adopted **its documented gameplay ideas**, not its native C++/WASM renderer, editor, SDK or assets. The existing Three.js/Node architecture stays intact.

- **Interactive in lobby**: four weather types (clear/rain/fog/snow), dawn/day/dusk/night and an optional accelerated 30-minute day cycle.
- **Host-only controls** in the waiting room; after racing begins the values are locked.
- **Server authority**: synchronized sky hour, shared conditions for all 10 drivers, wet/snow tire grip and braking changes. Fog reduces visibility; it does not change physics.
- **Mobile visuals**: changing procedural sky/light/fog and a single-draw-call particle precipitation system with quality-dependent budgets.
- **Native & PWA**: first-party atmosphere JS included in the shell and bundle.
- All new code is original. The Estella editor, physics dependencies, proprietary components, trademarks and third-party assets are **not included**.

Source pin, licence check, selected modules, skipped dependencies and acceptance criteria: [docs/ESTELLA_ADAPTATION_BG.md](docs/ESTELLA_ADAPTATION_BG.md). This is **not** a migration to the Estella game engine or a claim that the new client executes its proprietary visual editor.

## v0.9 preview: opt-in 3D car skins from Polyfork

This optional visual-only integration adds three curated free low-poly GLB skins (Retro Hatchback, Muscle and Sedan) from [Polyfork Catalog](https://github.com/lucas-martinic/polyfork-catalog) and its [Retro Cars Kit](https://polyfork.dev/kit/racing-cars-kit-660d53). The standard original Dyrak coupe remains the **default**. Selecting a model opts into fetching that one GLB directly from Polyfork CDN. The local player's visuals change; server physics, upgrades, collision bounds, race outcomes and other clients do not.

The loader uses the already installed Three.js 0.180.0; GLB files are never committed. An explicit allowlist, 3 MiB GLB limit, external-URI rejection, 25k triangle cap, timeout and procedural fallback are implemented. The main gameplay is fully operational without external CDN access. Please review [the source, licensing and release limitations in Bulgarian](docs/POLYFORK_INTEGRATION_BG.md).

**Repository split (December 2026):** this feature is intentionally isolated on `feature/dyrak-racing-polyfork-preview` from the last Dyrak Racing v0.8 commit. The repository's current `main` was changed to a different GTA Collection project; do not merge this whole historical Dyrak branch onto the new `main` without resolving the project split. No production service or DNS settings are changed as part of this source-only preview.

## Optional AI coding-agent regression checks (Tracely)

The game itself **does not run an LLM agent**. [Tracely-ai](https://github.com/jwuthri-cloud/Tracely-ai) (MIT) is a developer-facing trace/replay/regression tool, **not gameplay AI or a replacement for multiplayer tests**. An optional [Tracely CI workflow](.github/workflows/tracely-agent-gate.yml) can gate the behavior of an independently deployed *AI coding/QA agent* when the repository owner explicitly enables it, registers an agent with live scenarios, and supplies a secure Tracely API URL and ingest key in GitHub Settings. The job skips by default, while the existing Node.js/game/WebSocket CI continues to run. No gameplay or player trace is collected or sent to Tracely.

For configuration, security boundaries, agent instrumentation, CI setup and current limitations, see [Tracely AI QA integration (BG)](docs/TRACELY_AI_QA_BG.md). Do not mark the Tracely check as required until a real agent, enabled scenarios and a failure-producing negative control have been verified.

## v0.10 experimental driving dynamics + genuine Plovdiv OSM street sector

**Physics**: `src/tire_dynamics.js` adds a deterministic nonlinear *dynamic bicycle* model: front/rear slip angles, saturating tire cornering forces, load-sensitive friction circle approximation, chassis yaw inertia and more responsive handbrake drift. Original four-wheel vertical suspension and authoritative 60Hz multiplayer remain. Still not a measured real-world vehicle model, tire temperature/suspension geometry, mesh raycast or 6DoF rigid body.

**Real streets**: the optional **ПЛОВДИВ · РЕАЛНИ УЛИЦИ** choice loads motor-vehicle street segments for a fixed small central Plovdiv area, using a bounded OpenStreetMap Overpass request. Roads, junctions and a four-checkpoint connected sprint route come from OSM geometry, projected to meters and validated on the server. Original procedural buildings are *not* real city building footprints. Only Sprint, Time Attack and Free Roam modes are enabled on this first sector.

The Plovdiv option is **unavailable until actual OSM data loads**. On a network/provider failure the UI disables it rather than inventing a street grid. The map exposes the derived road geometry through `GET /api/plovdiv`; data and derivative roads are made available under ODbL 1.0, with in-game **© OpenStreetMap contributors** credit. The current bounded pilot is not all of Plovdiv, satellite imagery, 3D terrain or live traffic.

Development notes, licence and future milestones: [docs/PLOVDIV_OSM_PHYSICS_BG.md](docs/PLOVDIV_OSM_PHYSICS_BG.md).

## v0.11: Sofia real streets, next to Plovdiv

The new **СОФИЯ · РЕАЛНИ УЛИЦИ** option displays real connected street geometry from a reviewed OpenStreetMap snapshot for a **bounded central Sofia sector** (42.6896–42.6984°N / 23.3148–23.3292°E). Its independent `/api/sofia` route, authoritative road collision, 3D instanced road mesh and route radar **do not replace** the existing Plovdiv OSM snapshot. The route has four ordered checkpoints, for Sprint, Time Attack and Free Roam multiplayer (up to 10 players). No invented traffic in OSM modes. Buildings and trees are original procedural decoration, not survey-accurate models or road rules.

The selected OSM geographic data (© OpenStreetMap contributors, ODbL 1.0) is distributed in `data/sofia-osm.json` and the public API when ready. The map is **not selectable** without verified original street data. Read [full Bulgarian documentation](docs/SOFIA_OSM_BG.md).

## v0.12: Three additional real Sofia racing sectors + 3D OSM buildings

Sofia Center, Lozenets, Mladost and Lyulin are independently sourced OpenStreetMap sector maps, **not an artificially stretched or seamlessly connected full Sofia**. Each has a bounded, reviewed ODbL database, connected real-road Sprint/Time Attack checkpoints, original 3D renderer, ten-player authority, and disabled UI state when data are missing. Where OSM includes building polygons the 3D renderer uses the **true outlines**, with height tags or clearly estimated elevation; bridge rails and actual traffic-light coordinates are shown as **visual-only cues**. The server still simulates a flat ground road and does not apply real traffic laws.

Official source/import instructions, district bounds, licence, accuracy limits and device acceptance: [docs/SOFIA_3D_DISTRICTS_BG.md](docs/SOFIA_3D_DISTRICTS_BG.md).

`npm run test:mobile-emulation` is an **optional** Chromium Android/WebKit iPhone mobile-browser emulation suite (Playwright), not physical device QA or thermal/battery certification. It saves browser screenshots and frame timing diagnostics; use `npx playwright install chromium webkit` before local execution.

## v0.13 OSM city simulation: physical polygons, AI street traffic, bridge deck & synchronized arcade signals

New server-authoritative urban driving on verified Plovdiv and four Sofia OSM sectors. The OSM street layer retains original ODbL attribution; static polygon collisions are calculated against true OSM building outlines (bounded spatial index, impact/damage); six original AI traffic cars navigate the real connected road graph and respond to **fictional virtual signal phases**, never to live municipal feeds. The server sends signal penalty and car `roadY` telemetry; the WebGL renderer shows bridge-tagged roads as sampled visual elevation ramps (**estimated, not surveyed DEM height**) and culls genuine 3D OSM buildings by nearby 180m geographic chunks instead of invisible static build-list truncation.

**Honest release gate:** the currently reviewed Sofia sector maps are geographically disconnected and cannot yet support genuine seamless cross-district free roam. `GET /api/world/sectors` reports physically verified connectivity and does not invent interdistrict roads. Vertical suspension remains a flat-contact approximation, not 6DoF raycast; signal timings are gameplay mechanics, not real-world phases.

Read [the Bulgarian engineering roadmap and acceptance gates](docs/OSM_CITY_SIM_V013_BG.md).
