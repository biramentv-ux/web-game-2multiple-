# Dyrak Racing · Graphics 4–6: staged rendering integration

**Дата:** 2026-12-04. **Режим:** защитена графична еволюция върху Three.js/WebGL 2, със запазени Low/mobile fallback, оригинални 3D активи и авторитетна мултиплейър физика. Това е инженерно интегрирана основа за етапите, **не** доказан AAA/GTA 6 фотореализъм.

## Етапи и проверими граници

| Етап | Реално добавено към браузърния клиент | Отложено/неактивно до независим QA |
| --- | --- | --- |
| 4.0: четири нива LOD | `graphics4_policy.js`: LOD 0–3 за далечни city decorations и автомобили, hysteresis при превключване, адаптация по кадри и draw calls; Three.js по подразбиране прави mesh frustum culling; OSM дървета, лампи, пешеходци и светофари **вече** използват InstancedMesh; `graphics_qa_report.js` вече отчита и брой GPU текстури/геометрии. | Реално GPU VRAM и GPU време не се измислят от бройките. Прецизни измервания изискват GPU query/per-device QA. |
| 4.0: Meshopt | 6 действителни експериментални High/Ultra варианта в `public/assets/vehicles3d-meshopt`, всички проверени със SHA-256, оригинален изходен SHA, `EXT_meshopt_compression`, glTF декодер и cockpit/texture inventory. При High/Ultra 3D гараж опитва проверен Meshopt и автоматично пада към оригиналния строго валидиран GLB. | Картите вътре все още са PNG; KTX2/Basis transcoding не се твърди за налично. 3D автомобилите при състезанието запазват оригиналните модели. |
| 4.1: безопасни сенки | `graphics4_shadows.js`: ограничена настройка на bias и soft radius върху **съществуващата** PCF sun shadow карта; няма нов shader/shadow pass. | CSM и GTAO **НЕ** са включени в production: предходно WebGL QA откри празни кадри при нови реални GLB shadow passes. Не се включват без отделни рендер тестове. |
| 4.2: детайлен град | 4-step adaptive LOD за фасадни прозорци/архитектурен trim, оригинални незадължителни CC0 OSM assets и приблизителна пътна маркировка; оригиналните сгради/пътища/DSM остават винаги в сцената. Нова instanced night halo геометрия **само** около действителни OSM lamp nodes на High/Ultra. | Нови реални building scans, балкони, измерени бордюри и фасади не се фабрикуват от липсващи геоданни. |
| 5.0: premium автомобили | `graphics5_cars.js`: независим слой с оригинални brake-rotor rings, LED head/tail plates, hood louvres и визуална щета от реално получената server damage величина. Декорацията няма collision geometry, нови GLB shadow casters или копирани марки. | Не се твърди фотограметричен автомобил; при Low/touch не се зареждат новите премиум декорации. |
| 5.1: време и частици | `graphics5_weather.js`: максимум 8 локални instanced spray billboards при дъжд/сняг, High/Ultra desktop и здрав frame P95. Съществуващият wet asphalt/reflection probe остава. | Истински volumetric fog, SSR и пълни водни физични симулации не са активни. |
| 5.2: киноизображение | Existing Bloom + FXAA плюс лек `VignetteEffect` за Ultra desktop в **същия EffectPass**; frame budget изключва postFX при забавяне. | Motion Blur/TAA/DOF не се включват в състезание преди тестове за ghosting и четимост. |
| 5.3: оживен град | Instanced halo около картографирани лампи, нощна прозрачност; използва оригиналните вече налични OSM NPC/пешеходни и светофарни визуализации. | Няма нови сървърни NPC, непозволени реални OSM позиции или допълнителен multiplayer трафик. |
| 6.0: WebGPU | `graphics6_webgpu.js`: безопасна async проверка за secure context / GPU adapter без fingerprint и без изискване за hardware device. | Production рендерът остава **WebGL2** до материален, shader/postprocessing и физически device parity QA. |

## Профили

- **Low / touch/mobile:** няма premium geometry, нови spray, halo, CSM/GTAO, WebGPU, Vignette, SSR или Meshopt проби; без промяна на стария бюджет 128/256 px PBR и сървърна физика.
- **Medium:** базови модели, ниска цена на градския LOD, без shader/postfx експерименти.
- **High:** четири градирани визуални нива, авторски лампови ореоли и премиум облицовка наблизо, проверени Meshopt модели в гаража, съществуващи PBR/Bloom/FXAA.
- **Ultra:** High плюс най-отдалечените граници на LOD, допълнителни локални визуални детайли, финалния Vignette и максимално ограничени процедурни спрей частици.

## Meshopt метод и компресиране

Възпроизводимо локално: `npm.cmd run assets:graphics:meshopt:build` и `npm.cmd run assets:graphics:meshopt:verify`. Първите 3 High и 3 Ultra оригинални GLB са свалени от ~953–2328 kB до ~353–1004 kB, което намалява трансфера на 3D геометрия и таблици приблизително 57–63% за тези файлове. Стандартните непресовани GLB остават отделни и SHA-проверени. PNG PBR картите остават непроменени; не твърдим KTX2 или гарантирана икономия на VRAM от Meshopt, която се декодира преди GPU upload.

Компресираните файлове се зареждат само по same-origin URL, строго allowlisted и SHA-256-проверени; единственото glTF разширение е `EXT_meshopt_compression`, ресурсите не могат да използват външни URI. При error, браузър или неподдържан decoder следва точно изходният verified original GLB. Не се подменят други проекти, не се активират CDN assets и не се правят промени на Render/DNS.

## Проверка и release gate

1. `npm.cmd run check`, пълният `npm.cmd test` и `npm.cmd run pages:build` / `npm.cmd run pages:verify`.
2. `node --test tests/graphics4to6_stage.test.js tests/graphics_meshopt_stage.test.js` за новите LOD, памет counters, 6 Meshopt checksum/decode, влаго-съзависими частици и WebGPU rollback.
3. Реален Chrome WebGL High/Ultra гараж с Meshopt, съпоставен със стандартен source GLB, както и Low fallback; проверка, че няма blank frames/black car.
4. Проверка на Google/GitHub Pages за exact `main` SHA, заредени Meshopt модули, 6 compressed SHA matches и работещ PWA cache.
5. **Няма 30-минутни физически тестове на десет телефона, нито научно измерен GPU VRAM тайминг.** Не се твърди рендер паритет с GTA 6, непроверени CSM/GTAO/SSR/TAA/WebGPU продукции или реални KTX2.

Най-важният следващ приемателен тест за тежките стадии е изолирана WebGL GPU QA матрица (RTX 3090, среден NVIDIA/AMD/Intel, Android Adreno/Mali и реален iOS Safari), измерване на GPU време, FPS P95, температура, frame pacing и памет; след това по един нов активиран shader pass с rollback.
