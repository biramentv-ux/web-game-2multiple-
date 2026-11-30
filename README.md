# Dyrak Racing Multiplayer 🏎️

**Original mobile-first 3D arcade street racing prototype** for two friends. Inspired by the *genre* of NFS Most Wanted (2005), not affiliated with EA and not a copy of EA assets, source code, brands, maps, licensed cars or soundtrack.

## What works in source

- 🏁 Two players connect to a **single authoritative Node.js/WebSocket room**.
- 🔢 Host creates a cryptographically random, exactly **6-digit room code**.
- 📱 Friend opens the **QR link** or enters the same code on iPhone, Android or PC.
- 🚗 Each participant drives a differently coloured procedural sports car in the same 3D circuit.
- 🎮 Touch: left/right steering, gas, brake, nitro, drift/handbrake, camera switching; optional device tilt (requires sensor permission).
- ⌨️ Desktop: WASD/arrows, Shift nitro, Space drift.
- ⚡ Server-owned steering/acceleration/nitro, 30 Hz tick and 15 Hz snapshots; results and 4 sequential checkpoints validated by the server.
- 🌐 One HTTP/WebSocket host serves the game, 3D library, QR image and real-time rooms.
- 🧪 Physics tests plus a genuine two-socket integration test.

**Important:** This is an early playable technical foundation, not a 100% replica of the AAA game. It does **not** yet include the original campaign, map, AI police chases, licensed vehicles, assets, complex damage/collision simulation, sound design, 60 Hz lag compensation or device-certified releases. Never represent source-only features as physically verified.

## Run on a computer

Requirements: Node.js 20+ and npm.

```sh
npm install
npm test
npm run check
npm start
```

Open **http://localhost:3000** on the host computer. Click **СЪЗДАЙ СЕСИЯ**, send the link or QR code to a second browser/player. The host starts the race once both drivers are connected.

For two phones on the same Wi-Fi, use the host computer's **LAN IP** instead of `localhost`, for example `http://192.168.1.23:3000`. Connect both devices to the same network; allow inbound TCP 3000 in your firewall. Certain mobile sensors (gyro) and clipboard APIs require HTTPS.

## Deploy publicly with WebSockets

GitHub Pages hosts static files only and **cannot run** this game's WebSocket server. Deploy as **one long-lived Node.js web service** instead.

1. Deploy the repository using **Render → New → Web Service**, or use `render.yaml` as a Blueprint.
2. Build: `npm install --omit=dev --no-audit --no-fund`; start: `npm start`.
3. Set `PUBLIC_ORIGIN` to your **exact HTTPS origin** (e.g. `https://your-service.onrender.com`), *without a trailing slash*. It determines the host used by QR links.
4. Check `https://your-service.onrender.com/api/health` returns `{"ok":true,...}`.
5. Open the same deployed URL on two separate phones; create room on phone A, scan its QR on phone B, start race from A.

**Production constraints:** rooms are in memory and exist on a *single server process*. Do not use multiple replicas until room ownership/sticky routing or a distributed authoritative engine exists. Room codes are short and not a secure authentication scheme. This alpha uses ephemeral room IDs, per-IP throttling and a two-player limit; production needs abuse controls, proper telemetry, reconnect tokens, replay protection, authentication policies and independent penetration testing. Rooms expire after 90 minutes. A reverse proxy must forward WebSocket upgrade requests.

## Source layout

```text
server.js                 WebSocket rooms, state tick, QR route, static assets
src/race.js               Deterministic per-tick car physics, inputs, checkpoint logic
public/index.html         Lobby, QR/6-digit pairing screen and racing HUD
public/styles.css         Mobile and desktop layouts
public/game.js            Three.js world, input controls, camera, network client
tests/race.test.js        Physics and progress tests
tests/integration.test.js Two-browser-protocol socket handshake and QR test
render.yaml               Example long-lived web service
.github/workflows/ci.yml Syntax/unit/integration CI
```

## Roadmap to production-quality Most-Wanted-style gameplay

1. **Vehicle gameplay:** fixed-step collision geometry, tire friction, drifting physics, controller tuning, camera shake and audio.
2. **World:** original district map, traffic AI, roads/intersections, interactive obstacles, crowds-free safe environment.
3. **Pursuit:** police AI, heat levels, roadblocks, dispatch, evasion and damage system.
4. **Racing:** several game modes, garage, progression, tuning, unlocked cars and matchmaking.
5. **Multiplayer:** rollback/interpolation, latency compensation, anti-cheat, reconnect, invite security, load testing.
6. **Mobile:** graphics presets, landscape UX, iOS Safari/Android Chrome hardware QA, native wrapper only if needed.
7. **Operations:** HTTPS domain, authoritative multi-region architecture, metrics, backups where applicable, signed builds.

All game art, sounds, fonts and branding should be original or properly licensed. Apache-2.0 applies to code in this repository; third-party packages have their own licenses.
