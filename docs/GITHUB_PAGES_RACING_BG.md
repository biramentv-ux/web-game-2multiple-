# Dyrak Racing на GitHub Pages (статичен клиент)

**Игра:** https://biramentv-ux.github.io/web-game-2multiple-/

**Мултиплейър backend:** https://dyrak-racing-multiplayer.onrender.com

## Реално разделение на отговорностите

GitHub Pages обслужва само статичните HTML, CSS, JS, glTF/GLB,
икони и PWA файлове. Сървърът в Render продължава да изпълнява
WebSocket стаите, авторитетната 6DoF физика, движението, трафика,
картата/OSM тайловете и проверките на клиентския вход.
Самото публикуване на GitHub Pages **не мигрира** multiplayer state.
Сървърният трафик се осъществява през HTTPS и WSS.

Източникът `public/` е написан за Render/native с пътища, които
започват от `/`. Поради project-site префикса
`/web-game-2multiple-/` директното копиране в GitHub Pages не работи.
`scripts/build_github_pages.mjs` копира източника в
`dist/github-pages` и пренаписва **само** локални root-absolute
пътища, които съответстват на налични файлове; API и WS пътищата
не се променят. Оригиналният Render/native код остава непокътнат.

Build-ът пакетира pinned Three.js локално, glTFLoader, MeshBVH и
Postprocessing, официалния CC BY 4.0 Khronos CarConcept GLB
(11 778 688 bytes, SHA-256 `c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b`),
неговия проверен лиценз, PWA manifest със scope точно за проекта,
и Service Worker под `/web-game-2multiple-/sw.js`.
GLB е опционален и **не** се pre-cache-ва при зареждане на играта.

## Публикуване

1. В GitHub отворете **biramentv-ux/web-game-2multiple- → Settings → Pages**.
2. **Build and deployment → Source → GitHub Actions**. Това е
   еднократната настройка, ако GitHub Pages не е бил активиран.
3. Сливане в `main` или **Actions → Publish Dyrak Racing to
   GitHub Pages → Run workflow** стартира проверките и статичния export.
4. Изчакайте **и двата jobs** (`build`, `deploy`) да приключат успешно.
   Само зелено `build` без зелен `deploy` **не** означава, че играта е публикувана.
5. Отворете адреса по-горе. Проверете
   `/web-game-2multiple-/deployment-info.json` за exact `gitSha`.
   Ако Render все още използва стар commit, backend може да не е
   напълно съвместим с новите клиентски функции. Render продължава
   да публикува отделно и **не се сменят** DNS или други услуги.

Ако Pages не е конфигуриран, `actions/configure-pages@v5` или
`actions/deploy-pages@v4` могат да откажат публикуване. Това е
изрично блокиращ статус, а не повод да обявим публичен URL за работещ.

### Локална проверка

```bash
npm ci
npm run check
npm run geo:qa
npm test
npm run pages:build
# dist/github-pages/ е готов статичен артефакт
```

Не отваряйте файловете с `file://`; използвайте статичен HTTP
сървър с mount на `/web-game-2multiple-/`.

## Мрежова сигурност и QR

`public/runtime.js` разпознава Pages **само** при едновременно
съвпадение на HTTPS, хоста `biramentv-ux.github.io` и
префикса `/web-game-2multiple-/`. При този origin тя изгражда
HTTPS API URL и WSS WebSocket URL към съществуващия Render,
без да чете `backend` от URL query. Публичните read-only API
приемат CORS само от точния origin `https://biramentv-ux.github.io`,
не от всеки `*.github.io` хост. WebSocket е отделен протокол,
не се управлява от HTTP CORS.

QR се генерира от съществуващия endpoint, но със стриктно
allowlist-нат `frontend=github-pages`. QR кодът показва
`https://biramentv-ux.github.io/web-game-2multiple-/?room=NNNNNN`.
Не се разрешават произволни външни target URL адреси.

## Задължителни acceptance тестове

- Проверете HTTP 200 за `index.html`, `game.js`,
  `vendor/three.module.js`, `assets/cars/CarConcept.glb` и
  `assets/cars/carconcept-manifest.json` в Pages поддиректорията.
- Създайте стая; проверете CORS на `/api/maps`, WebSocket `/ws`,
  QR покана на второ устройство и reconnect до 45 секунди.
- Проверете QWERTY W/S/A/D + Space и телефонните педали/R.
- Проверете 3 CarConcept варианти в браузър, fallback при offline и
  отзивчивостта на мобилния UI.
- Измерете FPS/P95, GPU памет и температура на реални телефони,
  плюс 10 телефона x 30 минути за multiplayer acceptance.
- Проверете CC BY 4.0 credit и отделното третиране на Khronos марките.

**CI тестовете валидират генерирания статичен артефакт и локалния
WebSocket протокол, но не заместват физически устройства,
бенчмаркове или публична визуална проверка.**
