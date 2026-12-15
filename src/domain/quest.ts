import quest from '../../data/quest.json';
import { z } from 'zod';

export const stageIds = ['L1', 'L2', 'L3', 'L4'] as const;
export const evidenceKinds = [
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

const stageSchema = z.object({
  id: z.enum(stageIds),
  title: z.string().trim().min(1),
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
});

export const questDefinitionSchema = z.object({
  schemaVersion: z.literal(1),
  questId: z.string().trim().min(1),
  version: z.string().trim().min(1),
  title: z.string().trim().min(1),
  contentStatus: z.enum(['educational_draft', 'expert_approved']),
  expertApproved: z.boolean(),
  policyStatus: z.enum(['pending_expert_review', 'approved']),
  rules: z.object({
    observationDurationMs: z.number().int().nonnegative().nullable(),
    repeatLimit: z.number().int().positive().nullable(),
    achievementCriteria: z.array(z.string().trim().min(1)).min(1).nullable(),
  }).strict(),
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
});

export type QuestContent = z.infer<typeof questDefinitionSchema>;
export type StageId = typeof stageIds[number];
export type EvidenceKind = typeof evidenceKinds[number];

export const questDefinition = questDefinitionSchema.parse(quest);

export function isEducationalDraft(content: unknown): boolean {
  const parsed = questDefinitionSchema.safeParse(content);
  if (!parsed.success) return false;

  const validated = parsed.data;
  return validated.contentStatus === 'educational_draft' && !validated.expertApproved;
}

export { questDefinition as quest };
