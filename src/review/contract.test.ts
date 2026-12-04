import { describe, expect, it } from 'vitest';
import { buildReviewReport, validateReviewResponse, type ReviewResponse } from './contract';

function validReview(): ReviewResponse {
  return {
    criteria: [
      { criterion_id: 'C01', evidence_ids: ['E01'], status: 'supported', explanation: 'Свободный подход виден в синтетическом кадре.' },
      { criterion_id: 'C02', evidence_ids: ['E01', 'E04'], status: 'needs_improvement', explanation: 'В синтетических кадрах видна только часть области.' },
      { criterion_id: 'C03', evidence_ids: [], status: 'insufficient', explanation: 'Сведений об уровне шума нет.' },
      { criterion_id: 'C04.1', evidence_ids: ['E02'], status: 'supported', explanation: 'Синтетический самоотчёт содержит эту отметку.' },
      { criterion_id: 'C04.2', evidence_ids: [], status: 'insufficient', explanation: 'Сведений об этом действии нет.' },
      { criterion_id: 'C04.3', evidence_ids: ['E02'], status: 'supported', explanation: 'Синтетический самоотчёт содержит эту запись.' },
    ],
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
    expect(report.strengths).toHaveLength(3);
    expect(report.improvements).toHaveLength(1);
    expect(report.unknowns).toHaveLength(2);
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
});
