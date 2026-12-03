# Dyrak Racing · Google Maps 3D визуален режим (EEA)

## Проверено ограничение

Новите Google Cloud проекти, свързани с платежна сметка в Европейското икономическо пространство, **нямат достъп до Photorealistic 3D Tiles чрез Map Tiles API** от 8 юли 2025 г. При опит се връща HTTP 403. Това е ограничение на продукта, а не проблем, който може да се поправи с друг API ключ.

Официална документация:
- https://developers.google.com/maps/comms/eea/map-tiles
- https://developers.google.com/maps/documentation/javascript/3d/overview
- https://developers.google.com/maps/documentation/javascript/3d/get-started
- https://developers.google.com/maps/documentation/javascript/3d/coverage
- https://developers.google.com/maps/documentation/javascript/usage-and-billing

## Интегрираният допустим подход

Новият `/immersive3d.html` използва **Google Maps JavaScript API / 3D Maps** (`<gmp-map-3d>`). Google го посочва като алтернатива за EEA проекти. Това е **самостоятелна визуализация**, а НЕ изтегляне или използване на сурови Google 3D Tiles от игровия двигател.

Поддържат се:
- София: Център, Лозенец, Младост, Люлин;
- Пловдив: Център, Кършияка, Тракия, Коматево;
- `HYBRID`, `SATELLITE`, `ROADMAP` Google Maps 3D режими, накланяне и въртене на камерите;
- директно връщане към оригиналната OSM multiplayer игра.

Google Maps контролира 3D визуализацията и нейните кредити/логотип. **Не** се използва Google съдържание за оригиналните OSM маршрути, геометрия, collision maps, модели за автомобили, AI трафик, физика или офлайн копия. Преминаването между София и Пловдив няма ефект върху активните multiplayer стаи.

**Ограничение за покритие:** 3D фотографските мрежи са налични само в избрани райони; в други местности Google може да показва плоски изображения върху 3D релеф. Не е потвърдено снимково 3D покритие за всяка улица в Пловдив.

## Активиране на достъпа от собственика

**По подразбиране изключено.** Няма Google API ключ в GitHub, GitHub Pages, архиви или JS файлове. Публичната страница показва статуса, но не заявява платен Google Maps SDK преди изрично натискане на бутона „Стартирай“.

1. В Google Cloud създай разрешен Google Maps Platform проект и активирай **Maps JavaScript API** с плащане. **Не** използвай Map Tiles API Photorealistic 3D Tiles в нов EEA проект.
2. Създай **browser-restricted** Maps JavaScript API ключ. Application restrictions: HTTP referrers, поне `https://biramentv-ux.github.io/*` и за директната Render страница `https://dyrak-racing-multiplayer.onrender.com/*`. API restrictions: само **Maps JavaScript API**. Провери, че Google приема referer ограниченията за тези домейни. Не поставяй същия ключ в други приложения.
3. В Google Cloud установи предварително безопасни ежедневни квоти и предупреждения за бюджет. **Ключовете за Maps JavaScript са видими в браузъра**, затова HTTP referer и API ограниченията са задължителни.
4. Само в средата на **съществуващата** Render услуга конфигурирай:
   - `GOOGLE_MAPS_JS_API_KEY`: твоя browser-restricted Maps JavaScript ключ.
   - `DYRAK_GOOGLE_MAPS_BROWSER_KEY_REVIEWED=1`: потвърждение, че ключът, домейните, квотата и Terms са прегледани.
   - `DYRAK_GOOGLE_IMMERSIVE3D_ENABLED=1`: изрично разрешено платено зареждане само при клик.
5. Публикувай съществуващия Render service с тези променливи. `GET /api/immersive3d/config` се обслужва с `Cache-Control: no-store`. Проверка на реален телефон/десктоп и Google Console е нужна преди реално приемане. **Тези настройки не са приложени автоматично**, защото няма предоставен акаунт/платежно одобрение.

Google SDK получава от браузъра предоставения референтно ограничен ключ, без обратен прокси за Google's 3D съдържание. SDK се добавя динамично към страницата **само след** потребителско действие и остава извън PWA service worker cache. Google логото и атрибуциите остават видими в оригиналния Google Maps контрол.

## Разходи

Услугата `3D Maps / Immersive Maps` се отчита отделно от OSM игралните улици; има разходи на зареждане според тарифата на Google. Актуалните стойности и free usage cap проверявай в:
https://developers.google.com/maps/billing-and-pricing/pricing

Създаване на режима и самата конфигурационна заявка не стартират платена 3D карта. Уеб разработката **не** гарантира нулева стойност, след като включиш API за публично използване. Трябва да наложиш квоти и мониторинг.

## Инженерни и юридически граници

- Не се заобикаля Google EEA HTTP 403 за Map Tiles API.
- Не се изтеглят масово, архивират, прекодират, скрейпват или прехвърлят Google текстури и модели в Github, Render или собствения Three.js енджин.
- Не се премахват Google Maps логотипът и атрибуциите.
- Не се твърди идентична 3D визуализация на всяка улица или работещ SDK без реален Google Cloud ключ.
- Съществуващите QR, OSM София/Пловдив, 10-player authoritative WebSocket, W/A/S/D/Space и телефонно управление остават независимо използваеми.

## Локална QA проверка

```sh
npm ci
npm run check
npm run qa:immersive3d
npm test
npm run pages:build
```

Release gates: GitHub CI/Pages зелени на точния SHA, Render deployment `live` на същия SHA и публична проверка на `/api/immersive3d/config` с `enabled:false` преди реална платена конфигурация. За production-enable изискваме отделна проверка на ключ, квота, разходи, официално EEA разрешен Maps JavaScript 3D режим, фактическо 3D покритие и видима атрибуция на устройства.
