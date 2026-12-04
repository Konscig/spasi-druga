import { describe, expect, it } from 'vitest';
import { validateReviewResponse } from './contract';

function validReview() {
  return {
    criteria: [
      { criterion_id: 'C01', evidence_ids: ['E01'], status: 'supported', explanation: 'Синтетическое подтверждение по кадру.' },
      { criterion_id: 'C02', evidence_ids: ['E01', 'E04'], status: 'supported', explanation: 'Синтетическое подтверждение в видимой области.' },
      { criterion_id: 'C03', evidence_ids: [], status: 'insufficient', explanation: 'Сведений о шуме нет.' },
      { criterion_id: 'C04.1', evidence_ids: ['E02'], status: 'supported', explanation: 'Есть синтетический самоотчёт.' },
      { criterion_id: 'C04.2', evidence_ids: [], status: 'insufficient', explanation: 'Сведений об этом действии нет.' },
      { criterion_id: 'C04.3', evidence_ids: ['E02'], status: 'supported', explanation: 'Есть синтетический самоотчёт.' },
    ],
    strengths: ['Есть описание видимого результата.'],
    improvements: [],
    unknowns: ['Нет наблюдения за шумом.'],
    summary: 'Учебный пример без выводов об освоении навыка.',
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
    const unknownCriterion = validReview();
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

  it('requires evidence for a needs_improvement assessment', () => {
    const response = validReview();
    response.criteria[3] = { ...response.criteria[3], status: 'needs_improvement', evidence_ids: [] };

    const result = validateReviewResponse(response);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.issues).toContain('C04.1.non_insufficient_without_evidence');
  });
});
