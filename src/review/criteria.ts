import { quest, type QuestContent } from '../domain/quest';
import type { ReviewCriterionDefinition } from './context';

/**
 * Review criteria for the default litter quest. Kept as a named export for the
 * existing evaluation fixtures and server tests; all quests carry their own
 * criteria in data/quests/*.json (see reviewCriteria in quest schema).
 */
export const syntheticReviewCriteria: ReviewCriterionDefinition[] = quest.reviewCriteria.map((criterion) => ({
  id: criterion.id,
  label: criterion.label,
  ...(criterion.allowedEvidenceKinds !== undefined
    ? { allowedEvidenceKinds: criterion.allowedEvidenceKinds }
    : {}),
  ...(criterion.requiredEvidenceKinds !== undefined
    ? { requiredEvidenceKinds: criterion.requiredEvidenceKinds }
    : {}),
}));

export function reviewCriteriaForQuest(questDefinition: QuestContent): ReviewCriterionDefinition[] {
  return questDefinition.reviewCriteria.map((criterion) => ({
    id: criterion.id,
    label: criterion.label,
    ...(criterion.allowedEvidenceKinds !== undefined
      ? { allowedEvidenceKinds: criterion.allowedEvidenceKinds }
      : {}),
    ...(criterion.requiredEvidenceKinds !== undefined
      ? { requiredEvidenceKinds: criterion.requiredEvidenceKinds }
      : {}),
  }));
}
