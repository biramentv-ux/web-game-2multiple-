# Dyrak Vector Garage · баиду Unlimited-SVG

## Решение: полезно за векторни игрови ресурси, не за 3D енджина

Оригинален източник: https://github.com/baidu/Unlimited-SVG

- **Upstream commit:** `7dca319d1a34bf09476d76dbb88163508fcc9793` (1 декември 2026 г.).
- **Upstream лиценз за кода:** MIT, © 2026 Baidu. Модел: https://huggingface.co/baidu/Unlimited-SVG (виж лиценза на конкретната версия).
- **Механизъм:** локално преобразуване на собствено PNG/JPEG/WebP изображение до редактируем SVG. НЕ е библиотека за 3D автомобили, реални сгради, физика или OSM карти.
- **Приложения:** авторски гаражни емблеми, икони, HUD графика, значки. Изпълнението е **само на компютър при изрично извикване**. Публичният клиент НЕ изтегля моделни тежести, не стартира PyTorch и не изпраща изображения.

## Какво е реализирано

1. `scripts/run_unlimited_svg.cjs` е изрично opt-in обвивка за оригиналния `infer_hf.py` от конкретен commit. Отказва непознат SHA и локални промени по Python скрипта. Задължително изисква `--approve-remote-code` и `--confirm-rights`.
2. `scripts/svg_safety.cjs` е строг XML/SVG cleanroom импортер, с allowlist на SVG геометрия, градиенти, цветове, линейни трансформации и текст. Отхвърля `script`, `foreignObject`, `image`, `DOCTYPE`, XML entities, външни URL, опасен `style`, вградени скриптове и твърде сложна геометрия.
3. `scripts/vector_badges.cjs` проверява и записва само вече одобрени ресурси, с SHA-256, attribution и потвърдено право върху входното изображение.
4. `public/vector_garage.js` работи само с този локален, same-origin каталог. Емблемата се показва в гаражния интерфейс **и в HUD**; предпочитанието е локално и няма ефект върху играчите, мрежата, физиката, сцеплението и OSM.
5. Първата емблема **DYRAK Racing Crest** е оригинална примерна SVG илюстрация, а не резултат от AI inference. Няма претенции за извършено локално пускане на модела.
6. GitHub Pages и Capacitor build проверяват SHA-256 и XML безопасността **преди** публикуването. PWA кешира единствено изрично одобрените SVG; няма мрежов inference.

## Използване на готова SVG графика (веднага работи)

Генерирай `output.svg` с Unlimited-SVG или го подготви в своя редактор. След проверка на авторските права върху входната снимка:

```sh
npm ci
npm run svg:import -- --input ./output.svg --id my-racer-logo --title "My Racer Logo" --credit "Original artwork: owner" --confirm-rights
npm run svg:verify
npm run svg:qa
npm run pages:build
```

В играта отвори **VECTOR GARAGE**, избери емблемата и тя ще се появява в гаража и в HUD. Модифицираните или опасни SVG се отхвърлят, а не се зареждат с риск за играчите.

## Използване на действителния Baidu модел локално, отделно от играта

**Официалната документация е за x86-64 Linux, NVIDIA GPU и BF16**. Компютър с Windows изисква подходяща Linux/WSL2 среда, драйвери и достатъчно VRAM. RTX 3090 24 GB е логичен кандидат, но **не е бенчмаркван/стартиран с тази интеграция**. Инсталацията на голям AI модел и качването на резултатите не са част от CI, Render, Pages или телефона.

След преглед на `infer_hf.py` и използвания Hugging Face model code:

```sh
git clone https://github.com/baidu/Unlimited-SVG.git
cd Unlimited-SVG
git checkout 7dca319d1a34bf09476d76dbb88163508fcc9793
# Използвай указанията за Python 3.12, uv, PyTorch, Transformers
# и BF16 CUDA от upstream README.
```

После от корена на **Dyrak Racing** (Linux или WSL2):

```sh
npm run svg:run-model -- \
  --repo /path/to/Unlimited-SVG \
  --python /path/to/.venv-svg-hf/bin/python \
  --input /path/to/my-own-image.png \
  --id custom-badge \
  --title "Custom Racing Badge" \
  --credit "My original image" \
  --confirm-rights \
  --approve-remote-code
```

Забележка: `trust_remote_code=True` изпълнява код от модела при зареждане. Това не е безопасно за автоматично стартиране на общ сървър. Изисква изолирана среда и ръчен преглед на конкретния код/ревизия. Генерираният SVG не наследява автоматично правата върху входното изображение, когато то е чуждо.

**Моделът трябва да е инсталиран отделно.** Няма bundle на теглата към GitHub Pages, Render, Android или iOS. Поради строгата защита някои AI SVG резултати ще се откажат (например SVG с външни изображения, стилове, filters или сложни CSS); те трябва да се преработят ръчно и импортират отново.

## Инженерни граници

- Векторните емблеми са само визуални. Не се ползват за реконструкция на реални улици, трамваи или лицензирани снимки от Google Maps.
- Няма prompt injection или изпълнение на чужд HTML/JS при зареждането на SVG.
- Всеки бъдещ модел и upstream релийз изисква нов SHA pin и повторен преглед.
- Качеството на генерираното SVG и производителността на Baidu на RTX 3090 се измерват отделно.
- Емблемата не се синхронизира между устройствата и не е видима за другите играчи.
