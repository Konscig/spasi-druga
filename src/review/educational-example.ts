import {
  buildReviewReport,
  educationalReviewContext,
  validateReviewResponse,
  type ReviewReport,
  type ReviewResponse,
} from './contract';

const syntheticAssessment = {
  criteria: [
    { criterion_id: 'C01', evidence_ids: ['E01'], status: 'supported', explanation: 'Свободный подход виден в синтетическом изображении.' },
    { criterion_id: 'C02', evidence_ids: ['E01', 'E04'], status: 'needs_improvement', explanation: 'По учебным кадрам нельзя оценить всю область вокруг лотка.' },
    { criterion_id: 'C03', evidence_ids: [], status: 'insufficient', explanation: 'В наборе нет сведений об уровне шума.' },
    { criterion_id: 'C04.1', evidence_ids: ['E02'], status: 'supported', explanation: 'В синтетическом самоотчёте есть такая отметка.' },
    { criterion_id: 'C04.2', evidence_ids: [], status: 'insufficient', explanation: 'В наборе нет сведений об этом действии.' },
    { criterion_id: 'C04.3', evidence_ids: ['E02'], status: 'supported', explanation: 'Синтетический самоотчёт содержит запись о замене.' },
    { criterion_id: 'C05', evidence_ids: ['E01'], status: 'supported', explanation: 'На синтетическом кадре зона лотка отделена от мисок.' },
    { criterion_id: 'C06', evidence_ids: [], status: 'insufficient', explanation: 'В наборе нет фото состояния наполнителя.' },
  ],
} satisfies ReviewResponse;

export type EducationalExampleReport = ReviewReport & {
  mode: 'educational_example';
  label: 'Учебный пример, ИИ не вызывался';
  disclaimer: string;
};

export function createEducationalExampleReport(): EducationalExampleReport {
  const validation = validateReviewResponse(syntheticAssessment, educationalReviewContext);
  if (!validation.success) {
    throw new Error(`Invalid educational review fixture: ${validation.issues.join(', ')}`);
  }

  return {
    ...buildReviewReport(validation.data, educationalReviewContext),
    mode: 'educational_example',
    label: 'Учебный пример, ИИ не вызывался',
    disclaimer: 'Отчёт построен на синтетическом наборе. Он не относится к вашему маршруту, профилю или фотографиям и не является оценкой питомца.',
  };
}
