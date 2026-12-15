import { describe, expect, it } from 'vitest';
import {
  createInitialQuestState,
  engineTestParametersSchema,
  questEngineStateSchema,
  reduceQuest,
  type EngineTestParameters,
  type QuestEngineState,
  type QuestEvent,
} from './engine';
import { quest, type StageId } from './quest';

const startTime = Date.parse('2026-12-04T12:00:00.000Z');
const label = 'TEST ONLY — not a product or veterinary rule' as const;

const testParameters: EngineTestParameters = {
  source: 'test_only',
  label,
  stageRules: {
    L1: {
      requiredEvidenceKinds: ['location_photo'],
      observation: { mode: 'none' },
      maxAttempts: 2,
      onLimit: 'complete_without_achievement',
    },
    L2: {
      requiredEvidenceKinds: ['tray_photo'],
      observation: { mode: 'none' },
      maxAttempts: 2,
      onLimit: 'complete_without_achievement',
    },
    L3: {
      requiredEvidenceKinds: ['use_mark'],
      observation: { mode: 'none' },
      maxAttempts: 2,
      onLimit: 'complete_without_achievement',
      skillOnPass: 'partial',
    },
    L4: {
      requiredEvidenceKinds: ['care_photo'],
      observation: { mode: 'none' },
      maxAttempts: 2,
      onLimit: 'complete_without_achievement',
    },
  },
};

function send(
  state: QuestEngineState,
  event: QuestEvent,
  now = startTime,
  parameters: EngineTestParameters | undefined | null = testParameters,
) {
  return reduceQuest(state, event, quest, now, parameters ?? undefined);
}

function startedState(profile?: { ownerName?: string; petName?: string }): QuestEngineState {
  return send(createInitialQuestState(quest), {
    type: 'INTAKE_ANSWERED',
    applicability: 'applicable',
    safety: 'clear',
    ...(profile ? { profile } : {}),
  }).state;
}

function recordActionAndEvidence(
  state: QuestEngineState,
  stageId: StageId,
  evidenceKind = testParameters.stageRules[stageId].requiredEvidenceKinds[0],
  offset = 0,
): QuestEngineState {
  const action = send(state, { type: 'ACTION_RECORDED', stageId }, startTime + offset);
  const evidence = send(action.state, {
    type: 'EVIDENCE_RECORDED',
    stageId,
    evidenceId: `evidence-${stageId}-${offset}`,
    kind: evidenceKind,
  }, startTime + offset + 1);
  return evidence.state;
}

function passStage(state: QuestEngineState, stageId: StageId, offset = 0): QuestEngineState {
  const withEvidence = recordActionAndEvidence(state, stageId, undefined, offset);
  const prepared = send(withEvidence, { type: 'CHECK_PREPARED', stageId }, startTime + offset + 2);
  expect(prepared.state.stageStatus).toBe('ready_to_check');
  return send(prepared.state, {
    type: 'ASSESSMENT_RECORDED',
    stageId,
    result: 'passed',
  }, startTime + offset + 3).state;
}

