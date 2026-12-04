import { z } from 'zod';

export const criterionIds = ['C01', 'C02', 'C03', 'C04.1', 'C04.2', 'C04.3'] as const;
export const evidenceIds = ['E01', 'E02', 'E04'] as const;

export const reviewResponseSchema = z.object({
  criteria: z.array(z.object({
    criterion_id: z.enum(criterionIds),
    evidence_ids: z.array(z.enum(evidenceIds)).max(4),
    status: z.enum(['supported', 'needs_improvement', 'insufficient']),
    explanation: z.string().trim().min(1).max(500),
  }).strict()).length(criterionIds.length),
  strengths: z.array(z.string().trim().min(1).max(240)).max(6),
  improvements: z.array(z.string().trim().min(1).max(240)).max(6),
  unknowns: z.array(z.string().trim().min(1).max(240)).max(6),
  summary: z.string().trim().min(1).max(500),
}).strict();

export type ReviewResponse = z.infer<typeof reviewResponseSchema>;

const evidenceByCriterion: Record<(typeof criterionIds)[number], readonly string[]> = {
  C01: ['E01'],
  C02: ['E01', 'E04'],
  C03: [],
  'C04.1': ['E02'],
  'C04.2': [],
  'C04.3': ['E02'],
};

export type ReviewValidation =
  | { success: true; data: ReviewResponse }
  | { success: false; issues: string[] };

export function validateReviewResponse(input: unknown): ReviewValidation {
  const parsed = reviewResponseSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      issues: parsed.error.issues.map((issue) => issue.path.map(String).join('.') || 'response'),
    };
  }

  const issues: string[] = [];
  const seenCriteria = new Set<string>();
  for (const criterion of parsed.data.criteria) {
    if (seenCriteria.has(criterion.criterion_id)) {
      issues.push(`${criterion.criterion_id}.duplicate`);
    }
    seenCriteria.add(criterion.criterion_id);

    const seenEvidence = new Set<string>();
    for (const evidenceId of criterion.evidence_ids) {
      if (seenEvidence.has(evidenceId)) {
        issues.push(`${criterion.criterion_id}.evidence_ids.duplicate`);
      }
      seenEvidence.add(evidenceId);
      if (!evidenceByCriterion[criterion.criterion_id].includes(evidenceId)) {
        issues.push(`${criterion.criterion_id}.evidence_ids.invalid_reference`);
      }
    }

    if (criterion.status === 'supported' && criterion.evidence_ids.length === 0) {
      issues.push(`${criterion.criterion_id}.supported_without_evidence`);
    }
    if (criterion.status !== 'insufficient' && criterion.evidence_ids.length === 0) {
      issues.push(`${criterion.criterion_id}.non_insufficient_without_evidence`);
    }
    if (criterion.status !== 'insufficient' && evidenceByCriterion[criterion.criterion_id].length === 0) {
      issues.push(`${criterion.criterion_id}.insufficient_evidence_required`);
    }
  }

  if (seenCriteria.size !== criterionIds.length) {
    const missing = criterionIds.filter((id) => !seenCriteria.has(id));
    issues.push(`criteria.missing:${missing.join(',')}`);
  }

  for (const [key, values] of Object.entries({
    strengths: parsed.data.strengths,
    improvements: parsed.data.improvements,
    unknowns: parsed.data.unknowns,
  })) {
    if (new Set(values).size !== values.length) issues.push(`${key}.duplicate`);
  }

  return issues.length > 0
    ? { success: false, issues }
    : { success: true, data: parsed.data };
}

export const reviewJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['criteria', 'strengths', 'improvements', 'unknowns', 'summary'],
  properties: {
    criteria: {
      type: 'array',
      minItems: criterionIds.length,
      maxItems: criterionIds.length,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['criterion_id', 'evidence_ids', 'status', 'explanation'],
        properties: {
          criterion_id: { type: 'string', enum: criterionIds },
          evidence_ids: { type: 'array', items: { type: 'string', enum: evidenceIds }, maxItems: 4 },
          status: { type: 'string', enum: ['supported', 'needs_improvement', 'insufficient'] },
          explanation: { type: 'string', minLength: 1, maxLength: 500 },
        },
      },
    },
    strengths: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 240 }, maxItems: 6 },
    improvements: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 240 }, maxItems: 6 },
    unknowns: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 240 }, maxItems: 6 },
    summary: { type: 'string', minLength: 1, maxLength: 500 },
  },
} as const;
