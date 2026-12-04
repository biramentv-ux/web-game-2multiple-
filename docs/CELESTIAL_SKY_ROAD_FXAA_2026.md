# DYRAK Racing: Atmosphere & Surface Graphics 3.0 (етап целостна картина)

**Статус:** разработен и подложен на Chrome WebGL QA в DyrakARMYS. Използва Three.js `0.180.0` и `postprocessing 6.39.6`, вече съществуващи в проекта. Без външни текстури, API абонаменти, изображения от други игри или промяна на реалната OSM карта.

## 1. Атмосферно небе, слънце, луна и звезди

- `public/celestial_sky.js`: оригинален, аналитично оцветен 3D skydome с градиент към хоризонта, изчислено разсеяно сияние от слънцето, лунен диск и детерминистично звездно поле. Обновява се от вече съществуващия прогресиращ час и игровите метеоусловия; не претендира за астрономически точни ефемериди или действително метеорологично наблюдение.
- Един небесен купол, слънце, луна и едно Points звездно поле: максимум **4 draw calls**. `Medium` desktop: 96 звезди; `High`: 200; `Ultra`: 360. При дъжд, сняг и мъгла видимостта намалява.
- Куполът е фиксиран относно камерата след изчислението на позицията й, за да няма фиктивен паралакс в големия град, и не влияе на колизиите, светлинната физика, OSM точките или мрежовото състояние.
- `Low`, всяко coarse-pointer устройство и принудително Ultra на телефон: **няма купол/звездни draw calls**, използва се досегашният `scene.background` fallback. Адаптивните настройки запазват съществуващото поведение.

## 2. По-фина оригинална настилка и бордюри

- `public/sofia_materials.js`: High asphalt/pavement 512×512; Ultra asphalt/pavement 1024×1024; Low 128×128; Medium 256×256. Grass е ограничен до 256×256.
- `public/road_microdetail.js`: само за High/Ultra desktop два споделени нецветни procedural `DataTexture` слоя върху асфалта: `normalMap` и `roughnessMap`, повтарящи реалните UV координати. Използват се еднакви карти във всички OSM сегменти, без добавяне на несъществуващи физически неравности.
- High: 2 × 512² RGBA = ~2 MiB суров буфер; Ultra: 2 × 1024² RGBA = ~8 MiB суров буфер (без basecolor/mips). И двата класа заедно максимум ~10 MiB сурови micro buffers преди GPU mipmaps. На телефон няма нови micro textures; Ultra на телефон е ограничен до 256 px, а Low остава 128 px.
- Настоящият `wet asphalt` clearcoat, динамичното време, градските отражения и базовите OSM UV-и са запазени. Procedural нормалите имат визуална, а не физическа роля: не променят поведението на гумите.

## 3. По-чисти ръбове на High / Ultra

- `public/postfx.js`: `FXAAEffect` е интегриран в **същия `EffectPass` като съществуващия `BloomEffect`**. При `Medium`, `Low` и mobile не се създава postprocessing composer; използва се стандартният WebGL pipeline и native desktop MSAA там, където е активен.
- При frame P95 над 19.5 ms се задейства предишният адаптивен бюджет за Bloom/FXAA: незабавно еднопроходно WebGL рендериране с hysteresis/cooldown и възстановяване при стабилни кадри. При runtime exception се използва safe direct render.
- Това е FXAA сглаждане, не temporal upscaling, DLSS, FSR, ray tracing или обещание за 4K/60 FPS на всяко устройство.

## 4. QA, точен release и ограничения

- `tests/graphics_celestial_road_fxaa.test.js` проверява Low/mobile gate, budget и звезди, sun/moon при различни часове, camera-relative sky, три procedural surface бюджета, повтарящи нецветни textures, postfx с изключване при бавни кадри и PWA pipeline.
- В DyrakARMYS локално се рендерират независими WebGL сцени в Chrome със синхронни параметри за Ultra dusk, High day, Ultra night, Low-phone и forced-Ultra-phone. Валидацията трябва да потвърди `SKY/STARS`, `NORMAL px`, `FXAA true/false` и видим автомобил.
- Финални тестове: `npm.cmd run check`, `npm.cmd test`, `npm.cmd run pages:build`, `npm.cmd run pages:verify`, GitHub Actions exact SHA, реален `/deployment-info.json` и наличност на трите нови JS модула на GitHub Pages.
- Физически iOS/Android FPS/temperature QA, production Render release, авторитетната мултиплейър физика и реалният импорт на геоданни не са част от този графичен етап. Няма промяна на DNS или достъп на други проекти.

Ръчна проверка в играта: изберете `High` или `Ultra`, отворете картата `Sofia` или `Plovdiv`, създайте/присъединете се към стая и сменяйте `Ден`, `Залез` и `Нощ` в настройките на времето. При `Low` и на телефон се очаква базовият лек фон и без micro normal maps.