describe('deterministic quest engine', () => {
  it('starts after applicable Q0 while allowing both optional profile fields to be skipped', () => {
    let state = createInitialQuestState(quest);
    state = send(state, {
      type: 'INTAKE_ANSWERED',
      applicability: 'unknown',
      safety: 'clear',
    }).state;
    expect(state.routeStatus).toBe('not_started');
    expect(state.q0Status).toBe('needs_clarification');
    expect(state.profile).toEqual({ ownerName: null, petName: null });

    state = send(state, {
      type: 'INTAKE_ANSWERED',
      applicability: 'applicable',
      safety: 'clear',
    }, startTime + 1).state;
    expect(state.routeStatus).toBe('active');
    expect(state.currentStageId).toBe('L1');
    expect(state.q0Status).toBe('complete');
    expect(state.profile).toEqual({ ownerName: null, petName: null });
  });

  it('persists and validates a partial Q0 draft without starting the route', () => {
    const initial = createInitialQuestState(quest);
    const draft = send(initial, {
      type: 'Q0_DRAFT_UPDATED',
      applicability: 'applicable',
      profile: { petName: 'Мята' },
    });
    expect(draft.state.applicability).toBe('applicable');
    expect(draft.state.safety).toBe('unknown');
    expect(draft.state.profile).toEqual({ ownerName: null, petName: 'Мята' });
    expect(draft.state.routeStatus).toBe('not_started');
    expect(questEngineStateSchema.safeParse(draft.state).success).toBe(true);
  });

  it('stops on a reported risk before evidence, timers, or assessments', () => {
    const initial = createInitialQuestState(quest);
    const risk = send(initial, {
      type: 'INTAKE_ANSWERED',
      applicability: 'unknown',
      safety: 'risk_reported',
    });

    expect(risk.state.routeStatus).toBe('stopped');
    expect(risk.state.stopReason).toBe('risk_reported');
    expect(risk.state.safety).toBe('risk_reported');
    expect(risk.state.currentStageId).toBeNull();
    expect(risk.state.events).toHaveLength(1);

    const laterAssessment = send(risk.state, {
      type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'passed',
    }, startTime + 1);
    expect(laterAssessment.outcome).toBe('ignored');
    expect(laterAssessment.state.routeStatus).toBe('stopped');
  });

  it('stops when Q0 applicability is negative without creating a task', () => {
    const stopped = send(createInitialQuestState(quest), {
      type: 'INTAKE_ANSWERED',
      applicability: 'not_applicable',
      safety: 'clear',
    });
    expect(stopped.state.routeStatus).toBe('stopped');
    expect(stopped.state.stopReason).toBe('not_applicable');
    expect(stopped.state.currentStageId).toBeNull();
  });

  it('records the active stage on stop events without changing route state validation', () => {
    let state = startedState();
    state = send(state, { type: 'ACTION_RECORDED', stageId: 'L1' }).state;

    const stopped = send(state, { type: 'STOP_REQUESTED' }, startTime + 2);
    expect(stopped.state.routeStatus).toBe('stopped');
    expect(stopped.state.stopReason).toBe('user');
    expect(stopped.state.events.at(-1)).toMatchObject({
      type: 'stop_requested',
      data: { stageId: 'L1' },
    });
    expect(questEngineStateSchema.safeParse(stopped.state).success).toBe(true);

    const riskStopped = send(state, { type: 'SAFETY_CHECKED', safety: 'risk_reported' }, startTime + 3);
    expect(riskStopped.state.events.at(-1)).toMatchObject({
      type: 'safety_checked',
      data: { safety: 'risk_reported', stageId: 'L1' },
    });
    expect(questEngineStateSchema.safeParse(riskStopped.state).success).toBe(true);

    const q0Risk = send(createInitialQuestState(quest), {
      type: 'INTAKE_ANSWERED',
      applicability: 'unknown',
      safety: 'risk_reported',
    });
    expect(q0Risk.state.events.at(-1)?.data).not.toHaveProperty('stageId');
  });

  it('blocks a normal check without required evidence but always permits a safe stop', () => {
    let state = startedState();
    state = send(state, { type: 'ACTION_RECORDED', stageId: 'L1' }).state;
    const prepared = send(state, { type: 'CHECK_PREPARED', stageId: 'L1' });
    expect(prepared.outcome).toBe('applied');
    expect(prepared.state.stageStatus).toBe('awaiting_evidence');

    const assessment = send(prepared.state, {
      type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'passed',
    }, startTime + 1);
    expect(assessment.outcome).toBe('blocked');
    expect(assessment.state.skillStatus).toBe('unknown');

    const stopped = send(prepared.state, { type: 'STOP_REQUESTED' }, startTime + 2);
    expect(stopped.state.routeStatus).toBe('stopped');
    expect(stopped.state.stopReason).toBe('user');
  });

  it('uses the injected clock for observation and preserves waiting before the due time', () => {
    const parameters: EngineTestParameters = {
      ...testParameters,
      stageRules: {
        ...testParameters.stageRules,
        L1: { ...testParameters.stageRules.L1, observation: { mode: 'wait', durationMs: 500 } },
      },
    };
    const withEvidence = recordActionAndEvidence(startedState(), 'L1');
    const waiting = send(withEvidence, { type: 'CHECK_PREPARED', stageId: 'L1' }, startTime + 2, parameters);
    expect(waiting.state.stageStatus).toBe('observing');
    expect(waiting.state.waitUntil).toBe(startTime + 502);

    const early = send(waiting.state, { type: 'WAIT_TICKED', stageId: 'L1' }, startTime + 501, parameters);
    expect(early.outcome).toBe('blocked');
    expect(early.reason).toBe('wait_not_elapsed');
    expect(early.state.stageStatus).toBe('observing');

    const due = send(early.state, { type: 'WAIT_TICKED', stageId: 'L1' }, startTime + 502, parameters);
    expect(due.state.stageStatus).toBe('ready_to_check');
    expect(due.state.waitUntil).toBeNull();
  });

  it('keeps unknown outcomes on the same stage without marking a failure or skill', () => {
    const withEvidence = recordActionAndEvidence(startedState(), 'L1');
    const prepared = send(withEvidence, { type: 'CHECK_PREPARED', stageId: 'L1' });
    const unknown = send(prepared.state, {
      type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'unknown',
    }, startTime + 4);
    expect(unknown.state.routeStatus).toBe('active');
    expect(unknown.state.currentStageId).toBe('L1');
    expect(unknown.state.stageStatus).toBe('awaiting_evidence');
    expect(unknown.state.completedAttempts.L1 ?? 0).toBe(0);
    expect(unknown.state.skillStatus).toBe('unknown');
  });

  it('does not count unknown evidence as complete and allows a later known answer', () => {
    let state = startedState();
    state = send(state, { type: 'ACTION_RECORDED', stageId: 'L1' }).state;
    state = send(state, {
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'unknown-location',
      kind: 'location_photo',
      value: 'Пока неизвестно',
      unknown: true,
    }).state;
    expect(state.evidenceKinds).toEqual([]);
    expect(state.unknownEvidenceKinds).toEqual(['location_photo']);

    const blocked = send(state, { type: 'CHECK_PREPARED', stageId: 'L1' });
    expect(blocked.state.stageStatus).toBe('awaiting_evidence');

    const known = send(blocked.state, {
      type: 'EVIDENCE_RECORDED',
      stageId: 'L1',
      evidenceId: 'known-location',
      kind: 'location_photo',
      value: 'Сохранено локально',
    });
    expect(known.state.evidenceKinds).toEqual(['location_photo']);
    expect(known.state.unknownEvidenceKinds).toEqual([]);
  });

  it('repeats only the same stage and completes at the test-only limit without achievement', () => {
    let state = startedState();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const offset = attempt * 10;
      const withEvidence = recordActionAndEvidence(state, 'L1', undefined, offset);
      const prepared = send(withEvidence, { type: 'CHECK_PREPARED', stageId: 'L1' }, startTime + offset + 2);
      const result = send(prepared.state, {
        type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'not_met',
      }, startTime + offset + 3);
      state = result.state;
      if (attempt === 0) {
        expect(state.routeStatus).toBe('active');
        expect(state.currentStageId).toBe('L1');
        expect(state.stageStatus).toBe('retry_available');
        expect(state.completedAttempts.L1).toBe(1);
      }
    }

    expect(state.routeStatus).toBe('completed');
    expect(state.stageStatus).toBe('limit_reached');
    expect(state.currentStageId).toBe('L1');
    expect(state.completedAttempts.L1).toBe(2);
    expect(state.skillStatus).toBe('unknown');
  });

  it('requires explicit test-only parameters instead of inventing a wait or retry limit', () => {
    const state = recordActionAndEvidence(startedState(), 'L1');
    const blocked = send(state, { type: 'CHECK_PREPARED', stageId: 'L1' }, startTime + 2, null);
    expect(blocked.state.stageStatus).toBe('awaiting_policy');
    expect(blocked.state.routeStatus).toBe('active');

    const invalidPolicy = engineTestParametersSchema.safeParse({
      ...testParameters,
      label: 'A real product rule',
    });
    expect(invalidPolicy.success).toBe(false);
  });

  it('completes the linear route while keeping route, skill, and review states independent', () => {
    let state = startedState();
    let offset = 0;
    for (const stage of quest.stages) {
      state = passStage(state, stage.id, offset);
      offset += 10;
    }

    expect(state.routeStatus).toBe('completed');
    expect(state.currentStageId).toBeNull();
    expect(state.skillStatus).toBe('partial');
    expect(state.reviewStatus).toBe('not_requested');

    const requested = send(state, { type: 'REVIEW_REQUESTED', mode: 'educational_example' }, startTime + offset);
    const ready = send(requested.state, { type: 'REVIEW_SUCCEEDED', mode: 'educational_example' }, startTime + offset + 1);
    expect(ready.state.routeStatus).toBe('completed');
    expect(ready.state.skillStatus).toBe('partial');
    expect(ready.state.reviewStatus).toBe('ready');
  });

  it('allows review after a safe stop and keeps progress when the user declines', () => {
    const stopped = send(startedState(), { type: 'STOP_REQUESTED' });
    const declined = send(stopped.state, { type: 'REVIEW_DECLINED' }, startTime + 1);
    expect(declined.state.routeStatus).toBe('stopped');
    expect(declined.state.stopReason).toBe('user');
    expect(declined.state.reviewStatus).toBe('declined');
    expect(declined.state.events).toHaveLength(stopped.state.events.length + 1);
  });

  it('blocks a duplicate pending review request without changing route progress', () => {
    const stopped = send(startedState(), { type: 'STOP_REQUESTED' });
    const requested = send(stopped.state, { type: 'REVIEW_REQUESTED', mode: 'real_ai' }, startTime + 1);
    const duplicate = send(requested.state, { type: 'REVIEW_REQUESTED', mode: 'real_ai' }, startTime + 2);

    expect(duplicate.outcome).toBe('blocked');
    expect(duplicate.reason).toBe('review_already_pending');
    expect(duplicate.state.reviewStatus).toBe('pending');
    expect(duplicate.state.routeStatus).toBe('stopped');
    expect(duplicate.state.skillStatus).toBe(stopped.state.skillStatus);
    expect(duplicate.state.events.at(-1)?.type).toBe('command_blocked');
  });

  it('keeps route progress after a failed review and permits a retry', () => {
    const completed = quest.stages.reduce((state, stage, index) => passStage(state, stage.id, index * 10), startedState());
    const requested = send(completed, { type: 'REVIEW_REQUESTED', mode: 'real_ai' }, startTime + 100);
    const failed = send(requested.state, { type: 'REVIEW_FAILED' }, startTime + 101);
    const retried = send(failed.state, { type: 'REVIEW_REQUESTED', mode: 'real_ai' }, startTime + 102);

    expect(failed.state.routeStatus).toBe('completed');
    expect(failed.state.skillStatus).toBe(completed.skillStatus);
    expect(failed.state.reviewStatus).toBe('failed');
    expect(retried.state.reviewStatus).toBe('pending');
    expect(retried.state.routeStatus).toBe(completed.routeStatus);
  });

  it('sets achieved only from an explicit deterministic engine rule', () => {
    const parameters: EngineTestParameters = {
      ...testParameters,
      stageRules: {
        ...testParameters.stageRules,
        L4: { ...testParameters.stageRules.L4, skillOnPass: 'achieved' },
      },
    };
    let state = startedState();
    let offset = 0;
    for (const stage of quest.stages) {
      const withEvidence = recordActionAndEvidence(state, stage.id, undefined, offset);
      const prepared = send(withEvidence, { type: 'CHECK_PREPARED', stageId: stage.id }, startTime + offset + 2, parameters);
      state = send(prepared.state, {
        type: 'ASSESSMENT_RECORDED', stageId: stage.id, result: 'passed',
      }, startTime + offset + 3, parameters).state;
      offset += 10;
    }

    expect(state.routeStatus).toBe('completed');
    expect(state.skillStatus).toBe('achieved');
  });

  it('prioritizes a later safety signal over an active observation wait', () => {
    const parameters: EngineTestParameters = {
      ...testParameters,
      stageRules: {
        ...testParameters.stageRules,
        L1: { ...testParameters.stageRules.L1, observation: { mode: 'wait', durationMs: 60_000 } },
      },
    };
    const withEvidence = recordActionAndEvidence(startedState(), 'L1');
    const waiting = send(withEvidence, { type: 'CHECK_PREPARED', stageId: 'L1' }, startTime + 2, parameters);
    const stopped = send(waiting.state, { type: 'SAFETY_CHECKED', safety: 'risk_reported' }, startTime + 3, parameters);
    expect(stopped.state.routeStatus).toBe('stopped');
    expect(stopped.state.stopReason).toBe('risk_reported');
    expect(stopped.state.waitUntil).toBeNull();
    expect(stopped.state.currentStageId).toBeNull();
  });

  it('refuses to apply a state to a different quest version', () => {
    const state = createInitialQuestState(quest);
    const mismatched = reduceQuest(state, { type: 'STOP_REQUESTED' }, { ...quest, version: '0.5.0' }, startTime);
    expect(mismatched.outcome).toBe('blocked');
    expect(mismatched.reason).toBe('quest_version_mismatch');
    expect(mismatched.state).toBe(state);
  });
});
