# Dyrak Games

This repository combines Dyrak Racing and the existing GTA Collection prototype. Both project histories are preserved. They share a repository, not a game engine, multiplayer protocol, or production hosting environment.

| Component | Source and entry point | Status |
| --- | --- | --- |
| [Dyrak Racing Multiplayer](RACING.md) | [Browser client](public/index.html), [Node/WebSocket server](server.js), and [mobile packaging](docs/MOBILE_RELEASE_QA_BG.md). | The maintained root application: original races, private six-digit/QR invites, and up to 10 players per room. |
| [Legacy GTA Collection](src/browser-games/gta-collection/README.md) | [Existing browser selector](src/browser-games/gta-collection/game-selector.html) and prototype code under `src/browser-games/gta-collection/`, plus the [legacy server](src/server/game-server.js). | Preserved independently. Not served by the Racing server or bundled into the native Racing app. Historical feature and completion claims are not release evidence. |

## Run Dyrak Racing locally

Use Node.js 22 or newer:

```sh
npm install --no-audit --no-fund
npm run check
npm test
npm start
```

Open [http://localhost:3000](http://localhost:3000). Create a private room and share its six-digit code or QR invite. Phones on the same Wi-Fi must open the computer's LAN address, not `localhost`. For phones on separate networks, use a long-lived HTTPS/WSS backend. `npm run mobile:bundle` creates the Capacitor web payload, not a signed native release.

GitHub Actions runs syntax checks and the Racing suite (including WebSocket room, QR, and reconnect tests). It does not publish an application. The [Render configuration example](deploy/render.example.yaml) is reference material only. Connected hosting services must be reviewed separately before treating a Git change as safe for production.

The existing [Apache-2.0 license](LICENSE) is from the Racing component. It does not assert rights over any third-party game names, content, or assets mentioned in the legacy prototype.
