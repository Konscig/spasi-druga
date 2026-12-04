import { describe, expect, it } from 'vitest';
import { isEducationalDraft, quest, questDefinitionSchema } from './quest';

describe('quest fixture', () => {
  it('keeps the unreviewed quest explicitly marked as an educational draft', () => {
    expect(isEducationalDraft(quest)).toBe(true);
    expect(quest.stages.map(({ id }) => id)).toEqual(['L1', 'L2', 'L3', 'L4']);
    expect(quest.version).toBe('0.4.0-educational');
    expect(quest.rules).toEqual({
      observationDurationMs: null,
      repeatLimit: null,
      achievementCriteria: null,
    });
  });

  it('rejects mismatched expert approval and route order', () => {
    expect(questDefinitionSchema.safeParse({ ...quest, expertApproved: true }).success).toBe(false);
    expect(questDefinitionSchema.safeParse({
      ...quest,
      stages: [quest.stages[1], quest.stages[0], ...quest.stages.slice(2)],
    }).success).toBe(false);
    expect(isEducationalDraft({ ...quest, expertApproved: true })).toBe(false);
  });
});
