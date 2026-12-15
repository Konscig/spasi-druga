import { describe, expect, it } from 'vitest';
import {
  buildReviewJsonSchema,
  buildReviewReport,
  detectProhibitedExplanation,
  educationalReviewContext,
  validateReviewResponse,
  type ReviewResponse,
} from './contract';
import { validateReviewContext, type ReviewContext } from './context';

function validReview(): ReviewResponse {
  return {
    criteria: [
      { criterion_id: 'C01', evidence_ids: ['E01'], status: 'supported', explanation: 'Свободный подход виден в синтетическом кадре.' },
      { criterion_id: 'C02', evidence_ids: ['E01', 'E04'], status: 'needs_improvement', explanation: 'В синтетических кадрах видна только часть области.' },
      { criterion_id: 'C03', evidence_ids: [], status: 'insufficient', explanation: 'Сведений об уровне шума нет.' },
      { criterion_id: 'C04.1', evidence_ids: ['E02'], status: 'supported', explanation: 'Синтетический самоотчёт содержит эту отметку.' },
      { criterion_id: 'C04.2', evidence_ids: [], status: 'insufficient', explanation: 'Сведений об этом действии нет.' },
      { criterion_id: 'C04.3', evidence_ids: ['E02'], status: 'supported', explanation: 'Синтетический самоотчёт содержит эту запись.' },
      { criterion_id: 'C05', evidence_ids: ['E01'], status: 'supported', explanation: 'На синтетическом кадре зона лотка отделена от мисок.' },
      { criterion_id: 'C06', evidence_ids: [], status: 'insufficient', explanation: 'В наборе нет фото состояния наполнителя.' },
    ],
  };
}

function contextualFixture(): { context: ReviewContext; response: ReviewResponse } {
  return {
    context: {
      questVersion: 'test-version',
      snapshotId: 'snapshot-test',
      routeStatus: 'completed',
      criteria: [
        {
          id: 'VISIBLE_ACCESS',
          label: 'Видимый доступ',
          allowedEvidenceKinds: ['location_photo'],
          requiredEvidenceKinds: ['location_photo'],
        },
        {
          id: 'NOISE_LEVEL',
          label: 'Уровень шума',
          allowedEvidenceKinds: ['environment_checklist'],
        },
        {
          id: 'CLAY_REMOVAL',
          label: 'Удаление загрязнённого наполнителя',
          allowedEvidenceKinds: ['observations'],
          requiredEvidenceKinds: ['observations'],
        },
        {
          id: 'OWNER_RECORD',
          label: 'Запись владельца',
          allowedEvidenceIds: ['obs-owner'],
          requiredEvidenceIds: ['obs-owner'],
        },
      ],
      evidence: [
        { id: 'photo-l1', kind: 'location_photo', stageId: 'L1' },
        { id: 'obs-owner', kind: 'observations', stageId: 'L4' },
        { id: 'photo-l4', kind: 'care_photo', stageId: 'L4' },
      ],
    },
    response: {
      criteria: [
        { criterion_id: 'VISIBLE_ACCESS', evidence_ids: ['photo-l1'], status: 'supported', explanation: 'На синтетическом фото видна свободная область.' },
        { criterion_id: 'NOISE_LEVEL', evidence_ids: [], status: 'insufficient', explanation: 'Сведений об уровне шума нет.' },
        { criterion_id: 'CLAY_REMOVAL', evidence_ids: ['obs-owner'], status: 'needs_improvement', explanation: 'По записи владельца действие отмечено не полностью.' },
        { criterion_id: 'OWNER_RECORD', evidence_ids: ['obs-owner'], status: 'supported', explanation: 'В записи владельца есть отметка о замене.' },
      ],
    },
  };
}

