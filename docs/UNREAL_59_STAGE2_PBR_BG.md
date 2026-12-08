# Dyrak Racing — Unreal 5.9 Preview 2 / Етап 2: едностранна OSM геометрия, PBR и CarConcept LOD

Дата: 08.12.2026. Начален `main`: `e33ff2331516ec0b806da791b2f1f4921ea54a03`.
Изолиран клон: `feat/unreal-stage2-pbr-winding`.
Проект: `unreal/DyrakRacingUE` (native UE 5.9 Preview 2, CL 60738873).

## Действително изпълнено

- Създаден е отделен Git worktree; публичният Web клиент, PlayCanvas,
  сървърът и местоположенията/пътната мрежа на София и Пловдив НЕ са променени.
- В `DyrakVerifiedTileActor.cpp` са премахнати двойно подаваните триъгълници.
  Подават се само `{ Base, Base + 2, Base + 1 }`, без обратния набор.
  Географските координати и параметрите на терена остават от същия
  удостоверен source tile; няма колизии или физика.
- `RenderSection` зарежда `/Game/Materials/M_Terrain` и
  `/Game/Materials/M_Asphalt` като отделни native Unreal материали;
  UV се проектират с цикъл 4 m. При липсващ материал има безопасен
  fallback и предупреждение, но НЕ промяна на картата.
- `unreal/tools/create_preview_pbr.py` чрез Unreal 5.9 Python/MaterialEditingLibrary
  реално генерира и записва два `.uasset` файла. Всеки използва PBR
  `Base Color`, `Roughness`, `Metallic`, `Specular`, двустранността е OFF.
  Това са **основни процедурно оцветени PBR материали** без външни
  фототекстури, нормалови карти и детайлни шейдъри. НЕ AAA качество.
- Истинската Unreal 5.9 Win64 Editor C++ компилация мина `Succeeded`.
- Истински Play-In-Editor тест в изолирания QA Editor потвърди
  **512 теренни и 644 пътни триъгълника**, без грешки за липсващи PBR
  материали. Двата са реално видими като отделни настилки.
- Реален PNG кадър от локалния Unreal MCP `CaptureGameViewport`:
  `docs/evidence/unreal-stage2-pbr-qa.png`, **1013×550**, 409 460 байта,
  SHA-256 `f905140397abcf14c911e6c254a0b52d325cfab54e6dc6fe303a53ba6d1855c3`.
- `CarConcept_LOD1.glb` с оригиналния pin-нат SHA-256 е импортиран
  чрез Unreal Interchange, без Python грешка, в:
  **97 Static Mesh, 29 материала, 14 текстури**, общо 140 native assets
  (прибл. 17.69 MiB). Оригиналният asset: © 2024 Darmstadt
  Graphics Group GmbH, Eric Chadwick, **CC BY 4.0**. Удостоверено
  от `carconcept-manifest.json`; точната атрибуция е и в
  `Content/Vehicles/CarConcept/ATTRIBUTION.txt`.
- **Импортът НЕ означава сглобен 3D автомобил.** Настоящият GameMode
  все още показва неподвижен куб; 97-те mesh компонента трябва да се
  сглобят чрез точната glTF node йерархия/трансформации и да се
  валидират визуално преди замяна на куба.
- За независимо QA старият UE Editor остава на локален MCP :8000;
  новият temporary Editor използва :8001, стартиран в отделен worktree.
  След screenshot той е затворен; не е спиран Unsloth Studio/моделът.

## Измервания, тестове и ограничения

| Проверка | Реален статус |
| --- | --- |
| Native UE 5.9 Preview 2 C++ Editor build | PASS |
| Python материално генериране чрез UE commandlet | PASS; 2 валидни assets |
| GLB pin-нат SHA-256 + лиценз | PASS |
| GLB native Unreal Interchange импорт | PASS; 140 assets |
| Реален PIE терен + асфалт и screenshot | PASS |
| Node контрактни тестове за рендер, лиценз и evidence | 7/7 PASS |
| Пълна regression suite (`npm test -- --test-concurrency=2`) | 292/292 PASS |
| `npm run check` | PASS |
| `npm audit --audit-level=moderate` | 0 уязвимости |
| `npm run pages:build` | PASS, без deploy |
| GitHub CI на новия SHA | Предстои след push; НЕ е валидиран |
| Low/Medium/High/Ultra спрямо физика | Инвариант непроменен; UE не е native функционален клиент |
| FPS/frame time/GPU/CPU/RAM на RTX 3090 | НЕ Е валидирано независимо |
| Каросерия, gameplay controls, WebSocket snapshots | НЕ са интегрирани |

**GPU ограничение:** по време на двата едновременни UE процеса и активния
Unsloth модел сумарният VRAM usage достигна около **23 975 MiB / 24 576 MiB**.
Това НЕ е изолирано измерване на Unreal FPS/VRAM. Новият QA Editor е
затворен контролирано, старият UE Editor и Unsloth са запазени.
Не започвайте още един тежък GPU benchmark при активен AI модел,
без свободен VRAM headroom или контролиран отделен тестов прозорец.

## Следващи приемателни критерии

1. **CarConcept assembly:** точна 97-node glTF йерархия с преобразуване
   на осите/метри→cm; visual viewport QA, проверка на лицензите,
   static placeholder заменен само след доказан целия автомобил.
2. **PBR 2:** истински licensed texture sets за асфалт/почва,
   нормалови/roughness карти, тънка маркировка, LOD/mesh optimization,
   мостове и слоеве fail-closed. Само renderer файлове.
3. **Performance:** при неконкуриращ GPU товар измерете `stat fps`,
   `stat unit`, `stat gpu`, GPU/CPU/RAM/VRAM и frame time P95/P99
   в сравнима сцена на RTX 3090; потвърдете Low/Med/High/Ultra
   без промяна на physics/network outcomes.
4. **Gameplay parity:** отделна фаза с read-only server snapshot bridge,
   WASD/Space/mobile, physical 10 phones × 30 min soak, security review.
   Не променяйте authoritative WebSocket, античийт, OSM/GPS,
   collisions или физика без отделно разрешение.
5. **Release gate:** успешен GitHub CI и security за точния head SHA,
   независима рецензия и изрично разрешение преди сливане/production.
   Без промени по Pages/DNS. Никакъв заявен GTA 6 parity.

Бележка: пълната пътна карта от 06.12.2026 не е достъпна изцяло в
този worktree. Тук са документирани само проверени изисквания и етапи.
