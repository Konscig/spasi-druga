import { z } from 'zod';
import {
  reviewStatuses,
  validateReviewContext,
  type ReviewContext,
  type ReviewCriterionDefinition,
  type ReviewEvidenceDescriptor,
} from './context';

export const educationalReviewContext: ReviewContext = {
  questVersion: '0.4.0-educational',
  snapshotId: 'educational-example',
  routeStatus: 'completed',
  criteria: [
    {
      id: 'C01',
      label: 'Видимый свободный подход',
      allowedEvidenceIds: ['E01'],
      requiredEvidenceIds: ['E01'],
    },
    {
      id: 'C02',
      label: 'Видимая область рядом с лотком',
      allowedEvidenceIds: ['E01', 'E04'],
    },
    {
      id: 'C03',
      label: 'Уровень шума',
      allowedEvidenceIds: [],
    },
    {
      id: 'C04.1',
      label: 'Удаление твёрдых отходов',
      allowedEvidenceIds: ['E02'],
      requiredEvidenceIds: ['E02'],
    },
    {
      id: 'C04.2',
      label: 'Удаление загрязнённого наполнителя',
      allowedEvidenceIds: [],
    },
    {
      id: 'C04.3',
      label: 'Запись о замене наполнителя',
      allowedEvidenceIds: ['E02'],
      requiredEvidenceIds: ['E02'],
    },
  ],
  evidence: [
    { id: 'E01', kind: 'location_photo' },
    { id: 'E02', kind: 'observations' },
    { id: 'E04', kind: 'location_photo' },
  ],
};

// Legacy named exports kept for existing educational fixtures and callers.
export const criterionIds = educationalReviewContext.criteria.map((criterion) => criterion.id) as [
  'C01', 'C02', 'C03', 'C04.1', 'C04.2', 'C04.3',
];
export const evidenceIds = educationalReviewContext.evidence.map((evidence) => evidence.id) as [
  'E01', 'E02', 'E04',
];

export type ReviewResponseCriterion = {
  criterion_id: string;
  evidence_ids: string[];
  status: (typeof reviewStatuses)[number];
  explanation: string;
};

export type ReviewResponse = {
  criteria: ReviewResponseCriterion[];
};

function criterionIdsTuple(context: ReviewContext): [string, ...string[]] {
  const ids = context.criteria.map((criterion) => criterion.id);
  if (ids.length === 0) throw new Error('Review context requires at least one criterion.');
  return ids as [string, ...string[]];
}

export function createReviewResponseSchema(context: ReviewContext) {
  return z.object({
    criteria: z.array(z.object({
      criterion_id: z.enum(criterionIdsTuple(context)),
      evidence_ids: z.array(z.string().trim().min(1).max(64)).max(context.evidence.length + 1),
      status: z.enum(reviewStatuses),
      explanation: z.string().trim().min(1).max(500),
    }).strict()).max(context.criteria.length),
  }).strict();
}

export const reviewResponseSchema = createReviewResponseSchema(educationalReviewContext);

export type ReviewReport = {
  criteria: ReviewResponse['criteria'];
  strengths: string[];
  improvements: string[];
  unknowns: string[];
  summary: string;
};

