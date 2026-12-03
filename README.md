# Dyrak Games

This repository combines Dyrak Racing and the existing GTA Collection prototype. Both project histories are preserved. They share a repository, not a game engine, multiplayer protocol, or production hosting environment.

| Component | Source and entry point | Status |
| --- | --- | --- |
| [Dyrak Racing Multiplayer](RACING.md) | [Browser client](public/index.html), [Node/WebSocket server](server.js), and [mobile packaging](docs/MOBILE_RELEASE_QA_BG.md). | The maintained root application: original races, private six-digit/QR invites, and up to 10 players per room. |
| [GTA Collection](public/gta-collection.html) | Nine original single-player arcade demos at `/gta-collection.html`; the [legacy code](src/browser-games/gta-collection/README.md) is preserved. | Play with touch or keyboard. Not the commercial Rockstar games or DLC; official links are marked separately. |

## Real-city roadmap: Plovdiv (separate verified dataset)

Plovdiv uses an independent OSM/Geofabrik motor-road graph, checksum-sharded
buildings and walking corridors, and Copernicus GLO-30 N42 E024 DSM. The
Plovdiv selection only appears after all of its own verified source files are
present; no Sofia coordinates are reused. The real-city mode remains Free
Roam ALPHA, without surveyed bridge deck measurements or phone acceptance.
See [Plovdiv provenance and validation](docs/PLOVDIV_REAL_MAP_BG.md).

## Sofia OSM / 6DoF development preview

The optional Sofia map uses genuine OSM motor-vehicle road segments, directed restriction-aware routing including via-way relations, per-lane turn metadata where mapped, 512 m WebSocket cell streaming, and measured Copernicus GLO-30 DSM terrain. Production boot reads 47 SHA-256 verified OSM shards rather than parsing a monolithic JSON graph, keeping peak RAM under the Render Free instance limit in measured local tests. The full graph connectivity audit remains part of CI. Run `npm run geo:shards` after any licensed OSM source update and record the generated QA sidecar and shards together. The real-city driving mode now uses a server-authoritative original six-axis chassis with independent wheel-to-triangle contacts. Run `npm run geo:qa` for deterministic topology, traffic, physics and reconnect checks.

**New WIP: full oriented 3D car contacts, genuine OSM lane connectivity relations, checked independent bridge/road lane survey importers and bridge underside collision checks.** See [engineering QA and evidence gates](docs/SOFIA_3D_CONTACTS_SURVEY_LANES_BG.md).

**Public ALPHA deployment is not production certification:** 30 m DSM is not surveyed road elevation, no verified bridge clearances or exact surveyed lane geometry are packaged, and no 10-phone 30-minute field acceptance has been performed. See [the scope and blockers](docs/SOFIA_6DOF_LANE_ENGINE_BG.md) and [geodata licensing](data/README.md).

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

## GitHub Pages static client

The project-site build at `https://biramentv-ux.github.io/web-game-2multiple-/` is generated
by `npm run pages:build` and published by `.github/workflows/pages.yml` after full QA.
GitHub Pages is **static-only**: multiplayer rooms and authoritative 6DoF physics
remain on the existing Render HTTPS/WSS backend. Initial activation requires
Settings → Pages → Source: GitHub Actions. See
[`docs/GITHUB_PAGES_RACING_BG.md`](docs/GITHUB_PAGES_RACING_BG.md) for QR invites,
CORS, the exact asset base, deployment checks, and mobile acceptance limits.
No DNS changes are required.

## Четири етапа за градска графика, AI трафик и физика

Проверен glTF Transform CarConcept LOD (−49,06% триъгълници), ограничен визуален
BVH за София/Пловдив, Yuka OSM трафик с 6 m дистанция, GPU-адаптивен Bloom
и независим Rapier/OBB контакт аудит. Използвайте npm run qa:four-stages.
Подробни критерии и ограничения: docs/FOUR_STAGE_CITY_UPGRADE_BG.md.

## Реални градски детайли на София и Пловдив

Допълнителен source-pinned Geofabrik OSM поток за трамвайни линии в София,
картографирани светофари, кръгови кръстовища, именувани булеварди и пешеходни
улици. Избор на проверен начален район: София (Център, Лозенец, Младост,
Люлин) и Пловдив (Център, Кършияка, Тракия, Коматево). Няма измислени
мостови височини или реални фази на светофари. Команда:
npm run geo:city:features:qa. Пълна документация:
docs/SOFIA_PLOVDIV_OSM_CITY_DETAILS_BG.md.

## Dyrak Vector Garage · Unlimited-SVG (опционална локална AI интеграция)

Добавен е изолиран pipeline за предварително преобразуване на **собствени изображения** в
безопасни SVG емблеми за гаража и HUD с [Baidu Unlimited-SVG](https://github.com/baidu/Unlimited-SVG)
(MIT код, pinned upstream SHA `7dca319d1a34bf09476d76dbb88163508fcc9793`).
Клиентът никога не изпълнява AI модела, не качва снимки и не зарежда remote SVG.

- `npm run svg:import -- --input ./output.svg --id my-emblem --title "My Emblem" --credit "Original owner" --confirm-rights`
- `npm run svg:verify` проверява XML allowlist и SHA-256 на всички векторни файлове.
- `npm run svg:qa` тества отхвърлянето на scripts/foreignObject/external URLs и GUI интеграцията.
- `npm run svg:run-model -- ...` e **изрично opt-in**, само за локален Linux/CUDA инсталационен процес. По подразбиране не изтегля моделни тежести.
- Първата `racing-crest.svg` е оригинална примерна емблема, **не е AI-генерирана**.
- Подробности, командите, лицензите и ограниченията: [Unlimited-SVG Vector Garage](docs/UNLIMITED_SVG_VECTOR_GARAGE_BG.md).

## Google Maps 3D · изолиран визуален преглед

В началния екран има отделен Google Maps JavaScript 3D преглед за София и
Пловдив. За нови EEA проекти Map Tiles API Photorealistic 3D Tiles е
недостъпен (HTTP 403); използва се официалната алтернатива 3D Maps в
Maps JavaScript API, без смесване с OSM автомобилната физика.

Функцията е изключена по подразбиране и се стартира само с изричен клик
след преглед на Google Cloud ключа, квотите и таксуването. В GitHub няма
Google API ключ или Google модели. Сървърният флаг се активира единствено
след собственически преглед на HTTP referrer и API ограниченията.
Подробни стъпки, източници и юридически граници:
docs/GOOGLE_3D_EEA_PREVIEW_BG.md. QA: npm run qa:immersive3d.
