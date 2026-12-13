# Stage 11 — София: самостоятелно native управление, OSM инспектор и материално специфични фасади

**Dyrak Racing, Unreal Engine 5.9 Preview 2, DyrakARMYS / RTX 3090, 13.12.2026 г.**

**Статус:** отделен тестов native етап върху Stage 10 (#84), не продукционна интеграция в `main`. Предишните Unreal PR #72–#84 остават зависимост за правилно последователно сливане.

## Реално изпълнена архитектура

Новите `ADyrakSofiaDrivePawn` и `ADyrakSofiaDriveSession` създават реален `APawn`, който `PlayerController` **possess-ва в самостоятелен (NM_Standalone) Unreal свят**. Използва **проверения 97-мешов CarConcept** като визуален модел на колата и `USpringArmComponent` + `UCameraComponent` за камера отзад. Сесията работи единствено в изолираната Unreal сцена:

`/Game/QA/SofiaNativeDrive_VisualOnly`

Тестовата сцена включва **непроменения Stage 10 Sofia visual streamer** и отделния native controller. Динамичното зареждане на 3×3 софийски 512-метрови клетки остава визуално, без да става игрови авторитет.

| Клавиш | Native действие |
| --- | --- |
| **W** | Газ напред |
| **S** | Спиране на скоростта напред, после заден ход |
| **A** | Завиване наляво |
| **D** | Завиване надясно |
| **Space** | Спирачка |
| **E** | Показва близката сграда с оригиналния ѝ OSM way ID, категория, записана височина и произход, таг за материал и таг за тип покрив |

Клавишите се свързват в **оперативната памет** при стартиране на специалната тестова сцена, без изискване за промяна на локалните `DefaultInput.ini`, общия GameMode или input mapping на web клиента. UI показва текущата скорост в km/h, разстоянието до OSM пътния сегмент и клавишите.

### Сигурност на движението

- Началната кола се поставя върху **съществуващ OSM пътен сегмент в София Център**, `tile_n1_n1.json`, по време на проверен източников импорт. Уточнението „център“ се отнася до клетката, не до всяка точна реална посока на автомобила.
- Всяко преместване се проверява спрямо локално прочетените **оригинални OSM сегменти** от съответните 3×3 клетки. Съхраняват се SHA връзката с проверения Sofia пътен граф, местните граници и лиценза ODbL 1.0; неподходящ сегмент, липсващ DSM или навлизане отвъд допустимата визуална ширина спира QA движението.
- Изключени са `bridge`/`tunnel`/непотвърдени deck-layers; **не се симулира измислена височина на мост**. Котата е визуална интерполация на Copernicus GLO-30 DSM, **не удостоверена височина на пътна настилка**.
- Движението е **детерминиран ограничен kinematic/arсade интегратор** с ускорение, съпротивление, завой според текущата скорост, лимит на скорости, спирачка и заден ход, на подстъпки до 120 Hz и капачка при големи frame hitch-ове. Той **НЕ е Chaos Vehicle Dynamics**, не използва физични контакти на сградите и не е мултиплейър синхронизиран. Офлайн тестът е умишлено изолиран и никога не може да пише върху авторитетния мрежов сървър.

### Реални индивидуални OSM архитектурни метаданни

Самостоятелният инспектор **E** избира най-близкия изходен OSM контур (до 150 м) и показва конкретния ID и класа на доказателствата: `osm-height-tag`, `levels-estimate`, или `visual-estimate`.

Допълнени са **три компилирани в Unreal PBR материала**:
- `/Game/Materials/M_OSMSourceGlass` за **27** източникови тагове `building:material=glass`
- `/Game/Materials/M_OSMSourceConcrete` за **269** източникови тагове `building:material=concrete`
- `/Game/Materials/M_OSMSourceMetal` за **20** източникови тагове `building:material=metal`

Съществуващите текстури за **27** `brick` и **88** `plaster` тагове продължават да работят. Има още по един `stone` и `wood` OSM таг без отделен материал; неопределените сгради запазват общи, правилно означени **preview** текстури. Shader параметрите са **приближение до категорията материал**, не истинско индивидуално заснемане. При OSM `building:colour` се използва само източниковият цвят. От общо **346** сгради с `roof:shape` таг **294 са gabled, 52 skillion**, но **0 имат налична източникова посока на билото**; затова геометрията на билото не се измисля, а остава предварителна плоска визуализация.

**Критично:** в наличния изходен dataset **няма нито един независимо геодезически потвърден индивидуален 3D модел или фасадна фотограметрия**. Този етап прави индивидуалните сгради проследими и подобрява визуализацията по OSM тагове; **не ги обозначава като точни 3D цифрови близнаци**. За това са необходими правомерно придобити измервания, снимки, LiDAR/DTM, действителни roof-ridge направления и лицензи.

## Реални native проверки

- C++ `DyrakRacingUEEditor Win64 Development`: **SUCCEEDED**.
- Unreal 5.9 Python commandlet: **трите нови PBR .uasset пакета създадени и компилирани**, без презаписване на други материали.
- Unreal Python commandlet: **истинска QA `.umap` сцена**, съдържаща `ADyrakSofiaVisualStreamer` и `ADyrakSofiaDriveSession`.
- **Stand-alone Unreal Engine `-game -nullrhi`**, зарежда QA картата, сглобява 97 CarConcept части и завършва без прекъсване на шестте вече работещи UE Editor процеса. Изходен console log:
  `DYRAK_SOFIA_NATIVE_DRIVE_PLAYER_POSSESSED`
  `DYRAK_SOFIA_NATIVE_DRIVE_QA_PASS W=1 S=1 A=1 D=1 Space=1 source_road_bounds=1 offline=1`
  `DYRAK_SOFIA_NATIVE_DRIVE_HEADLESS_RESULT_PASS`
- Този QA използва **скриптово извикване на същия native Pawn интегратор**. Самата реална клавиатура и физически контролер не са автоматично симулирани в този headless тест. Все още са нужни интерактивен PIE преглед и реална външна хардуерна оценка.

Възпроизвеждане:

```bash
node --test tests/unreal_sofia_native_drive.test.js tests/unreal_sofia_city_visuals.test.js
node unreal/tools/export_verified_sofia_city.cjs --check
node unreal/tools/export_sofia_architecture_evidence.cjs --check
```

В Unreal Editor 5.9: **Content/QA/SofiaNativeDrive_VisualOnly → Play**. За headless smoke test от Windows PowerShell, използвай изолирания Stage 11 проект и `UnrealEditor.exe <uproject> /Game/QA/SofiaNativeDrive_VisualOnly -game -nullrhi -unattended -dyrak-sofia-native-qa -log`.

## Проверими ограничения преди production

Задължителни остават: (1) физика Chaos с wheel/tyre rig, 60Hz collision parity и автомобилни повърхности; (2) разрешени и измерени истински индивидуални архитектурни височини/фасади; (3) независим fps benchmark без шест конкурентни UE Editors и HLOD/World Partition; (4) интеграция на server-authoritative snapshots, anti-cheat и reconnect; (5) Low/Medium/High/Ultra промени само визуализацията; (6) 10 реални телефона × 30 минути, keyboard/mobile controls matrix. **Не са заявени като изпълнени.**

Защитено: оригиналните Sofia/Plovdiv координати, GPS, OSM graph, игровите мостове, physics engine, mulitplayer transport, web/PWA controls, GitHub Pages и DNS **не се редактират**. Изходните 1 119 софийски клетки и доказателственият каталог на 101 293 сгради остават същите, с първоначалната ODbL атрибуция.

### Фиксирано доказателство от действителния engine run

- [Седем точно проверени реда от Unreal headless smoke test](evidence/unreal-stage11-sofia-drive-and-architecture-live-qa.log): SHA-256 `ccdeb69b78828ff71f6a8de22cae7e02ec6435a4341f8e046ae93a34e91c4421`.
- **Проверена конкретна сграда:** OSM way `287414515`, `apartments`, 9,3 м от `levels-estimate`, без `building:material` и `roof:shape` таг. Изрично е обозначена `NOT SURVEY VERIFIED`. Това е реалният изход на клавишната E-инспекция, извикана като QA команда, а не генерирана реконструкция.
- Unreal material SHA-256: Glass `b376667b56af7df5b23d121311059f8a79ee2d909f679f51c1da006f4dbc941e`; Concrete `f38f37a5c1925db26beb409430a4d31d5141748746cd4658c1f1f41d6d71dea8`; Metal `811fdabca1812f6b35a4062d8b78192278f20342c37c42a20a98b5d62ac1d5be`.
- Изолирана native `.umap` сцена SHA-256 `f4b8167e4398161d4f784fc97127167549fcf13289831912e78984c8c2d933c6`.
