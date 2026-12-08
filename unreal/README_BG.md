# DYRΛK RACING: Unreal Engine 5.9 Preview 2

**Статус: проектът е създаден за пилотна разработка, но Unreal Engine
5.9 Preview 2 НЕ е потвърден като инсталиран или стартиран.**

**Основен и водещ енджин за НОВИЯ native Windows продукт: Unreal Engine 5.9 Preview 2.**
Сегашният публикуван браузърен Dyrak Racing продължава да използва Three.js;
PlayCanvas остава изолиран експеримент. Не изключвай браузърната игра преди
функционален паритет, реални тестове и одобрение. Preview 2 е тестова версия,
не е сертифициран production engine.

## Пилот

- `DyrakRacingUE/DyrakRacingUE.uproject` е отделен native C++ проект с
  `EngineAssociation: 5.9`, подходящ за проба с Preview 2. Това поле
  **не гарантира**, че конкретният build е Preview 2.
- Конфигурационен кандидат за **Lumen (GI + reflections)**, **Virtual Shadow
  Maps**, **Nanite** и DirectX 12. Те трябва да бъдат проверени във вече
  инсталиран Editor; не са визуално или производително сертифицирани.
- `DyrakVerifiedTileActor` зарежда ЕДНА реална QA-валидирана София
  `osm_tile` геометрия, строго само за визуализация, без колизии и
  движение. Използва `UProceduralMeshComponent`, който **не става
  автоматично Nanite**; Nanite за статични сгради е следващ етап.
- `DyrakPreviewGameMode` добавя светлина, камера и неподвижен
  кубичен **placeholder** за автомобил. Истинският `CarConcept` GLB
  от съществуващото хранилище още НЕ е импортиран в Unreal.
- Не е свързан с WebSocket, входове WASD/Space, mobile controls, истинска
  физика, колизии или multiplayer. Те остават в съществуващия backend.
- Реалните OSM координати от София се съхраняват в JSON без репроекция.
  Визуалният Unreal mesh мести `tile origin` само за floating-point
  precision и превръща метри в сантиметри. Никога не записва обратно
  в основната карта или физиката.

## Източници и права

`Content/OSM/sofia_verified_center_tile.json` е генериран от локалния
`src/osm/sofia_world.js` чрез `unreal/tools/export_verified_osm_preview.cjs`,
като `qa_report.json` удостоверява топологията. Лиценз за пътищата:
**© OpenStreetMap contributors, ODbL 1.0** (https://www.openstreetmap.org/copyright).
Теренът е Copernicus DSM приблизителен преглед; без доказани височини
за мостове и тунели. Забранено е да се измислят непроверени road decks.

### Възпроизводими входни проверки

```powershell
node unreal/tools/export_verified_osm_preview.cjs
node --test tests/unreal_preview_contract.test.js
```

След инсталация на точния Unreal build проверете C++ compile,
`DyrakRacingUE.uproject`, визуален рендер, контрол на лицензите и
тестове в Unreal Automation. **Няма доказано compile/Unreal Editor
стартиране до този момент**.

## Инсталиране на DyrakARMYS

Epic Games Launcher е открит и стартиран със валиден подпис от Epic Games Inc.;
показва екран за вход. Влезте лично в Epic акаунта, без да изпращате
пароли или кодове в чат. После: Unreal Engine → Library → + ENGINE VERSIONS →
изберете **5.9 Preview 2** и отворете Options. Сверете точния размер,
преди да инсталирате. На 08.12.2026 C: имаше приблизително 30,35 GB
свободно място, недостатъчно за безопасно поемане на непроверена
инсталация с резерв за компилация, DerivedDataCache и shader builds.
Не трийте Unsloth моделите и Docker VHDX, за да освободите място без
самостоятелна проверка на използването им.

Наличен е Visual Studio 2026 Build Tools, но нужните отделни
MSVC/Windows SDK компоненти следва да бъдат проверени в Unreal Build Tool.

## Unreal MCP и локален AI

Epic поддържа Unreal MCP във версия 5.9. След инсталация активирайте
**Unreal MCP** и необходимите toolsets (Editor/Blueprint/Python и т.н.)
в Unreal Editor; проверете дали са реално активни.
Unsloth/OpenGame не са автоматично интегрирани само защото имаме
сървър MCP. Трябва MCP-съвместим клиент, локална ограничена HTTP връзка
и отделен тест: създай актьор → редактирай материал → изпълни automation
test → отчети screenshot → възстанови сцена.

Документация: https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor

## Реално измерване и сравнение

Запишете на RTX 3090 при еднаква сцена / резолюция:
`stat fps`, `stat unit`, `stat gpu`, `stat rhi`, Unreal Insights,
VRAM/RAM, average/P95/P99 frame time, screenshot за Low/Medium/High/Ultra.
Сравнете със същия визуален отрязък от Web клиента и
проверете реални устройства, не емулатори само.
Не обявявайте 60 FPS или GTA 6 паритет без измерени доказателства.

**Production gate:** докато реалният Unreal client не премине
OSM/physics/network/controls паритет, browser matrix и security,
публичният Three.js/PlayCanvas екземпляр остава непокътнат.
