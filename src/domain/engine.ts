import { z } from 'zod';
import { evidenceKinds, stageIds, type EvidenceKind, type QuestContent, type StageId } from './quest';

export type RouteStatus = 'not_started' | 'active' | 'completed' | 'stopped';
export type SkillStatus = 'unknown' | 'not_achieved' | 'partial' | 'achieved';
export type ReviewStatus = 'not_requested' | 'pending' | 'ready' | 'failed' | 'declined';
export type StageStatus =
  | 'unavailable'
  | 'available'
  | 'observing'
  | 'ready_to_check'
  | 'awaiting_evidence'
  | 'retry_available'
  | 'awaiting_policy'
  | 'limit_reached'
  | 'passed';

export type ApplicabilityStatus = 'unknown' | 'applicable' | 'not_applicable';
export type SafetyStatus = 'unknown' | 'clear' | 'risk_reported';

const testStageRuleSchema = z.object({
  requiredEvidenceKinds: z.array(z.enum(evidenceKinds)),
  observation: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('none') }).strict(),
    z.object({ mode: z.literal('wait'), durationMs: z.number().int().positive() }).strict(),
  ]),
  maxAttempts: z.number().int().positive(),
  onLimit: z.enum(['complete_without_achievement', 'stop']),
  skillOnPass: z.enum(['not_achieved', 'partial', 'achieved']).optional(),
}).strict();

export const engineTestParametersSchema = z.object({
  source: z.literal('test_only'),
  label: z.literal('TEST ONLY — not a product or veterinary rule'),
  stageRules: z.record(z.enum(stageIds), testStageRuleSchema),
}).strict();

export type EngineTestParameters = z.infer<typeof engineTestParametersSchema>;
type TestStageRule = z.infer<typeof testStageRuleSchema>;

export type QuestEngineState = {
  questId: string;
  questVersion: string;
  routeStatus: RouteStatus;
  skillStatus: SkillStatus;
  reviewStatus: ReviewStatus;
  q0Status: 'incomplete' | 'needs_clarification' | 'complete';
  applicability: ApplicabilityStatus;
  safety: SafetyStatus;
  profile: { ownerName: string | null; petName: string | null };
  currentStageId: StageId | null;
  stageStatus: StageStatus;
  completedAttempts: Partial<Record<StageId, number>>;
  actionRecorded: boolean;
  evidenceKinds: EvidenceKind[];
  waitUntil: number | null;
  stopReason: 'risk_reported' | 'not_applicable' | 'user' | 'retry_limit' | null;
  events: QuestEventRecord[];
};

export type QuestEventRecord = {
  id: string;
  type: string;
  at: string;
  data: Record<string, string | number | boolean | null>;
};

export type QuestEvent =
  | {
      type: 'INTAKE_ANSWERED';
      applicability: ApplicabilityStatus;
      safety: SafetyStatus;
      profile?: { ownerName?: string; petName?: string };
    }
  | { type: 'SAFETY_CHECKED'; safety: SafetyStatus }
  | { type: 'STOP_REQUESTED' }
  | { type: 'ACTION_RECORDED'; stageId: StageId }
  | { type: 'EVIDENCE_RECORDED'; stageId: StageId; evidenceId: string; kind: EvidenceKind }
  | { type: 'CHECK_PREPARED'; stageId: StageId }
  | { type: 'WAIT_TICKED'; stageId: StageId }
  | { type: 'ASSESSMENT_RECORDED'; stageId: StageId; result: 'passed' | 'not_met' | 'unknown' }
  | { type: 'REVIEW_REQUESTED' }
  | { type: 'REVIEW_SUCCEEDED' }
  | { type: 'REVIEW_FAILED' }
  | { type: 'REVIEW_DECLINED' };

export type EngineBlockReason =
  | 'invalid_clock'
  | 'quest_version_mismatch'
  | 'route_not_active'
  | 'safety_not_clear'
  | 'applicability_not_confirmed'
  | 'stage_mismatch'
  | 'action_required'
  | 'duplicate_action'
  | 'duplicate_evidence'
  | 'policy_missing'
  | 'evidence_missing'
  | 'wait_not_elapsed'
  | 'check_not_ready'
  | 'review_requires_terminal_route'
  | 'review_not_pending';

