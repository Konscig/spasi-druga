import type { ReviewCriterionDefinition } from './context';

/**
 * Project-synthetic review criteria for the current educational quest snapshot.
 * These labels and evidence kinds mirror the existing review example and quest
 * evidence kinds; they are not expert-approved veterinary rules.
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
];
