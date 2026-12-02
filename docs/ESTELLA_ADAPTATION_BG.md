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
