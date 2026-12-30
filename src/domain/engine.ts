import { z } from 'zod';
import {
  evidenceKinds,
  stageIds,
  type EvidenceKind,
  type LitterEvidenceKind,
  type QuestContent,
  type StageId,
} from './quest';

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
export type ReviewMode = 'educational_example' | 'real_ai';

const testStageRuleSchema = z.object({
  requiredEvidenceKinds: z.array(z.enum(evidenceKinds)),
  observation: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('none') }).strict(),
    z.object({ mode: z.literal('wait'), durationMs: z.number().int().positive() }).strict(),
  ]),
  maxAttempts: z.number().int().positive().optional(),
  onLimit: z.enum(['complete_without_achievement', 'stop']).optional(),
  skillOnPass: z.enum(['not_achieved', 'partial', 'achieved']).optional(),
}).strict();

export const engineTestParametersSchema = z.object({
  source: z.literal('test_only'),
  label: z.literal('TEST ONLY — not a product or veterinary rule'),
  stageRules: z.record(z.enum(stageIds), testStageRuleSchema),
}).strict();

export type EngineTestParameters = z.infer<typeof engineTestParametersSchema>;
type TestStageRule = z.infer<typeof testStageRuleSchema>;

export type QuestEngineState<K extends EvidenceKind = LitterEvidenceKind> = {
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
  evidenceKinds: K[];
  unknownEvidenceKinds: K[];
  waitUntil: number | null;
  stopReason: 'risk_reported' | 'not_applicable' | 'user' | 'retry_limit' | null;
  events: QuestEventRecord[];
};

export type AnyQuestEngineState = QuestEngineState<EvidenceKind>;

const questEngineStateBaseSchema = z.object({
  questId: z.string().min(1),
  questVersion: z.string().min(1),
  routeStatus: z.enum(['not_started', 'active', 'completed', 'stopped']),
  skillStatus: z.enum(['unknown', 'not_achieved', 'partial', 'achieved']),
  reviewStatus: z.enum(['not_requested', 'pending', 'ready', 'failed', 'declined']),
  q0Status: z.enum(['incomplete', 'needs_clarification', 'complete']),
  applicability: z.enum(['unknown', 'applicable', 'not_applicable']),
  safety: z.enum(['unknown', 'clear', 'risk_reported']),
  profile: z.object({ ownerName: z.string().nullable(), petName: z.string().nullable() }).strict(),
  currentStageId: z.enum(stageIds).nullable(),
  stageStatus: z.enum([
    'unavailable', 'available', 'observing', 'ready_to_check', 'awaiting_evidence',
    'retry_available', 'awaiting_policy', 'limit_reached', 'passed',
  ]),
  completedAttempts: z.object({
    L1: z.number().int().nonnegative().optional(),
    L2: z.number().int().nonnegative().optional(),
    L3: z.number().int().nonnegative().optional(),
    L4: z.number().int().nonnegative().optional(),
  }).strict(),
  actionRecorded: z.boolean(),
  evidenceKinds: z.array(z.enum(evidenceKinds)),
  unknownEvidenceKinds: z.array(z.enum(evidenceKinds)),
  waitUntil: z.number().nullable(),
  stopReason: z.enum(['risk_reported', 'not_applicable', 'user', 'retry_limit']).nullable(),
  events: z.array(z.object({
    id: z.string().min(1),
    type: z.string().min(1),
    at: z.string().datetime(),
    data: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  }).strict()),
}).strict().superRefine((state, context) => {
  if (state.routeStatus === 'active' && state.currentStageId === null) {
    context.addIssue({ code: 'custom', path: ['currentStageId'], message: 'An active route needs a current stage.' });
  }
  if (state.routeStatus === 'stopped' && state.stopReason === null) {
    context.addIssue({ code: 'custom', path: ['stopReason'], message: 'A stopped route needs a reason.' });
  }
  if ((state.stageStatus === 'observing') !== (state.waitUntil !== null)) {
    context.addIssue({ code: 'custom', path: ['waitUntil'], message: 'Wait time must match the observing state.' });
  }
});

// Runtime validation accepts every registered evidence kind. The default
// exported schema is typed with the legacy litter evidence kinds so the current
// UI keeps compiling until it is migrated to the data-driven evidence map.
export const questEngineStateSchema = questEngineStateBaseSchema as unknown as z.ZodType<QuestEngineState>;
export const questEngineStateWideSchema = questEngineStateBaseSchema as unknown as z.ZodType<AnyQuestEngineState>;

