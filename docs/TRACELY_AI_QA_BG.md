# Tracely-ai → Dyrak Racing: изолирана AI-agent QA интеграция

**Дата на проверка:** 2 декември 2026 г.  
**Източник:** https://github.com/jwuthri-cloud/Tracely-ai  
**Upstream pin:** `8c5c3d7e4ace9d8e2735049c8cfb8a4d91a6e1d4` (външно GitHub Action)
**Лиценз:** MIT, автор Julien Wuthrich (2026), виж [LICENSE](https://github.com/jwuthri-cloud/Tracely-ai/blob/main/LICENSE).

## Какво представлява

Tracely е **trace-native CI/CD, наблюдение и тестове на AI агенти**, а **не 3D енджин, NPC AI или мултиплейър система**. Той приема OTLP трасета на агент/инструмент/LLM, групира провалите, позволява promotion на истински провал в повторяем regression case, replay и изпълнение на `simulate` сценарии за агент, регистриран с HTTP endpoint. Клиентът му има визуализации за агенти, но те не са игрови NPC.

За Dyrak Racing има смисъл само когато *отделен AI coding/QA агент* работи по проекта, например генерира тестове, адаптира карти, анализира физика или проверява PR-ове. Тогава може да се наблюдава неговото поведение и грешките му да се превърнат в CI проверки.

**Не** вграждаме Tracely в браузърния клиент, физиката, WebSocket протокола или телеметрията на играчите. Няма достъп до въведени шестцифрени кодове, IP адреси, reconnect токени, chat, или gameplay state. Текущият Node.js сървър няма LLM агент endpoint; следователно няма как разумно да се изпълнят агентни сценарии срещу него.

## Реално добавен код

`.github/workflows/tracely-agent-gate.yml` е **opt-in** workflow, който:

1. Стартира само от ръчен workflow dispatch или PR към `feature/dyrak-racing-polyfork-preview`. Не засяга новия GTA Collection `main`.
2. Е **изключен по подразбиране**, защото `vars.TRACELY_AGENT_GATE_ENABLED` липсва. Не създава „фалшиво зелен“ AI тест без endpoint.
3. При включване изисква **HTTPS Tracely URL**, ingest key и точния регистриран агент. Ако нещо липсва, **FAIL**, не `PASS`.
4. Не дава secrets на външни fork PR-ове. Използва минималните GitHub права, необходими за commit status и PR коментар.
5. Използва изрично pinned `jwuthri-cloud/Tracely-ai/.github/actions/tracely-gate` към пълен Git SHA, вместо променливия `@main`.
6. Работи в `simulate` режим и изисква предварително регистриран **реален AI agent HTTP endpoint** и поне един enabled scenario. Tracely блокира непокрити сценарии според upstream поведението.
7. Ползва pinned `tracelyai-sdk==0.0.1` CLI като инструмент, не инсталира Tracely backend в GitHub runner.

## За да стане активен gate

**Необходимо е отделно одобрено самостоятелно Tracely разгръщане.** Upstream full-stack включва FastAPI, Celery, Next.js, PostgreSQL, ClickHouse, Redis и MinIO/S3. Не е създавана облачна услуга или база данни и не са генерирани/записвани ключове в хранилището. За локални тестове upstream има Docker Compose, но `AUTH_MODE=dev` не е подходящ за публичен production.

При наличен защитен Tracely instance, в GitHub Settings → Secrets and variables → Actions:

- **Repository secrets**: `TRACELY_API` (например `https://tracely.example.com`), `TRACELY_KEY` (ограничен ingest key). Не ги записвай в README, CI логове, файли или pull requests.
- **Repository variables**: `TRACELY_AGENT_ID` (точният slug на *регистриран coding/QA агент* със сценарии), `TRACELY_AGENT_GATE_ENABLED=true`. Последната стойност се задава **чак след** готов endpoint, сценарии и verified CI.
- Настрой agent endpoint в Tracely, включи regression сценарии и провери че агентните трасета не съдържат секретни GitHub токени, лични данни, source code от частни репа или диалози на играчи.
- Пусни ръчен workflow, провери fail/pass сигнала. Само след истински зелена проверка постави Tracely status check като required в protected branch rules.

## Кога е полезен и кога НЕ

| Работен процес | Подходящо |
|---|---|
| Локален Qwen/Unsloth coding agent за Rust/C++ или JS генерира промени и работи с инструменти | ✅ Ако инструментът е изрично instrumented и има регистриран endpoint |
| AI QA агент преглежда regressions в multiplayer/map/physics PR | ✅ С тестови сценарии и фиксирана безопасна среда |
| Мобилен FPS, физика, Render CPU, 10 WebSocket клиента | ❌ Използвай съществуващите игрови тестове и performance telemetry |
| Полицейски NPC/трафик/AI противници | ❌ Това са игрови агенти, не LLM трасета |
| Отдалечено наблюдение на истински играчи | ❌ Не събираме тези данни |
| Автоматично блокиране на PR за провалени AI сценарии | ✅ Само след независим Tracely backend и реално извършено gate изпитание |

## Реални ограничения и приемане

- Няма съществуващ Tracely account/endpoint/key/agent в проекта. Затова **AI gate е конфигуриран, но НЕ активен или преминал**. Не може да се представя като допълнителен зелен тест.
- Стандартният GitHub CI с Node.js тестовете е независим и продължава да проверява multiplayer.
- Не променя Render deployment, не изпраща извън проекта gameplay, не променя DNS, никаква native телефония.
- Проверка за сигурност на изпълнявания upstream action, SDK и наблюдаваните AI трасета е задължителна преди активиране.
- `tracely simulate` с липсващ сценарий/endpoint не доказва покритие; за true CI gate трябва дефиниран сценарий и реална загуба при известен неуспешен пример.

## Важно: GitHub отклонение

`biramentv-ux/web-game-2multiple-` в момента има друг проект на `main`. Тази адаптация се разработва върху `feature/dyrak-racing-polyfork-preview`, базиран на стария Dyrak Racing v0.8, за да запази оригиналната игра и preview услугата. **Не сливай стария клон с `main` без отделно планирана миграция.**
