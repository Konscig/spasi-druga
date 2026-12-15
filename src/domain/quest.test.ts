import { describe, expect, it } from 'vitest';
import { evidenceKinds, isEducationalDraft, quest, questDefinitionSchema } from './quest';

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

  it('includes knowledge_check and brief/theory content for every stage', () => {
    expect(evidenceKinds.at(-1)).toBe('knowledge_check');
    for (const stage of quest.stages) {
      expect(stage.candidateEvidenceKinds.at(-1)).toBe('knowledge_check');
      expect(stage.brief.now.trim()).not.toBe('');
      expect(stage.brief.todo.trim()).not.toBe('');
      expect(stage.brief.result.trim()).not.toBe('');
      expect(stage.theory.question.trim()).not.toBe('');
      expect(stage.theory.explanation.trim()).not.toBe('');
      expect(stage.theory.options.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
      expect(stage.theory.options.some(({ id }) => id === stage.theory.correctOptionId)).toBe(true);
    }
  });

  it('rejects a correctOptionId that is missing or duplicated option ids', () => {
    const withFirstStage = (mutate: (stage: typeof quest.stages[number]) => unknown) => ({
      ...quest,
      stages: quest.stages.map((stage, index) => (index === 0 ? mutate(stage) : stage)),
    });

    const invalidAnswer = withFirstStage((stage) => ({
      ...stage,
      theory: { ...stage.theory, correctOptionId: 'z' },
    }));
    expect(questDefinitionSchema.safeParse(invalidAnswer).success).toBe(false);

    const duplicateIds = withFirstStage((stage) => ({
      ...stage,
      theory: {
        ...stage.theory,
        options: [
          stage.theory.options[0],
          { ...stage.theory.options[1], id: stage.theory.options[0].id },
          stage.theory.options[2],
        ],
      },
    }));
    expect(questDefinitionSchema.safeParse(duplicateIds).success).toBe(false);

    const missingBrief = withFirstStage((stage) => {
      const copy: Record<string, unknown> = { ...stage };
      delete copy.brief;
      return copy;
    });
    expect(questDefinitionSchema.safeParse(missingBrief).success).toBe(false);

    const missingTheory = withFirstStage((stage) => {
      const copy: Record<string, unknown> = { ...stage };
      delete copy.theory;
      return copy;
    });
    expect(questDefinitionSchema.safeParse(missingTheory).success).toBe(false);
  });
});