export type QuestEventRecord = {
  id: string;
  type: string;
  at: string;
  data: Record<string, string | number | boolean | null>;
};

export type QuestEvent =
  | {
      type: 'Q0_DRAFT_UPDATED';
      applicability?: ApplicabilityStatus;
      safety?: SafetyStatus;
      profile?: { ownerName?: string; petName?: string };
    }
  | {
      type: 'INTAKE_ANSWERED';
      applicability: ApplicabilityStatus;
      safety: SafetyStatus;
      profile?: { ownerName?: string; petName?: string };
    }
  | { type: 'SAFETY_CHECKED'; safety: SafetyStatus }
  | { type: 'STOP_REQUESTED' }
  | { type: 'ACTION_RECORDED'; stageId: StageId }
  | {
      type: 'EVIDENCE_RECORDED';
      stageId: StageId;
      evidenceId: string;
      kind: EvidenceKind;
      value?: string;
      unknown?: boolean;
    }
  | { type: 'CHECK_PREPARED'; stageId: StageId }
  | { type: 'WAIT_TICKED'; stageId: StageId }
  | { type: 'ASSESSMENT_RECORDED'; stageId: StageId; result: 'passed' | 'not_met' | 'unknown' }
  | { type: 'REVIEW_REQUESTED'; mode: ReviewMode }
  | { type: 'REVIEW_SUCCEEDED'; mode: ReviewMode }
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
  | 'review_already_pending'
  | 'review_not_pending';

export type EngineResult<K extends EvidenceKind = LitterEvidenceKind> = {
  state: QuestEngineState<K>;
  outcome: 'applied' | 'blocked' | 'ignored';
  reason?: EngineBlockReason;
};

type EngineResultWide = EngineResult<EvidenceKind>;
type EngineState = AnyQuestEngineState;

function isoTime(now: number): string {
  return new Date(now).toISOString();
}

export function createInitialQuestState<K extends EvidenceKind = LitterEvidenceKind>(
  quest: QuestContent,
): QuestEngineState<K> {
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
    unknownEvidenceKinds: [],
    waitUntil: null,
    stopReason: null,
    events: [],
  };
}

function eventData(event: QuestEvent): Record<string, string | number | boolean | null> {
  switch (event.type) {
    case 'Q0_DRAFT_UPDATED':
      return {
        ...(event.applicability ? { applicability: event.applicability } : {}),
        ...(event.safety ? { safety: event.safety } : {}),
        ownerNameProvided: Boolean(event.profile?.ownerName?.trim()),
        petNameProvided: Boolean(event.profile?.petName?.trim()),
      };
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
    case 'REVIEW_FAILED':
    case 'REVIEW_DECLINED':
      return {};
    case 'REVIEW_REQUESTED':
    case 'REVIEW_SUCCEEDED':
      return { mode: event.mode };
    case 'ACTION_RECORDED':
    case 'CHECK_PREPARED':
    case 'WAIT_TICKED':
      return { stageId: event.stageId };
    case 'EVIDENCE_RECORDED':
      return {
        stageId: event.stageId,
        evidenceId: event.evidenceId,
        kind: event.kind,
        value: event.value?.trim() || null,
        unknown: event.unknown ?? false,
      };
    case 'ASSESSMENT_RECORDED':
      return { stageId: event.stageId, result: event.result };
  }
}

function appendEvent(
  state: EngineState,
  type: string,
  data: Record<string, string | number | boolean | null>,
  now: number,
): EngineState {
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
  state: EngineState,
  reason: EngineBlockReason,
  event: QuestEvent,
  now: number,
): EngineResultWide {
  return {
    state: appendEvent(state, 'command_blocked', { command: event.type, reason }, now),
    outcome: 'blocked',
    reason,
  };
}

function apply(
  state: EngineState,
  event: QuestEvent,
  now: number,
  changes: Partial<EngineState> = {},
  extraData: Record<string, string | number | boolean | null> = {},
): EngineResultWide {
  return {
    state: appendEvent({ ...state, ...changes }, event.type.toLowerCase(), {
      ...eventData(event),
      ...extraData,
    }, now),
    outcome: 'applied',
  };
}

function stop(
  state: EngineState,
  reason: NonNullable<EngineState['stopReason']>,
  event: QuestEvent,
  now: number,
  changes: Partial<EngineState> = {},
): EngineResultWide {
  return apply(state, event, now, {
    ...changes,
    routeStatus: 'stopped',
    currentStageId: null,
    stageStatus: 'unavailable',
    waitUntil: null,
    stopReason: reason,
  }, state.currentStageId === null ? {} : { stageId: state.currentStageId });
}

