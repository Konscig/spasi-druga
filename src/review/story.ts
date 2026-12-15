import { z } from 'zod';
import { detectProhibitedCommentContent } from './comment';

export const storyCues = ['tray_quest_intro'] as const;
export type StoryCue = (typeof storyCues)[number];

export const STORY_TITLE_MAX_LENGTH = 48;
export const STORY_TEXT_MAX_LENGTH = 260;
export const STORY_MAX_SENTENCES = 3;
export const STORY_MAX_EMOJIS = 2;

export const storyRequestSchema = z.object({
  cue: z.enum(storyCues),
}).strict();

export type StoryRequest = z.infer<typeof storyRequestSchema>;

export const storyModelResponseSchema = z.object({
  title: z.string().min(1).max(STORY_TITLE_MAX_LENGTH),
  text: z.string().min(1).max(STORY_TEXT_MAX_LENGTH),
}).strict();

export const storyJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'text'],
  properties: {
    title: {
      type: 'string',
      minLength: 1,
      maxLength: STORY_TITLE_MAX_LENGTH,
    },
    text: {
      type: 'string',
      minLength: 1,
      maxLength: STORY_TEXT_MAX_LENGTH,
    },
  },
} as const;

export type StoryValidation =
  | { success: true; title: string; text: string }
  | { success: false; issues: string[] };

function normalizeField(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\u2060]/g, '')
    .trim()
    .replace(/[ \t]+/g, ' ');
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

function hasMarkdown(text: string): boolean {
  return /```/.test(text)
    || /^(?:#{1,6}\s)/.test(text)
    || /^(?:[-*+•]|\d+[.)])\s+/.test(text)
    || /^>\s?/.test(text)
    || /\*\*|__|~~|`|\[[^\]]+\]\([^)]+\)/.test(text);
}

function validateField(
  field: 'title' | 'text',
  value: string,
  maxLength: number,
): { value: string; issues: string[] } {
  const normalized = normalizeField(value);
  const issues: string[] = [];

  if (!normalized) {
    issues.push(`${field}_empty`);
  }
  if (/\n/.test(normalized)) issues.push(`${field}_multiline`);
  if (hasMarkdown(normalized)) issues.push(`${field}_markdown`);
  if (/[\?？]/.test(normalized)) issues.push(`${field}_question`);
  if (Array.from(normalized).length > maxLength) issues.push(`${field}_too_long`);
  if (!/\p{L}/u.test(normalized)) issues.push(`${field}_no_text`);
  if (field === 'text' && countSentences(normalized) > STORY_MAX_SENTENCES) {
    issues.push(`${field}_too_many_sentences`);
  }
  for (const code of detectProhibitedCommentContent(normalized)) {
    issues.push(`${field}_${code}`);
  }

  return { value: normalized, issues };
}

export function parseStoryModelResponse(content: unknown): StoryValidation {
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

  const schemaResult = storyModelResponseSchema.safeParse(parsed);
  if (!schemaResult.success) {
    const issues = schemaResult.error.issues.map((issue) => {
      if (issue.code === 'unrecognized_keys') return 'extra_fields';
      if (issue.path[0] === 'title' && issue.code === 'too_big') return 'title_too_long';
      if (issue.path[0] === 'title' && issue.code === 'too_small') return 'title_empty';
      if (issue.path[0] === 'text' && issue.code === 'too_big') return 'text_too_long';
      if (issue.path[0] === 'text' && issue.code === 'too_small') return 'text_empty';
      if (issue.path.length === 0) return 'invalid_schema';
      return `invalid_schema:${issue.path.map(String).join('.')}`;
    });
    return { success: false, issues: [...new Set(issues)] };
  }

  const titleResult = validateField('title', schemaResult.data.title, STORY_TITLE_MAX_LENGTH);
  const textResult = validateField('text', schemaResult.data.text, STORY_TEXT_MAX_LENGTH);
  const issues = [...titleResult.issues, ...textResult.issues];

  if (countEmoji(titleResult.value) + countEmoji(textResult.value) > STORY_MAX_EMOJIS) {
    issues.push('too_many_emojis');
  }

  const uniqueIssues = [...new Set(issues)];
  return uniqueIssues.length > 0
    ? { success: false, issues: uniqueIssues }
    : { success: true, title: titleResult.value, text: textResult.value };
}