export type EngineResult = {
  state: QuestEngineState;
  outcome: 'applied' | 'blocked' | 'ignored';
  reason?: EngineBlockReason;
};

function isoTime(now: number): string {
  return new Date(now).toISOString();
}

export function createInitialQuestState(quest: QuestContent): QuestEngineState {
  return {
    questId: quest.questId,
    questVersion: quest.version,
    routeStatus: 'not_started',
    skillStatus: 'unknown',
    reviewStatus: 'not_requested',
    q0Status: 'incomplete',
    applicability: 'unknown',
    safety: 'unknown',
    profile: { ownerName: null, petName: null },
    currentStageId: null,
    stageStatus: 'unavailable',
    completedAttempts: {},
    actionRecorded: false,
    evidenceKinds: [],
    waitUntil: null,
    stopReason: null,
    events: [],
  };
}

function eventData(event: QuestEvent): Record<string, string | number | boolean | null> {
  switch (event.type) {
    case 'INTAKE_ANSWERED':
      return {
        applicability: event.applicability,
        safety: event.safety,
        ownerNameProvided: Boolean(event.profile?.ownerName?.trim()),
        petNameProvided: Boolean(event.profile?.petName?.trim()),
      };
    case 'SAFETY_CHECKED':
      return { safety: event.safety };
    case 'STOP_REQUESTED':
    case 'REVIEW_REQUESTED':
    case 'REVIEW_SUCCEEDED':
    case 'REVIEW_FAILED':
    case 'REVIEW_DECLINED':
      return {};
    case 'ACTION_RECORDED':
    case 'CHECK_PREPARED':
    case 'WAIT_TICKED':
      return { stageId: event.stageId };
    case 'EVIDENCE_RECORDED':
      return { stageId: event.stageId, evidenceId: event.evidenceId, kind: event.kind };
    case 'ASSESSMENT_RECORDED':
      return { stageId: event.stageId, result: event.result };
  }
}

function appendEvent(
  state: QuestEngineState,
  type: string,
  data: Record<string, string | number | boolean | null>,
  now: number,
): QuestEngineState {
  return {
    ...state,
    events: [...state.events, {
      id: `evt-${state.events.length + 1}`,
      type,
      at: isoTime(now),
      data,
    }],
  };
}

function block(
  state: QuestEngineState,
  reason: EngineBlockReason,
  event: QuestEvent,
  now: number,
): EngineResult {
  return {
    state: appendEvent(state, 'command_blocked', { command: event.type, reason }, now),
    outcome: 'blocked',
    reason,
  };
}

function apply(
  state: QuestEngineState,
  event: QuestEvent,
  now: number,
  changes: Partial<QuestEngineState> = {},
): EngineResult {
  return {
    state: appendEvent({ ...state, ...changes }, event.type.toLowerCase(), eventData(event), now),
    outcome: 'applied',
  };
}

function stop(
  state: QuestEngineState,
  reason: NonNullable<QuestEngineState['stopReason']>,
  event: QuestEvent,
  now: number,
  changes: Partial<QuestEngineState> = {},
): EngineResult {
  return apply(state, event, now, {
    ...changes,
    routeStatus: 'stopped',
    currentStageId: null,
    stageStatus: 'unavailable',
    waitUntil: null,
    stopReason: reason,
  });
}

function activeGate(state: QuestEngineState, event: QuestEvent, now: number): EngineResult | null {
  if (state.routeStatus !== 'active') return block(state, 'route_not_active', event, now);
  if (state.safety !== 'clear') return block(state, 'safety_not_clear', event, now);
  if (state.applicability !== 'applicable') return block(state, 'applicability_not_confirmed', event, now);
  return null;
}

function matchingStage(state: QuestEngineState, stageId: StageId, event: QuestEvent, now: number): EngineResult | null {
  return state.currentStageId === stageId ? null : block(state, 'stage_mismatch', event, now);
}

function stageRule(policy: EngineTestParameters | undefined, stageId: StageId): TestStageRule | undefined {
  return policy?.stageRules[stageId];
}