function activeGate(state: EngineState, event: QuestEvent, now: number): EngineResultWide | null {
  if (state.routeStatus !== 'active') return block(state, 'route_not_active', event, now);
  if (state.safety !== 'clear') return block(state, 'safety_not_clear', event, now);
  if (state.applicability !== 'applicable') return block(state, 'applicability_not_confirmed', event, now);
  return null;
}

function matchingStage(state: EngineState, stageId: StageId, event: QuestEvent, now: number): EngineResultWide | null {
  return state.currentStageId === stageId ? null : block(state, 'stage_mismatch', event, now);
}

function stageRule(policy: EngineTestParameters | undefined, stageId: StageId): TestStageRule | undefined {
  return policy?.stageRules[stageId];
}

function reduceQuestState(
  state: EngineState,
  event: QuestEvent,
  quest: QuestContent,
  now: number,
  testParameters?: EngineTestParameters,
): EngineResultWide {
  if (!Number.isFinite(now) || Math.abs(now) > 8.64e15) {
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

  if (event.type === 'Q0_DRAFT_UPDATED') {
    const changes: Partial<EngineState> = {
      ...(event.applicability ? { applicability: event.applicability } : {}),
      ...(event.safety ? { safety: event.safety } : {}),
      ...(event.profile ? {
        profile: {
          ownerName: event.profile.ownerName?.trim() || null,
          petName: event.profile.petName?.trim() || null,
        },
      } : {}),
    };
    const applicability = event.applicability ?? state.applicability;
    const safety = event.safety ?? state.safety;
    if (safety === 'risk_reported') {
      return stop(state, 'risk_reported', event, now, {
        ...changes,
        q0Status: 'complete',
      });
    }
    if (applicability === 'not_applicable') {
      return apply(state, event, now, {
        ...changes,
        q0Status: 'complete',
        routeStatus: 'stopped',
        currentStageId: null,
        stageStatus: 'unavailable',
        waitUntil: null,
        stopReason: 'not_applicable',
      }, state.currentStageId === null ? {} : { stageId: state.currentStageId });
    }
    return apply(state, event, now, changes);
  }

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
      }, state.currentStageId === null ? {} : { stageId: state.currentStageId });
    }

    const complete = event.applicability === 'applicable' && event.safety === 'clear';
    const changes: Partial<EngineState> = {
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
      if (state.reviewStatus === 'pending') return block(state, 'review_already_pending', event, now);
      return apply(state, event, now, { reviewStatus: 'pending' });
    }
    if (event.type === 'REVIEW_DECLINED') {
      if (state.reviewStatus === 'declined') return { state, outcome: 'ignored' };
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
    if (!['available', 'awaiting_evidence', 'retry_available'].includes(state.stageStatus)) {
      return block(state, 'check_not_ready', event, now);
    }
    if (event.unknown) {
      if (state.unknownEvidenceKinds.includes(event.kind)) return block(state, 'duplicate_evidence', event, now);
      return apply(state, event, now, {
        unknownEvidenceKinds: [...state.unknownEvidenceKinds, event.kind],
      });
    }
    if (state.evidenceKinds.includes(event.kind)) return block(state, 'duplicate_evidence', event, now);
    return apply(state, event, now, {
      evidenceKinds: [...state.evidenceKinds, event.kind],
      unknownEvidenceKinds: state.unknownEvidenceKinds.filter((kind) => kind !== event.kind),
    });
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
      unknownEvidenceKinds: [] as EvidenceKind[],
      waitUntil: null,
    };
    if (event.result === 'not_met') {
      if (rule.maxAttempts === undefined) {
        return apply(state, event, now, { ...attemptChanges, stageStatus: 'awaiting_policy' });
      }
      if (completedAttempts < rule.maxAttempts) {
        return apply(state, event, now, { ...attemptChanges, stageStatus: 'retry_available' });
      }
      if (rule.onLimit === undefined) {
        return apply(state, event, now, { ...attemptChanges, stageStatus: 'awaiting_policy' });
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

export function reduceQuest<K extends EvidenceKind = LitterEvidenceKind>(
  state: QuestEngineState<K>,
  event: QuestEvent,
  quest: QuestContent,
  now: number,
  testParameters?: EngineTestParameters,
): EngineResult<K> {
  return reduceQuestState(
    state as unknown as EngineState,
    event,
    quest,
    now,
    testParameters,
  ) as unknown as EngineResult<K>;
}
