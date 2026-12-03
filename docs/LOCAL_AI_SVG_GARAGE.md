# Dyrak Racing: локално AI → безопасен SVG → гараж / HUD

## Обхват

Това са **2D илюстрации**, а не 3D модели или скинове за автомобила. Сървърът, физиката, мрежовите състезания и 3D GLB файловете остават без промени. Първите 3 включени SVG файла са оригинални примерни векторни илюстрации, а не AI генериран резултат.

- Източник: локален модел, който връща SVG текст, или локален SVG файл.
- Строг входящ филтър: позволени само `svg`, `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polygon`, `polyline` с ограничени числови и цветови атрибути.
- Забранени: JS, събития, DOM код, XML entities/DTD, `foreignObject`, `image`, CSS, филтри, `use`, външни URL, анимация, вложен SVG, текстови възли.
- Изход: каноничен файл до 90 KB в `public/assets/garage/<car>.svg`, с SHA-256 в `manifest.json`.
- Проверка: `npm run assets:garage:check`. Също се извиква от `npm run check`, Native bundle и GitHub Pages build.
- Показване: `public/garage_art.js` чете **само** локалния манифест и задава проверени относителни пътища за `<img>` в гаража и състезателния HUD. Няма `innerHTML` или изпълнение на SVG в DOM.

## Windows / Unsloth с локален SVG файл

Моделът може да е зареден в Unsloth или друг съвместим локален runtime. Запиши само SVG XML във файл без Markdown кодови огради.

```powershell
npm ci
npm run assets:garage:publish -- --vehicle street-fox --input .\generated\street-fox.svg
npm run assets:garage:check
npm run pages:build
```

## Генериране чрез локален OpenAI-compatible inference сървър

Ако GGUF моделът е зареден в локален inference server с `/v1/chat/completions`, може да се използва този адаптер. **Unsloth сам по себе си не гарантира работещ HTTP endpoint.** Не изпращай резултатите през външна услуга.

```powershell
npm run assets:garage:publish -- --vehicle aero-r --model local-model --endpoint http://127.0.0.1:8080/v1/chat/completions
npm run assets:garage:check
```

Адаптерът приема само `http://localhost`, `http://127.0.0.1` или `http://[::1]`, със строго фиксиран endpoint. Идентификаторът на модела трябва да съвпада с този на заредения локален сървър. Неуспешна генерация или неразрешен SVG **не променят публикуваните файлове**. Резултатът не се публикува автоматично: нужни са преглед на визуалното качество, проверка на лицензите на модела и на входните данни, code review, зелен CI и merge.

## GitHub Pages и мобилни приложения

SVG файловете и манифестът се копират като първостепенни статични ресурси. Относителният път `assets/garage/...` е съвместим както с Render (`/`), така и с GitHub Pages (`/web-game-2multiple-/`) и с Capacitor. Генерирането **никога не се изпълнява** в GitHub Pages или в браузъра на играча. GitHub Pages продължава да използва съществуващия Render backend за реалния мултиплейър.

## Контролен списък за приемане

1. Опитай SVG с `onload`, `script`, `foreignObject`, `image href`, CSS/URL, entity и вложен SVG: всички се отхвърлят.
2. Промени един байт в публикуван SVG без актуализиране на манифеста: build-ът трябва да откаже.
3. След избор на автомобил, гаражната илюстрация се сменя; в HUD остава реално избраният (притежаван) автомобил.
4. Провери GitHub Pages с URL под `/web-game-2multiple-/`, мобилен viewport и изключени външни ресурси.
5. Нито една графика не е обещание за 3D обект, готов AI модел, подписан релийз или завършено функционално покритие.
