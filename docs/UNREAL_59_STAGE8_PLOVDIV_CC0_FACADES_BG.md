# Unreal Stage 8 — Plovdiv photo-PBR textures and close-facade geometry

**Scope:** worktree feat/unreal-stage8-plovdiv-detail-cc0, stacked Draft on Stage 7 PR #81. This is a **visual-only Unreal QA** upgrade; native web-game server, authoritative road/OSM coordinates, terrain sampling, race physics, collision and multiplayer are unchanged.

## Material provenance / no proprietary texture scraping

Three independent Poly Haven CC0-1.0 texture sets, each with **1K diffuse, roughness and DirectX normal maps**; downloaded only through Poly Haven's verified asset-file API, original image hashes and license retained in unreal/SourceAssets/CC0/manifest.json.

| Usage | Texture ID | Source |
|---|---|---|
| Light architectural plaster | beige_wall_001 | https://polyhaven.com/a/beige_wall_001 |
| Brickwork for OSM industrial/warehouse categories | brick_wall_001 | https://polyhaven.com/a/brick_wall_001 |
| Weathered roof tiles on preview rooftops | roof_tiles | https://polyhaven.com/a/roof_tiles |

**Source license:** https://polyhaven.com/license (CC0-1.0). Material appearance is **typological and stylized**, not building-specific photo reconstruction. These photos are not proof that any individual building has the actual stone, brick, tile or color depicted.

A dedicated UE 5.9 Python commandlet imports the nine maps, uses non-sRGB roughness and DirectX normal maps, compiles three real native photo-PBR materials and adds two original window-glass and trim materials. No network request is performed when the game runs; textures are bundled.

## Architecture / geometry

Original Plovdiv OSM footprints, height-source fields, city attribution, verified 470 tile data and Copernicus GLO-30 DSM baseline remain unchanged. The geometry stage adds **visual-only per-building windows and surrounds** on longer facades in the **center tile 0:-1 only**, with a fixed maximum of 2,800 procedural windows and bounded material meshes. For other tiles, photo-plaster and tagged industrial-brick facade surfaces render without close-detail windows.

Photogrammetric accuracy, authentic individual window/balcony locations, DTM, measured building elevations and historically faithful individual buildings are **not claimed**. This is a step from flat massing toward better textured architectural visualization, not a finished Plovdiv digital twin.

## QA gates
- Verify all 9 original source maps SHA-256 against manifest, CC0 metadata and exact source URL.
- Native C++ Unreal 5.9 editor build success, five photo/trim native Unreal material assets and nine compiled texture assets.
- Real Unreal PIE center map, photo-material logs and window count from actual native editor.
- Real screenshots, performance P50/P95/P99, compare to Stage 7 baseline (mean 8.3994ms, P95 8.6054ms, P99 10.2624ms) only with clear hardware/scenario caveats.
- Exact-head GitHub Actions + code/licensing/visual review; **Draft PR, no direct merge into production main** until Stage 7 dependencies and gates pass.

## Потвърдени резултати от реалния Stage 8 Unreal PIE

**Хардуер:** RTX 3090 24 GB, Windows 11, Unreal Engine 5.9 Preview 2. Създаден е отделен Stage 8 Editor PID 11592 с локален MCP порт 8003. Предишните Editor PID 10040, 21196 и 22944 остават работещи.

- Пълна локална C++ компилация на DyrakRacingUEEditor: **SUCCESS**.
- Импорт на **9 официални Poly Haven CC0 JPEG PBR карти**: текстурите са налични като native Unreal Texture2D assets, без външен runtime download.
- Unreal Python commandlet с -AllowCommandletRendering компилира **3 фото-PBR материала и 2 собствени материала за прозорци**: **SUCCESS, нула грешки/предупреждения**.
- Реален Play-In-Editor тест в /Game/QA/PlovdivCenter_VisualOnly: **9 OSM клетки**, 2951 сгради, 102 дървета, 14 лампи. В клетка 0:-1 Unreal създаде **точно 2800 процедурни фасадни прозореца**, с детайлни рамки; няма предупреждения за липсващи материали.
- Това са **стилизирани предположения за прозорци**, а не действителни архитектурни измервания. Никой модел не трябва да се рекламира като точна фотографска реконструкция на конкретна пловдивска сграда.

### Кадри от реалния Unreal Editor (не AI изображения)

- Общ вид 1280×720: [CC0 PBR улици и фасади](evidence/unreal-stage8-plovdiv-cc0-streetview.png), SHA-256 `4104cb80e7fd16b36726b51caedfbe9dbeac86503bd0a49e9c43c91c82322a25`.
- Близък изглед 1280×720: [процедурни прозорци и покриви](evidence/unreal-stage8-plovdiv-facade-closeup.png), SHA-256 `71cffab67819c39b05e49711713b32f60600c0112f60b220b745b8daabb29456`.

### Измерена производителност на RTX 3090

Native Unreal CSV capture: **21.447635 секунди / 2554 кадъра**. След изключване на първите 120 кадъра са анализирани 2434 кадъра, при една фиксирана QA камера и четири едновременно отворени Unreal Editor инстанции. [Изходният CSV архив](evidence/unreal-stage8-plovdiv-profile-2554frames.csv.gz), SHA-256 `d124012aa433298516b54717e1136da2bb5f6810eaa2202878db6f570fc532d9`.

| Метрика | Средно | P50 | P95 | P99 |
| --- | ---: | ---: | ---: | ---: |
| FrameTime (ms) | 8.3931 | 8.3338 | 8.4888 | 10.5329 |
| GameThreadTime (ms) | 5.7881 | 5.4616 | 7.7668 | 9.8673 |
| RenderThreadTime (ms) | 6.3328 | 5.9150 | 8.5947 | 11.1590 |
| GPUTime (ms) | 4.7368 | 4.4491 | 6.3053 | 9.8743 |

Средно **приблизително 119 FPS в този статичен PIE кадър**. Stage 7 имаше средно 8.3994 ms, P95 8.6054 ms, P99 10.2624 ms и GPU P95 5.6348 ms, но това **не е контролиран A/B тест**: Stage 8 е с още една едновременно работеща инстанция и различен момент на заснемане. Не е доказан FPS на онлайн състезание, Low/Medium/High/Ultra, мобилен клиент или стабилност за 30 минути.

### Оставащи граници

Не са построени реално заснети исторически фасади, прозорци или балкони. Няма verified DTM, геодезически височини, лицензиран детайлен модел на всяка отделна сграда, HLOD/World Partition, gameplay parity, сетове за различните графични настройки или физически 10-телефонен soak. Визуализацията е по-детайлна и с легални фото-PBR материали, но **не е фотореалистичен дигитален близнак**. В GitHub този етап трябва да остане Draft, докато зависи от Stage 7 #81 и останалите подчинени етапи.
