# Материалы для сдачи ДЗ 03–08

Папки для загрузки в репозиторий курса (`03/Konscig/` … `08/Konscig/`). В каждой — краткий README по факту со скринами-доказательствами и интерактивный Graphify-предпросмотр графа знаний (`graphify.html` + `graph.json`).

| ДЗ | README | Интерактивный граф | Что сдаём по таблице курса |
| --- | --- | --- | --- |
| 03 | [`03/README.md`](03/README.md) | [`03/graphify.html`](03/graphify.html) | Интерфейс, в котором можно пройти основной сценарий на учебных данных |
| 04 | [`04/README.md`](04/README.md) | [`04/graphify.html`](04/graphify.html) | Прототип со сквозным сценарием от ввода пользователя до результата обработки с ИИ |
| 05 | [`05/README.md`](05/README.md) | [`05/graphify.html`](05/graphify.html) | Набор проверок, найденные проблемы, замеры времени и расходов |
| 06 | [`06/README.md`](06/README.md) | [`06/graphify.html`](06/graphify.html) | Доработанная версия прототипа и результаты повторных проверок |
| 07 | [`07/README.md`](07/README.md) | [`07/graphify.html`](07/graphify.html) | Пользовательское тестирование и улучшенная версия продукта |
| 08 | [`08/README.md`](08/README.md) | [`08/graphify.html`](08/graphify.html) | Финальная работа: демопрезентация, одностраничный кейс, запуск и ссылки |

Обзорный граф сразу по трём домашним работам 03–05 — [`graphify/graph.html`](graphify/graph.html), отчёт — [`graphify/GRAPH_REPORT.md`](graphify/GRAPH_REPORT.md), wiki-заготовки — [`graphify/wiki/`](graphify/wiki/). Графы ДЗ 06–08 — отдельные `graphify.html` в папках `06/`, `07/`, `08/`.

## Как закинуть в папку курса

Скопировать содержимое папки ДЗ в `0N/Konscig/` (`README.md`, `graphify.html`, `graph.json`, `screens/`), закоммитить в ветку `hw-0N` форка и открыть PR в `vannesterov/itmo_ai_projects_hw:main`.

Пример для 03 (аналогично 04/05):

```sh
git clone https://github.com/Konscig/itmo_ai_projects_hw.git
cd itmo_ai_projects_hw
git checkout main && git pull
git checkout -b hw-03
mkdir -p 03/Konscig
cp /path/to/spasi-druga/docs/homework/03/{README.md,graphify.html,graph.json} 03/Konscig/
cp -R /path/to/spasi-druga/docs/homework/03/screens 03/Konscig/
git add 03/Konscig && git commit -m "docs: submit homework 03 interface and graphify preview"
git push -u origin hw-03
gh pr create --repo vannesterov/itmo_ai_projects_hw --base main --head Konscig:hw-03 \
  --title "ДЗ 03 / Konscig / Интерфейс и граф" \
  --body "База: vannesterov/itmo_ai_projects_hw:main. Источник: Konscig:hw-03. В Files changed только 03/Konscig/ (README.md, graphify.html, graph.json, screens/). Проверка: npm ci && npm run dev / npm test / npm run test:e2e; версия продукта: https://github.com/Konscig/spasi-druga/tree/ac9070f"
```

`graphify.html` открывается двойным кликом в браузере (внешние сети не нужны). Это предпросмотр структуры `graphify-out`, собранный вручную из артефактов репозитория, а не запуск `/graphify`; узлы кликабельны, есть фильтры и поиск.
