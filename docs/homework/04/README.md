# ДЗ 04 — сквозной сценарий с ИИ

«Спаси друга» · версия продукта: [`ac9070f`](https://github.com/Konscig/spasi-druga/tree/ac9070f) (публичный репозиторий).

**Что сделано:** путь от ввода до ответа ИИ: Q0/L1–L4 → согласие → `POST /api/review` → валидатор → отчёт → дневник. GigaChat через Cloud.ru Foundation Models (OpenAI-совместимый endpoint, ключ только на сервере, `json_schema`, один вызов). На экране согласия — что уйдёт/не уйдёт и оценка стоимости. Фото: JPG/PNG/WebP, проверка сигнатур, HEIC/битые отклоняются, сжатие до 768 px и ≤200 КБ, EXIF очищается. Контракт: 8 критериев (C01–C06, включая C05 «лоток отдельно от еды и воды» и C06 позитивно + вопрос об уборке), запрет диагнозов/лечения/баллов/освоения. Отчёт — сильные стороны / зоны внимания / неизвестные, источники AAFP/ISFM и Cornell, мини-квиз; ошибка показывается явно без подмены примером.

**Скрины:** [согласие](screens/01-consent.png) · [живой отчёт GigaChat](screens/02-live-report.png) · [отчёт + квиз](screens/03-live-report-quiz.png)

| Согласие | Живой отчёт |
|---|---|
| ![Согласие](screens/01-consent.png) | ![Отчёт](screens/02-live-report.png) |

**Проверено 23.12.2026 (live smoke):** 2 тестовых фото владельца, HTTP 200, `GigaChat-4-708B-A41B:1.2.17.11`, 23,8 с, 6 459 / 997 / 7 456 токенов, **0 ₽**, C05 `needs_improvement`, C06 `supported` с вопросом, консоль без ошибок. [Журнал проверок](https://github.com/Konscig/spasi-druga/blob/ac9070f/docs/verification.md) · [harness](https://github.com/Konscig/spasi-druga/blob/ac9070f/docs/harness.md).

**Запуск:** `npm ci && npm run dev` + во втором терминале `npm run review:server` (ключ в локальном `.env`, не коммитить).

**Graphify:** [открыть онлайн](https://raw.githack.com/Konscig/spasi-druga/main/docs/homework/04/graphify.html) · [`graphify.html`](graphify.html) — интерактивный граф ДЗ 04 (16 узлов, 25 связей; клик/фильтры/поиск, офлайн). Данные — [`graph.json`](graph.json). Ручной предпросмотр структуры `graphify-out`, не запуск `/graphify`.

**Ограничения:** учебный прототип, не диагноз/лечение; политика хранения Cloud.ru не проверялась; живой прогон ДЗ 05 выявил ошибки модели (C05 без мисок, C04.2 при уборке раз в неделю) — промпт требует итерации.
