# Dyrak Racing: Unreal 5.9 Preview 2 като водещ енджин

Дата: 08.12.2026. Основен GitHub `main` при създаване на
сценария: `1b8993839f30f850d777f977dcf4abc3c0020ff8`.

## Взето техническо решение

Unreal Engine 5.9 Preview 2 е **водещата развойна платформа**
за бъдещия native Windows/Dyrak Racing Ultra продукт, при изрично
запазен текущ Web клиент. Това е приоритет в roadmap-а,
**не твърдение за извършена смяна на production renderer**.

Текущ етап: подготовка на самостоятелен C++ Unreal проект,
реален QA-approved OSM tile, кандидат renderer настройки,
проверки за лицензи и read-only инварианти.

## Локална инсталационна проверка

- DyrakARMYS онлайн, Epic Games Launcher инсталиран и с валиден
  цифров подпис от Epic Games Inc.; успешен старт на приложението.
- В интерфейса е наличен екран за вход; не е доказана активна
  Epic сесия с достъп до библиотеката и build 5.9 Preview 2.
- UE editor не е открит инсталиран; няма потвърдена компилация.
- Свободно C: ~30,35 GB. Не стартирана тежка Engine инсталация
  без проверка на свободно пространство в launcher Options.
- Unsloth Studio и локалните AI модели не са спирани или подменяни.
- Няма промяна на GitHub Pages/DNS, server gameplay, authoritative WS,
  multiplayer, OSM/GPS, физика или WASD/mobile управление.

## Етапи и доказателства

| Етап | Състояние | Проверимо условие |
| --- | --- | --- |
| UE 5.9 Preview 2 инсталация | БЛОКИРАН | Epic вход, размер на install, installer completion, UnrealEditor.exe version |
| Native UE проект | Подготвен изходен код | Compile от точния build, Editor и сцена стартират |
| Реален OSM София | Export + статична проверка | QA sidecar graph/source SHA, идентични XYZ/terrain, видима улица |
| Автомобил | Placeholder | CarConcept GLB импорт и лиценз, визуален QA |
| Lumen/Nanite/PBR | Конфигурационен кандидат | Unreal screenshot, FPS, P95 frametime, VRAM |
| Unreal MCP + Unsloth | Неинтегриран | Localhost tool discovery, test actor, test material, rollback |
| Native gameplay | Неинтегриран | Същите input и snapshot данни, server authoritative, 10 реaлни клиента |
| Live Web replacement | НЕ | CI, security, peer review, device/browser parity и изрично приемане |

Технически източници:
- https://forums.unrealengine.com/t/preview-2-unreal-engine-5-9-preview/2852840
- https://dev.epicgames.com/documentation/unreal-engine/install-unreal-engine
- https://dev.epicgames.com/documentation/unreal-engine/unreal-mcp-in-unreal-editor

Преди следващ етап проверявайте `unreal/README_BG.md` и пълните
тестове на Web клиента. Preview build нестабилен, не маркирайте
release-ready без проверими резултати.
