import { defaultQuestId, quests, type QuestContent } from '../domain/quest';
import {
  buildReviewReport,
  educationalReviewContext,
  validateReviewResponse,
  type ReviewReport,
  type ReviewResponse,
} from './contract';
import type { ReviewContext } from './context';

const syntheticAssessment = {
  criteria: [
    { criterion_id: 'C01', evidence_ids: ['E01'], status: 'supported', explanation: 'На тестовом фото виден свободный подход к лотку.' },
    { criterion_id: 'C02', evidence_ids: ['E01', 'E04'], status: 'needs_improvement', explanation: 'По этому примеру нельзя оценить всю область вокруг лотка.' },
    { criterion_id: 'C03', evidence_ids: [], status: 'insufficient', explanation: 'В примере нет сведений об уровне шума.' },
    { criterion_id: 'C04.1', evidence_ids: ['E02'], status: 'supported', explanation: 'В записи владельца есть отметка об уборке.' },
    { criterion_id: 'C04.2', evidence_ids: [], status: 'insufficient', explanation: 'В примере нет сведений об этом действии.' },
    { criterion_id: 'C04.3', evidence_ids: ['E02'], status: 'supported', explanation: 'В записи владельца есть отметка о замене наполнителя.' },
    { criterion_id: 'C05', evidence_ids: ['E01'], status: 'supported', explanation: 'На тестовом фото зона лотка отделена от мисок.' },
    { criterion_id: 'C06', evidence_ids: [], status: 'insufficient', explanation: 'В примере нет фото состояния наполнителя.' },
  ],
} satisfies ReviewResponse;

export type EducationalExampleReport = ReviewReport & {
  mode: 'educational_example';
  label: string;
  disclaimer: string;
};

type ExampleSpec = {
  context: ReviewContext;
  assessment: ReviewResponse;
};

function criteriaForContext(quest: QuestContent): ReviewContext['criteria'] {
  return quest.reviewCriteria.map((criterion) => ({
    id: criterion.id,
    label: criterion.label,
    ...(criterion.allowedEvidenceKinds !== undefined
      ? { allowedEvidenceKinds: criterion.allowedEvidenceKinds }
      : {}),
    ...(criterion.requiredEvidenceKinds !== undefined
      ? { requiredEvidenceKinds: criterion.requiredEvidenceKinds }
      : {}),
  }));
}

const furExample: ExampleSpec = {
  context: {
    questVersion: '0.4.0-educational',
    snapshotId: 'educational-example-coat-care',
    routeStatus: 'completed',
    criteria: criteriaForContext(quests.find((item) => item.questId === 'coat-care') ?? quests[0]),
    evidence: [
      { id: 'E01', kind: 'coat_photo' },
      { id: 'E02', kind: 'tool_photo' },
      { id: 'E03', kind: 'equipment_answers' },
      { id: 'E04', kind: 'grooming_mark' },
      { id: 'E05', kind: 'observations' },
      { id: 'E06', kind: 'coat_checklist' },
      { id: 'E07', kind: 'knowledge_check' },
    ],
  },
  assessment: {
    criteria: [
      { criterion_id: 'W01', evidence_ids: ['E01'], status: 'supported', explanation: 'На фото шерсть выглядит без явных колтунов, залысин и покраснений; при сомнениях стоит показать котика ветеринару.' },
      { criterion_id: 'W02', evidence_ids: ['E03', 'E02'], status: 'needs_improvement', explanation: 'Инструмент описан и показан на фото; стоит уточнить, подходит ли он типу шерсти.' },
      { criterion_id: 'W03', evidence_ids: ['E05'], status: 'supported', explanation: 'В записи отмечено, что котик был спокоен, а при дискомфорте сессию остановили.' },
      { criterion_id: 'W04', evidence_ids: [], status: 'insufficient', explanation: 'В примере не записано, в каком направлении расчёсывали шерсть.' },
      { criterion_id: 'W05', evidence_ids: ['E04'], status: 'supported', explanation: 'Есть отметка о короткой сессии расчёсывания.' },
      { criterion_id: 'W06', evidence_ids: ['E06', 'E07'], status: 'supported', explanation: 'Чек-лист и ответ на мини-вопрос показывают, что владелец замечает изменения кожи и шерсти и знает, когда обратиться к ветеринару.' },
    ],
  },
};

const outsideExample: ExampleSpec = {
  context: {
    questVersion: '0.4.0-educational',
    snapshotId: 'educational-example-outdoor-safety',
    routeStatus: 'completed',
    criteria: criteriaForContext(quests.find((item) => item.questId === 'outdoor-safety') ?? quests[0]),
    evidence: [
      { id: 'E01', kind: 'safe_place_photo' },
      { id: 'E02', kind: 'home_checklist' },
      { id: 'E03', kind: 'harness_photo' },
      { id: 'E04', kind: 'equipment_answers' },
      { id: 'E05', kind: 'harness_mark' },
      { id: 'E06', kind: 'outside_mark' },
      { id: 'E07', kind: 'observations' },
      { id: 'E08', kind: 'knowledge_check' },
    ],
  },
  assessment: {
    criteria: [
      { criterion_id: 'O01', evidence_ids: ['E03', 'E04'], status: 'needs_improvement', explanation: 'Шлейка и описание есть; посадку стоит перепроверить: по фото и описанию не всё однозначно.' },
      { criterion_id: 'O02', evidence_ids: ['E04'], status: 'supported', explanation: 'В описании указано, что поводок крепится к шлейке, а не к ошейнику.' },
      { criterion_id: 'O03', evidence_ids: ['E05', 'E07'], status: 'supported', explanation: 'По отметке и наблюдению котик оставался спокойным, а при признаках страха занятие остановили.' },
      { criterion_id: 'O04', evidence_ids: ['E06'], status: 'supported', explanation: 'Есть отметка о выходе на улицу в шлейке и на поводке под присмотром.' },
      { criterion_id: 'O05', evidence_ids: ['E07'], status: 'supported', explanation: 'В наблюдении отмечено, что поводок оставался свободным, а котик сам выбирал темп.' },
      { criterion_id: 'O06', evidence_ids: [], status: 'insufficient', explanation: 'В примере не записано, где именно и в какое время проходил выход.' },
      { criterion_id: 'O07', evidence_ids: ['E02', 'E01'], status: 'supported', explanation: 'Чек-лист и фото подтверждают, что дома есть безопасное место и альтернативы прогулке.' },
    ],
  },
};

function exampleSpecFor(quest: QuestContent): ExampleSpec {
  if (quest.questId === 'coat-care') return furExample;
  if (quest.questId === 'outdoor-safety') return outsideExample;
  return { context: educationalReviewContext, assessment: syntheticAssessment };
}

function exampleReportFor(quest: QuestContent): EducationalExampleReport {
  const spec = exampleSpecFor(quest);
  const validation = validateReviewResponse(spec.assessment, spec.context);
  if (!validation.success) {
    throw new Error(`Invalid educational review fixture for ${quest.questId}: ${validation.issues.join(', ')}`);
  }

  return {
    ...buildReviewReport(validation.data, spec.context),
    mode: 'educational_example',
    label: 'Пример отчёта',
    disclaimer: 'Подготовленный пример на вымышленных данных. Он не относится к вашему маршруту, профилю или фотографиям и не является оценкой питомца.',
  };
}

export function createEducationalExampleReport(quest?: QuestContent): EducationalExampleReport {
  if (quest) return exampleReportFor(quest);
  const defaultQuest = quests.find((item) => item.questId === defaultQuestId) ?? quests[0];
  return exampleReportFor(defaultQuest);
}
