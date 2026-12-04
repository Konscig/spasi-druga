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
}).strict();

export type ReviewResponse = z.infer<typeof reviewResponseSchema>;

const criterionLabels: Record<(typeof criterionIds)[number], string> = {
  C01: 'Видимый свободный подход',
  C02: 'Видимая область рядом с лотком',
  C03: 'Уровень шума',
  'C04.1': 'Удаление твёрдых отходов',
  'C04.2': 'Удаление загрязнённого наполнителя',
  'C04.3': 'Запись о замене наполнителя',
};

export type ReviewReport = {
  criteria: ReviewResponse['criteria'];
  strengths: string[];
  improvements: string[];
  unknowns: string[];
  summary: string;
};

export function buildReviewReport(response: ReviewResponse): ReviewReport {
  const report: ReviewReport = {
    criteria: response.criteria,
    strengths: [],
    improvements: [],
    unknowns: [],
    summary: '',
  };

  for (const criterion of response.criteria) {
    const entry = `${criterionLabels[criterion.criterion_id]} — ${criterion.explanation}`;
    if (criterion.status === 'supported') report.strengths.push(entry);
    else if (criterion.status === 'needs_improvement') report.improvements.push(entry);
    else report.unknowns.push(entry);
  }

  const groups = [
    report.strengths.length > 0 ? 'сильные стороны' : '',
    report.improvements.length > 0 ? 'зоны для внимания' : '',
    report.unknowns.length > 0 ? 'неизвестные данные' : '',
  ].filter(Boolean);
  report.summary = groups.length > 0
    ? `По критериям собраны разделы: ${groups.join(', ')}. Отчёт не устанавливает освоение навыка.`
    : 'Свидетельств для вывода нет. Отчёт не устанавливает освоение навыка.';
  return report;
}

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

  return issues.length > 0
    ? { success: false, issues }
    : { success: true, data: parsed.data };
}

export const reviewJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['criteria'],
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
  },
} as const;
