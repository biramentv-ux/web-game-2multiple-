# Dyrak Racing — Unreal Engine 5.9 Preview 2: реална проверка на DyrakARMYS

Дата: **08.12.2026**. Начален main: `1b8993839f30f850d777f977dcf4abc3c0020ff8`.
Клон: `feat/unreal-5-9-preview-primary-pilot`. Свързано: #69, Draft PR #71.

## Архитектурно решение

**Unreal Engine 5.9 Preview 2 е водещият енджин за НОВИЯ native Windows продукт.**
Сегашният публичен Dyrak Racing продължава да се рендерира чрез Three.js,
а PlayCanvas е експериментален уеб преглед. Няма права за промени на
OSM/GPS, пътна топология, физика, колизии, WASD/Space и мобилни контроли,
авторитетни WebSocket snapshots, multiplayer или anti-cheat.

Това е **работещ компилиран native Unreal прототип**, но още НЕ е
функционална състезателна игра и НЕ е production-ready.

## Изпълнени и проверени действия на реалния компютър

1. **Официален engine:** `C:\Users\User\Epic Games\UE_5.9`;
   Unreal Editor `5.9.0`, changelist **60738873** (Preview 2),
   валиден цифров подпис **Epic Games Inc.** Налични Unreal Build Tool,
   ProceduralMeshComponent и ModelContextProtocol.
2. **C++ компилация:** `Build.bat DyrakRacingUEEditor Win64 Development
   -Project=<full path> -WaitMutex -NoHotReloadFromIDE` = **Succeeded**.
   `BuildSettingsVersion.V8` и `String/LexFromString.h` са нужните
   корекции за Unreal 5.9. MSVC 14.52 е по-нова от препоръчаната версия,
   но реалната компилация премина.
3. **Визуални настройки:** DX12 + `PCD3D_SM6` (потвърден shaderplatform
   в Unreal Editor log), Lumen, VSM и Nanite са заявени в конфигурацията.
   ProceduralMeshComponent **не става автоматично Nanite**.
4. **OSM:** от съществуващия QA-проверен Sofia `osm_tile` пакет, клетка
   `-1:-1`, 322 оригинални сегмента и DSM 17×17, с удостоверен
   graph SHA и лиценз © OpenStreetMap contributors / ODbL 1.0.
   Actor `DyrakVerifiedTileActor` зарежда геометрията read-only,
   без колизии. Не променя/записва сървърната карта.
5. **Unreal Play-In-Editor:** реално стартиран през локален MCP;
   `LogWorld: Bringing World ... up for play` и `Dyrak OSM QA visual`
   доказват създадена геометрия. Използва `ADyrakPreviewGameMode`,
   статичен куб като автомобил, SkyAtmosphere, динамично слънце,
   SkyLight и камера. Мрежовите състезания НЕ са включени.
6. **Визуална регресия:** първо екранът е почти черен. След SM6 и
   осветление: силно преекспониран. След балансиране на светлината:
   само видимо небе. Проверка на bounds показа валиден терен, затова
   двустранно рендериране на процедурните триъгълници и изричен
   стандартен Unreal материал направиха **терена видим** в истински
   Play-In-Editor кадър. Това е временна **диагностична техника**,
   която удвоява рендерираните триъгълници и трябва да бъде заменена
   с доказано правилна едностранна ориентация и собствени PBR материали.
   Пътищата все още не са визуално ясно разграничени от терена.
7. **Реален screenshot:** `docs/evidence/unreal-59-preview2-osm-qa.png`,
   1280×724, заснет чрез Unreal MCP от реалния PIE игрови viewport,
   без измислена визуализация или AI генериран кадър.
8. **Unreal MCP:** реално стартиран на `127.0.0.1:8000/mcp`, успешни
   `initialize`, `tools/list`, `list_toolsets` (128 toolsets),
   `StartPIE`, `StopPIE`, `CaptureGameViewport`, `ExitEditor`.
   **Unsloth/OpenGame автономен редактор не е стартиран** и връзката с
   AI агента остава за проверка. Няма отворен публичен MCP порт.
9. **Регресии преди тези поправки:** `npm test -- --test-concurrency=2`
   **283/283 PASS**, `npm run check` PASS, security audit
   **0 уязвимости**, Pages build PASS; новите Unreal C++/shader/визуални
   поправки изискват отделно обновено CI и независим визуален review.
   Не подменяй статуса на тези web тестове с Unreal функционален паритет.

## Предстоящи реални gates

- [ ] Настройки PBR за реалния път/терен, правилен winding без
  двойна геометрия, граници на OSM клетките и преглед на мостове/тунели.
- [ ] Импорт и визуална QA на оригиналния лицензиран CarConcept GLB
  (съществуващият куб е **placeholder**).
- [ ] Проверка на Lumen/Nanite с доказани визуални материали и снимки;
  FPS, P95/P99 frame time, GPU/CPU/RAM/VRAM на RTX 3090.
- [ ] Read-only адаптер за реални автомобилни пози и authoritative
  snapshots, след това WASD/Space и mobile parity **без промяна на
  физика и игровия сървър**.
- [ ] 10 физически устройства × 30 min soak, мрежова устойчивост,
  iOS/Android/desktop/browser тестова матрица.
- [ ] Външна code/security/license рецензия и успешен GitHub CI за
  **точния финален SHA** преди обсъждане на merge/production switch.

**Уточнение:** скрийншотът доказва рендер на терен и небе, но не AAA
качество или доказана точност на всяка улица. GitHub Pages/DNS,
основният Web renderer и Unreal Preview engine не са променяни извън
изолирания проектен worktree.
