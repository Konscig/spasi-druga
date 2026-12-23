# ДЗ 03 — интерфейс на учебных данных

«Спаси друга» · версия продукта: [`ac9070f`](https://github.com/Konscig/spasi-druga/tree/ac9070f) (публичный репозиторий).

**Что сделано:** мобильный прототип 390×844 (React/TS/Vite, IndexedDB, без аккаунта и сети). Проходится весь путь на учебных данных: вход → карта → Q0 → история → этапы L1–L4 (справка, действие, фото, чек-лист, измерения, мини-вопрос, проверка, результат) → итог → вкладка «Ревью» → дневник-альбом. Безопасная остановка видна без прокрутки, закрытые этапы не раскрывают контент.

**Скрины:** [карта](screens/01-map.png) · [Q0](screens/02-q0.png) · [справка этапа](screens/04-stage-brief.png) · [preview «Ревью»](screens/05-review-preview.png) · [дневник](screens/06-journal.png)

| Карта пути | Q0 |
|---|---|
| ![Карта](screens/01-map.png) | ![Q0](screens/02-q0.png) |
| **Справка этапа** | **Preview «Ревью»** |
| ![Справка](screens/04-stage-brief.png) | ![Ревью](screens/05-review-preview.png) |

**Проверено 22.12.2026:** `npm test` — 128/128, `npm run build` — PASS ([журнал](https://github.com/Konscig/spasi-druga/blob/ac9070f/docs/verification.md)); `npm run test:e2e` — **38/38** (Playwright, 320/390/1440, reduced motion, фокус, без спойлеров). [UX-обход и фиксы](https://github.com/Konscig/spasi-druga/tree/ac9070f/docs/ux).

**Запуск:** `git clone https://github.com/Konscig/spasi-druga.git && cd spasi-druga && git checkout ac9070f && npm ci && npm run dev`

**Graphify:** [открыть онлайн](https://raw.githack.com/Konscig/spasi-druga/main/docs/homework/03/graphify.html) · [`graphify.html`](graphify.html) — интерактивный граф ДЗ 03 (15 узлов, 23 связи; клик по узлам/связям, фильтры, поиск; открывается двойным кликом без сети). Данные — [`graph.json`](graph.json). Это ручной предпросмотр структуры `graphify-out`, не запуск `/graphify`.

**Ограничения:** учебный сценарий, не ветпротокол; demo-вход — заглушка D-015, не аккаунт.
