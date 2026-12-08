# Dyrak Racing — Unreal 5.9 Preview 2 / Етап 3: реално сглобен CarConcept

Проверка: **08.12.2026**, Windows DyrakARMYS, RTX 3090.
Публичен GitHub `main`: `e33ff2331516ec0b806da791b2f1f4921ea54a03`
(не е променян). Първоизточник на този STACKED клон: Stage 2,
`a20e5ad43993a8520d81ac7b7678529ff0a16ce0` в Draft PR #72.
Нов клон: `feat/unreal-stage3-carconcept-assembly`.
Този документ не претендира за пълната недостъпна пътна карта от 06.12.2026.

## Реално завършено

1. **Оригинален CarConcept LOD1 glTF**: криптографска проверка на
   `public/assets/cars/CarConcept_LOD1.glb`, SHA-256
   `05cefa873c9ae55caffc8f114e472508eece5341dea00fd1788948c1eff67f81`.
   Оригинал: Eric Chadwick / © 2024 Darmstadt Graphics Group GmbH,
   **CC BY 4.0**, включително търговските обозначения на Khronos.
   Съществуващият Unreal Interchange импорт от Stage 2 съдържа точно
   **97 Static Mesh, 29 материала и 14 текстури** и атрибуцията им.
2. **Точна възлова структура**: `unreal/tools/build_carconcept_hierarchy.cjs`
   валидира и експортира 101 glTF възела, 100 отношения родител–дете,
   97 индивидуални mesh asset paths и физически преобразувани локални
   трансформации, без пропуск на колело, врата, капак или волан.
   Изходният manifest е `Content/Vehicles/CarConcept/carconcept_hierarchy.json`.
   Генераторът поддържа `--check` за детерминистичност.
3. **Съвместимост с Unreal Interchange**: реалните UE5.9 read-only
   mesh bounds доказаха, че **импортираните mesh vertices вече са в
   общи глобални координати**. Например внесеният
   `CarConcept_LOD1_node_84` от предно ляво колело има център
   приблизително (97.55, 148.57, 38.38) cm, което съвпада с
   world позицията му от glTF. Следователно механичното повторно
   прилагане на transforms би повредило модела.
   `ADyrakCarConceptAssemblyActor` изгражда 101 SceneComponent
   възлови трансформации и компенсира веднъж натрупаната позиция
   чрез `NodeWorld.Inverse()` само на съответния визуален mesh.
   Така частите са сглобени, а родителските pivots са запазени.
4. **Fail-closed защита**: актьорът отказва липсващ/подменен
   source SHA, лиценз, възел, mesh или невалидна трансформация.
   `UStaticMeshComponent` е с `NoCollision`, без overlap и
   navigation impact; няма физика, input, WebSocket, multiplayer или
   anti-cheat. Няма достъп до OSM/GPS/world coords от този актьор.
5. **Истински UE5 C++ build:** `DyrakRacingUEEditor Win64 Development`
   **Succeeded** след добавяне на актора и проверката на parent links.
6. **Истински Play-In-Editor**: в изолиран QA Editor с локален
   `127.0.0.1:8002/mcp`, логът показва
   `Dyrak CarConcept visual assembly: nodes=101 meshes=97 collisions=off networking=off`,
   без грешки за модел/mesh; реалният OSM терен се зарежда с
   **512 terrain/644 road triangles**, PBR от Stage 2.
   Автомобилът се вижда **цял**, червен и на пътната настилка.
7. **Реална екранна снимка:** `docs/evidence/unreal-stage3-carassembly-qa.png`,
   **1013×550**, **421422 байта**, SHA-256
   `be5884e58c151fc053ce62c451466ca173b85141a6e93c087de0815f966fe375`.
   Това е кадър от Unreal MCP `CaptureGameViewport`, не синтетична
   AI-визуализация.
8. След успешния визуален QA `DyrakPreviewGameMode` е настроен да
   използва сглобения CarConcept **по подразбиране**, а кубът
   е резервен вариант **само при грешка**. Това е визуална,
   статична подмяна в native QA прототипа, НЕ основната Web игра.

## Граници и рискове

- При теста Unsloth Studio и старият UE Editor работеха едновременно;
  преди втория редактор са били свободни ~2171 MiB VRAM, при
  CarConcept PIE общото използване е достигнало ~24003 MiB.
  **Не е** валиден benchmark на FPS или на използването само от Unreal.
- Новият QA Editor на :8002 е затворен контролирано след screenshot.
  Старият UE Editor на :8000 и Unsloth са оставени работещи.
- Компилираният Unreal актьор не осигурява сам по себе си
  WASD/Space, mobile controls, колизии, движение, client prediction,
  server-authoritative snapshots или multiplayer; всички са все още
  блокиращи пред продукционна миграция.
- Само визуалната архитектура е променена в нов isolated worktree;
  публичната Three.js игра и PlayCanvas пилотът остават непокътнати.
  Няма промени по GitHub Pages/DNS.

## QA gate / следващи доказателства

- [x] Pin-нат SHA-256, лиценз и карта на 101 възела/97 mesh-а.
- [x] Успешна UE 5.9 C++ компилация, реална PIE визуализация,
  недвусмислен кадър, локален MCP порт, без колизии.
- [x] Node CarConcept contract tests **6/6 PASS**; Stage 2 PBR tests **7/7 PASS**.
- [x] Локални: **298/298 PASS** `npm test -- --test-concurrency=2`;
  `npm run check` PASS, `npm audit --audit-level=moderate`
  0 уязвимости, `npm run pages:build` PASS (без deploy).
- [ ] GitHub CI за **точния финален SHA**, независим review и security gate.
- [ ] Измерен RTX 3090 FPS, frame time P95/P99, CPU/GPU/RAM/VRAM
  при изолиран тест, без конкуриращ AI inference.
- [ ] Детайлни лицензирани PBR текстури, отражения, LOD/mesh batching,
  mobile performance gate; OSM road parity и мостове fail-closed.
- [ ] Native gameplay/контроли/авторитетен backend, после физически
  устройства и 10 реални телефона × 30 min soak.

**Merge gate:** Stage 3 следва Stage 2; не се слива в main без
успешен CI/security за същия SHA и изрично разрешение. Никакъв
доказан GTA 6 parity, нито заявена production готовност.
