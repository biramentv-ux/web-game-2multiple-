# Dyrak Racing Ultra · Unreal Engine 5.9 Preview 2

**Статус от 08.12.2026: инсталиран, успешно компилиран, стартиран
в реалния Unreal Editor и визуализиращ един QA-проверен Sofia OSM tile.**
Не е пълна състезателна игра и не е годен за production release.

- Engine: `C:\Users\User\Epic Games\UE_5.9`, changelist 60738873.
- Проект: `DyrakRacingUE/DyrakRacingUE.uproject` (native Windows/C++,
  Experimental/Preview 2).
- Графика: DirectX 12 / Shader Model 6, Lumen GI + reflections,
  Virtual Shadow Maps, Nanite (само настройка, не автоматично за
  ProceduralMesh).
- Рендер: `DyrakVerifiedTileActor` изобразява един реален server-sourced
  OSM tile от София, без колизии, с локален origin offset само за
  графична точност и без промени в координатите на играта.
  Временната двойна геометрия е заменена с един лицев триъгълник;
  реален PIE тест потвърждава 512 теренни и 644 пътни триъгълника.
  Два native Unreal PBR материала разделят терена и асфалта.
- Среда: `DyrakPreviewGameMode` добавя SkyAtmosphere, динамично
  слънце, SkyLight, камера и неподвижен куб вместо автомобил.
- Записан истински PIE кадър: `../docs/evidence/unreal-59-preview2-osm-qa.png`.
- CarConcept LOD importer: `tools/import_carconcept_unreal.py` е изпълнен
  успешно с оригиналния pin-нат SHA-256 и лиценз CC BY 4.0. Създадени са
  97 Unreal Static Mesh, 29 материала и 14 текстури; **цялостно сглобен
  автомобилен актьор и физика още не са реализирани**.
- Unreal MCP е проверен локално на `127.0.0.1:8000/mcp`; не е
  доказана автоматизирана Unsloth/OpenGame интеграция.
- Оригиналната публична игра още е Three.js, Web PlayCanvas е експеримент.
  Цялата физика, OSM/GPS, lane graph, WASD/Space/mobile, WebSocket
  авторитет, мултиплейър и anti-cheat остават непокътнати.

## Native build

```powershell
$engine = 'C:\Users\User\Epic Games\UE_5.9'
$project = (Resolve-Path .\unreal\DyrakRacingUE\DyrakRacingUE.uproject).Path
& "$engine\Engine\Build\BatchFiles\Build.bat" DyrakRacingUEEditor Win64 Development "-Project=$project" -WaitMutex -NoHotReloadFromIDE
```

От корена на Git worktree:

```powershell
node unreal/tools/export_verified_osm_preview.cjs
node --test tests/unreal_preview_contract.test.js
node --test tests/unreal_pbr_winding_contract.test.js
npm run check
npm test -- --test-concurrency=2
npm audit --audit-level=moderate
npm run pages:build
```

Изисква се коректна `EngineAssociation = 5.9`, инсталиран C++ toolchain
и Unreal 5.9 Preview 2. Предупреждението за MSVC 14.52 (предпочитан
14.50) не спира компилацията, но трябва да се наблюдава.

**OSM license:** © OpenStreetMap contributors, ODbL 1.0;
`Content/OSM/ATTRIBUTION.txt` и `Content/OSM/sofia_verified_center_tile.json`
съдържат source/graph SHA. Copernicus DSM е приблизителен и непотвърдените
височини на мостове/тунели се пропускат.

**Забрани:** без автоматично вливане в `main`, без подмяна на
производствения браузърен renderer, без DNS/Pages настройки,
без публикуване на MCP към интернет и без излагане на секрети.

Подробни факти, доказателства и следващи gates:
`../docs/UNREAL_59_STATUS_BG.md`.

Актуализация за Stage 2: `../docs/UNREAL_59_STAGE2_PBR_BG.md`

Реален PBR PIE кадър: `../docs/evidence/unreal-stage2-pbr-qa.png`.

## Stage 3 · CarConcept Native Assembly (08.12.2026)

- Пин-натият CarConcept LOD1 GLB се конвертира детерминистично с
  `node unreal/tools/build_carconcept_hierarchy.cjs` в manifest от
  **101 glTF възела, 100 parent връзки и 97 mesh assets**.
- Native актьор `ADyrakCarConceptAssemblyActor` зарежда точно
  оригиналната йерархия; импортните mesh-и са вече world-space baked
  от Unreal Interchange, затова визуалните mesh transforms се
  компенсират с обратната натрупана node transform, без да се губят pivots.
- След реален PIE screenshot test автомобилът е включен **по подразбиране**
  в **офлайн Unreal QA прототипа** вместо куб. При липсващ mesh, лиценз,
  SHA или йерархия се използва безопасният куб.
- Реален PNG: `../docs/evidence/unreal-stage3-carassembly-qa.png`.
  Доказателства и блокери: `../docs/UNREAL_59_STAGE3_CARASSEMBLY_BG.md`.
- Това НЕ е управляем или мрежов автомобил. Всички OSM/GPS, физика,
  WASD/Space, mobile controls, WebSocket, multiplayer и anti-cheat
  остават непроменени.

## Stage 4: CarConcept distant decorative culling (08.12.2026)

Безопасен експериментален визуален LOD: 8 микро детайла на CarConcept
(чистачки, стелки, педали, емблема) могат да бъдат скривани след 50 метра
с native `SetCullDistance`. Всички 97 StaticMesh компонента и
101 glTF възела се запазват, включително врати, колела и волан.
Изключва се с `bEnableDistantCosmeticCull=false` за 100% reference view.

Това е **потенциално намаление на видимите компоненти 97→89 на 60 м**,
не измерен брой draw calls или доказана FPS печалба. На DyrakARMYS
Unsloth и предишният Unreal Editor заемат почти целия RTX3090 VRAM.
Пълният независим benchmark остава блокиран, не спирайте модела.

Възпроизводима проверка:
```powershell
node unreal/tools/profile_carconcept_visibility.cjs
node --test tests/unreal_car_stage4_lod_contract.test.js
```

Checkpoint: `../docs/UNREAL_59_STAGE4_PERFORMANCE_BG.md`.

## Stage 5: Пловдив, 470 OSM клетки за Unreal (08.12.2026)

Провереният независим Plovdiv road graph вече е експортиран в
`DyrakRacingUE/Content/OSM/Plovdiv/Tiles/` като **470 SHA-256 клетки**
(10.2 MB) със `manifest.json`, © OpenStreetMap contributors ODbL 1.0,
Copernicus GLO-30 DSM и оригиналните координати на пътища, сгради,
дървета и градски features.

`ADyrakPlovdivVisualStreamer` е **опционален** QA actor за отделно
тестово Unreal ниво. Създава максимум **9 близки визуални road/terrain
tile actors**, без колизии или physics. Не е добавен по подразбиране в
публичния GameMode и не е валидиран с реален нов PIE кадър, докато
Unsloth и старият UE Editor заемат почти цялата RTX 3090 VRAM.
Сградите са OSM footprints, а не реални фототекстурирани фасади.

```powershell
node unreal/tools/export_verified_plovdiv_city.cjs --check
node --test tests/unreal_plovdiv_city_export.test.js tests/unreal_plovdiv_streamer_contract.test.js
```

**Граница:** наличният импорт е за правоъгълника 42.095–42.185 N и
24.670–24.865 E, не за цялата административна община.
Подробно: `../docs/UNREAL_59_PLOVDIV_STAGE5_BG.md`.
