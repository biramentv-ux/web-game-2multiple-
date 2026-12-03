# Khronos CarConcept: проверен 3D модел в Dyrak Racing

## Състояние и ограничения

Официалният концептуален автомобил **Car Concept** е допълнителен
визуален модел в **DYRAK VISUAL LAB**. Изборът е изричен:
стандартният DYRAK автомобил и неговата 6DoF физика остават по
подразбиране. CarConcept не се зарежда при стартиране на страницата и
не променя колите на останалите играчи или сървърната физика.

Трите материални варианта са:
- Carmine Candy
- Pearly Swirly
- Torched Graphite

Моделът е от официалния Khronos Group glTF Sample Assets:
https://github.com/KhronosGroup/glTF-Sample-Assets/tree/e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea/Models/CarConcept

Използваме **glTF-Binary/CarConcept.glb** (11 778 688 bytes), а НЕ
компресирания GLB вариант (10 267 996 bytes), който изисква
несъвместим декодер. Git blob SHA-1 на оригиналния файл:
`c0f38c989a78cc4ba63253b5338705e0afb0142f`.
Импортът изчислява допълнително SHA-256 и го записва в
`carconcept-manifest.json`. Избраният модел се зарежда само
от локалния `/assets/cars/CarConcept.glb`, след проверка на
източник, произход, размер, кодеци, брой триъгълници и WebCrypto SHA-256.

## Условия за ползване

**Автор на модела и текстурите:** Eric Chadwick,
© 2024 Darmstadt Graphics Group GmbH.

**Лиценз:** Creative Commons Attribution 4.0 International
https://creativecommons.org/licenses/by/4.0/

**Логата Khronos и 3D Commerce** са търговски марки и
това разрешение за модел/текстури не предоставя търговска марка,
съгласие за употреба на брандинг или официално одобрение.
Khronos Group не спонсорира Dyrak Racing. Преди търговски релийз
трябва да се прегледа употребата на лога и евентуално да се
заменят с първоначално авторски елементи при подходящо разрешение.

Лицензът на CarConcept **не е CC0** и моделът не трябва да се
добавя към `public/assets/urban/manifest.json`, предназначен
само за проверени CC0 градски елементи.

## Изпълнение и тестове

```bash
npm ci
npm run assets:carconcept:verify
npm run check
npm test
```

Импортът в GitHub Actions е еднократен процес с фиксиран upstream
commit и двоен хеш. Не се копират неразрешени ресурси, не се
ползват външни GLB адреси по време на игра, а PWA **не**
предварително зарежда големия файл в app-shell cache.

Използва се оригиналната съществуваща логика за визуални
автомобили и нормализиране до размерите на DYRAK car collider.
Тестовете проверяват лиценз/търговски марки, хешове,
валиден GLB и трите материални варианта, HTTP MIME и
пакетиране за Capacitor. След интеграцията са нужни ръчни
снимки/video QA на браузър и физически iOS/Android устройства.
Не се заявява FPS сертификация само от успешен CI.
