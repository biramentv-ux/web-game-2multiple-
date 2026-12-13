# Dyrak Racing — Stage 12: Chaos физически контакти и native Unreal към реалния 10-местен мултиплейър

**13 декември 2026 г. | Unreal Engine 5.9 Preview 2 | DyrakARMYS / RTX 3090 | самостоятелен QA клон**

Зависимости: Stage 11 PR #85 → Stage 10 #84 → Stage 9 #83 → предишните Unreal PR #82/#81/#80/#75/#74/#73/#72. **Не сливайте този Draft PR в main или в GitHub Pages**, преди да са проверени предходните етапи, актуалният GitHub CI и реалните колизии/мрежови устройства. Шестте съществуващи Unreal Editor процеса останаха включени.

## Сигурна архитектура

Chaos Vehicles Plugin се активира **само за изолирания Unreal пилот**, с компилационни зависимости `ChaosVehicles`, `PhysicsCore`, `WebSockets` и `Networking`/`Sockets`. Публичният `server.js`, физичният симулатор, WS протоколът, OSM координатите, картите, anti-cheat, автомобилните настройки и browser/PWA контролите **не са променяни**.

Добавени са 3 независими модула:

1. `ADyrakChaosCarRig : AWheeledVehiclePawn` + `UDyrakChaosFrontWheel`/`UDyrakChaosRearWheel` с истинските UE5.9 ChaosVehicles типове, четири bone имена `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, радиус 34 cm, предно завиване, задно задвижване, предна и задна спирачка, suspension max raise/drop. **Fail-closed:** ако не съществуват проверен `SK_CarConceptDriveRig` и `PHYS_CarConceptDriveRig`, или липсват четирите действителни скелетни кости, симулацията НЕ стартира. Предишният 97-мешов статичен CarConcept **не може да се представя за скелетно физическо шаси**. Компилацията е успешна, но **пълното wheeled автомобилно окачване не е реализирано и няма положителен runtime wheel-suspension тест**.
2. `ADyrakChaosCollisionQA` в реална `/Game/QA/SofiaChaosContacts_VisualOnly` Unreal сцена. Тя чете точния SHA-защитен пътен сегмент от София Център (`tile_n1_n1.json`), отказва мостове и тунели, построява тесен **QA-only плосък физичен пътен колайдер**, синтетична тестова преграда и **динамично физично шаси 1400 kg** чрез `UBoxComponent`. Физиката се изпълнява от действителния Chaos solver: `SetSimulatePhysics(true)`, `AddImpulse`, `OnComponentHit`. Височината е приблизителна по Copernicus GLO-30 DSM, **не геодезически потвърден deck**. Преградата **не е обект от действителната улица**. Има само QA физичен контакт, **не server-authoritative gameplay collision**.
3. `ADyrakAuthorityBridgeQA` в реална `/Game/QA/SofiaAuthorityBridge_VisualOnly` сцена. Native `FWebSocketsModule` клиент се свързва само към `ws://127.0.0.1:<епизодичен порт>/ws` на **истинския, непроменен Node server.js**. Изпраща само протоколни `join` и монотонни `input` със `seq`; никога клиентски координати/щети/скорост. Проверява `serverTick`, `inputAck`, `mapId='sofia-osm'`, десет валидни идентификатора на автомобили и **изрично `status='racing'`**. Девет чужди автомобила се визуализират като безколизионни, безрепликационни `AStaticMeshActor` призрачни обекти, чиято позиция идва само от сървъра. Самият QA bridge не е production клиент, няма reconnect/resume, и не синхронизира Chaos с авторитетния 6DoF сървърен симулатор.

## Реални независими runtime тестове на RTX 3090

### 1. Chaos contact solver — **PASS**

Реално Unreal 5.9 `-game -nullrhi -unattended -dyrak-chaos-contact-qa` зарежда `SofiaChaosContacts_VisualOnly`. Проверен пътен сегмент: ширина **5,80 m**, дължина **73,85 m**, в клетка `-1:-1`. Динамичното QA шаси получава истински Chaos импулс `3 000 000 kg·cm/s`, спира при физичен удар с тестова преграда и има регистрирани контакти с пътя.

- **1400 kg динамично тяло**, `UBoxComponent` регистриран и `sim=1`.
- **562 реални събития за контакт** с път и преграда, включително `QA_BARRIER` с нормален импулс **1 731 894,04** в Unreal физични единици.
- Преместване **1248,6 cm**; истинските Unreal runtime markers: `DYRAK_CHAOS_COLLISION_QA_PASS` и `DYRAK_CHAOS_COLLISION_HEADLESS_RESULT_PASS`.
- [Шест реда точно извлечено оригинално Unreal runtime доказателство](evidence/stage12-chaos-contact-source-qa.log), SHA-256 `750a82592cf567c604967787b8c9a00b4bc6c6e73303135c6e66971064ac5d72`.
- Тестът доказва **реални контакти**, **не твърди** пълна мрежова колизия, колесно окачване или геодезически точен пътен настилков профил.

