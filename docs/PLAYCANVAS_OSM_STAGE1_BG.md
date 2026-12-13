# PlayCanvas OSM Phase 1: read-only scene adapter

**Дата:** 2026-12-08. **Issue:** #69.
**База:** `main` SHA `1b8993839f30f850d777f977dcf4abc3c0020ff8`.
**Клон:** `feat/playcanvas-osm-readonly-bridge-v1`.

## Обхват

Етап 1 добавя *само визуален* CPU адаптер и PlayCanvas GPU слой.
`public/playcanvas_osm_bridge.mjs` приема съществуващите авторитетни
`osm_tile` пакети (`type`, `realOsm`, `city`, `cell`, `edges`,
`terrain`) и ги превръща в независими масиви с XYZ координати за
PlayCanvas. Включено е и копиране на готови `cars` снапшоти само за
визуализация. Използва **същите сървърни X/Z координати**, DSM решетка
512 m и bilinear височини както `public/osm_world.js`, без нова
проекция или промяна на топологията.

Полетата `realOsm` и `city` се проверяват, но самият адаптер **не
проверява криптографски произхода на пакета**: доверието в данните е
отговорност на съществуващия backend/streaming слой. В PlayCanvas Lab
има `?bridge-fixture=1` само за синтетичен браузърен GPU smoke test.
Този параметър НЕ зарежда реални OSM улици и не доказва GIS точност.

Данните **не се променят**, не се изпращат заявки, не се подменят
входове, физика, скорости, коли, колизии или мултиплейър. Сегашната
Three.js игра остава активна. Непроверени мостове/тунели/различни
височинни нива и клетки с липсващи DSM височини се пропускат
(fail closed). Този етап **не** рендерира реална карта в работеща
мултиплейър сесия: GPU слой е отделен и не е свързан с `game.js`.

## Възпроизводими критерии

```powershell
npm.cmd ci
node --test tests/playcanvas_osm_bridge.test.js tests/graphics_compatibility_contract.test.js
npm.cmd run check
node --test --test-concurrency=2
npm.cmd audit --audit-level=moderate
npm.cmd run pages:build
```

Следващият етап включва асинхронно предаване на **реални проверени**
OSM пакети към PlayCanvas от съществуващия client renderer path,
изричен fail-closed feature flag, синхронизация на камерата и автомобилни
пози. Изискват се screenshots/браузърни и телефонни тестове, FPS/P95
и независим кодов преглед преди промяна на renderer по подразбиране.

Нито един критерий за release/AAA качество не се приема за изпълнен само
с тези unit тестове. Без промяна на Pages/DNS настройки.
