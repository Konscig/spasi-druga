import { z } from 'zod';
import {
  MAX_EVIDENCE_TEXT_LENGTH,
  MAX_PHOTO_DATA_URL_LENGTH,
  MAX_REVIEW_CRITERIA,
  MAX_REVIEW_EVIDENCE,
  MAX_REVIEW_PHOTOS,
  MAX_TOTAL_EVIDENCE_TEXT_LENGTH,
  reviewCriterionDefinitionSchema,
  reviewEvidenceDescriptorSchema,
  type ReviewContext,
} from './context';

export const photoDataUrlSchema = z.string()
  .min(24)
  .max(MAX_PHOTO_DATA_URL_LENGTH)
  .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/);

export const reviewRequestEvidenceSchema = z.object({
  id: z.string().trim().min(1).max(64),
  kind: z.string().trim().min(1).max(64),
  stageId: z.string().trim().min(1).max(16).optional(),
  attemptId: z.string().trim().min(1).max(64).optional(),
  observedAt: z.string().datetime().optional(),
  text: z.string().trim().min(1).max(MAX_EVIDENCE_TEXT_LENGTH).optional(),
  photoDataUrl: photoDataUrlSchema.optional(),
}).strict();

export const reviewRequestSchema = z.object({
  consent: z.boolean(),
  questVersion: z.string().trim().min(1).max(64),
  snapshotId: z.string().trim().min(1).max(128),
  routeStatus: z.enum(['completed', 'stopped']),
  criteria: z.array(reviewCriterionDefinitionSchema).min(1).max(MAX_REVIEW_CRITERIA),
  evidence: z.array(reviewRequestEvidenceSchema).max(MAX_REVIEW_EVIDENCE),
}).strict().superRefine((value, context) => {
  const photoCount = value.evidence.filter((evidence) => evidence.photoDataUrl !== undefined).length;
  if (photoCount > MAX_REVIEW_PHOTOS) {
    context.addIssue({
      code: 'custom',
      path: ['evidence'],
      message: `too_many_photos:${MAX_REVIEW_PHOTOS}`,
    });
  }

  const totalText = value.evidence.reduce((sum, evidence) => sum + (evidence.text?.length ?? 0), 0);
  if (totalText > MAX_TOTAL_EVIDENCE_TEXT_LENGTH) {
    context.addIssue({
      code: 'custom',
      path: ['evidence'],
      message: `evidence_text_too_long:${MAX_TOTAL_EVIDENCE_TEXT_LENGTH}`,
    });
  }
});

export type ReviewRequestEvidence = z.infer<typeof reviewRequestEvidenceSchema>;
export type ReviewRequest = z.infer<typeof reviewRequestSchema>;

export const reviewRequestEvidenceDescriptorSchema = reviewEvidenceDescriptorSchema;

export function requestHasConsent(input: unknown): boolean {
  return typeof input === 'object'
    && input !== null
    && !Array.isArray(input)
    && (input as Record<string, unknown>).consent === true;
}

export function toReviewContext(request: ReviewRequest): ReviewContext {
  return {
    questVersion: request.questVersion,
    snapshotId: request.snapshotId,
    routeStatus: request.routeStatus,
    criteria: request.criteria,
    evidence: request.evidence.map((evidence) => ({
      id: evidence.id,
      kind: evidence.kind,
      ...(evidence.stageId !== undefined ? { stageId: evidence.stageId } : {}),
      ...(evidence.attemptId !== undefined ? { attemptId: evidence.attemptId } : {}),
      ...(evidence.observedAt !== undefined ? { observedAt: evidence.observedAt } : {}),
      ...(evidence.text !== undefined ? { text: evidence.text } : {}),
    })),
  };
}
