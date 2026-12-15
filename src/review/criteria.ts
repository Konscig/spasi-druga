import type { ReviewCriterionDefinition } from './context';

/**
 * Учебные критерии финального ревью для текущего снимка квеста.
 * C01–C06 — проектная разметка для учебного прототипа; C05/C06 опираются
 * на опубликованные рекомендации из docs/evidence-base.md
 * (AAFP/ISFM 2014, AAFP/ISFM 2013, Cornell Feline Health Center).
 * Это не клинически валидированный инструмент и не индивидуальная
 * ветеринарная консультация.
 */
export const syntheticReviewCriteria: ReviewCriterionDefinition[] = [
  {
    id: 'C01',
    label: 'Видимый свободный подход',
    allowedEvidenceKinds: ['location_photo'],
    requiredEvidenceKinds: ['location_photo'],
  },
  {
    id: 'C02',
    label: 'Видимая область рядом с лотком',
    allowedEvidenceKinds: ['location_photo'],
    requiredEvidenceKinds: ['location_photo'],
  },
  {
    id: 'C03',
    label: 'Уровень шума',
    allowedEvidenceKinds: ['environment_checklist', 'observations'],
  },
  {
    id: 'C04.1',
    label: 'Удаление твёрдых отходов',
    allowedEvidenceKinds: ['observations'],
    requiredEvidenceKinds: ['observations'],
  },
  {
    id: 'C04.2',
    label: 'Удаление загрязнённого наполнителя',
    allowedEvidenceKinds: ['observations'],
    requiredEvidenceKinds: ['observations'],
  },
  {
    id: 'C04.3',
    label: 'Запись о замене наполнителя',
    allowedEvidenceKinds: ['observations'],
    requiredEvidenceKinds: ['observations'],
  },
  {
    id: 'C05',
    label: 'Лоток отдельно от еды и воды',
    allowedEvidenceKinds: ['location_photo'],
    requiredEvidenceKinds: ['location_photo'],
  },
  {
    id: 'C06',
    label: 'Лоток используется по назначению',
    allowedEvidenceKinds: ['tray_photo', 'care_photo'],
  },
];
