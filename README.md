# Dyrak Racing Multiplayer 🏎️

**Original mobile-first 3D arcade racing game** for **2–10 human players** who join the same private room by six-digit code or QR. The browser client runs on iPhone, Android and desktop.

Original game inspired by arcade street racing, **not** an EA / NFS Most Wanted clone. No copyrighted NFS tracks, cars, models, soundtrack, source or trademarks are included.

## Features

| Category | Current source implementation |
|---|---|
| Capacity | Host selects **2–10** players per room; join limit enforced server-side; can race with any number from 2 up to that limit |
| Invite | Cryptographically random six-digit code; shareable join URL; server-generated SVG QR |
| Maps | **Neon Harbor** (city waterfront), **Red Canyon** (desert), **Industrial Night** (industrial district), **Alpine Pass** (mountain road) |
| Tracks | Four distinct original curved closed-circuit geometries; 2 laps, 4 ordered gates per lap |
| Game modes | Circuit race with AI traffic; prototype pursuit mode additionally has 2 chasing police cars |
| Garage | 10 paint options and 4 handling presets: balanced, grip, speed, drift |
| Race | Shared countdown, authoritative physics, 30 Hz server step, 15 Hz snapshots, leaderboard position, collision/contact effects, first-place result, host rematch |
| Controls | Touch steering, gas, brake, nitro, drift, camera switch, optional mobile gyroscope; desktop WASD/arrows/Shift/Space |
| Hosting | One Node service for static files, QR endpoints, APIs, WebSocket rooms; Render deployment, automatic Git push deployments |
| QA | Unit tests on all four maps, ten unique spawn slots, tuning, checkpoints, NPCs, plus real 11-socket integration test |

## Public URL

If deployed: **https://dyrak-racing-multiplayer.onrender.com**.

1. Open the URL on mobile or desktop.
2. Enter nickname; choose track, capacity (2–10), circuit/pursuit and garage settings; tap **СЪЗДАЙ СЕСИЯ**.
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

- `src/maps.js`: immutable track definitions, world curve, checkpoints, grid starts, garage limits.
- `src/race.js`: input sanitation, tuning, acceleration, non-rigid car separation and simplified traffic/police NPCs.
- `server.js`: room creation/join, capacity and map enforcement, host-only start/settings/rematch, 30 Hz authoritative simulation, 15 Hz state snapshots, QR endpoint.
- `public/index.html`: lobby, map selection, capacity, garage, 10-seat roster and race HUD.
- `public/game.js`: Three.js map renderer with biome-specific geometry, controls, network snapshots and cameras.
- `tests/`: unit and 11-WebSocket integration scenarios.

## Security, performance and acknowledged limitations

This is an **alpha**, not an independently certified iOS/Android production release.

- No shared persistence or handoff of an active race between servers. **Run one service instance** until room-routing/distributed simulation exists.
- Six-digit codes are convenience pairing, **not an identity or security boundary**. Joining the lobby requires knowing the code; rate limits are rudimentary. Never use codes as a substitute for proper accounts, moderation and authenticated invites.
- Reconnections currently create new identities; active races do not support late joins. Friends who disconnect mid-race need a new room/rematch.
- Police are simplified chase agents, not a full heat/wanted/roadblock/escape system. Traffic is scripted and collisions approximate; not full rigid-body physics.
- Garage is paint/handling presets, not a vehicle catalogue with licensed models, upgrades or persistent progression.
- Worlds are procedural visual circuits, **not** faithful recreations of a copyrighted map.
- No audio engine, advanced vehicle damage mesh, AI career mode, backend analytics, lag compensation, anti-cheat, accessibility/device matrix or guaranteed 60fps across all mobile phones.
- Public Render free-tier hosting can sleep or pause when idle, introducing cold-start delays. Ten-player mobile performance needs device/network load tests; automated tests alone do not certify it.

## Follow-up development priorities

1. Vehicle physics upgrade: tire grip, skidding, collision shapes, damage response, smooth client interpolation.
2. Multiple race modes: sprint / lap variants / team pursuit / optional AI opponents.
3. Pursuit system: heat levels, roadblocks, escaping and multiplayer police events.
4. Garage progression: upgrade parts, original vehicle bodies, saved configurations.
5. Full original explorable city, intersection-aware traffic and custom race editor.
6. Reconnect tokens, non-guessable lobby invitations, persistent matchmaking, anti-cheat and rigorous tests.
7. Device QA on iOS Safari/Android Chrome and production operation with HTTPS/observability.

All assets must remain original or properly licensed. Repository code is Apache-2.0; third-party dependencies retain their own licenses.
