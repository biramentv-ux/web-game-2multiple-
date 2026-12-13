# OpenGame като изолиран кодиращ агент за Dyrak Racing

**Статус:** интеграция на локалния стартер и QA политика. Това **не** е пуснат AI агент, автономен CI бот или готово AI-генерирано игрово обновление. Агентът изисква отделна инсталация на OpenGame и конфигуриран OpenAI-compatible модел.

## Защо отделен агент

[OpenGame](https://github.com/leigest519/OpenGame) предоставя headless coding agent, Game Skill (Template/Debug) и възможност за OpenAI-compatible endpoint. Използва се за визуални и интерфейсни итерации по *съществуващата* игра, а не за замяна на нейните модули, OSM карти или сървър. Не копираме third-party сорс или модели в клиентския пакет. Upstream лиценз: Apache-2.0; проверен и фиксиран commit `c9bea37786af524bf3bbe802f2b67d23816fa5c0`.

## Локална инсталация (Node.js 22+)

```sh
git clone https://github.com/leigest519/OpenGame.git
cd OpenGame
git checkout c9bea37786af524bf3bbe802f2b67d23816fa5c0
npm install
npm run build
```

Отделно клонирай Dyrak Racing, ако не е наличен. Задай `OPENGAME_ROOT` към абсолютния път на OpenGame (по подразбиране се търси в `../OpenGame` спрямо Dyrak Racing). Конфигурирай **само локално** `OPENAI_API_KEY`, `OPENAI_BASE_URL` и `OPENAI_MODEL` според доставчика или локалния OpenAI-compatible endpoint. Не поставяй ключове в GitHub, `.env` от commit или публичния клиент. Ако ползваш локален модел, провери дали endpoint поддържа инструментите на агента; наличието на API съвместимост само по себе си не гарантира качество.

## Стартиране

```sh
# Само показва задачата и ограниченията, без AI заявки или файлови промени
node scripts/opengame_agent.mjs --task "Подобри визуално нощните отражения само в render/UI модули"

# Изрично разрешено изпълнение в отделен Git worktree/branch
node scripts/opengame_agent.mjs --execute --task "Подобри визуално нощните отражения само в render/UI модули"

# Или използвай дълга задача от файл
node scripts/opengame_agent.mjs --execute --task-file ./my-agent-task.txt
```

След реално изпълнение програмата отпечатва път до изолирания **некомитиран** Git worktree и branch `agent/opengame-*`. Прегледай с `git -C <worktree> status`, `git -C <worktree> diff`, изпълни `npm install --no-audit --no-fund`, `npm run check`, `npm test` **след преглед на промяната** и тогава ръчно направи commit/push/PR. Няма автоматично сливане, публикуване, промяна на DNS или CI secrets.

## Неприкосновени системи

Забранени за автоматична редакция са `src/`, `data/`, `server.js`, `tests/`, `scripts/`, workflows, зависимости и основните клиентски модули за световни координати, мрежова синхронизация, входни контроли и физика. Позволени кандидати са `public/` (без изрично блокираните runtime/world/network модули) и `docs/`. Всеки променен файл, включително новите и изтритите, се преглежда след изпълнение. Непозволени промени маркират изпълнението като **BLOCKED**. Не се комитва нищо автоматично, включително позволените промени.

Задължителните регресионни проверки включват `tests/graphics_compatibility_contract.test.js`, real-city OSM топология, server-authoritative physics, WebSocket/reconnect, мобилни и QWERTY контроли. Low/Medium/High/Ultra сменят само рендерирането. При редакция, която се нуждае от промени по физика/OSM/мултиплейър, разработката минава през отделен ръчен PR и съответните приемателни тестове.

**Граница на изолацията:** Git worktree предпазва основната работна директория от обичайни редакции, но не представлява OS sandbox. OpenGame е външен код с достъп според правата на процеса. За недоверени промптове/модели използвай отделен контейнер/VM и ограничени креденшъли. Не подавай `--yolo`; стартерът използва `auto_edit` и забранява shell инструмента на агента. Това не замества преглед на кода и реални мултиплейър/устройствени тестове.

## Автоматичен режим с CI защита (по избор)

Изричното `--publish` или процесната променлива `OPENGAME_AUTO_PUBLISH=1` (в комбинация с `--execute`) позволява на *локалния* агент да предложи проверена промяна чрез отделен branch и GitHub PR:

```powershell
node scripts/opengame_agent.mjs --execute --publish --task "Подобри визуалните светлинни ефекти, без промяна в логиката"
```

Преди това инсталирай и удостовери GitHub CLI (`gh auth login`). Съществуващият OpenGame launcher може да се използва с `OPENGAME_AUTO_PUBLISH=1`. Процесът изисква работещ локален AI endpoint и фиксирания upstream OpenGame commit. Ако генерацията не приключи успешно, има забранени/изтрити файлове, JavaScript синтактична грешка, main се е променил, или GitHub е недостъпен, **няма автоматичен merge**; изолираният worktree остава за проверка. Няма force-push, reset на main или промяна в Unreal Editor.

Автоматично се подават само документация `docs/**/*.md`, ограничени модули за светлина, постобработка и графични ефекти, както и ограничени изображения/текстури под `public/` до 2 MiB на файл. Всички останали редакции остават за ръчно преглеждане и PR. GitHub Actions `Multiplayer Game CI` изпълнява audit, syntax checks, OSM/physics/network QA и тестове; workflow `OpenGame guarded auto-merge` слива само собствени, недрафт PR-ове с разрешени пътища, чисто сливане, актуален base и точен успешен SHA. След сливането той задейства `pages.yml` чрез `workflow_dispatch`, защото merge с `GITHUB_TOKEN` не активира обикновен `push` workflow. Не може да гарантира безпроблемно работеща визуална промяна на физическо устройство без реални приемателни тестове.

### Почасово изпълнение на Windows (не е включено автоматично)

При наличен локален launcher `%USERPROFILE%\bin\dyrak-opengame.ps1`, OpenGame, Unsloth API и удостоверен `gh`, изпълни веднъж **на свързания компютър**:

```powershell
powershell -NoProfile -File .\tools\Install-OpenGameAuto.ps1
Get-ScheduledTask -TaskName Dyrak-OpenGame-Guarded-Publish
```

Задачата работи през час като интерактивния Windows потребител; не допуска два едновременни цикъла, прави само fast-forward на чисто локално `main` и не стартира, спира или рестартира Unreal. При нужда се премахва с `powershell -File .\tools\Install-OpenGameAuto.ps1 -Remove`. Ако локалният AI endpoint или компютърът са офлайн, етапът няма как да се изпълни успешно. GitHub workflow не може да включи Windows задача върху офлайн машина.
