import { describe, expect, it } from 'vitest';
import { isEducationalDraft, quest } from './quest';

describe('quest fixture', () => {
  it('keeps the unreviewed quest explicitly marked as an educational draft', () => {
    expect(isEducationalDraft(quest)).toBe(true);
    expect(quest.stages).toEqual(['L1', 'L2', 'L3', 'L4']);
  });

  it('does not treat expert approval as a default', () => {
    expect(isEducationalDraft({ ...quest, expertApproved: true })).toBe(false);
  });
});
