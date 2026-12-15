import { z } from 'zod';

export const CRITERION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;
export const EVIDENCE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

export const MAX_REVIEW_CRITERIA = 12;
export const MAX_REVIEW_EVIDENCE = 20;
export const MAX_EVIDENCE_TEXT_LENGTH = 1000;
export const MAX_TOTAL_EVIDENCE_TEXT_LENGTH = 6000;
export const MAX_REVIEW_PHOTOS = 4;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const MAX_PHOTO_DATA_URL_LENGTH = Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 64;

export const reviewStatuses = ['supported', 'needs_improvement', 'insufficient'] as const;
export type ReviewStatusValue = (typeof reviewStatuses)[number];

export const reviewCriterionDefinitionSchema = z.object({
  id: z.string().trim().regex(CRITERION_ID_PATTERN),
  label: z.string().trim().min(1).max(160),
  allowedEvidenceIds: z.array(z.string().min(1).max(64)).max(MAX_REVIEW_EVIDENCE).optional(),
  allowedEvidenceKinds: z.array(z.string().trim().min(1).max(64)).max(32).optional(),
  requiredEvidenceIds: z.array(z.string().min(1).max(64)).max(MAX_REVIEW_EVIDENCE).optional(),
  requiredEvidenceKinds: z.array(z.string().trim().min(1).max(64)).max(32).optional(),
}).strict();

export const reviewEvidenceDescriptorSchema = z.object({
  id: z.string().trim().regex(EVIDENCE_ID_PATTERN),
  kind: z.string().trim().min(1).max(64),
  stageId: z.string().trim().min(1).max(16).optional(),
  attemptId: z.string().trim().min(1).max(64).optional(),
  observedAt: z.string().datetime().optional(),
  text: z.string().trim().min(1).max(MAX_EVIDENCE_TEXT_LENGTH).optional(),
}).strict();

export const reviewContextSchema = z.object({
  questVersion: z.string().trim().min(1).max(64),
  snapshotId: z.string().trim().min(1).max(128),
  routeStatus: z.enum(['completed', 'stopped']),
  criteria: z.array(reviewCriterionDefinitionSchema).min(1).max(MAX_REVIEW_CRITERIA),
  evidence: z.array(reviewEvidenceDescriptorSchema).max(MAX_REVIEW_EVIDENCE),
}).strict();

export type ReviewCriterionDefinition = z.infer<typeof reviewCriterionDefinitionSchema>;
export type ReviewEvidenceDescriptor = z.infer<typeof reviewEvidenceDescriptorSchema>;
export type ReviewContext = z.infer<typeof reviewContextSchema>;

export type ContextValidation =
  | { success: true; data: ReviewContext }
  | { success: false; issues: string[] };

export function evidenceMatchesCriterion(
  definition: ReviewCriterionDefinition,
  evidence: Pick<ReviewEvidenceDescriptor, 'id' | 'kind'>,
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

export function allowedEvidenceIdsForCriterion(
  definition: ReviewCriterionDefinition,
  evidence: readonly Pick<ReviewEvidenceDescriptor, 'id' | 'kind'>[],
): string[] {
  return evidence
    .filter((item) => evidenceMatchesCriterion(definition, item))
    .map((item) => item.id);
}

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (seen.has(value)) result.push(value);
    seen.add(value);
  }
  return result;
}

export function validateReviewContext(input: unknown): ContextValidation {
  const parsed = reviewContextSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      issues: parsed.error.issues.map((issue) => `context.${issue.path.map(String).join('.') || 'root'}`),
    };
  }

  const context = parsed.data;
  const issues: string[] = [];

  for (const duplicate of duplicates(context.criteria.map((criterion) => criterion.id))) {
    issues.push(`context.criteria.duplicate:${duplicate}`);
  }
  for (const duplicate of duplicates(context.evidence.map((evidence) => evidence.id))) {
    issues.push(`context.evidence.duplicate:${duplicate}`);
  }

  const evidenceById = new Map(context.evidence.map((evidence) => [evidence.id, evidence]));

  for (const criterion of context.criteria) {
    const idDuplicates = duplicates(criterion.allowedEvidenceIds ?? []);
    if (idDuplicates.length > 0) issues.push(`context.criteria.${criterion.id}.allowed_ids_duplicate`);
    const requiredIdDuplicates = duplicates(criterion.requiredEvidenceIds ?? []);
    if (requiredIdDuplicates.length > 0) issues.push(`context.criteria.${criterion.id}.required_ids_duplicate`);
    const kindDuplicates = duplicates(criterion.allowedEvidenceKinds ?? []);
    if (kindDuplicates.length > 0) issues.push(`context.criteria.${criterion.id}.allowed_kinds_duplicate`);
    const requiredKindDuplicates = duplicates(criterion.requiredEvidenceKinds ?? []);
    if (requiredKindDuplicates.length > 0) issues.push(`context.criteria.${criterion.id}.required_kinds_duplicate`);

    for (const evidenceId of criterion.allowedEvidenceIds ?? []) {
      if (!evidenceById.has(evidenceId)) {
        issues.push(`context.criteria.${criterion.id}.unknown_allowed_evidence:${evidenceId}`);
      }
    }
    for (const evidenceId of criterion.requiredEvidenceIds ?? []) {
      if (!evidenceById.has(evidenceId)) {
        issues.push(`context.criteria.${criterion.id}.unknown_required_evidence:${evidenceId}`);
      }
      if (criterion.allowedEvidenceIds !== undefined && !criterion.allowedEvidenceIds.includes(evidenceId)) {
        issues.push(`context.criteria.${criterion.id}.required_evidence_not_allowed:${evidenceId}`);
      }
    }

    if (criterion.allowedEvidenceKinds !== undefined) {
      for (const kind of criterion.requiredEvidenceKinds ?? []) {
        if (!criterion.allowedEvidenceKinds.includes(kind)) {
          issues.push(`context.criteria.${criterion.id}.required_kind_not_allowed:${kind}`);
        }
      }
    }
  }

  return issues.length > 0
    ? { success: false, issues }
    : { success: true, data: context };
}
