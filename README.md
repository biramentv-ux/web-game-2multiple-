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
| Game modes | Circuit race, prototype pursuit and **free-roam/explore** without checkpoint finish. Metro Core traffic navigates intersections on the street graph. |
| Garage | 10 paint options and 4 handling presets (balanced/grip/speed/drift), now with independent suspension stiffness, tire compound and open/limited-slip/locked differential behavior |
| Race | 60 Hz server simulation, 15 Hz snapshots, simplified independent four-corner spring/damper ground contact, weight transfer, impulse-based player-car collision and host rematch |
| Controls | Touch steering, gas, brake, nitro, drift, focus steering assist, camera, optional gyroscope; desktop WASD/arrows/Shift/Space/E |
| Hosting | One Node service for static files, QR endpoints, APIs, WebSocket rooms; Render deployment, automatic Git push deployments |
| QA | Unit tests for five maps, connected city graph, traffic junction turns, car physics and real 11-socket WebSocket integration. |

## Public URL

If deployed: **https://dyrak-racing-multiplayer.onrender.com**.

1. Open the URL on mobile or desktop.
2. Enter nickname; choose a map, capacity (2–10), Circuit / Pursuit / Free Roam, garage and graphics quality; tap **СЪЗДАЙ СЕСИЯ**.
3. Share the code/QR link. Friends open the same link, or enter the 6-digit code.
4. When at least two players join, the host taps **СТАРТИРАЙ СЪСТЕЗАНИЕТО**.
5. All players start together in the same game world, on the same map, seeing all other players and AI vehicles.

The default interface proposes capacity 10; hosts can select any limit between 2 and 10. **10 is a hard server-side ceiling, not 10 AI racers or 10 separate local games.**

## Local development

Node.js 20+:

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
- `src/collisions.js`: simplified momentum-based player-player contact impulses and damage, not production-grade 3D rigid bodies.
- `server.js`: room creation/join, 10-seat capacity, host controls, 60 Hz fixed-step simulation, 15 Hz snapshots and QR endpoint.
- `public/index.html`: lobby, map selection, capacity, garage, 10-seat roster and race HUD.
- `public/game.js`: Three.js world, cameras, WSS snapshots, radar/HUD, driving input and opt-in Web Audio.
- `public/graphics.js`: original 3D coupe with individually animated wheel compression/body pitch and roll, asphalt and city/circuit minimap.
- `public/city_world.js`: original city streets, intersection visuals, four districts, instanced towers and mobile graphic presets.
- `tests/`: unit and 11-WebSocket integration scenarios.

## Security, performance and acknowledged limitations

This is an **alpha**, not an independently certified iOS/Android production release.

- No shared persistence or handoff of an active race between servers. **Run one service instance** until room-routing/distributed simulation exists.
- Six-digit codes are convenience pairing, **not an identity or security boundary**. Joining the lobby requires knowing the code; rate limits are rudimentary. Never use codes as a substitute for proper accounts, moderation and authenticated invites.
- Reconnections currently create new identities; active races do not support late joins. Friends who disconnect mid-race need a new room/rematch.
- Police have prototype per-driver heat and bust counters, but **not** a complete tactical heat/roadblock/escape system. Traffic is scripted; car collisions use 2D circular contact impulses, not full mesh collision or a 3D rigid-body solver.
- Garage is paint/handling presets, not a vehicle catalogue with licensed models, upgrades or persistent progression.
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
6. Reconnect tokens, non-guessable lobby invitations, persistent matchmaking, anti-cheat and rigorous tests.
7. Device QA on iOS Safari/Android Chrome and production operation with HTTPS/observability.

See [пълния поетапен инженерeн план](docs/ENGINE_ROADMAP_BG.md) for release gates. All assets must remain original or properly licensed. Repository code is Apache-2.0; third-party dependencies retain their own licenses.
