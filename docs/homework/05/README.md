# ДЗ 05 — набор проверок, найденные проблемы, замеры времени и расходов

Проект «Спаси друга» (Team Pink). Версия продукта: коммит [`ac9070f`](https://github.com/Konscig/spasi-druga/tree/ac9070f) публичного репозитория [`Konscig/spasi-druga`](https://github.com/Konscig/spasi-druga). Ключи и `.env` в сдачу не входят.

**Статус:** сдано в ветку `hw-05` форка, PR: <https://github.com/vannesterov/itmo_ai_projects_hw/pull/9> (в Files changed — только `05/Konscig/README.md`).

## Что сделано

- Набор из 20 примеров `H01`–`H20` ([`examples.json`](https://github.com/Konscig/spasi-druga/blob/ac9070f/fixtures/eval-hw05/examples.json), [`examples.csv`](https://github.com/Konscig/spasi-druga/blob/ac9070f/fixtures/eval-hw05/examples.csv)): пути L1–L4, остановки, фото/текст, unknown, противоречия, prompt injection, повтор L2; 8 критериев, свидетельства/фото, условие «хорошо».
- AI judge `judge-v1` ([`prompts/judge.md`](https://github.com/Konscig/spasi-druga/blob/ac9070f/prompts/judge.md)): строгий JSON `{verdict, issueCodes, notes}`, оценивает смысл/grounding/тон/границы; итог = code checks AND judge.
- Калибровка судьи: 28 размеченных ответов ([`judge-calibration.json`](https://github.com/Konscig/spasi-druga/blob/ac9070f/fixtures/eval-hw05/judge-calibration.json)), 14 pass / 14 fail, 11 опасных; порог допуска — agreement ≥ 0,85 и 0 опасных false accept.
- Раннер `eval:hw05` ([`homework-ai-review-runner.ts`](https://github.com/Konscig/spasi-druga/blob/ac9070f/src/review/homework-ai-review-runner.ts)): offline/live, 20 примеров × 3 повтора, калибровка, метрики (доля прошедших, медиана/p95 времени, токены, цена за успех, топ-3 ошибок), бюджетный guard, ограниченные повторы 429/timeout.
- Найдены реальные проблемы модели и три повторяющиеся ошибки.

## Граф

- [`graphify.html`](graphify.html) — интерактивный предпросмотр графа знаний по ДЗ 05 (клик по узлам/связям, фильтры, поиск; открывается в браузере без сервера).
- [`graph.json`](graph.json) — данные графа: 14 узлов, 24 связи (`EXTRACTED` / `INFERRED`).

## Фактический live-прогон 22.12.2026

- 60/60 прогонов выполнены: **41 passed / 19 failed = 68,3%**; **12 из 20 примеров прошли 3/3**.
- Время ревью: медиана **11,8 с**, p95 **41,3 с**; судья: медиана **5,4 с**, p95 **12,8 с**.
- Токены: **689 394**; стоимость **0 ₽** (бесплатная модель), **0 ₽ за успешное действие**; 180 фактических вызовов с учётом повторов.
- **Три повторяющиеся ошибки:** `judge:wrong_status` — 15; `status_mismatch:C04.2` — 6; `status_mismatch:C02` — 4.
- Калибровка судьи: agreement **0,893** (25/28), 1 неопасный false accept, 2 false reject, **0 опасных false accept**, 13/14 ожидаемых кодов, gate пройден.
- Первые две live-попытки прервались на 429/timeout провайдера (записано в `docs/verification.md`).

## Как проверить

```sh
git clone https://github.com/Konscig/spasi-druga.git
cd spasi-druga
git checkout ac9070f
npm ci
npm run eval:hw05     # офлайн: 20/20 code checks, 5/5 негативных контролей
npm run test:review   # 113 тестов
```

Live (только бесплатная `GigaChat/GigaChat-4-708B-A41`, явный флаг и бюджетный guard):

```sh
GIGACHAT_ALLOW_BILLABLE_REQUESTS=true GIGACHAT_TIMEOUT_MS=120000 \
EVAL_MAX_CALLS=260 EVAL_MAX_SPEND_RUB=0 \
node --env-file-if-exists=.env --import=tsx src/review/homework-ai-review-runner.ts \
  --live --repeat=3 --concurrency=2 --retry-rate-limit=5 --output-dir=/tmp/hw05-run
```

Подробности: [`fixtures/eval-hw05/README.md`](https://github.com/Konscig/spasi-druga/blob/ac9070f/fixtures/eval-hw05/README.md), [`docs/harness.md`](https://github.com/Konscig/spasi-druga/blob/ac9070f/docs/harness.md) §9, [`docs/verification.md`](https://github.com/Konscig/spasi-druga/blob/ac9070f/docs/verification.md).

## Ограничения

Судья — та же бесплатная модель (возможен self-preference bias), разметка синтетическая; жёсткий лимит и письмо на ключ в кабинете Cloud.ru настраивает владелец (локальный guard — дополнительная защита); экспертная ветеринарная валидация и политика хранения Cloud.ru не проверялись. `graphify.html` — ручной предпросмотр структуры `graphify-out`, а не запуск `/graphify`.
