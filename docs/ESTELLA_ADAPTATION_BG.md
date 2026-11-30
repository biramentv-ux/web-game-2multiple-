# Estella → Dyrak Racing: подбор и адаптация (v0.8)

**Източник:** [esengine/estella](https://github.com/esengine/estella), проверен на 30.11.2026, `master` commit `36d22aa440674a380f218086a2eff8a4f3942b91`.

**Лиценз:** основните runtime/SDK/pipeline части на Estella са Apache-2.0. Отделните зависимости имат собствени лицензии; **Spine Runtimes не са свободен open-source компонент**. В новото издание **не са копирани файлове, модели, C++/WASM engine, редактор, Spine, PhysX, Jolt или други third-party библиотеки от Estella**. Функциите са написани оригинално за нашия съществуващ Node/Three.js стек по публично документираните концепции на Estella. Указанието за авторство не твърди, че приложението изпълнява Estella.

## Оценка на компонентите

| Estella възможност | За Dyrak Racing | Решение |
|---|---|---|
| Time of Day / sky atmosphere | Силно въздействие върху 5-те карти | ✅ Самостоятелна съвместима система; слънце, небе, осветление, опция ускорен ден/нощ |
| Weather: mist, rain, snow | Визуална и игрова промяна на условията | ✅ Дъжд/сняг/мъгла с евтини GPU точки и сървърно отражение върху grip/braking |
| ECS scene/editor/MCP | Полезно за бъдещ професионален scene editor, но не директно за текущия играч | ⏸ Отложено; не вграждаме затворения UI редактор или 181 инструмента |
| Full C++/WASM renderer | Изисква миграция от Three.js и подмяна на scene graph | ❌ Не се включва в живия клиент |
| Jolt/PhysX / 3D terrain / GI | Тежка подмяна на engine и dependency QA | ⏸ Изисква самостоятелен експериментален branch, native/WASM тестове |
| Asset generator/AI services | Външни API ключове, ресурси и лицензи | ❌ Не се вкарват API ключове/платени услуги |
| Proprietary editor / Spine | Ограничения на лиценз/достъп | ❌ Не се вграждат |
| Мобилен export pipeline | Нашият Capacitor + PWA вече работи като кодова основа | ✅ Запазва се, не се подменя |

## Реално интегрирани функции

### Играч и домакин
- В стартовото меню избери карта, **ясно/дъжд/мъгла/сняг**, **изгрев/ден/залез/нощ**, и автоматичен 30-минутен цикъл.
- След създаване на стаята **само домакинът** може да смени условията в екрана за изчакване преди старта.
- Сървърът валидира whitelist стойности. След началото на състезанието промените са забранени.
- Всеки от максимум 10 играчи получава еднаква атмосферна конфигурация и синхронизирани моменти от денонощието. След reconnect се получава актуалният hour и времето.
- Мобилният HUD показва условията. Точките за валежи имат лимит 80/180/320 по профил Low/Medium/High.
- Слънцето, цветът на небето, fog и основното осветление реагират на часа. Осветлението е приблизителен процедурен модел, не реално atmospheric scattering.
- Дъждът намалява сцеплението/спирачките на сървъра; снегът още повече. Мъглата намалява визуалната видимост, без да променя хватката на гумите.

### Архитектура
```text
Lobby / Host (weather + day preset + cycle)
            ↓ only allowed room config
Node authoritative room — src/atmosphere.js
            ↓ weather-adjusted server physics @ 60 Hz
         cars & brakes
            ↓ room / state WebSocket messages @ 15 Hz
Three.js client — public/atmosphere.js
            ├─ Sky, sunlight, hemisphere and fog
            ├─ GPU Points rain/snow (single draw call)
            └─ HUD with shared room conditions
```

**Не се импортира** `esengine` npm SDK и не се вгражда Estella WASM binary. Това е умишлено: преместването на всички Three.js сцени, материалите и мрежовата физика към различен engine не е „дребна интеграция“, а отделна многомесечна миграция. Така се запазват съществуващите маршрути, 10-player WSS протокол, PWA и Capacitor build.

## Тестове и граници

Unit/integration QA проверява: whitelist, динамичен sky hour, clear/rain/snow grip, реален WebSocket за двама човека, гостът не може да сменя условията, стоп на редактиране след countdown, HTML елементи и native/PWA asset packaging.

Автоматичните тестове **не доказват** резултати за реални телефони, 3D мъгла/дъжд визуално качество, издържливост 10 телефона × 30 min или пълен Estella engine parity. Не е правено извличане на карти/текстури от NFS/EA или Estella.

**Официална документация/произход:** [Estella README](https://github.com/esengine/estella/blob/master/README.md), [LICENSE](https://github.com/esengine/estella/blob/master/LICENSE), [NOTICE](https://github.com/esengine/estella/blob/master/NOTICE), [Time of Day](https://estellaengine.com/docs/graphics/time-of-day/), [Weather](https://estellaengine.com/docs/graphics/weather/).

## Допълнение v0.8.1: интерактивен Dyrak Scene Studio

**Произход на идеята:** Estella поддържа инспекция на игровия viewport, Play и screenshots чрез MCP и редактор. Адаптирани са само идеите за **камера за разглеждане и снимка**, с оригинален чист JavaScript върху наличния Three.js renderer, без Estella MCP/editor/source import.

**Нов UI:** `public/index.html` предлага „📸 ФОТО РЕЖИМ“ в главното меню, изчакващата стая и след финала. Има три кадрирания (широко, близко, отгоре), въртене с мишка/един пръст, zoom чрез колелце/два пръста, PNG export и мобилен Share Sheet при налична поддръжка. `public/photo_mode.js` има ограничени и валидирани орбитални параметри. Показването на бутона и автоматичното изключване при countdown/racing се управляват от `public/game.js`.

**Сигурност/мултиплейър:** Това е **само визуален клиентски режим**. Не променя играчи, сцени на сървъра, physical state, ranking, weather, timer или мрежови пакети; не спира физическата симулация. По време на състезание не е достъпен. PNG се създава в браузъра; приложението не го качва на сървър. При изрично натиснат „PNG / SHARE“ устройствата с поддръжка може да покажат системния диалог за споделяне.

**Пакетиране:** `scripts/build_native.mjs` копира целия `public/` bundle, включително новия модул. `public/sw.js` кешира новия файл във версия `v0.8.1` за offline shell, но живото мултиплейър състезание изисква WebSocket.

**Проверки:** `tests/photo_mode.test.js` покрива диапазоните на камерата, невалидните числови входове, preset-ите и наличието на контроли/PWA. Физически QA на iOS Safari и Android Chrome за жестовете, WebGL canvas export, memory use и системния Share Sheet **остава необходим**. Програмните проверки не удостоверяват работа на реални телефони. 
