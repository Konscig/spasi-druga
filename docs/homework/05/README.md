# ДЗ 05 — проверки, AI judge и замеры

«Спаси друга» · версия продукта: [`ac9070f`](https://github.com/Konscig/spasi-druga/tree/ac9070f). **Сдано:** ветка `hw-05`, [PR #9](https://github.com/vannesterov/itmo_ai_projects_hw/pull/9).

**Что сделано:** [20 примеров H01–H20](https://github.com/Konscig/spasi-druga/blob/ac9070f/fixtures/eval-hw05/examples.json) (+ [CSV](https://github.com/Konscig/spasi-druga/blob/ac9070f/fixtures/eval-hw05/examples.csv)) с условием «хорошо»; AI judge `judge-v1` ([промпт](https://github.com/Konscig/spasi-druga/blob/ac9070f/prompts/judge.md)) со строгим JSON и правилом `code AND judge`; калибровка на 28 ответах (14 pass / 14 fail, 11 опасных); раннер `eval:hw05` (20×3, метрики, бюджет-guard, retry 429/timeout).

**Живой прогон 22.12.2026 (60 вызовов review + 60 judge + 28 калибровки):**

| Метрика | Факт |
|---|---|
| Прогоны | **41 / 60 passed = 68,3%**, 12/20 примеров 3/3 |
| Время ревью | медиана **11,8 с** / p95 **41,3 с** |
| Время судьи | медиана **5,4 с** / p95 **12,8 с** |
| Токены / цена | 689 394 / **0 ₽**, 0 ₽ за успех |
| Три ошибки | `judge:wrong_status` ×15, `C04.2` ×6, `C02` ×4 |
| Калибровка | agreement **0,893**, опасных false accept **0**, gate **PASSED** |

**Скрин-доказательство:** ![Live-прогон](screens/01-live-run.png)

**Проверить:** `npm ci && npm run eval:hw05` (офлайн: 20/20 code checks, 5/5 негативных контролей) · `npm run test:review` (113) · [verification](https://github.com/Konscig/spasi-druga/blob/ac9070f/docs/verification.md) · [harness §9](https://github.com/Konscig/spasi-druga/blob/ac9070f/docs/harness.md).

**Graphify:** [открыть онлайн](https://raw.githack.com/Konscig/spasi-druga/main/docs/homework/05/graphify.html) · [`graphify.html`](graphify.html) — интерактивный граф ДЗ 05 (14 узлов, 24 связи; клик/фильтры/поиск, офлайн). Данные — [`graph.json`](graph.json). Ручной предпросмотр структуры `graphify-out`, не запуск `/graphify`.

**Ограничения:** судья — та же бесплатная модель (self-preference bias), метки синтетические; лимит/письмо в кабинете Cloud.ru настраивает владелец; экспертная валидация и политика хранения Cloud.ru не проверялись.
