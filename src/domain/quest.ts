import litterQuest from '../../data/quest.json';
import furQuest from '../../data/quests/fur.json';
import outsideQuest from '../../data/quests/outside.json';
import { z } from 'zod';

export const stageIds = ['L1', 'L2', 'L3', 'L4'] as const;
export const questThemes = ['litter', 'fur', 'outside'] as const;
export const evidenceDefinitionTypes = [
  'photo',
  'text',
  'checklist',
  'confirm',
  'measurements',
  'knowledge_check',
] as const;

export const evidenceKinds = [
  'location_photo',
  'environment_checklist',
  'tray_photo',
  'measurements',
  'equipment_answers',
  'use_mark',
  'observations',
  'care_photo',
  'coat_photo',
  'coat_checklist',
  'tool_photo',
  'grooming_checklist',
  'brush_answers',
  'grooming_mark',
  'session_photo',
  'grooming_observations',
  'safe_place_photo',
  'home_checklist',
  'harness_photo',
  'safety_checklist',
  'gear_photo',
  'harness_answers',
  'harness_mark',
  'outside_mark',
  'walk_photo',
  'walk_observations',
  'knowledge_check',
] as const;

const sourceIdSchema = z.string().trim().min(1).max(64);

export const evidenceDefinitionSchema = z.object({
  type: z.enum(evidenceDefinitionTypes),
  label: z.string().trim().min(1),
  hint: z.string().trim().min(1),
  items: z.array(z.string().trim().min(1)).min(1).optional(),
  placeholder: z.string().trim().min(1).optional(),
  confirmLabel: z.string().trim().min(1).optional(),
  declineLabel: z.string().trim().min(1).optional(),
}).strict().superRefine((definition, context) => {
  if (definition.type === 'checklist' && (definition.items === undefined || definition.items.length === 0)) {
    context.addIssue({
      code: 'custom',
      path: ['items'],
      message: 'A checklist evidence definition must list its items.',
    });
  }
});

export const reviewCriterionSchema = z.object({
  id: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/),
  label: z.string().trim().min(1),
  allowedEvidenceKinds: z.array(z.enum(evidenceKinds)).min(1).optional(),
  requiredEvidenceKinds: z.array(z.enum(evidenceKinds)).min(1).optional(),
}).strict().superRefine((criterion, context) => {
  if (criterion.allowedEvidenceKinds !== undefined && criterion.requiredEvidenceKinds !== undefined) {
    const allowed = new Set(criterion.allowedEvidenceKinds);
    for (const kind of criterion.requiredEvidenceKinds) {
      if (!allowed.has(kind)) {
        context.addIssue({
          code: 'custom',
          path: ['requiredEvidenceKinds'],
          message: 'Required evidence kinds must be allowed by the criterion.',
        });
      }
    }
  }
});

const stageSchema = z.object({
  id: z.enum(stageIds),
  title: z.string().trim().min(1),
  hint: z.string().trim().min(1).optional(),
  sources: z.array(sourceIdSchema).min(1),
  brief: z.object({
    now: z.string().trim().min(1),
    todo: z.string().trim().min(1),
    result: z.string().trim().min(1),
  }).strict(),
  theory: z.object({
    question: z.string().trim().min(1),
    options: z.array(z.object({
      id: z.string().trim().regex(/^[a-z]$/),
      text: z.string().trim().min(1),
    }).strict()).length(3),
    correctOptionId: z.string().trim().min(1),
    explanation: z.string().trim().min(1),
  }).strict(),
  draftContent: z.object({
    instruction: z.string().trim().min(1),
    rationale: z.string().trim().min(1),
    criterion: z.string().trim().min(1),
  }).strict(),
  candidateEvidenceKinds: z.array(z.enum(evidenceKinds)).min(1),
}).strict().superRefine((stage, context) => {
  const optionIds = stage.theory.options.map(({ id }) => id);
  if (new Set(optionIds).size !== optionIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['theory', 'options'],
      message: 'Theory option ids must be unique.',
    });
  }
  if (!optionIds.includes(stage.theory.correctOptionId)) {
    context.addIssue({
      code: 'custom',
      path: ['theory', 'correctOptionId'],
      message: 'correctOptionId must match one of the theory options.',
    });
  }
  if (new Set(stage.candidateEvidenceKinds).size !== stage.candidateEvidenceKinds.length) {
    context.addIssue({
      code: 'custom',
      path: ['candidateEvidenceKinds'],
      message: 'Candidate evidence kinds must be unique.',
    });
  }
});

