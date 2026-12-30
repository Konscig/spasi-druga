# Квесты

Здесь лежат JSON-файлы предметных квестов. Реестр в `src/domain/quest.ts`
подключает три квеста:

- `data/quest.json` — «Дружба с лотком» (`litter-friendship`, тема `litter`);
- `data/quests/fur.json` — «Шерсть вокруг!» (`coat-care`, тема `fur`);
- `data/quests/outside.json` — «На улице» (`outdoor-safety`, тема `outside`).

Все три — учебные черновики (`educational_draft`): пороги, сроки наблюдения и
критерии освоения не заданы (`null`), тексты опираются на источники из
`docs/evidence-base.md` и `docs/research/new-quests-2026-12-31.md`.

## Контракт JSON

Схема описана в `src/domain/quest.ts` (`questDefinitionSchema`) и остаётся
самодостаточной для каждого квеста:

- `schemaVersion: 1`, `questId`, `version`, `title`, `tagline`, `theme`
  (`litter` | `fur` | `outside`), `hero` (ключ иллюстрации);
- `contentStatus`, `expertApproved`, `policyStatus`, `rules` — как у квеста
  лотка: для `educational_draft` пороги остаются `null`, экспертные значения
  не выдумываются;
- `evidence` — словарь определений свидетельств для UI:
  `{ type: 'photo' | 'text' | 'checklist' | 'confirm' | 'measurements' | 'knowledge_check', label, hint, items?, placeholder?, confirmLabel? }`.
  Для каждого вида из `candidateEvidenceKinds` этапов должно быть определение;
- `reviewCriteria` — критерии финального разбора:
  `{ id, label, allowedEvidenceKinds?, requiredEvidenceKinds? }`, ID произвольные
  (уникальные в пределах квеста);
- `reviewSources` — ключи источников из `docs/evidence-base.md`;
- `stages` — ровно L1–L4 по порядку, у каждого этапа свои `sources` (ключи
  источников), `brief`, `theory`, `draftContent`, `candidateEvidenceKinds`.

## Добавление квеста

1. Создать `data/quests/<theme>.json` по контракту выше.
2. Импортировать файл в `src/domain/quest.ts` и добавить в
   `questRegistrySources`.
3. Прогнать `npm run test:engine` и добавить доменные тесты для нового квеста.

Реестр (`quests`, `getQuestById`, `defaultQuestId`) отдаёт UI валидированные
квесты. Состояние по каждому квесту хранится отдельно в `AppState`
(`src/domain/app-state.ts`).
