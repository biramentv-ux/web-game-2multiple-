# Dyrak Racing — Unreal 5.9 Preview 2, Stage 5: реални OSM клетки за Пловдив

Дата на проверка: **08.12.2026**. Начален Stage 4 SHA:
`f7273d0dad1147e6307f88ac590228cfbcfbc893`.
Отделен клон: `feat/unreal-stage5-plovdiv-osm-export` върху Stage 4,
който зависи от Draft PR #74/#73/#72.

## Какво е доказано

- **Действителни геоданни:** `node scripts/qa_plovdiv_data.cjs --required`
  = PASS. Пълният проверен road graph за наличния градски BBOX има
  **61 210 пътни ребра, 31 533 възела, 470 × 512 m road cells**.
  Streetscape включва **22 535 контура на сгради, 1 481 дървета,
  129 лампи, 15 658 пешеходни сегмента**. Данните са получени от
  **Geofabrik Bulgaria OpenStreetMap PBF snapshot 01.12.2026**,
  source SHA-256 `ae189e1667890e2810134f163488ac820ef61067863303243ee72ce5d327b059`;
  QA graph SHA-256 `daa5ca75621997e344ebfe434193008591bc07bf5061b46070a5da5489a9ca14`.
  OSM лиценз **ODbL 1.0, © OpenStreetMap contributors**.
- **Граници:** `42.095–42.185 N, 24.670–24.865 E`. Това е
  предварително определен правоъгълник на Пловдив, който включва
  Център, Кършияка, Тракия и Коматево, **НЕ проверена цяла
  административна територия на Пловдив**. Разширяването на географски
  обхват изисква отделен OSM източник, QA и разрешение за промяна на
  физическия graph. Тази задача **не променя съществуващия graph**.
- **Експортиране:** `node unreal/tools/export_verified_plovdiv_city.cjs`
  създава визуален `Content/OSM/Plovdiv/manifest.json` и **точно 470**
  `Tiles/tile_*.json` файла, общо **10 233 268 байта tile payload**
  плюс **103 738 байта manifest**. Има валидни SHA-256 за **всеки**
  файл, непроменени OSM road coordinates/widths/layers, OSM building
  footprints, tagged city features, separate GLO-30 DSM heights.
- **Изходни районни клетки:**
  Център `0:-1`, Тракия `7:-3`, Кършияка `-1:3`,
  Коматево `-8:-8`. Те се извеждат от оригиналните QA anchors,
  а не от измислени GPS координати.
- **Runtime C++ подготовка:** `ADyrakVerifiedTileActor` вече
  приема конфигуриран SHA-pinned Plovdiv tile във deferred spawn;
  първоначалната карта София остава default.
  `ADyrakPlovdivVisualStreamer` чете manifest-а fail-closed,
  допуска максимум **3×3=9 клетки** около камерата, опреснява
  избора през 0,75 s и освобождава отдалечените визуални actors.
  Няма колизии, navigation, physics, WS или anti-cheat.
- **Реална компилация:** `DyrakRacingUEEditor Win64 Development`
  на инсталиран Unreal **5.9 Preview 2** = **Succeeded**, 12 actions.
- **Тестове:** `node unreal/tools/export_verified_plovdiv_city.cjs --check`
  = PASS; 8/8 специализирани проверки за всички 470 SHA-256,
  geo provenance, лиценз, BBOX, четири района, безопасен streaming и
  непроменена София = PASS. Пълните Web regression/CI/security
  резултати се попълват отделно след изпълнение.

## Какво НЕ е готово

- **Не е извършен реален PIE рендер на пълния Пловдив.**
  Класът `ADyrakPlovdivVisualStreamer` е **опционален QA actor**,
  който може да се постави в отделно Unreal ниво. Не е активиран
  автоматично в Live game/GameMode или GitHub Pages.
- Импортираните контури на сгради **не са рендерирани** в Stage 5;
  текущият `ADyrakVerifiedTileActor` рендерира само терен и пътища.
  Планиран е отделен визуален PBR/LOD building/trees/streetlights слой
  с оригинални footprints и безопасен texture licensing.
- **Няма истински фототекстури за всяка фасада.** Предишният
  красив панорамен образ на Пловдив е **концептуален стилов ориентир**,
  не измерена карта/фотограметрия. За висококачествени материални
  текстури трябва право за употреба на всеки asset. Приемаме
  последователен PBR/осветителен стил за София и другите карти,
  **без преместване на геометрията**.
- Copernicus GLO-30 е DSM (30 m), **не** лазерно сканиран
  пътен deck. Площта в QA има 100% валидни DSM проби, но не
  доказва мостови/тунелни физически височини. Никакъв нов физически
  проход не се създава.
- **Няма World Partition .umap, автоматично зареждане на ниво,
  FPS benchmark, physical device proof, live multiplayer
  parity или проверка на всички квартални фасади**.
  Текущият визуален streamer е prototype на 9 активни клетки,
  не заместител на production World Partition.
- **GPU blocker:** на DyrakARMYS RTX 3090 24GB свободни са били
  ~535–562 MiB VRAM при Unsloth Studio и отворен UE Editor;
  имало е също около 6,5–10,9 GB свободна RAM.
  **Не е правен нов тежък визуален тест**, за да не се
  спира активният модел и да не се предизвика OOM.
- Преглед на `main`/CI/security и разрешение за merge се
  изискват за точния final SHA. Без DNS/Pages промени.

## Следващи приемателни етапи

1. При свободен GPU ресурс: Stage 5 QA карта със streamer actor в
   отделно level/World Partition experimental map; real 3×3 PIE
   screenshot Център и 4-те районни anchors; проверка tile
   seams, отсъствие на измислени мостове и независима производителност.
2. Извлечени в Unreal 3D сгради/растителност/осветление върху
   истински OSM footprints с проверени PBR материали, клипване
   по границите на клетките и LOD, без gameplay collision.
3. Официални World Partition/HLOD ресурси и streaming/CPU/VRAM
   регресии, Low/Medium/High/Ultra само визуални.
4. Ако потребителят изисква административно **целия** Пловдив:
   външен boundary validation, нов точен PBF snapshot, отделни QA
   и road map coverage gates, **без промяна на текущата
   авторитетна физика без изрично разрешение**.
5. Native controls/physics/network/10 real phones 30-min soak
   са отделни production gates. Няма GTA 6 parity claim.

## Финални локални проверки, 08.12.2026

- `npm ci --no-fund --no-audit`: PASS.
- `npm run check`: PASS, всички съществуващи browser/server проверки.
- Специализирани тестове (470 cells + streamer + original Sofia contract):
  **15/15 PASS**.
- `npm test -- --test-concurrency=2`: **310/310 PASS**, 0 failed.
- `npm audit --audit-level=moderate`: **0 уязвимости**.
- `npm run pages:build`: **PASS**, 104 изходни файла, **без deploy**.
- `node unreal/tools/export_verified_plovdiv_city.cjs --check`: **PASS**
  за всички 470 оригинални клетки / SHA-256.
- **Unreal Engine 5.9 Preview 2**, реален
  `DyrakRacingUEEditor Win64 Development`: **Succeeded**,
  последна инкрементална компилация след корекцията за Sofia 4/4 actions.
- `git diff --check`: **PASS**.
- **Не са провеждани** Stage 5 PIE screenshot / World Partition / FPS /
  device QA. Отделният визуален streamer е подготвен и native компилиран,
  но не е включен в публичната игра.
- GitHub CI и security за **точния PR commit**: провери след публикуване.
  **Не сливай PR преди този резултат и независим review.**