### 2. Същият Node authoritative server + native Unreal — **PASS**

Реално изолирано изпълнение чрез `node scripts/qa_native_unreal_authority.cjs <UnrealEditor.exe> <Stage12 .uproject>` с `NODE_PATH` към вече инсталирания `ws`, без нов сървърен fork, без външен интернет и със слушане само на **127.0.0.1**. Test harness създава **1 Node хост, 8 Node клиента бота и 1 истински native UE5.9 WebSocket клиент**. Стартира `sofia-osm` стая за 10 играчи, преминава `waiting → countdown → racing`; server-owned physics 60Hz, state snapshots 15Hz (последните са валидирани и в оригиналния `server.js`).

- UE `DYRAK_AUTHORITY_WELCOME_VERIFIED`, room code/opaque ID съвпадат, **resume token не се логва**.
- Native Unreal `DYRAK_AUTHORITY_NATIVE_WS_PASS`: **15 валидирани racing snapshots, 10 автомобила, 9 безколизионни remote visuals, inputAck=60**, последен `serverTick=1344`. Единствен авторитет за позицията остава Node сървърът.
- Независимият host test harness отчита **39 racing snapshots**, приет inputAck **71**, 10 автомобила и детекция срещу spoofed `x=999999` и `z=-999999` клиентски координати. Той проверява, че сървърът игнорира подадената от клиента позиция, вместо да я третира като истинска.
- [Inspectably structured native + server 10-client real-run JSON](evidence/stage12-native-authority-live-10client-qa.json), SHA-256 `582f3b5268f5f54f80e7c736d449c8328c247ac9890609ece82dff4b231246d2`.
- **Ограничение:** всичките 10 сокета са на един Windows компютър, не 10 реални телефона; не са проверени мобилни връзки, reconnect при packet loss, signing или 30-минутно soak тестване. Native bridge все още е еднопосочен QA consumer на сървърните snapshots, а не production клиент със съпоставена Chaos/Node физика.

### 3. Сигурност, регресия и възпроизводимост

```bash
node --test tests/unreal_stage12_chaos_authority.test.js
node --test tests/unreal_sofia_native_drive.test.js tests/unreal_sofia_city_visuals.test.js
node unreal/tools/export_verified_sofia_city.cjs --check
node unreal/tools/export_sofia_architecture_evidence.cjs --check
node unreal/tools/export_verified_plovdiv_city.cjs --check
```

- Unreal `DyrakRacingUEEditor Win64 Development`: **успешна реална C++ компилация**, включително ChaosVehicles и WebSockets модули.
- Изходният София OSM пътен граф SHA-256 `d907c92a6dd962b5e85cb4c9cc892f416cbbe5e6d401ea178abcd4c6e1ba8f4f`, 1119 клетки, 101293 каталогизирани сгради; Пловдив 470 оригинални клетки. Нищо от географските данни не е редактирано.
- **Чуждата конзолна сесия и шестте работещи Unreal Editor процеса не се спират** при компилации, инспекция и QA. Само новите краткотрайни Unreal `-game` QA процеси се затварят след тестовете.
- Машинният `unreal/DyrakRacingUE/Config/DefaultEngine.ini` може да бъде автоматично пренаписван от редактора и да съдържа локални параметри/токен. **Не се комитва**, също както `DefaultInput.ini`, логове с пълни WebSocket пакети или всякакви credentials.

## Следващи истински блокери преди production

1. Лицензиран/проверен **CarConcept SkeletalMesh + PhysicsAsset**, реално свързани четири кости на колелата, wheel slip, spring/damping, wheel traces и контролирано каране в Unreal PIE. В момента Chaos Vehicles класовете се компилират, но не могат да стартират реален модел без тези assets.
2. Физически правилен road deck, lane width, kerbs, bridges, tunnels, ground-classified DTM, независим колизионен одит и съответствие на резултата със сървърния 60Hz симулатор; текущите QA контакти са върху отделно създадена равна тестова площадка, която е географски закотвена, не действителна сканирана улица.
3. Native network reconnect/resume и identity protection, input prediction/reconciliation, anti-cheat и сравнимост на клиентските Chaos ефекти със server-owned physics; QA WebSocket bridge изрично **не разрешава** UE да определя координати на другите участници.
4. 10 физически устройства × 30 min, packet loss/reconnect, Low/Med/High/Ultra визуални профили, профилиране на физика/ресурси/памет/GPU и Unreal release packaging/security.

**Този Stage 12 е завършен като проверим изолиран QA етап** (Physics Contact PASS + native 10-client Authority PASS), не като завършена публична Chaos Vehicle състезателна игра. Старата браузърна игра и `main` остават непроменени.
