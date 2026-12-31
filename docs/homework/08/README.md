# ДЗ 08 — финальная работа: запуск, демопрезентация и одностраничный кейс

«Спаси друга» · версия продукта: [`bc6cefc`](https://github.com/Konscig/spasi-druga/tree/bc6cefc). **Сдано:** ветка `hw-08`, PR в `vannesterov/itmo_ai_projects_hw:main`.

## Что внутри

| Файл | Что это |
| --- | --- |
| [`demo.md`](demo.md) | Сценарий демонстрации на 3–5 минут: подготовка, тайминг по слайдам, что говорить и показывать, короткая версия на 3 минуты, чего не делать |
| [`slides.html`](slides.html) · [`slides.pdf`](slides.pdf) | Демопрезентация, 9 слайдов 16:9 (HTML + PDF, шрифты и графика локальные) |
| [`canva-slides.pdf`](canva-slides.pdf) | Та же презентация, экспорт из Canva: [открыть в Canva](https://www.canva.com/d/B8VkS2noiePT5Cb) |
| [`case.md`](case.md) · [`case.html`](case.html) · [`case.pdf`](case.pdf) | Одностраничный кейс (Markdown + HTML + PDF, ровно 1 страница A4) |
| [`canva-case.pdf`](canva-case.pdf) | Одностраничный кейс, экспорт из Canva: [открыть в Canva](https://www.canva.com/d/SlRlk388D33Lz5Q) |
| [`screens/`](screens/) | 44 скриншота всех пользовательских путей (390×844, 320×640, 1440×1000, включая покупку, ошибки, подмену, риск-остановку, разбор, дневник) |
| [`graphify.html`](graphify.html) · [`graph.json`](graph.json) | Интерактивный Graphify-предпросмотр ДЗ 08 (15 узлов, 18 связей; офлайн) |
| [`live-gigachat/`](live-gigachat/) | Живой GigaChat smoke 31.12.2026 по всем трём квестам: JSON с provenance/критериями и скриншоты отчётов |

Canva-папка проекта: [«Спаси друга — финальная работа»](https://www.canva.com/folder/FAHfPHPnZEM).

## Запуск и проверка

Требования: Node.js 24.22.2 и npm 11.19.1 (проверялось на Node v23.3.0), Chromium для Playwright.

```sh
npm ci
npm run dev            # http://127.0.0.1:5173 (или 4173)
npm run review:server  # второй терминал; для покупок нужен COMMERCE_SIGNING_SECRET в .env, для GigaChat — ключ Cloud.ru
npm test               # 12 файлов / 149 тестов
npm run build          # tsc -b + vite build
PW_REUSE_EXISTING=1 npm run test:e2e   # 44/44 (dev-сервер и review:server уже запущены)
```

Покупки работают через локальный сервер (`/api/commerce/catalog|checkout|verify`); цена 199 ₽ и HMAC-подписанный чек формируются на сервере, покупка привязана к локальному `accountId` и перепроверяется при загрузке. Демо-платёж: реальные деньги не списываются, данные карты не запрашиваются. Без `COMMERCE_SIGNING_SECRET` сервер использует эфемерный секрет процесса (после перезапуска старые чеки недействительны) — для показа задайте секрет в `.env` (см. `.env.example`). Живой GigaChat-разбор необязателен: без ключа доступен явно помеченный «Пример отчёта», а ошибка сервиса показывается явно.

Подготовка к показу: чистый профиль браузера (или «Удалить данные на этом устройстве» в профиле), при необходимости заранее купите и пройдите «Дружбу с лотком» с фото из `fixtures/test-photos/` для живого разбора; подробности — в [`demo.md`](demo.md).

## Фактические проверки 31.12.2026

| Проверка | Результат |
| --- | --- |
| `npm test` (Vitest 5.1.2) | **PASS** — 12 файлов / 149 тестов (7 тестов безопасности покупок, миграции AppState, три квеста) |
| `npm run build` | **PASS** — `tsc -b` + Vite 8.4.1 (предупреждение о размере JS-чанка >500 kB) |
| `PW_REUSE_EXISTING=1 npm run test:e2e` | **PASS — 44/44** (2.3 мин): flow 12, commerce 9, ui 9, ux-fixes 6, storage 4, visual 4 |
| Реальный сервер покупок (без моков) | Каталог 200 (199 ₽ × 3); checkout/verify 200; подделка payload / чужой аккаунт / чужой квест → 403; лишние поля и `cardNumber` → 400; неизвестный квест → 404; GET 405; `text/plain` 415; >8 КБ 413; подмена токена в браузере → «Покупка не подтверждена»; в логах нет токена/секрета/`accountId`/данных карты |
| Скриншоты | **44** PNG в `screens/` (`scripts/capture-homework.mjs`, реальный сервер покупок; `/api/review` замокан), `pageerror` 0 |
| PDF-артефакты | `case.pdf` — 1 страница A4; `slides.pdf` — 9 страниц 16:9; `canva-case.pdf` — 1 страница; `canva-slides.pdf` — 9 страниц |
| UX-обход | 1 P0, 4 P1, 6 P2, 2 P3; исправления подтверждены e2e (`docs/ux/user-testing-2026-12-31.md`, `docs/ux/user-testing-2026-12-31-fixes.md`) |
| Graphify | 3 интерактивных графа для ДЗ 06–08 (17/17/15 узлов), проверены в Chromium: клик, фильтры, поиск, без ошибок консоли |
| Живой GigaChat (31.12.2026) | Все три квеста через UI с реальным ключом и моделью `GigaChat/GigaChat-4-708B-A41` (0 ₽): лоток (3 фото) — success 12,7 с, C05 `needs_improvement`, C06 `supported` с квизом; «Шерсть» — success 12,5 с, W02–W06 `supported`, W01 `insufficient` без фото; «Улица» — первый ответ отклонён валидатором (явная ошибка в UI), повтор success 14,3 с. Детали — [`docs/live-gigachat`](https://github.com/Konscig/spasi-druga/tree/main/docs/live-gigachat) |

Полный журнал — [`docs/verification.md`](https://github.com/Konscig/spasi-druga/blob/main/docs/verification.md) (раздел 2026-12-31); модель угроз и остаточные риски оплаты — [`docs/security/paid-quests-2026-12-31.md`](https://github.com/Konscig/spasi-druga/blob/main/docs/security/paid-quests-2026-12-31.md).

## Честные ограничения

- Учебный прототип, не клинически валидированный инструмент и не замена ветеринару; новые квесты «Шерсть вокруг!» и «На улице» — учебные черновики с опубликованными источниками, требуют экспертной сверки.
- Демо-платёж без реального платёжного провайдера; локальный профиль без серверной аутентификации; платный контент остаётся в клиентском бандле; в логах нет секретов, но для продакшена нужны менеджер секретов, rate limit и аудит.
- Cloud.ru retention не проверялась; живая модель нестабильна (ошибки C05/C04.2 в HW05; на живом smoke 31.12.2026 один из трёх ответов «На улице» отклонён валидатором и прошёл только с повтора); автоматические e2e используют моки `/api/review`, живой smoke выполнялся отдельно (лоток с 3 фото; «Шерсть» и «Улица» без фото).
- Реальные устройства, iOS Safari и VoiceOver не проверялись; 320/390/1440/195 px и 200% zoom проверены в Chromium/Playwright.
- Новые квесты не проверялись независимым UX-тестировщиком повторно после исправлений (правки подтверждены e2e и ручными проверками).

## Ссылки

- Репозиторий продукта: https://github.com/Konscig/spasi-druga (версия [`bc6cefc`](https://github.com/Konscig/spasi-druga/tree/bc6cefc))
- Демо-сценарий: [`demo.md`](demo.md) · Кейс: [`case.md`](case.md) · PDF: [`case.pdf`](case.pdf), [`slides.pdf`](slides.pdf)
- Доказательная база: [`docs/evidence-base.md`](https://github.com/Konscig/spasi-druga/blob/main/docs/evidence-base.md), [`docs/research/new-quests-2026-12-31.md`](https://github.com/Konscig/spasi-druga/blob/main/docs/research/new-quests-2026-12-31.md)
- Дизайн v2: [`docs/design/v2/design-v2.md`](https://github.com/Konscig/spasi-druga/blob/main/docs/design/v2/design-v2.md)

**Graphify (онлайн):** [открыть граф ДЗ 08](https://raw.githack.com/Konscig/spasi-druga/main/docs/homework/08/graphify.html). Это ручной предпросмотр структуры `graphify-out`, собранный `scripts/build-graphify-homework.mjs` из шаблона ДЗ 05; не запуск `/graphify`.
