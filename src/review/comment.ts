import { z } from 'zod';

export const commentStepIds = ['Q0', 'L1', 'L2', 'L3', 'L4'] as const;
export const commentEvidenceKinds = [
  'location_photo',
  'environment_checklist',
  'tray_photo',
  'measurements',
  'equipment_answers',
  'use_mark',
  'observations',
  'care_photo',
] as const;

export type CommentStepId = (typeof commentStepIds)[number];
export type CommentEvidenceKind = (typeof commentEvidenceKinds)[number];

export const COMMENT_MAX_LENGTH = 200;
export const COMMENT_MAX_SENTENCES = 2;
export const COMMENT_MAX_EMOJIS = 2;

export const commentRequestSchema = z.object({
  stepId: z.enum(commentStepIds),
  evidenceKind: z.enum(commentEvidenceKinds).optional(),
}).strict();

export type CommentRequest = z.infer<typeof commentRequestSchema>;

export type CommentValidation =
  | { success: true; text: string }
  | { success: false; issues: string[] };

export const commentModelResponseSchema = z.object({
  text: z.string().min(1).max(COMMENT_MAX_LENGTH),
}).strict();

export const commentJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['text'],
  properties: {
    text: {
      type: 'string',
      minLength: 1,
      maxLength: COMMENT_MAX_LENGTH,
    },
  },
} as const;

const prohibitedCommentPatterns: Array<{ code: string; pattern: RegExp }> = [
  {
    code: 'prohibited_diagnosis',
    pattern: /(?:^|[^\p{L}])(?:диагноз\p{L}*|диагностир\p{L}*|диагностирован\p{L}*)/iu,
  },
  {
    code: 'prohibited_treatment',
    pattern: /(?:^|[^\p{L}])(?:лечени\p{L}*|лечить|лечите|терапи\p{L}*)/iu,
  },
  {
    code: 'prohibited_medication',
    pattern: /(?:^|[^\p{L}])(?:лекарств\p{L}*|препарат\p{L}*|антибиотик\p{L}*)/iu,
  },
  {
    code: 'prohibited_dosage',
    pattern: /(?:^|[^\p{L}])(?:дозировк\p{L}*|миллиграмм\p{L}*|мг\s*\/\s*кг)/iu,
  },
  {
    code: 'prohibited_skill_mastery',
    pattern: /(?:навык\p{L}*\s+(?:успешно\s+)?(?:освоен|не\s+освоен|сформирован)|освоени\p{L}*\s+навыка)/iu,
  },
  {
    code: 'prohibited_achievement',
    pattern: /(?:^|[^\p{L}])(?:достижени\p{L}*|балл\p{L}*|оценк\p{L}*|score)/iu,
  },
];

export function detectProhibitedCommentContent(text: string): string[] {
  return prohibitedCommentPatterns
    .filter(({ pattern }) => pattern.test(text))
    .map(({ code }) => code);
}

function countSentences(text: string): number {
  return text
    .split(/[.!?…]+(?=\s|$)/u)
    .map((part) => part.trim())
    .filter((part) => /[\p{L}\p{N}]/u.test(part))
    .length;
}

function countEmoji(text: string): number {
  return text.match(/\p{Extended_Pictographic}/gu)?.length ?? 0;
}

export function validateCommentText(content: unknown): CommentValidation {
  if (typeof content !== 'string') {
    return { success: false, issues: ['not_string'] };
  }

  let text = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  text = text.replace(/[\u200B-\u200D\u2060]/g, '');

  if (!text) {
    return { success: false, issues: ['empty'] };
  }

  const issues: string[] = [];

  if (/\n/.test(text)) issues.push('multiline');

  // Normalize extra spaces while preserving words and emoji.
  text = text.replace(/[ \t]+/g, ' ').trim();

  if (/```/.test(text)) issues.push('markdown_code_fence');
  if (/^(?:#{1,6}\s)/.test(text)) issues.push('markdown_heading');
  if (/^(?:[-*+•]|\d+[.)])\s+/.test(text)) issues.push('markdown_list');
  if (/^>\s?/.test(text)) issues.push('markdown_quote');
  if (/\*\*|__|~~|`|\[[^\]]+\]\([^)]+\)/.test(text)) issues.push('markdown_formatting');

  if (/[\?？]/.test(text)) issues.push('question_not_allowed');

  if (Array.from(text).length > COMMENT_MAX_LENGTH) issues.push('too_long');

  if (!/\p{L}/u.test(text)) issues.push('no_text');

  if (countSentences(text) > COMMENT_MAX_SENTENCES) issues.push('too_many_sentences');

  if (countEmoji(text) > COMMENT_MAX_EMOJIS) issues.push('too_many_emojis');

  issues.push(...detectProhibitedCommentContent(text));

  const uniqueIssues = [...new Set(issues)];
  return uniqueIssues.length > 0
    ? { success: false, issues: uniqueIssues }
    : { success: true, text };
}

export function parseCommentModelResponse(content: unknown): CommentValidation {
  if (typeof content !== 'string') {
    return { success: false, issues: ['not_string'] };
  }
  const trimmed = content.trim();
  if (!trimmed) {
    return { success: false, issues: ['empty'] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { success: false, issues: ['invalid_json'] };
  }

  const schemaResult = commentModelResponseSchema.safeParse(parsed);
  if (!schemaResult.success) {
    const issues = schemaResult.error.issues.map((issue) => {
      if (issue.code === 'unrecognized_keys') return 'extra_fields';
      if (issue.path.length === 0) return 'invalid_schema';
      if (issue.path[0] === 'text' && issue.code === 'too_big') return 'too_long';
      if (issue.path[0] === 'text' && issue.code === 'too_small') return 'empty';
      return `invalid_schema:${issue.path.map(String).join('.')}`;
    });
    return { success: false, issues: [...new Set(issues)] };
  }

  return validateCommentText(schemaResult.data.text);
}
