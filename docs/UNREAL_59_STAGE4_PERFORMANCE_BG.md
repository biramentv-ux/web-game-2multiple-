# Dyrak Racing — Unreal 5.9 Preview 2 / Stage 4: безопасна дистанционна оптимизация на CarConcept

Дата: 08.12.2026.
Базов commit от Stage 3: `8fbb15fcddf4b2dc93df85a2794d4b7963fcd9f9`.
Отделен клон: `feat/unreal-stage4-safe-detail-distance-cull`. Основа за stacked PR: `feat/unreal-stage3-carconcept-assembly` (Draft PR #73), който зависи от Draft PR #72.

## Одит и решение

- Първоначалният CarConcept е **101 glTF възела**, **97 уникални Unreal Static Mesh assets**. Няма дублирани mesh paths, следователно простото `InstancedStaticMeshComponent` без сливане/преработка **не води до реално групиране на draw calls**. Умишлено не сливай частите в един mesh, защото това би компрометирало бъдещата точна артикулация на колелата, вратите и волана.
- `ADyrakCarConceptAssemblyActor` запазва целите 101 pivot възела, 97 MeshComponent, всички материали, original inverse baked transform offsets, без collision, ticks, navigation, input и network.
- Добавено е **engine-native `UPrimitiveComponent::SetCullDistance` само за осем точно позволени дребни елемента** от pin-натото source SHA:
  `BodyWindshieldWipers`, `BodyWindshieldWipersBase`, `InteriorFloormats`, `InteriorPedalAccel`, `InteriorPedalAccelArm`, `InteriorPedalBrake`, `InteriorPedalBrakeArm`, `InteriorSteeringEmblem`.
  Дистанцията по подразбиране е **5000 Unreal cm = 50 m**. Настройва се чрез `DistantCosmeticCullDistanceCm` и се изключва чрез `bEnableDistantCosmeticCull=false` за прецизен сравнителен рендер и бъдещо качество Ultra.
- При **20 m** предвидени рендерирани mesh компоненти: **97/97**. При **60 m**: **потенциално 89/97** (8 могат да бъдат cull-нати). Това е **теоретичен компонентен бюджет**, не измерени draw calls, FPS, GPU натоварване или реален Unreal viewport тест. Mesh с множество material slots може да произвежда повече от един draw call.
- Няма ефект върху Low/Medium/High/Ultra в публичния Web клиент; не са променяни OSM/GPS, пътища, физика, колизии, WASD/Space, мобилни контроли, WebSocket snapshots, multiplayer, anti-cheat, Pages/DNS. Няма промяна на лицензирания източник CC BY 4.0 или оригиналната glTF йерархия.

## Безопасност и текущи измервания

Към проверката на 08.12.2026 г. Windows RTX 3090 24 GiB беше на **100% GPU използване**, с приблизително **723–765 MiB свободна VRAM**, при активни Unsloth Studio/модел и предишен Unreal Editor. **Не е безопасно или методологично валидно да се стартира втори тежък рендер за performance сравнение.** Няма изключване/смяна на Unsloth, нито заявен FPS резултат.

Изпълнени check points:
- `node unreal/tools/profile_carconcept_visibility.cjs` — baseline count 97; потенциален far-view count 89, без измерен render.
- `node --test tests/unreal_car_stage4_lod_contract.test.js` — **4/4 PASS**.
- Native Unreal C++ Editor build — **вж. финалния отчет/PR за изходния код и резултата**.
- Пълен Node multiplayer regression, security audit, pages artifact и точен GitHub CI — **вж. финалния отчет/PR**.
- Няма независима RTX 3090 benchmark matrix или нов визуален screenshot за Stage 4; от Stage 3 съществува реален доказателствен кадър `docs/evidence/unreal-stage3-carassembly-qa.png`.

## Следващи приемателни проверки

1. При свободна GPU памет и липса на конкурентен тежък товар: една и съща камера/OSM сцена, 1920×1080, FPS cap off, warmup след shader cache, два режима `bEnableDistantCosmeticCull=true/false` при дистанции 20 m и 60 m. Unreal `stat scenerendering`, `stat unit`, `stat gpu`, `stat fps`, Unreal Insights; отчет за реални draw calls, P50/P95/P99 frame time, CPU/GPU, RAM/VRAM, 1% lows, screenshots и identically scaled quality settings.
2. Потвърди реалната дистанция на culling с двоен PIE screenshot/Actor Bounds без GPU contention; сравни 101 трансформирани възела, 97 заредени meshes и коректно разположени колела, врати и волан в близък кадър.
3. След доказани резултати добави LOD0/LOD1 mesh assets и batching само за безопасни неподвижни групи, без промяна на pivots и материали. Не обещавай числено ускорение без реални измервания.
4. Production/merge gates: GitHub CI+security за точния финален SHA, independent visual review, лицензова проверка CC BY 4.0, отделно разрешение преди сливане. Stage 4 остава Draft, когато не са изпълнени визуални/perf gates.

## Final local validation (DyrakARMYS, 08.12.2026)

- Real Unreal Engine 5.9 Preview 2 `DyrakRacingUEEditor Win64 Development`: **Succeeded**, 11 build actions, generated editor DLL. MSVC 14.52 advisory only; no build errors.
- `npm ci --no-fund --no-audit`: PASS.
- `npm run check`: PASS.
- `node --test tests/unreal_car_stage4_lod_contract.test.js tests/unreal_car_assembly_contract.test.js tests/unreal_pbr_winding_contract.test.js`: **17/17 PASS**.
- `npm test -- --test-concurrency=2`: **302/302 PASS**, 0 failures.
- `npm audit --audit-level=moderate`: **0 vulnerabilities**.
- `npm run pages:build`: PASS, 104 files in build artifact, **no deployment**.
- `git diff --check`: PASS.
- GPU isolated FPS/P95/P99/rendered draw-call benchmark: **NOT RUN**, due concurrent 100% GPU / only ~0.7 GiB free VRAM and active Unsloth Studio; the preexisting Unreal Editor was not terminated.
- Release gates still pending: independent visual near/far screenshot and measured draw calls/frame times on an idle GPU; exact-head GitHub Actions/security CI and review. **Do not merge Stage 4 until its blocked gates are resolved.**
