import { describe, expect, it } from 'vitest';
import {
  createInitialQuestState,
  reduceQuest,
  type QuestEngineState,
  type QuestEvent,
} from './engine';
import {
  APP_STATE_SCHEMA_VERSION,
  appStateSchema,
  copyIntakeToQuest,
  createAccountState,
  createAppState,
  ensureQuestState,
  getActiveQuestState,
  migrateStoredState,
  selectQuest,
  type AppState,
} from './app-state';
import { quest, type EvidenceKind, type QuestContent } from './quest';

const startTime = Date.parse('2026-12-31T10:00:00.000Z');

function send(state: QuestEngineState<EvidenceKind>, event: QuestEvent, now = startTime) {
  return reduceQuest(state, event, quest, now);
}

const secondQuest = {
  ...quest,
  questId: 'second-quest',
  version: '0.1.0-test',
} as QuestContent;

function appStateWithSource(source: QuestEngineState<EvidenceKind>): AppState {
  return {
    schemaVersion: APP_STATE_SCHEMA_VERSION,
    activeQuestId: quest.questId,
    account: createAccountState('account_test_1234567890'),
    states: { [quest.questId]: source },
  };
}

describe('multi-quest app state', () => {
  it('creates a valid v2 state with the default quest', () => {
    const state = createAppState();
    expect(state.schemaVersion).toBe(2);
    expect(state.activeQuestId).toBe(quest.questId);
    expect(Object.keys(state.states)).toEqual([quest.questId]);
    expect(state.states[quest.questId]).toEqual(createInitialQuestState(quest));
    expect(appStateSchema.safeParse(state).success).toBe(true);
    expect(getActiveQuestState(state)?.questId).toBe(quest.questId);
  });

  it('adds a new quest state without overwriting existing progress', () => {
    const initial = createAppState(quest);
    const withSecond = ensureQuestState(initial, secondQuest);
    expect(withSecond).not.toBe(initial);
    expect(Object.keys(withSecond.states)).toEqual([quest.questId, secondQuest.questId]);
    expect(withSecond.states[secondQuest.questId].routeStatus).toBe('not_started');
    expect(withSecond.activeQuestId).toBe(quest.questId);

    const progressedSource = send(
      createInitialQuestState<EvidenceKind>(quest),
      { type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'clear' },
    ).state;
    const progressed = appStateWithSource(progressedSource);
    const ensured = ensureQuestState(progressed, secondQuest);
    expect(ensured.states[quest.questId]).toBe(progressedSource);
    expect(ensureQuestState(initial, quest)).toBe(initial);
  });

  it('selects only quests that have a state', () => {
    let state = ensureQuestState(createAppState(quest), secondQuest);
    expect(selectQuest(state, 'missing-quest')).toBe(state);
    expect(selectQuest(state, quest.questId)).toBe(state);

    state = selectQuest(state, secondQuest.questId);
    expect(state.activeQuestId).toBe(secondQuest.questId);
    expect(getActiveQuestState(state)?.questId).toBe(secondQuest.questId);
    expect(selectQuest(state, quest.questId).activeQuestId).toBe(quest.questId);
  });

  it('migrates a legacy single-quest state into AppState using its questId', () => {
    const legacy = send(
      createInitialQuestState<EvidenceKind>(quest),
      { type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'clear', profile: { petName: 'Мята' } },
    ).state;
    const stored = JSON.parse(JSON.stringify(legacy));
    expect(appStateSchema.safeParse(stored).success).toBe(false);

    const migrated = migrateStoredState(stored);
    expect(migrated).not.toBeNull();
    expect(migrated?.schemaVersion).toBe(2);
    expect(migrated?.activeQuestId).toBe(quest.questId);
    expect(Object.keys(migrated?.states ?? {})).toEqual([quest.questId]);
    expect(migrated?.states[quest.questId]).toEqual(legacy);
    expect(appStateSchema.safeParse(migrated).success).toBe(true);
  });

  it('returns an existing v2 AppState as-is and rejects unknown payloads', () => {
    const current = createAppState(quest);
    expect(migrateStoredState(current)).toEqual(current);
    expect(migrateStoredState(null)).toBeNull();
    expect(migrateStoredState({ routeStatus: 'active' })).toBeNull();
    expect(migrateStoredState({
      schemaVersion: 2,
      activeQuestId: 'missing',
      states: {},
    })).toBeNull();
    expect(migrateStoredState({
      schemaVersion: 2,
      activeQuestId: quest.questId,
      states: { other: current.states[quest.questId] },
    })).toBeNull();
  });

  it('copies a completed Q0 into a new quest and starts its route', () => {
    const source = send(
      createInitialQuestState<EvidenceKind>(quest),
      {
        type: 'INTAKE_ANSWERED',
        applicability: 'applicable',
        safety: 'clear',
        profile: { ownerName: 'Саша', petName: 'Мята' },
      },
    ).state;
    const appState = appStateWithSource(source);
    const copied = copyIntakeToQuest(appState, secondQuest, startTime + 1_000);

    expect(Object.keys(copied.states)).toEqual([quest.questId, secondQuest.questId]);
    expect(copied.activeQuestId).toBe(quest.questId);
    const target = copied.states[secondQuest.questId];
    expect(target.questId).toBe(secondQuest.questId);
    expect(target.q0Status).toBe('complete');
    expect(target.applicability).toBe('applicable');
    expect(target.safety).toBe('clear');
    expect(target.profile).toEqual({ ownerName: 'Саша', petName: 'Мята' });
    expect(target.routeStatus).toBe('active');
    expect(target.currentStageId).toBe('L1');
    expect(target.stageStatus).toBe('available');
    expect(target.events.some((event) => event.type === 'intake_answered')).toBe(true);
    expect(appStateSchema.safeParse(copied).success).toBe(true);
  });

  it('copies safety and applicability stops without starting a route', () => {
    const riskSource = send(
      createInitialQuestState<EvidenceKind>(quest),
      { type: 'INTAKE_ANSWERED', applicability: 'unknown', safety: 'risk_reported' },
    ).state;
    const riskCopied = copyIntakeToQuest(appStateWithSource(riskSource), secondQuest, startTime + 1_000);
    const riskTarget = riskCopied.states[secondQuest.questId];
    expect(riskTarget.routeStatus).toBe('stopped');
    expect(riskTarget.stopReason).toBe('risk_reported');
    expect(riskTarget.currentStageId).toBeNull();

    const notApplicableSource = send(
      createInitialQuestState<EvidenceKind>(quest),
      { type: 'INTAKE_ANSWERED', applicability: 'not_applicable', safety: 'clear' },
    ).state;
    const notApplicableCopied = copyIntakeToQuest(
      appStateWithSource(notApplicableSource),
      secondQuest,
      startTime + 2_000,
    );
    const notApplicableTarget = notApplicableCopied.states[secondQuest.questId];
    expect(notApplicableTarget.routeStatus).toBe('stopped');
    expect(notApplicableTarget.stopReason).toBe('not_applicable');
  });

  it('copies a Q0 draft without starting the route and leaves untouched states alone', () => {
    const untouched = createAppState(quest);
    expect(copyIntakeToQuest(untouched, secondQuest, startTime)).toBe(untouched);

    const draftSource = send(
      createInitialQuestState<EvidenceKind>(quest),
      {
        type: 'Q0_DRAFT_UPDATED',
        applicability: 'applicable',
        profile: { petName: 'Мята' },
      },
    ).state;
    const copied = copyIntakeToQuest(appStateWithSource(draftSource), secondQuest, startTime + 1_000);
    const target = copied.states[secondQuest.questId];
    expect(target.applicability).toBe('applicable');
    expect(target.profile).toEqual({ ownerName: null, petName: 'Мята' });
    expect(target.routeStatus).toBe('not_started');
    expect(target.currentStageId).toBeNull();
    expect(target.q0Status).toBe('incomplete');

    const alreadyPresent = ensureQuestState(copied, secondQuest);
    expect(copyIntakeToQuest(alreadyPresent, secondQuest, startTime + 2_000)).toBe(alreadyPresent);

    const clarificationSource = send(
      createInitialQuestState<EvidenceKind>(quest),
      { type: 'INTAKE_ANSWERED', applicability: 'unknown', safety: 'clear' },
    ).state;
    expect(clarificationSource.q0Status).toBe('needs_clarification');
    const clarificationCopied = copyIntakeToQuest(
      appStateWithSource(clarificationSource),
      secondQuest,
      startTime + 3_000,
    );
    const clarificationTarget = clarificationCopied.states[secondQuest.questId];
    expect(clarificationTarget.q0Status).toBe('needs_clarification');
    expect(clarificationTarget.safety).toBe('clear');
    expect(clarificationTarget.applicability).toBe('unknown');
    expect(clarificationTarget.routeStatus).toBe('not_started');
  });
});
