import { describe, expect, it } from 'vitest';
import type { StoredPhoto } from '../storage/indexed-db';
import {
  createInitialQuestState,
  questEngineStateSchema,
  reduceQuest,
  type EngineTestParameters,
  type QuestEvent,
} from './engine';
import { buildProgressJournal, type JournalPhoto } from './journal';
import { quest, type EvidenceKind, type StageId } from './quest';

const startTime = Date.parse('2026-12-15T10:00:00.000Z');
const label = 'TEST ONLY — not a product or veterinary rule' as const;
type StageRule = EngineTestParameters['stageRules']['L1'];

function makeParameters(
  overrides: Partial<Record<StageId, Partial<StageRule>>> = {},
): EngineTestParameters {
  const base: EngineTestParameters['stageRules'] = {
    L1: {
      requiredEvidenceKinds: ['location_photo'],
      observation: { mode: 'none' },
      maxAttempts: 4,
      onLimit: 'complete_without_achievement',
    },
    L2: {
      requiredEvidenceKinds: ['tray_photo'],
      observation: { mode: 'none' },
      maxAttempts: 4,
      onLimit: 'complete_without_achievement',
    },
    L3: {
      requiredEvidenceKinds: ['use_mark'],
      observation: { mode: 'none' },
      maxAttempts: 4,
      onLimit: 'complete_without_achievement',
    },
    L4: {
      requiredEvidenceKinds: ['care_photo'],
      observation: { mode: 'none' },
      maxAttempts: 4,
      onLimit: 'complete_without_achievement',
    },
  };

  return {
    source: 'test_only',
    label,
    stageRules: {
      L1: { ...base.L1, ...overrides.L1 },
      L2: { ...base.L2, ...overrides.L2 },
      L3: { ...base.L3, ...overrides.L3 },
      L4: { ...base.L4, ...overrides.L4 },
    },
  };
}

function createRunner(parameters: EngineTestParameters = makeParameters()) {
  let state = createInitialQuestState(quest);
  let clock = startTime;

  return {
    send(event: QuestEvent) {
      const result = reduceQuest(state, event, quest, clock, parameters);
      clock += 1_000;
      state = result.state;
      return result;
    },
    jump(milliseconds: number) {
      clock += milliseconds;
    },
    get state() {
      return state;
    },
  };
}

function startQ0(runner: ReturnType<typeof createRunner>) {
  return runner.send({
    type: 'INTAKE_ANSWERED',
    applicability: 'applicable',
    safety: 'clear',
  });
}

function completeAttempt(
  runner: ReturnType<typeof createRunner>,
  stageId: StageId,
  evidenceKind: EvidenceKind,
  evidenceId: string,
  result: 'passed' | 'not_met' = 'passed',
) {
  runner.send({ type: 'ACTION_RECORDED', stageId });
  runner.send({
    type: 'EVIDENCE_RECORDED',
    stageId,
    evidenceId,
    kind: evidenceKind,
    value: 'Учебная запись',
  });
  runner.send({ type: 'CHECK_PREPARED', stageId });
  return runner.send({ type: 'ASSESSMENT_RECORDED', stageId, result });
}

function buildFullRouteState(): ReturnType<ReturnType<typeof createRunner>['send']>['state'] {
  const runner = createRunner();
  startQ0(runner);
  completeAttempt(runner, 'L1', 'location_photo', 'l1-evidence');
  completeAttempt(runner, 'L2', 'tray_photo', 'l2-evidence');
  completeAttempt(runner, 'L3', 'use_mark', 'l3-evidence');
  completeAttempt(runner, 'L4', 'care_photo', 'l4-evidence');
  return runner.state;
}