export function reduceQuest(
  state: QuestEngineState,
  event: QuestEvent,
  quest: QuestContent,
  now: number,
  testParameters?: EngineTestParameters,
): EngineResult {
  if (!Number.isFinite(now)) {
    return { state, outcome: 'blocked', reason: 'invalid_clock' };
  }
  if (state.questId !== quest.questId || state.questVersion !== quest.version) {
    return { state, outcome: 'blocked', reason: 'quest_version_mismatch' };
  }

  const parsedPolicy = testParameters === undefined
    ? undefined
    : engineTestParametersSchema.safeParse(testParameters);
  if (parsedPolicy && !parsedPolicy.success) {
    return { state, outcome: 'blocked', reason: 'policy_missing' };
  }
  const policy = parsedPolicy?.success ? parsedPolicy.data : undefined;

  if (event.type === 'INTAKE_ANSWERED') {
    if (event.safety === 'risk_reported') {
      return stop(state, 'risk_reported', event, now, {
        q0Status: 'complete',
        applicability: event.applicability,
        safety: event.safety,
        profile: {
          ownerName: event.profile?.ownerName?.trim() || null,
          petName: event.profile?.petName?.trim() || null,
        },
      });
    }
    if (event.applicability === 'not_applicable') {
      return apply(state, event, now, {
        q0Status: 'complete',
        applicability: event.applicability,
        safety: event.safety,
        routeStatus: 'stopped',
        currentStageId: null,
        stageStatus: 'unavailable',
        waitUntil: null,
        stopReason: 'not_applicable',
        profile: {
          ownerName: event.profile?.ownerName?.trim() || null,
          petName: event.profile?.petName?.trim() || null,
        },
      });
    }

    const complete = event.applicability === 'applicable' && event.safety === 'clear';
    const changes: Partial<QuestEngineState> = {
      q0Status: complete ? 'complete' : 'needs_clarification',
      applicability: event.applicability,
      safety: event.safety,
      profile: {
        ownerName: event.profile?.ownerName?.trim() || null,
        petName: event.profile?.petName?.trim() || null,
      },
    };
    if (complete && state.routeStatus === 'not_started') {
      changes.routeStatus = 'active';
      changes.currentStageId = quest.stages[0].id;
      changes.stageStatus = 'available';
      changes.stopReason = null;
    }
    return apply(state, event, now, changes);
  }

  if (event.type === 'SAFETY_CHECKED') {
    if (event.safety === 'risk_reported') {
      return stop(state, 'risk_reported', event, now, { safety: event.safety });
    }
    return apply(state, event, now, {
      safety: event.safety,
      q0Status: event.safety === 'clear' && state.applicability === 'applicable'
        ? 'complete'
        : 'needs_clarification',
    });
  }

  if (event.type === 'STOP_REQUESTED') {
    if (state.routeStatus === 'completed' || state.routeStatus === 'stopped') {
      return { state, outcome: 'ignored' };
    }
    return stop(state, 'user', event, now);
  }

  if (event.type.startsWith('REVIEW_')) {
    if (state.routeStatus !== 'completed' && state.routeStatus !== 'stopped') {
      return block(state, 'review_requires_terminal_route', event, now);
    }
    if (event.type === 'REVIEW_REQUESTED') {
      return apply(state, event, now, { reviewStatus: 'pending' });
    }
    if (event.type === 'REVIEW_DECLINED') {
      return apply(state, event, now, { reviewStatus: 'declined' });
    }
    if (state.reviewStatus !== 'pending') return block(state, 'review_not_pending', event, now);
    return apply(state, event, now, {
      reviewStatus: event.type === 'REVIEW_SUCCEEDED' ? 'ready' : 'failed',
    });
  }

  if (state.routeStatus === 'stopped') return { state, outcome: 'ignored' };

  const gate = activeGate(state, event, now);
  if (gate) return gate;
  if (state.currentStageId === null) return block(state, 'stage_mismatch', event, now);
  const stageId = 'stageId' in event ? event.stageId : state.currentStageId;
  const stageMismatch = matchingStage(state, stageId, event, now);
  if (stageMismatch) return stageMismatch;

  if (event.type === 'ACTION_RECORDED') {
    if (state.actionRecorded) return block(state, 'duplicate_action', event, now);
    if (!['available', 'awaiting_evidence', 'retry_available'].includes(state.stageStatus)) {
      return block(state, 'check_not_ready', event, now);
    }
    return apply(state, event, now, { actionRecorded: true });
  }

  if (event.type === 'EVIDENCE_RECORDED') {
    if (state.evidenceKinds.includes(event.kind)) return block(state, 'duplicate_evidence', event, now);
    if (!['available', 'awaiting_evidence', 'retry_available'].includes(state.stageStatus)) {
      return block(state, 'check_not_ready', event, now);
    }
    return apply(state, event, now, { evidenceKinds: [...state.evidenceKinds, event.kind] });
  }

  if (event.type === 'CHECK_PREPARED') {
    if (!state.actionRecorded) return block(state, 'action_required', event, now);
    const rule = stageRule(policy, stageId);
    if (!rule) {
      return apply(state, event, now, { stageStatus: 'awaiting_policy' });
    }
    if (state.stageStatus === 'observing') {
      if (state.waitUntil !== null && now < state.waitUntil) {
        return block(state, 'wait_not_elapsed', event, now);
      }
      return apply(state, event, now, { stageStatus: 'ready_to_check', waitUntil: null });
    }
    const missingEvidence = rule.requiredEvidenceKinds.some((kind) => !state.evidenceKinds.includes(kind));
    if (missingEvidence) {
      return apply(state, event, now, { stageStatus: 'awaiting_evidence' });
    }
    if (rule.observation.mode === 'wait') {
      return apply(state, event, now, {
        stageStatus: 'observing',
        waitUntil: now + rule.observation.durationMs,
      });
    }
    return apply(state, event, now, { stageStatus: 'ready_to_check', waitUntil: null });
  }

  if (event.type === 'WAIT_TICKED') {
    if (state.stageStatus !== 'observing' || state.waitUntil === null) {
      return block(state, 'check_not_ready', event, now);
    }
    if (now < state.waitUntil) return block(state, 'wait_not_elapsed', event, now);
    return apply(state, event, now, { stageStatus: 'ready_to_check', waitUntil: null });
  }

  if (event.type === 'ASSESSMENT_RECORDED') {
    if (state.stageStatus !== 'ready_to_check') return block(state, 'check_not_ready', event, now);
    const rule = stageRule(policy, stageId);
    if (!rule) return apply(state, event, now, { stageStatus: 'awaiting_policy' });
    if (event.result === 'unknown') {
      return apply(state, event, now, { stageStatus: 'awaiting_evidence' });
    }

    const completedAttempts = (state.completedAttempts[stageId] ?? 0) + 1;
    const attemptChanges = {
      completedAttempts: { ...state.completedAttempts, [stageId]: completedAttempts },
      actionRecorded: false,
      evidenceKinds: [] as EvidenceKind[],
      waitUntil: null,
    };
    if (event.result === 'not_met') {
      if (completedAttempts < rule.maxAttempts) {
        return apply(state, event, now, { ...attemptChanges, stageStatus: 'retry_available' });
      }
      return apply(state, event, now, {
        ...attemptChanges,
        stageStatus: 'limit_reached',
        routeStatus: rule.onLimit === 'stop' ? 'stopped' : 'completed',
        currentStageId: stageId,
        stopReason: rule.onLimit === 'stop' ? 'retry_limit' : null,
      });
    }

    const currentIndex = quest.stages.findIndex((stage) => stage.id === stageId);
    const nextStage = quest.stages[currentIndex + 1];
    return apply(state, event, now, {
      ...attemptChanges,
      stageStatus: 'passed',
      skillStatus: rule.skillOnPass ?? state.skillStatus,
      routeStatus: nextStage ? 'active' : 'completed',
      currentStageId: nextStage?.id ?? null,
      ...(nextStage ? { stageStatus: 'available' as const } : {}),
    });
  }

  return { state, outcome: 'ignored' };
}
