import { z } from 'zod';
import {
  createInitialQuestState,
  questEngineStateWideSchema,
  reduceQuest,
  type QuestEngineState,
  type QuestEvent,
} from './engine';
import { defaultQuestId, quests, type EvidenceKind, type QuestContent } from './quest';
import { COMMERCE_CURRENCY } from '../commerce/catalog';

export const APP_STATE_SCHEMA_VERSION = 2;
export const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * Signed local entitlement as returned by the local commerce service. The
 * token signature is verified by the service before the quest is unlocked;
 * storing a record only marks which receipts belong to this local profile.
 */
export const storedEntitlementSchema = z.object({
  questId: z.string().trim().min(1).max(64),
  accountId: z.string().regex(ACCOUNT_ID_PATTERN),
  token: z.string().trim().min(1).max(2048),
  receiptId: z.string().trim().min(8).max(80),
  amountRub: z.number().int().positive(),
  currency: z.literal(COMMERCE_CURRENCY),
  provider: z.literal('demo'),
  paidAt: z.string().datetime(),
}).strict();

export type StoredEntitlement = z.infer<typeof storedEntitlementSchema>;

export const accountStateSchema = z.object({
  id: z.string().regex(ACCOUNT_ID_PATTERN),
  purchases: z.record(z.string().trim().min(1), storedEntitlementSchema),
}).strict().superRefine((account, context) => {
  for (const [questId, purchase] of Object.entries(account.purchases)) {
    if (purchase.questId !== questId) {
      context.addIssue({
        code: 'custom',
        path: ['purchases', questId, 'questId'],
        message: 'Purchase key must match the entitlement questId.',
      });
    }
    if (purchase.accountId !== account.id) {
      context.addIssue({
        code: 'custom',
        path: ['purchases', questId, 'accountId'],
        message: 'Entitlement must belong to the local account.',
      });
    }
  }
});

export type AccountState = z.infer<typeof accountStateSchema>;

/**
 * Multi-quest application state. Each quest keeps its own independent engine
 * state (route, skill, review, Q0, event log); `activeQuestId` only selects
 * which quest the UI shows. Purchases belong to the local account/profile.
 */
export const appStateSchema = z.object({
  schemaVersion: z.literal(APP_STATE_SCHEMA_VERSION),
  activeQuestId: z.string().trim().min(1),
  account: accountStateSchema,
  states: z.record(z.string().trim().min(1), questEngineStateWideSchema),
}).strict().superRefine((state, context) => {
  if (state.states[state.activeQuestId] === undefined) {
    context.addIssue({
      code: 'custom',
      path: ['activeQuestId'],
      message: 'The active quest must have a state entry.',
    });
  }
  for (const [questId, questState] of Object.entries(state.states)) {
    if (questState.questId !== questId) {
      context.addIssue({
        code: 'custom',
        path: ['states', questId, 'questId'],
        message: 'State map key must match the stored questId.',
      });
    }
  }
});

// v2 snapshots created before paid quests had no account/purchases block.
const legacyAppStateV2Schema = z.object({
  schemaVersion: z.literal(APP_STATE_SCHEMA_VERSION),
  activeQuestId: z.string().trim().min(1),
  states: z.record(z.string().trim().min(1), questEngineStateWideSchema),
}).strict().superRefine((state, context) => {
  if (state.states[state.activeQuestId] === undefined) {
    context.addIssue({ code: 'custom', path: ['activeQuestId'], message: 'The active quest must have a state entry.' });
  }
  for (const [questId, questState] of Object.entries(state.states)) {
    if (questState.questId !== questId) {
      context.addIssue({ code: 'custom', path: ['states', questId, 'questId'], message: 'State map key must match the stored questId.' });
    }
  }
});

export type AppState = z.infer<typeof appStateSchema> & {
  states: Record<string, QuestEngineState<EvidenceKind>>;
};

function defaultQuest(): QuestContent {
  const found = quests.find((item) => item.questId === defaultQuestId);
  if (!found) throw new Error(`Default quest "${defaultQuestId}" is missing from the quest registry.`);
  return found;
}

export function createAccountState(accountId: string = crypto.randomUUID()): AccountState {
  return { id: accountId, purchases: {} };
}

export function createAppState(
  initialQuest: QuestContent = defaultQuest(),
  accountId: string = crypto.randomUUID(),
): AppState {
  return {
    schemaVersion: APP_STATE_SCHEMA_VERSION,
    activeQuestId: initialQuest.questId,
    account: createAccountState(accountId),
    states: {
      [initialQuest.questId]: createInitialQuestState<EvidenceKind>(initialQuest),
    },
  };
}

