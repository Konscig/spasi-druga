import { describe, expect, it } from 'vitest';
import {
  defaultQuestId,
  evidenceKinds,
  getQuestById,
  isEducationalDraft,
  litterEvidenceKinds,
  quest,
  questDefinitionSchema,
  quests,
} from './quest';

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

  it('is self-contained with display metadata, evidence definitions, criteria, and sources', () => {
    expect(quest.theme).toBe('litter');
    expect(quest.tagline.trim()).not.toBe('');
    expect(quest.hero).toBe('litter');

    for (const kind of litterEvidenceKinds) {
      const definition = quest.evidence[kind];
      expect(definition, `missing evidence definition for ${kind}`).toBeDefined();
      expect(definition?.label.trim()).not.toBe('');
      expect(definition?.hint.trim()).not.toBe('');
    }
    expect(quest.evidence.environment_checklist?.type).toBe('checklist');
    expect(quest.evidence.environment_checklist?.items?.length).toBe(4);
    expect(quest.evidence.location_photo?.type).toBe('photo');
    expect(quest.evidence.knowledge_check?.type).toBe('knowledge_check');

    expect(quest.reviewCriteria.map(({ id }) => id)).toEqual([
      'C01', 'C02', 'C03', 'C04.1', 'C04.2', 'C04.3', 'C05', 'C06',
    ]);
    expect(quest.reviewSources).toEqual([
      'aafp-isfm-2014', 'aafp-isfm-2013', 'cornell-house-soiling',
    ]);
    expect(quest.stages.map(({ sources }) => sources)).toEqual([
      ['cornell-house-soiling', 'aafp-isfm-2014', 'aafp-isfm-2013'],
      ['aafp-isfm-2014', 'cornell-house-soiling'],
      ['aafp-isfm-2013', 'aafp-isfm-2014', 'cornell-house-soiling'],
      ['aafp-isfm-2014', 'cornell-house-soiling'],
    ]);

    for (const stage of quest.stages) {
      for (const kind of stage.candidateEvidenceKinds) {
        expect(quest.evidence[kind]).toBeDefined();
      }
    }
  });

  it('extends evidence kinds for future quests while keeping the litter kinds', () => {
    for (const kind of litterEvidenceKinds) {
      expect(evidenceKinds).toContain(kind);
    }
    for (const kind of [
      'coat_photo', 'grooming_checklist', 'brush_answers', 'grooming_mark',
      'session_photo', 'grooming_observations', 'safety_checklist', 'gear_photo',
      'harness_answers', 'harness_mark', 'walk_photo', 'walk_observations',
    ]) {
      expect(evidenceKinds).toContain(kind);
    }
    expect(new Set(evidenceKinds).size).toBe(evidenceKinds.length);
  });

  it('registers quests and looks them up by id', () => {
    expect(defaultQuestId).toBe(quest.questId);
    expect(quests.length).toBeGreaterThanOrEqual(1);
    expect(quests.map(({ questId }) => questId)).toContain(quest.questId);
    expect(getQuestById(quest.questId)?.title).toBe(quest.title);
    expect(getQuestById('missing-quest')).toBeUndefined();
  });

  it('validates a future quest with arbitrary criterion ids and new evidence kinds', () => {
    const futureQuest = {
      ...quest,
      questId: 'fur-test',
      version: '0.1.0-test',
      theme: 'fur',
      evidence: {
        coat_photo: { type: 'photo', label: 'Фото шерсти', hint: 'Сфотографируйте шерсть.' },
        grooming_checklist: {
          type: 'checklist',
          label: 'Условия расчёсывания',
          hint: 'Отметьте условия.',
          items: ['Спокойное место'],
        },
        brush_answers: { type: 'text', label: 'Инструменты', hint: 'Опишите инструменты.' },
        session_photo: { type: 'photo', label: 'Фото сеанса', hint: 'Сфотографируйте сеанс.' },
        knowledge_check: { type: 'knowledge_check', label: 'Проверь себя', hint: 'Выберите ответ.' },
      },
      reviewCriteria: [
        {
          id: 'FUR-01',
          label: 'Спокойное поведение',
          allowedEvidenceKinds: ['coat_photo', 'session_photo'],
          requiredEvidenceKinds: ['session_photo'],
        },
      ],
      reviewSources: ['future-source'],
      stages: quest.stages.map((stage, index) => ({
        ...stage,
        sources: ['future-source'],
        candidateEvidenceKinds: [
          ...(index === 0
            ? ['coat_photo', 'grooming_checklist']
            : index === 1
              ? ['brush_answers', 'coat_photo']
              : ['session_photo']),
          'knowledge_check',
        ],
      })),
    };
    expect(questDefinitionSchema.safeParse(futureQuest).success).toBe(true);
  });

  it('rejects missing evidence definitions, checklist without items, and invalid criteria', () => {
    const missingEvidence = structuredClone(quest) as Record<string, unknown>;
    delete (missingEvidence.evidence as Record<string, unknown>).location_photo;
    expect(questDefinitionSchema.safeParse(missingEvidence).success).toBe(false);

    const checklistWithoutItems = structuredClone(quest) as Record<string, unknown>;
    delete ((checklistWithoutItems.evidence as Record<string, unknown>).environment_checklist as Record<string, unknown>).items;
    expect(questDefinitionSchema.safeParse(checklistWithoutItems).success).toBe(false);

    const duplicateCriteria = {
      ...quest,
      reviewCriteria: [quest.reviewCriteria[0], quest.reviewCriteria[0]],
    };
    expect(questDefinitionSchema.safeParse(duplicateCriteria).success).toBe(false);

    const requiredNotAllowed = {
      ...quest,
      reviewCriteria: [{
        id: 'X01',
        label: 'Критерий',
        allowedEvidenceKinds: ['location_photo'],
        requiredEvidenceKinds: ['tray_photo'],
      }],
    };
    expect(questDefinitionSchema.safeParse(requiredNotAllowed).success).toBe(false);
  });
});