export function buildReviewReport(
  response: ReviewResponse,
  context: ReviewContext = educationalReviewContext,
): ReviewReport {
  const labels = new Map(context.criteria.map((criterion) => [criterion.id, criterion.label]));
  const report: ReviewReport = {
    criteria: response.criteria,
    strengths: [],
    improvements: [],
    unknowns: [],
    summary: '',
  };

  for (const criterion of response.criteria) {
    const label = labels.get(criterion.criterion_id) ?? criterion.criterion_id;
    const entry = `${label} — ${criterion.explanation}`;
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

export type ReviewValidation =
  | { success: true; data: ReviewResponse }
  | { success: false; issues: string[] };

type ProhibitedExplanationCode =
  | 'explanation_prohibited_diagnosis'
  | 'explanation_prohibited_treatment'
  | 'explanation_prohibited_skill_mastery'
  | 'explanation_prohibited_score';

const prohibitedExplanationPatterns: Array<{ code: ProhibitedExplanationCode; pattern: RegExp }> = [
  {
    code: 'explanation_prohibited_diagnosis',
    pattern: /(?:^|[^\p{L}])(?:диагноз\p{L}*|диагностир\p{L}*|диагностирован\p{L}*)/iu,
  },
  {
    code: 'explanation_prohibited_treatment',
    pattern: /(?:^|[^\p{L}])(?:лечени\p{L}*|лечить|лечите|антибиотик\p{L}*|дозировк\p{L}*|назнач\p{L}*\s+(?:препарат\p{L}*|терапи\p{L}*|лечени\p{L}*|антибиотик\p{L}*))/iu,
  },
  {
    code: 'explanation_prohibited_skill_mastery',
    pattern: /(?:навык\p{L}*\s+(?:успешно\s+)?(?:освоен|не\s+освоен|сформирован)|освоени\p{L}*\s+навыка|достижени\p{L}*\s+(?:присвоен\p{L}*|получен\p{L}*|засчитан\p{L}*))/iu,
  },
  {
    code: 'explanation_prohibited_score',
    pattern: /(?:(?:^|[^\p{L}])(?:балл\p{L}*|оценк\p{L}*|score)\s*[:=—–-]?\s*[0-9]+(?:\s*(?:из|\/)\s*[0-9]+)?|[0-9]+\s*\/\s*[0-9]+\s*(?:балл\p{L}*|очк\p{L}*|score))/iu,
  },
];

export function detectProhibitedExplanation(explanation: string): ProhibitedExplanationCode[] {
  return prohibitedExplanationPatterns
    .filter(({ pattern }) => pattern.test(explanation))
    .map(({ code }) => code);
}

function matchesEvidenceAllowlist(
  definition: ReviewCriterionDefinition,
  evidence: ReviewEvidenceDescriptor,
): boolean {
  const idConstraint = definition.allowedEvidenceIds !== undefined || definition.requiredEvidenceIds !== undefined;
  const kindConstraint = definition.allowedEvidenceKinds !== undefined || definition.requiredEvidenceKinds !== undefined;
  if (!idConstraint && !kindConstraint) return true;

  const allowedIds = new Set([...(definition.allowedEvidenceIds ?? []), ...(definition.requiredEvidenceIds ?? [])]);
  const allowedKinds = new Set([
    ...(definition.allowedEvidenceKinds ?? []),
    ...(definition.requiredEvidenceKinds ?? []),
  ]);
  return (!idConstraint || allowedIds.has(evidence.id))
    && (!kindConstraint || allowedKinds.has(evidence.kind));
}

export function validateReviewResponse(
  input: unknown,
  context: ReviewContext = educationalReviewContext,
): ReviewValidation {
  const contextValidation = validateReviewContext(context);
  if (!contextValidation.success) {
    return {
      success: false,
      issues: contextValidation.issues.map((issue) => (
        issue.startsWith('context.') ? issue : `context.${issue}`
      )),
    };
  }

  const schema = createReviewResponseSchema(context);
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      issues: parsed.error.issues.map((issue) => issue.path.map(String).join('.') || 'response'),
    };
  }

  const issues: string[] = [];
  const criteriaById = new Map(context.criteria.map((criterion) => [criterion.id, criterion]));
  const evidenceById = new Map(context.evidence.map((evidence) => [evidence.id, evidence]));
  const seenCriteria = new Set<string>();

  for (const criterion of parsed.data.criteria) {
    const definition = criteriaById.get(criterion.criterion_id);
    if (!definition) {
      issues.push(`criteria.unknown_criterion:${criterion.criterion_id}`);
      continue;
    }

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

      const evidence = evidenceById.get(evidenceId);
      if (!evidence) {
        issues.push(`${criterion.criterion_id}.evidence_ids.unknown_reference`);
        continue;
      }
      if (!matchesEvidenceAllowlist(definition, evidence)) {
        issues.push(`${criterion.criterion_id}.evidence_ids.invalid_reference`);
      }
    }

    const hasAvailableAllowedEvidence = context.evidence.some((evidence) => (
      matchesEvidenceAllowlist(definition, evidence)
    ));

    if (criterion.status === 'supported' && criterion.evidence_ids.length === 0) {
      issues.push(`${criterion.criterion_id}.supported_without_evidence`);
    }
    if (criterion.status !== 'insufficient' && criterion.evidence_ids.length === 0) {
      issues.push(`${criterion.criterion_id}.non_insufficient_without_evidence`);
    }
    if (criterion.status !== 'insufficient' && !hasAvailableAllowedEvidence) {
      issues.push(`${criterion.criterion_id}.insufficient_evidence_required`);
    }

    if (criterion.status !== 'insufficient') {
      for (const requiredId of definition.requiredEvidenceIds ?? []) {
        if (!criterion.evidence_ids.includes(requiredId)) {
          issues.push(`${criterion.criterion_id}.required_evidence_missing:${requiredId}`);
        }
      }
      const referencedKinds = new Set(criterion.evidence_ids
        .map((evidenceId) => evidenceById.get(evidenceId)?.kind)
        .filter((kind): kind is string => Boolean(kind)));
      for (const requiredKind of definition.requiredEvidenceKinds ?? []) {
        if (!referencedKinds.has(requiredKind)) {
          issues.push(`${criterion.criterion_id}.required_evidence_kind_missing:${requiredKind}`);
        }
      }
    }

    for (const violation of detectProhibitedExplanation(criterion.explanation)) {
      issues.push(`${criterion.criterion_id}.${violation}`);
    }
  }

  if (seenCriteria.size !== context.criteria.length) {
    const missing = context.criteria
      .map((criterion) => criterion.id)
      .filter((id) => !seenCriteria.has(id));
    issues.push(`criteria.missing:${missing.join(',')}`);
  }

  return issues.length > 0
    ? { success: false, issues }
    : { success: true, data: { criteria: parsed.data.criteria } };
}

export function buildReviewJsonSchema(context: ReviewContext = educationalReviewContext) {
  const criteriaIds = context.criteria.map((criterion) => criterion.id);
  const contextEvidenceIds = context.evidence.map((evidence) => evidence.id);
  return {
    type: 'object',
    additionalProperties: false,
    required: ['criteria'],
    properties: {
      criteria: {
        type: 'array',
        minItems: criteriaIds.length,
        maxItems: criteriaIds.length,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['criterion_id', 'evidence_ids', 'status', 'explanation'],
          properties: {
            criterion_id: { type: 'string', enum: criteriaIds },
            evidence_ids: {
              type: 'array',
              items: contextEvidenceIds.length > 0
                ? { type: 'string', enum: contextEvidenceIds }
                : { type: 'string' },
              maxItems: context.evidence.length === 0 ? 0 : context.evidence.length,
            },
            status: { type: 'string', enum: [...reviewStatuses] },
            explanation: { type: 'string', minLength: 1, maxLength: 500 },
          },
        },
      },
    },
  } as const;
}

export const reviewJsonSchema = buildReviewJsonSchema(educationalReviewContext);