describe('curated progress journal', () => {
  it('projects a long synthetic history into one card per configured milestone', () => {
    const runner = createRunner(makeParameters({
      L1: {
        requiredEvidenceKinds: ['location_photo', 'environment_checklist'],
        observation: { mode: 'wait', durationMs: 5_000 },
        maxAttempts: 4,
      },
      L3: { skillOnPass: 'partial' },
    }));

    runner.send({ type: 'ACTION_RECORDED', stageId: 'L1' });
    runner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'early-photo',
      kind: 'location_photo',
    });
    runner.send({ type: 'CHECK_PREPARED', stageId: 'L1' });

    runner.send({ type: 'Q0_DRAFT_UPDATED', profile: { petName: 'Мята' } });
    runner.send({ type: 'Q0_DRAFT_UPDATED', applicability: 'applicable' });
    runner.send({
      type: 'Q0_DRAFT_UPDATED',
      applicability: 'applicable',
      profile: { petName: 'Мята' },
    });
    startQ0(runner);

    runner.send({ type: 'ACTION_RECORDED', stageId: 'L1' });
    runner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'l1-old-photo',
      kind: 'location_photo',
    });
    runner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'l1-checklist',
      kind: 'environment_checklist',
    });
    runner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'l1-checklist-dup',
      kind: 'environment_checklist',
    });
    runner.send({ type: 'CHECK_PREPARED', stageId: 'L1' });
    runner.send({ type: 'ACTION_RECORDED', stageId: 'L1' });
    runner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'l1-dup',
      kind: 'location_photo',
    });
    runner.send({ type: 'WAIT_TICKED', stageId: 'L1' });
    runner.jump(6_000);
    runner.send({ type: 'WAIT_TICKED', stageId: 'L1' });
    runner.send({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'not_met' });

    runner.send({ type: 'ACTION_RECORDED', stageId: 'L1' });
    runner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'l1-new-photo',
      kind: 'location_photo',
    });
    runner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'l1-checklist-2',
      kind: 'environment_checklist',
    });
    runner.send({ type: 'CHECK_PREPARED', stageId: 'L1' });
    runner.jump(6_000);
    runner.send({ type: 'WAIT_TICKED', stageId: 'L1' });
    runner.send({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'passed' });

    completeAttempt(runner, 'L2', 'tray_photo', 'l2-photo');
    completeAttempt(runner, 'L3', 'use_mark', 'l3-mark');
    completeAttempt(runner, 'L4', 'care_photo', 'l4-photo');
    runner.send({ type: 'ASSESSMENT_RECORDED', stageId: 'L4', result: 'passed' });
    runner.send({ type: 'REVIEW_REQUESTED', mode: 'educational_example' });
    runner.send({ type: 'REVIEW_SUCCEEDED', mode: 'educational_example' });

    expect(runner.state.routeStatus).toBe('completed');
    expect(runner.state.skillStatus).toBe('partial');
    expect(runner.state.events.length).toBeGreaterThan(35);
    expect(runner.state.events.filter((event) => event.type === 'command_blocked').length).toBeGreaterThan(3);

    const journal = buildProgressJournal(runner.state, [], quest);
    expect(journal).toHaveLength(6);
    expect(journal.map((entry) => entry.id)).toEqual([
      'milestone:q0',
      'milestone:stage:L1',
      'milestone:stage:L2',
      'milestone:stage:L3',
      'milestone:stage:L4',
      'milestone:outcome',
    ]);
    expect(journal.map((entry) => entry.type)).toEqual([
      'q0',
      'stage_passed',
      'stage_passed',
      'stage_passed',
      'stage_passed',
      'route_outcome',
    ]);
    expect(new Set(journal.map((entry) => entry.id)).size).toBe(journal.length);

    const q0 = journal[0];
    expect(q0.title).toBe('Знакомство Q0');
    expect(q0.detail).toContain('Знакомство завершено');
    expect(q0.detail).toContain('маршрут подходит по ответам');
    expect(q0.detail).toContain('срочная помощь не отмечена');

    const l1 = journal.find((entry) => entry.stageId === 'L1');
    expect(l1?.title).toContain('Уютный уголок');
    expect(l1?.detail).toContain('Учебных попыток: 2');

    const outcome = journal.at(-1);
    expect(outcome?.detail).toContain('Маршрут завершён');
    expect(outcome?.detail).toContain('все этапы пройдены');
    expect(outcome?.detail).toContain('Навык: частично достигнут');
    expect(outcome?.detail).toContain('Маршрут и освоение навыка оцениваются раздельно');

    const times = journal.map((entry) => Date.parse(entry.at));
    expect(times).toEqual([...times].sort((left, right) => left - right));
  });

  it('aggregates repeated assessments and not_met attempts into one card per stage', () => {
    const runner = createRunner();
    startQ0(runner);

    completeAttempt(runner, 'L1', 'location_photo', 'l1-attempt-1', 'not_met');

    runner.send({ type: 'ACTION_RECORDED', stageId: 'L1' });
    runner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'l1-attempt-2',
      kind: 'location_photo',
    });
    runner.send({ type: 'CHECK_PREPARED', stageId: 'L1' });
    runner.send({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'unknown' });
    expect(runner.state.stageStatus).toBe('awaiting_evidence');
    runner.send({ type: 'CHECK_PREPARED', stageId: 'L1' });
    runner.send({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'not_met' });

    completeAttempt(runner, 'L1', 'location_photo', 'l1-attempt-3', 'passed');

    expect(runner.state.routeStatus).toBe('active');
    expect(runner.state.currentStageId).toBe('L2');
    expect(runner.state.events.filter((event) => event.type === 'assessment_recorded')).toHaveLength(4);

    const journal = buildProgressJournal(runner.state, [], quest);
    expect(journal).toHaveLength(2);
    expect(journal.map((entry) => entry.id)).toEqual(['milestone:q0', 'milestone:stage:L1']);

    const l1Cards = journal.filter((entry) => entry.stageId === 'L1');
    expect(l1Cards).toHaveLength(1);
    expect(l1Cards[0].type).toBe('stage_passed');
    expect(l1Cards[0].detail).toContain('Учебных попыток: 3');
    expect(journal.some((entry) => entry.type === 'route_outcome')).toBe(false);
    expect(journal.some((entry) => entry.id.includes('assessment'))).toBe(false);
  });

  it('keeps stable IDs and card count after reload and repeated projection', () => {
    const state = buildFullRouteState();
    const photos: JournalPhoto[] = [
      {
        id: 'l1-evidence',
        fileName: 'l1.png',
        createdAt: '2026-12-15T10:00:01.000Z',
        stageId: 'L1',
        evidenceKind: 'location_photo',
      },
      {
        id: 'l4-evidence',
        fileName: 'l4.jpg',
        createdAt: '2026-12-15T10:00:10.000Z',
        stageId: 'L4',
        evidenceKind: 'care_photo',
      },
    ];

    const first = buildProgressJournal(state, photos, quest);
    const repeated = buildProgressJournal(state, photos, quest);
    const restored = questEngineStateSchema.parse(JSON.parse(JSON.stringify(state)));
    const afterReload = buildProgressJournal(restored, photos, quest);
    const reversedPhotos = buildProgressJournal(restored, [...photos].reverse(), quest);

    expect(first).toHaveLength(6);
    expect(repeated).toEqual(first);
    expect(afterReload).toEqual(first);
    expect(reversedPhotos).toEqual(first);
    expect(afterReload.map((entry) => entry.id)).toEqual(first.map((entry) => entry.id));
    expect(new Set(afterReload.map((entry) => entry.id)).size).toBe(afterReload.length);
  });

  it('returns an empty projection when the state belongs to another quest version or id', () => {
    const state = buildFullRouteState();
    expect(buildProgressJournal(state, [], quest)).toHaveLength(6);

    expect(buildProgressJournal({ ...state, questVersion: '0.5.0' }, [], quest)).toEqual([]);
    expect(buildProgressJournal(state, [], { ...quest, version: '0.5.0' })).toEqual([]);
    expect(buildProgressJournal({ ...state, questId: 'other-quest' }, [], quest)).toEqual([]);
    expect(buildProgressJournal(state, [], { ...quest, questId: 'other-quest' })).toEqual([]);
  });

  it('gives one honest outcome card when completion happens at the limit without achievement', () => {
    const runner = createRunner(makeParameters({
      L1: { maxAttempts: 2, onLimit: 'complete_without_achievement' },
    }));
    startQ0(runner);
    completeAttempt(runner, 'L1', 'location_photo', 'l1-attempt-1', 'not_met');
    completeAttempt(runner, 'L1', 'location_photo', 'l1-attempt-2', 'not_met');

    expect(runner.state.routeStatus).toBe('completed');
    expect(runner.state.stageStatus).toBe('limit_reached');
    expect(runner.state.skillStatus).toBe('unknown');

    const journal = buildProgressJournal(runner.state, [], quest);
    expect(journal).toHaveLength(3);
    expect(journal.map((entry) => entry.id)).toEqual([
      'milestone:q0',
      'milestone:stage:L1',
      'milestone:outcome',
    ]);

    const stage = journal.find((entry) => entry.stageId === 'L1');
    expect(stage?.type).toBe('stage_limit_reached');
    expect(stage?.title).toContain('без достижения');
    expect(stage?.title).not.toContain('пройден');
    expect(stage?.detail).toContain('этап не пройден');
    expect(stage?.detail).toContain('достижение не присвоено');
    expect(stage?.detail).toContain('Учебных попыток: 2');

    const outcome = journal.find((entry) => entry.id === 'milestone:outcome');
    expect(outcome?.type).toBe('route_outcome');
    expect(outcome?.title).not.toContain('остановлен');
    expect(outcome?.detail).toContain('Маршрут завершён');
    expect(outcome?.detail).toContain('без достижения');
    expect(outcome?.detail).toContain('Навык: неизвестно');
    expect(outcome?.detail).toContain('раздельно');
    expect(journal.some((entry) => entry.type === 'stage_passed')).toBe(false);

    runner.send({ type: 'REVIEW_REQUESTED', mode: 'educational_example' });
    runner.send({ type: 'REVIEW_SUCCEEDED', mode: 'educational_example' });
    const afterReview = buildProgressJournal(runner.state, [], quest);
    expect(afterReview).toEqual(journal);
  });

  it('shows user, risk, and not_applicable stops honestly without false rewards', () => {
    const userRunner = createRunner();
    startQ0(userRunner);
    userRunner.send({ type: 'ACTION_RECORDED', stageId: 'L1' });
    userRunner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'l1-photo',
      kind: 'location_photo',
    });
    userRunner.send({ type: 'STOP_REQUESTED' });

    expect(userRunner.state.routeStatus).toBe('stopped');
    expect(userRunner.state.stopReason).toBe('user');
    const userJournal = buildProgressJournal(userRunner.state, [], quest);
    expect(userJournal.map((entry) => entry.id)).toEqual([
      'milestone:q0',
      'milestone:stage:L1',
      'milestone:outcome',
    ]);
    const userStage = userJournal.find((entry) => entry.stageId === 'L1');
    expect(userStage?.type).toBe('stage_stopped');
    expect(userStage?.title).toContain('остановлен');
    expect(userStage?.title).not.toContain('пройден');
    expect(userStage?.detail).toContain('по выбору пользователя');
    expect(userStage?.detail).toContain('не завершён');
    expect(userStage?.detail).toContain('достижение не присвоено');
    const userOutcome = userJournal.find((entry) => entry.id === 'milestone:outcome');
    expect(userOutcome?.title).toBe('Маршрут остановлен');
    expect(userOutcome?.detail).toContain('на этапе «Уютный уголок»');
    expect(userOutcome?.detail).toContain('остановка по выбору пользователя');
    expect(userOutcome?.detail).toContain('Навык: неизвестно');
    expect(userOutcome?.detail).toContain('раздельно');

    const riskRunner = createRunner();
    startQ0(riskRunner);
    riskRunner.send({ type: 'ACTION_RECORDED', stageId: 'L1' });
    riskRunner.send({ type: 'SAFETY_CHECKED', safety: 'risk_reported' });

    expect(riskRunner.state.routeStatus).toBe('stopped');
    expect(riskRunner.state.stopReason).toBe('risk_reported');
    const riskJournal = buildProgressJournal(riskRunner.state, [], quest);
    expect(riskJournal.map((entry) => entry.id)).toEqual([
      'milestone:q0',
      'milestone:stage:L1',
      'milestone:outcome',
    ]);
    const riskStage = riskJournal.find((entry) => entry.stageId === 'L1');
    expect(riskStage?.type).toBe('stage_stopped');
    expect(riskStage?.detail).toContain('риск для питомца');
    expect(riskStage?.detail).not.toContain('пройден');
    const riskOutcome = riskJournal.find((entry) => entry.id === 'milestone:outcome');
    expect(riskOutcome?.title).toBe('Маршрут остановлен');
    expect(riskOutcome?.detail).toContain('риск для питомца');
    expect(riskOutcome?.detail).toContain('помощь важнее фото, таймера и ревью');
    expect(riskOutcome?.detail).toContain('раздельно');

    const notApplicableRunner = createRunner();
    notApplicableRunner.send({
      type: 'INTAKE_ANSWERED',
      applicability: 'not_applicable',
      safety: 'clear',
    });

    expect(notApplicableRunner.state.routeStatus).toBe('stopped');
    expect(notApplicableRunner.state.stopReason).toBe('not_applicable');
    const notApplicableJournal = buildProgressJournal(notApplicableRunner.state, [], quest);
    expect(notApplicableJournal.map((entry) => entry.id)).toEqual([
      'milestone:q0',
      'milestone:outcome',
    ]);
    expect(notApplicableJournal.some((entry) => entry.stageId)).toBe(false);
    const notApplicableOutcome = notApplicableJournal.find((entry) => entry.id === 'milestone:outcome');
    expect(notApplicableOutcome?.title).toBe('Маршрут остановлен');
    expect(notApplicableOutcome?.detail).toContain('маршрут не подходит по ответам знакомства');
    expect(notApplicableOutcome?.detail).toContain('Навык: неизвестно');

    const q0RiskRunner = createRunner();
    q0RiskRunner.send({
      type: 'INTAKE_ANSWERED',
      applicability: 'unknown',
      safety: 'risk_reported',
    });
    const q0RiskJournal = buildProgressJournal(q0RiskRunner.state, [], quest);
    expect(q0RiskJournal.map((entry) => entry.id)).toEqual([
      'milestone:q0',
      'milestone:outcome',
    ]);
    expect(q0RiskJournal.some((entry) => entry.stageId)).toBe(false);
    expect(q0RiskJournal.at(-1)?.detail).toContain('риск для питомца');
  });

  it('infers the active stage for a legacy stop without stageId before any stage activity', () => {
    const runner = createRunner();
    startQ0(runner);
    runner.send({ type: 'STOP_REQUESTED' });

    expect(runner.state.events.at(-1)?.data.stageId).toBe('L1');
    const legacyEvents = runner.state.events.map((event) => {
      if (event.type !== 'stop_requested') return event;
      const legacyData: Record<string, string | number | boolean | null> = {};
      for (const [key, value] of Object.entries(event.data)) {
        if (key !== 'stageId') legacyData[key] = value;
      }
      return { ...event, data: legacyData };
    });
    const legacyState = { ...runner.state, events: legacyEvents };
    expect(legacyState.events.at(-1)?.data).not.toHaveProperty('stageId');
    expect(questEngineStateSchema.safeParse(legacyState).success).toBe(true);

    const journal = buildProgressJournal(legacyState, [], quest);
    expect(journal.map((entry) => entry.id)).toEqual([
      'milestone:q0',
      'milestone:stage:L1',
      'milestone:outcome',
    ]);
    const stage = journal.find((entry) => entry.stageId === 'L1');
    expect(stage?.type).toBe('stage_stopped');
    expect(stage?.title).toContain('остановлен');
    expect(stage?.title).not.toContain('пройден');
    expect(stage?.detail).toContain('по выбору пользователя');
    expect(stage?.detail).toContain('достижение не присвоено');
    expect(journal.find((entry) => entry.id === 'milestone:outcome')?.detail)
      .toContain('на этапе «Уютный уголок»');

    const draftRunner = createRunner();
    draftRunner.send({ type: 'Q0_DRAFT_UPDATED', profile: { petName: 'Мята' } });
    draftRunner.send({ type: 'STOP_REQUESTED' });
    const draftStopJournal = buildProgressJournal(draftRunner.state, [], quest);
    expect(draftStopJournal.map((entry) => entry.id)).toEqual([
      'milestone:q0',
      'milestone:outcome',
    ]);
    expect(draftStopJournal.some((entry) => entry.stageId)).toBe(false);
  });

  it('shows a retry-limit stop as one stage card and one honest outcome card', () => {
    const runner = createRunner(makeParameters({
      L1: { maxAttempts: 2, onLimit: 'stop' },
    }));
    startQ0(runner);
    completeAttempt(runner, 'L1', 'location_photo', 'l1-attempt-1', 'not_met');
    completeAttempt(runner, 'L1', 'location_photo', 'l1-attempt-2', 'not_met');

    expect(runner.state.routeStatus).toBe('stopped');
    expect(runner.state.stopReason).toBe('retry_limit');
    expect(runner.state.stageStatus).toBe('limit_reached');

    const journal = buildProgressJournal(runner.state, [], quest);
    expect(journal).toHaveLength(3);
    expect(journal.map((entry) => entry.id)).toEqual([
      'milestone:q0',
      'milestone:stage:L1',
      'milestone:outcome',
    ]);
    const stage = journal.find((entry) => entry.stageId === 'L1');
    expect(stage?.type).toBe('stage_limit_reached');
    expect(stage?.title).toContain('остановлен');
    expect(stage?.title).not.toContain('пройден');
    expect(stage?.detail).toContain('Учебный лимит повторов исчерпан');
    expect(stage?.detail).toContain('Учебных попыток: 2');

    const outcome = journal.find((entry) => entry.id === 'milestone:outcome');
    expect(outcome?.title).toBe('Маршрут остановлен');
    expect(outcome?.detail).toContain('на этапе «Уютный уголок»');
    expect(outcome?.detail).toContain('исчерпан учебный лимит повторов');
    expect(outcome?.detail).toContain('Навык: неизвестно');
    expect(outcome?.detail).toContain('раздельно');
  });

  it('selects one deterministic representative photo per stage and keeps text-only cards readable', () => {
    const runner = createRunner(makeParameters({ L1: { maxAttempts: 3 } }));
    startQ0(runner);
    completeAttempt(runner, 'L1', 'location_photo', 'photo-l1-old', 'not_met');
    completeAttempt(runner, 'L1', 'location_photo', 'photo-l1-new', 'passed');
    completeAttempt(runner, 'L2', 'tray_photo', 'photo-l2', 'passed');
    completeAttempt(runner, 'L3', 'use_mark', 'mark-l3', 'passed');
    completeAttempt(runner, 'L4', 'care_photo', 'photo-l4-wrong-stage', 'passed');

    const photos: JournalPhoto[] = [
      {
        id: 'photo-l1-old',
        fileName: 'old.png',
        createdAt: '2026-12-15T10:00:01.000Z',
        stageId: 'L1',
        evidenceKind: 'location_photo',
      },
      {
        id: 'photo-l2',
        fileName: 'tray.png',
        createdAt: '2026-12-15T10:00:02.000Z',
        stageId: 'L2',
        evidenceKind: 'tray_photo',
      },
      {
        id: 'orphan-photo',
        fileName: 'orphan.png',
        createdAt: '2026-12-15T10:00:03.000Z',
        stageId: 'L1',
        evidenceKind: 'location_photo',
      },
      {
        id: 'photo-l4-wrong-stage',
        fileName: 'wrong-stage.png',
        createdAt: '2026-12-15T10:00:04.000Z',
        stageId: 'L1',
        evidenceKind: 'care_photo',
      },
      {
        id: 'photo-l1-new',
        fileName: 'new.png',
        createdAt: '2026-12-15T10:00:05.000Z',
        stageId: 'L1',
        evidenceKind: 'location_photo',
      },
    ];

    const journal = buildProgressJournal(runner.state, photos, quest);
    expect(journal).toHaveLength(6);

    const l1 = journal.find((entry) => entry.stageId === 'L1');
    expect(l1?.photo).toEqual({ id: 'photo-l1-new', fileName: 'new.png' });

    const l2 = journal.find((entry) => entry.stageId === 'L2');
    expect(l2?.photo).toEqual({ id: 'photo-l2', fileName: 'tray.png' });

    const q0 = journal.find((entry) => entry.id === 'milestone:q0');
    expect(q0?.photo).toBeUndefined();
    expect(q0?.title.length).toBeGreaterThan(0);
    expect(q0?.detail.length).toBeGreaterThan(0);

    const l3 = journal.find((entry) => entry.stageId === 'L3');
    expect(l3?.photo).toBeUndefined();
    expect(l3?.title.length).toBeGreaterThan(0);
    expect(l3?.detail.length).toBeGreaterThan(0);

    const l4 = journal.find((entry) => entry.stageId === 'L4');
    expect(l4?.photo).toBeUndefined();
    expect(l4?.title.length).toBeGreaterThan(0);
    expect(l4?.detail.length).toBeGreaterThan(0);

    const outcome = journal.find((entry) => entry.id === 'milestone:outcome');
    expect(outcome?.photo).toBeUndefined();
    expect(outcome?.title.length).toBeGreaterThan(0);
    expect(outcome?.detail.length).toBeGreaterThan(0);

    expect(journal.filter((entry) => entry.photo).map((entry) => entry.photo?.id)).toEqual([
      'photo-l1-new',
      'photo-l2',
    ]);

    const reversed = buildProgressJournal(runner.state, [...photos].reverse(), quest);
    expect(reversed).toEqual(journal);

    const storedPhotos: StoredPhoto[] = photos.map((photo) => ({
      id: photo.id,
      fileName: photo.fileName,
      blob: new Blob(['synthetic'], { type: 'image/png' }),
      mimeType: 'image/png',
      createdAt: photo.createdAt ?? '2026-12-15T10:00:00.000Z',
      stageId: photo.stageId,
      evidenceKind: photo.evidenceKind,
    }));
    expect(buildProgressJournal(runner.state, storedPhotos, quest)).toEqual(journal);
  });

  it('does not invent milestones for blocked commands, waits, evidence, or intermediate checks', () => {
    const emptyRunner = createRunner();
    expect(buildProgressJournal(emptyRunner.state, [], quest)).toEqual([]);
    emptyRunner.send({ type: 'CHECK_PREPARED', stageId: 'L1' });
    emptyRunner.send({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'passed' });
    expect(emptyRunner.state.events).toHaveLength(2);
    expect(emptyRunner.state.events.every((event) => event.type === 'command_blocked')).toBe(true);
    expect(buildProgressJournal(emptyRunner.state, [], quest)).toEqual([]);

    const draftRunner = createRunner();
    draftRunner.send({ type: 'Q0_DRAFT_UPDATED', profile: { petName: 'Мята' } });
    draftRunner.send({ type: 'Q0_DRAFT_UPDATED', applicability: 'applicable' });
    draftRunner.send({
      type: 'Q0_DRAFT_UPDATED',
      applicability: 'applicable',
      safety: 'clear',
    });
    const draftJournal = buildProgressJournal(draftRunner.state, [], quest);
    expect(draftJournal).toHaveLength(1);
    expect(draftJournal[0].id).toBe('milestone:q0');
    expect(draftJournal[0].detail).toContain('Знакомство начато');
    expect(draftJournal[0].detail).toContain('маршрут подходит по ответам');

    const runner = createRunner(makeParameters({
      L1: {
        requiredEvidenceKinds: ['location_photo'],
        observation: { mode: 'wait', durationMs: 5_000 },
      },
    }));
    startQ0(runner);
    runner.send({ type: 'ACTION_RECORDED', stageId: 'L1' });
    runner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'l1-photo',
      kind: 'location_photo',
    });
    runner.send({
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'l1-photo-2',
      kind: 'location_photo',
    });
    runner.send({ type: 'CHECK_PREPARED', stageId: 'L1' });
    runner.send({ type: 'WAIT_TICKED', stageId: 'L1' });
    runner.send({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'passed' });
    runner.send({ type: 'ACTION_RECORDED', stageId: 'L1' });
    runner.send({ type: 'SAFETY_CHECKED', safety: 'clear' });

    expect(runner.state.routeStatus).toBe('active');
    expect(runner.state.events.some((event) => event.type === 'command_blocked')).toBe(true);
    expect(runner.state.events.some((event) => event.type === 'evidence_recorded')).toBe(true);
    expect(runner.state.events.some((event) => event.type === 'action_recorded')).toBe(true);
    expect(runner.state.events.some((event) => event.type === 'check_prepared')).toBe(true);
    expect(runner.state.events.some((event) => event.type === 'wait_ticked')).toBe(false);

    const journal = buildProgressJournal(runner.state, [], quest);
    expect(journal).toHaveLength(1);
    expect(journal[0].id).toBe('milestone:q0');
    expect(journal[0].type).toBe('q0');
    expect(journal.some((entry) => entry.id === 'milestone:stage:L1')).toBe(false);
    expect(journal.some((entry) => entry.id === 'milestone:outcome')).toBe(false);
  });

  it('reports test-only skill outcomes separately from route completion', () => {
    const cases = [
      { skillOnPass: 'achieved' as const, expected: 'достигнут по правилу движка' },
      { skillOnPass: 'not_achieved' as const, expected: 'не достигнут' },
    ];

    for (const { skillOnPass, expected } of cases) {
      const runner = createRunner(makeParameters({ L4: { skillOnPass } }));
      startQ0(runner);
      completeAttempt(runner, 'L1', 'location_photo', 'l1');
      completeAttempt(runner, 'L2', 'tray_photo', 'l2');
      completeAttempt(runner, 'L3', 'use_mark', 'l3');
      completeAttempt(runner, 'L4', 'care_photo', 'l4');

      expect(runner.state.routeStatus).toBe('completed');
      expect(runner.state.skillStatus).toBe(skillOnPass);

      const journal = buildProgressJournal(runner.state, [], quest);
      const outcome = journal.at(-1);
      expect(outcome?.type).toBe('route_outcome');
      expect(outcome?.detail).toContain('все этапы пройдены');
      expect(outcome?.detail).toContain(`Навык: ${expected}`);
      expect(outcome?.detail).toContain('раздельно');
    }
  });
});