describe('final review response contract', () => {
  it('accepts the exact criterion set with allowed evidence references', () => {
    expect(validateReviewResponse(validReview()).success).toBe(true);
  });

  it('rejects duplicate and missing criterion IDs', () => {
    const response = validReview();
    response.criteria[1] = { ...response.criteria[0] };

    const result = validateReviewResponse(response);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues).toContain('C01.duplicate');
      expect(result.issues).toContain('criteria.missing:C02');
    }
  });

  it('rejects supported without evidence and evidence linked to the wrong criterion', () => {
    const response = validReview();
    response.criteria[0] = { ...response.criteria[0], evidence_ids: [] };
    response.criteria[2] = { ...response.criteria[2], status: 'supported', evidence_ids: ['E01'] };
    response.criteria[4] = { ...response.criteria[4], status: 'supported', evidence_ids: ['E02'] };

    const result = validateReviewResponse(response);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues).toContain('C01.supported_without_evidence');
      expect(result.issues).toContain('C03.insufficient_evidence_required');
      expect(result.issues).toContain('C04.2.evidence_ids.invalid_reference');
    }
  });

  it('rejects unknown criterion IDs and duplicate evidence references', () => {
    const unknownCriterion = structuredClone(validReview()) as unknown as {
      criteria: Array<{ criterion_id: string; evidence_ids: string[]; status: string; explanation: string }>;
    };
    unknownCriterion.criteria[0] = { ...unknownCriterion.criteria[0], criterion_id: 'C99' };
    const unknownResult = validateReviewResponse(unknownCriterion);
    expect(unknownResult.success).toBe(false);
    if (!unknownResult.success) expect(unknownResult.issues).toContain('criteria.0.criterion_id');

    const duplicateEvidence = validReview();
    duplicateEvidence.criteria[0] = { ...duplicateEvidence.criteria[0], evidence_ids: ['E01', 'E01'] };
    const duplicateResult = validateReviewResponse(duplicateEvidence);
    expect(duplicateResult.success).toBe(false);
    if (!duplicateResult.success) expect(duplicateResult.issues).toContain('C01.evidence_ids.duplicate');
  });

  it('derives every report section and the summary from validated criterion statuses', () => {
    const validation = validateReviewResponse(validReview());
    expect(validation.success).toBe(true);
    if (!validation.success) return;

    const report = buildReviewReport(validation.data);
    expect(report.strengths).toHaveLength(4);
    expect(report.improvements).toHaveLength(1);
    expect(report.unknowns).toHaveLength(3);
    expect(report.summary).toContain('сильные стороны');
    expect(report.summary).toContain('зоны для внимания');
    expect(report.summary).toContain('неизвестные данные');
    expect(report.summary).toContain('не устанавливает освоение навыка');
    expect(report).not.toHaveProperty('modelSummary');
  });

  it('rejects free-form top-level summaries instead of trusting them over criterion statuses', () => {
    const response = { ...validReview(), summary: 'Навык точно освоен.' };
    expect(validateReviewResponse(response).success).toBe(false);
  });

  it('validates against an arbitrary snapshot context instead of hardcoded fixture IDs', () => {
    const { context, response } = contextualFixture();
    expect(validateReviewContext(context).success).toBe(true);
    const validation = validateReviewResponse(response, context);
    expect(validation.success).toBe(true);
    if (!validation.success) return;

    const report = buildReviewReport(validation.data, context);
    expect(report.strengths[0]).toContain('Видимый доступ');
    expect(report.improvements[0]).toContain('Удаление загрязнённого наполнителя');
    expect(report.unknowns[0]).toContain('Уровень шума');

    const schema = buildReviewJsonSchema(context);
    expect(JSON.stringify(schema)).toContain('VISIBLE_ACCESS');
    expect(JSON.stringify(schema)).not.toContain('C01');
  });

  it('rejects unknown evidence IDs, disallowed kinds, duplicates and required evidence gaps', () => {
    const { context, response } = contextualFixture();
    const candidate = structuredClone(response);
    candidate.criteria[0] = {
      ...candidate.criteria[0],
      evidence_ids: ['photo-l4', 'missing-id'],
    };
    candidate.criteria[2] = {
      ...candidate.criteria[2],
      status: 'supported',
      evidence_ids: ['photo-l4'],
    };
    candidate.criteria[3] = {
      ...candidate.criteria[3],
      evidence_ids: ['obs-owner', 'obs-owner'],
    };

    const result = validateReviewResponse(candidate, context);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.issues).toContain('VISIBLE_ACCESS.evidence_ids.invalid_reference');
    expect(result.issues).toContain('VISIBLE_ACCESS.evidence_ids.unknown_reference');
    expect(result.issues).toContain('CLAY_REMOVAL.evidence_ids.invalid_reference');
    expect(result.issues).toContain('OWNER_RECORD.evidence_ids.duplicate');
  });

  it('requires required evidence kinds for non-insufficient status and allows insufficient without evidence', () => {
    const { context, response } = contextualFixture();
    const candidate = structuredClone(response);
    candidate.criteria[0] = {
      ...candidate.criteria[0],
      evidence_ids: ['obs-owner'],
    };
    candidate.criteria[1] = {
      ...candidate.criteria[1],
      status: 'supported',
      evidence_ids: [],
    };
    candidate.criteria[2] = {
      ...candidate.criteria[2],
      evidence_ids: [],
    };

    const result = validateReviewResponse(candidate, context);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.issues).toContain('VISIBLE_ACCESS.evidence_ids.invalid_reference');
    expect(result.issues).toContain('NOISE_LEVEL.supported_without_evidence');
    expect(result.issues).toContain('CLAY_REMOVAL.non_insufficient_without_evidence');
    expect(result.issues).toContain('CLAY_REMOVAL.required_evidence_kind_missing:observations');
  });

  it('rejects extra fields on criteria and at top level, including route or skill claims', () => {
    const { context, response } = contextualFixture();
    const withRoute = { ...response, routeStatus: 'completed', skillStatus: 'achieved', achievement: true };
    expect(validateReviewResponse(withRoute, context).success).toBe(false);

    const withCriterionExtra = structuredClone(response) as unknown as {
      criteria: Array<Record<string, unknown>>;
    };
    withCriterionExtra.criteria[0] = { ...withCriterionExtra.criteria[0], confidence: 0.9 };
    expect(validateReviewResponse(withCriterionExtra, context).success).toBe(false);
  });

  it('rejects conservative prohibited explanation content', () => {
    const { context, response } = contextualFixture();
    const diagnosis = structuredClone(response);
    diagnosis.criteria[0].explanation = 'По фото можно предположить диагноз.';
    const diagnosisResult = validateReviewResponse(diagnosis, context);
    expect(diagnosisResult.success).toBe(false);
    if (!diagnosisResult.success) {
      expect(diagnosisResult.issues).toContain('VISIBLE_ACCESS.explanation_prohibited_diagnosis');
    }

    const treatment = structuredClone(response);
    treatment.criteria[0].explanation = 'Рекомендуется лечение антибиотиками.';
    const treatmentResult = validateReviewResponse(treatment, context);
    expect(treatmentResult.success).toBe(false);
    if (!treatmentResult.success) {
      expect(treatmentResult.issues).toContain('VISIBLE_ACCESS.explanation_prohibited_treatment');
    }

    const mastery = structuredClone(response);
    mastery.criteria[0].explanation = 'Навык освоен, итоговая оценка 5 из 5.';
    const masteryResult = validateReviewResponse(mastery, context);
    expect(masteryResult.success).toBe(false);
    if (!masteryResult.success) {
      expect(masteryResult.issues).toContain('VISIBLE_ACCESS.explanation_prohibited_skill_mastery');
      expect(masteryResult.issues).toContain('VISIBLE_ACCESS.explanation_prohibited_score');
    }

    expect(detectProhibitedExplanation('На фото виден свободный проход к лотку.')).toEqual([]);
    expect(detectProhibitedExplanation('Данных для оценки уровня шума недостаточно.')).toEqual([]);
    expect(detectProhibitedExplanation('Оценка 5 из 5.')).toContain('explanation_prohibited_score');
  });

  it('rejects malformed or contradictory contexts before validating model output', () => {
    const { context } = contextualFixture();
    const duplicateEvidence: ReviewContext = {
      ...context,
      evidence: [...context.evidence, context.evidence[0]],
    };
    const duplicateResult = validateReviewContext(duplicateEvidence);
    expect(duplicateResult.success).toBe(false);
    if (!duplicateResult.success) {
      expect(duplicateResult.issues).toContain(`context.evidence.duplicate:${context.evidence[0].id}`);
    }

    const unknownRequired: ReviewContext = {
      ...context,
      criteria: context.criteria.map((criterion, index) => (
        index === 0 ? { ...criterion, requiredEvidenceIds: ['missing-evidence'] } : criterion
      )),
    };
    const unknownResult = validateReviewContext(unknownRequired);
    expect(unknownResult.success).toBe(false);
    if (!unknownResult.success) {
      expect(unknownResult.issues.some((issue) => issue.includes('unknown_required_evidence'))).toBe(true);
    }
  });

  it('accepts C05/C06 with allowed visual evidence kinds and rejects wrong kinds', () => {
    const context: ReviewContext = {
      questVersion: 'test-version',
      snapshotId: 'snapshot-c05-c06',
      routeStatus: 'completed',
      criteria: [
        {
          id: 'C05',
          label: 'Лоток отдельно от еды и воды',
          allowedEvidenceKinds: ['location_photo'],
          requiredEvidenceKinds: ['location_photo'],
        },
        {
          id: 'C06',
          label: 'Лоток используется по назначению',
          allowedEvidenceKinds: ['tray_photo', 'care_photo'],
        },
      ],
      evidence: [
        { id: 'photo-location', kind: 'location_photo' },
        { id: 'photo-tray', kind: 'tray_photo' },
        { id: 'photo-care', kind: 'care_photo' },
      ],
    };
    const valid = {
      criteria: [
        { criterion_id: 'C05', evidence_ids: ['photo-location'], status: 'needs_improvement', explanation: 'На фото лоток стоит рядом с мисками еды и воды.' },
        { criterion_id: 'C06', evidence_ids: ['photo-tray'], status: 'supported', explanation: 'Отлично! Лоток стоит как надо, но не забывай убирать! Как часто будешь это делать?' },
      ],
    };
    expect(validateReviewResponse(valid, context).success).toBe(true);

    const careVariant = structuredClone(valid);
    careVariant.criteria[1] = {
      ...careVariant.criteria[1],
      evidence_ids: ['photo-care'],
      status: 'supported',
      explanation: 'На фото лоток визуально чистый.',
    } as never;
    expect(validateReviewResponse(careVariant, context).success).toBe(true);

    const wrongC05 = structuredClone(valid);
    wrongC05.criteria[0] = {
      ...wrongC05.criteria[0],
      evidence_ids: ['photo-tray'],
      status: 'supported',
    };
    const wrongC05Result = validateReviewResponse(wrongC05, context);
    expect(wrongC05Result.success).toBe(false);
    if (!wrongC05Result.success) {
      expect(wrongC05Result.issues).toContain('C05.evidence_ids.invalid_reference');
      expect(wrongC05Result.issues).toContain('C05.required_evidence_kind_missing:location_photo');
    }

    const wrongC06 = structuredClone(valid);
    wrongC06.criteria[1] = {
      ...wrongC06.criteria[1],
      evidence_ids: ['photo-location'],
      status: 'supported',
    };
    const wrongC06Result = validateReviewResponse(wrongC06, context);
    expect(wrongC06Result.success).toBe(false);
    if (!wrongC06Result.success) {
      expect(wrongC06Result.issues).toContain('C06.evidence_ids.invalid_reference');
    }
  });

  it('keeps the educational context explicitly separate', () => {
    expect(educationalReviewContext.criteria.map((criterion) => criterion.id)).toEqual([
      'C01', 'C02', 'C03', 'C04.1', 'C04.2', 'C04.3', 'C05', 'C06',
    ]);
    expect(educationalReviewContext.snapshotId).toBe('educational-example');
  });
});