export const questDefinitionSchema = z.object({
  schemaVersion: z.literal(1),
  questId: z.string().trim().min(1),
  version: z.string().trim().min(1),
  title: z.string().trim().min(1),
  tagline: z.string().trim().min(1),
  theme: z.enum(questThemes),
  hero: z.string().trim().min(1),
  contentStatus: z.enum(['educational_draft', 'expert_approved']),
  expertApproved: z.boolean(),
  policyStatus: z.enum(['pending_expert_review', 'approved']),
  rules: z.object({
    observationDurationMs: z.number().int().nonnegative().nullable(),
    repeatLimit: z.number().int().positive().nullable(),
    achievementCriteria: z.array(z.string().trim().min(1)).min(1).nullable(),
  }).strict(),
  evidence: z.partialRecord(z.enum(evidenceKinds), evidenceDefinitionSchema),
  reviewCriteria: z.array(reviewCriterionSchema).min(1),
  reviewSources: z.array(sourceIdSchema).min(1),
  stages: z.array(stageSchema).length(stageIds.length),
}).strict().superRefine((value, context) => {
  const stageOrder = value.stages.map(({ id }) => id);
  if (stageOrder.some((id, index) => id !== stageIds[index])) {
    context.addIssue({
      code: 'custom',
      path: ['stages'],
      message: 'Stages must follow the single linear L1–L4 route.',
    });
  }

  const policyApproved = value.policyStatus === 'approved';
  if (value.expertApproved !== policyApproved || (value.contentStatus === 'expert_approved') !== policyApproved) {
    context.addIssue({
      code: 'custom',
      path: ['policyStatus'],
      message: 'Expert approval, content status, and policy status must agree.',
    });
  }

  if (!policyApproved && (
    value.rules.observationDurationMs !== null
    || value.rules.repeatLimit !== null
    || value.rules.achievementCriteria !== null
  )) {
    context.addIssue({
      code: 'custom',
      path: ['rules'],
      message: 'Unreviewed educational content cannot define expert thresholds.',
    });
  }

  if (policyApproved && (
    value.rules.observationDurationMs === null
    || value.rules.repeatLimit === null
    || value.rules.achievementCriteria === null
  )) {
    context.addIssue({
      code: 'custom',
      path: ['rules'],
      message: 'An approved policy must define its reviewed rules explicitly.',
    });
  }

  for (const stage of value.stages) {
    for (const kind of stage.candidateEvidenceKinds) {
      if (value.evidence[kind] === undefined) {
        context.addIssue({
          code: 'custom',
          path: ['evidence', kind],
          message: `Stage ${stage.id} uses evidence kind "${kind}" without a UI definition.`,
        });
      }
    }
  }

  const criterionIds = value.reviewCriteria.map(({ id }) => id);
  if (new Set(criterionIds).size !== criterionIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['reviewCriteria'],
      message: 'Review criterion ids must be unique.',
    });
  }
});

export type QuestContent = z.infer<typeof questDefinitionSchema>;
export type StageId = typeof stageIds[number];
export type EvidenceKind = typeof evidenceKinds[number];

/**
 * Evidence kinds of the original litter quest. Kept as a narrowed compatibility
 * type for the current UI, which still maps labels by this exact set until the
 * data-driven frontend rewrite lands.
 */
export const litterEvidenceKinds = [
  'location_photo',
  'environment_checklist',
  'tray_photo',
  'measurements',
  'equipment_answers',
  'use_mark',
  'observations',
  'care_photo',
  'knowledge_check',
] as const;
export type LitterEvidenceKind = typeof litterEvidenceKinds[number];
export type LitterQuestContent = Omit<QuestContent, 'stages'> & {
  stages: Array<Omit<QuestContent['stages'][number], 'candidateEvidenceKinds'> & {
    candidateEvidenceKinds: LitterEvidenceKind[];
  }>;
};
export type QuestTheme = typeof questThemes[number];
export type EvidenceDefinitionType = typeof evidenceDefinitionTypes[number];
export type EvidenceDefinition = z.infer<typeof evidenceDefinitionSchema>;
export type ReviewCriterion = z.infer<typeof reviewCriterionSchema>;

export const defaultQuestId = 'litter-friendship';

/**
 * Explicit quest registry source list. Add new validated quest JSON files here
 * (for example data/quests/fur.json and data/quests/outside.json) once their
 * content has been researched and reviewed. See data/quests/README.md.
 */
const questRegistrySources: readonly unknown[] = [
  litterQuest,
  furQuest,
  outsideQuest,
];

export const quests: readonly QuestContent[] = (() => {
  const parsed = questRegistrySources.map((source) => questDefinitionSchema.parse(source));
  const ids = new Set<string>();
  for (const item of parsed) {
    if (ids.has(item.questId)) {
      throw new Error(`Duplicate questId in quest registry: ${item.questId}`);
    }
    ids.add(item.questId);
  }
  if (!ids.has(defaultQuestId)) {
    throw new Error(`Default quest "${defaultQuestId}" is missing from the quest registry.`);
  }
  return parsed;
})();

export function getQuestById(questId: string): QuestContent | undefined {
  return quests.find((item) => item.questId === questId);
}

export const questDefinition: QuestContent = quests.find((item) => item.questId === defaultQuestId)
  ?? (() => { throw new Error(`Default quest "${defaultQuestId}" is missing from the quest registry.`); })();

export function isEducationalDraft(content: unknown): boolean {
  const parsed = questDefinitionSchema.safeParse(content);
  if (!parsed.success) return false;

  const validated = parsed.data;
  return validated.contentStatus === 'educational_draft' && !validated.expertApproved;
}

// Backward-compatible export for the default (litter) quest, narrowed to the
// nine litter evidence kinds expected by the existing UI.
export const quest: LitterQuestContent = questDefinition as LitterQuestContent;