/**
 * Adds an untouched state for the quest if it is not present yet. Existing
 * states are never replaced implicitly, even if their quest version differs:
 * an incompatible version is an explicit reset decision, not a silent migration.
 */
export function ensureQuestState(appState: AppState, quest: QuestContent): AppState {
  if (appState.states[quest.questId] !== undefined) return appState;
  return {
    ...appState,
    states: {
      ...appState.states,
      [quest.questId]: createInitialQuestState<EvidenceKind>(quest),
    },
  };
}

export function selectQuest(appState: AppState, questId: string): AppState {
  if (appState.activeQuestId === questId) return appState;
  if (appState.states[questId] === undefined) return appState;
  return { ...appState, activeQuestId: questId };
}

export function getActiveQuestState(appState: AppState): QuestEngineState<EvidenceKind> | null {
  return appState.states[appState.activeQuestId] ?? null;
}

export function storedEntitlementForQuest(
  appState: AppState,
  questId: string,
): StoredEntitlement | null {
  const record = appState.account.purchases[questId];
  return record ? record : null;
}

export function addQuestPurchase(appState: AppState, entitlement: StoredEntitlement): AppState {
  const parsed = storedEntitlementSchema.parse(entitlement);
  if (parsed.accountId !== appState.account.id) {
    throw new Error('Entitlement belongs to another account.');
  }
  return {
    ...appState,
    account: {
      ...appState.account,
      purchases: {
        ...appState.account.purchases,
        [parsed.questId]: parsed,
      },
    },
  };
}

/**
 * Reads persisted state from IndexedDB. Accepts the current AppState (v2),
 * migrates legacy v2 without commerce fields, and migrates the legacy
 * single-quest QuestEngineState into AppState keyed by its questId. Returns
 * null for unrecognized/incompatible payloads so the caller can explicitly
 * reset instead of silently discarding or guessing.
 */
export function migrateStoredState(raw: unknown): AppState | null {
  const current = appStateSchema.safeParse(raw);
  if (current.success) return current.data;

  const legacyV2 = legacyAppStateV2Schema.safeParse(raw);
  if (legacyV2.success) {
    return {
      schemaVersion: APP_STATE_SCHEMA_VERSION,
      activeQuestId: legacyV2.data.activeQuestId,
      account: createAccountState(),
      states: legacyV2.data.states as Record<string, QuestEngineState<EvidenceKind>>,
    };
  }

  const legacy = questEngineStateWideSchema.safeParse(raw);
  if (legacy.success) {
    const questId = legacy.data.questId;
    return {
      schemaVersion: APP_STATE_SCHEMA_VERSION,
      activeQuestId: questId,
      account: createAccountState(),
      states: { [questId]: legacy.data },
    };
  }

  return null;
}

/**
 * Seeds Q0 answers (applicability, safety, optional profile) into a quest that
 * has no state yet, so the introduction is completed once for every quest.
 * Uses deterministic engine transitions so safety stops remain stops in the
 * new quest as well. Existing quest states are never overwritten.
 */
export function copyIntakeToQuest(
  appState: AppState,
  quest: QuestContent,
  now: number,
): AppState {
  if (appState.states[quest.questId] !== undefined) return appState;
  const source = appState.states[appState.activeQuestId] ?? Object.values(appState.states)[0];
  if (!source) return appState;

  const hasAnyAnswer = source.applicability !== 'unknown'
    || source.safety !== 'unknown'
    || source.profile.ownerName !== null
    || source.profile.petName !== null;
  if (!hasAnyAnswer) return appState;

  const profile = source.profile.ownerName !== null || source.profile.petName !== null
    ? {
      ownerName: source.profile.ownerName ?? undefined,
      petName: source.profile.petName ?? undefined,
    }
    : undefined;

  let nextState = createInitialQuestState<EvidenceKind>(quest);
  const applyEvent = (event: QuestEvent): boolean => {
    const result = reduceQuest(nextState, event, quest, now);
    if (result.outcome !== 'applied') return false;
    nextState = result.state;
    return true;
  };

  if (source.q0Status !== 'incomplete') {
    const applied = applyEvent({
      type: 'INTAKE_ANSWERED',
      applicability: source.applicability,
      safety: source.safety,
      ...(profile ? { profile } : {}),
    });
    if (!applied) return appState;
  } else {
    const applied = applyEvent({
      type: 'Q0_DRAFT_UPDATED',
      ...(source.applicability !== 'unknown' ? { applicability: source.applicability } : {}),
      ...(source.safety !== 'unknown' ? { safety: source.safety } : {}),
      ...(profile ? { profile } : {}),
    });
    if (!applied) return appState;
  }

  return {
    ...appState,
    states: {
      ...appState.states,
      [quest.questId]: nextState,
    },
  };
}
