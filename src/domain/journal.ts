import { stageIds, type QuestContent, type StageId } from './quest';
import type { AnyQuestEngineState, QuestEventRecord, SkillStatus } from './engine';

/**
 * Minimal structural photo shape so the journal can accept IndexedDB
 * StoredPhoto values without importing the storage layer.
 */
export type JournalPhoto = {
  id: string;
  fileName: string;
  createdAt?: string;
  stageId?: StageId | (string & {});
  evidenceKind?: string;
};

export type ProgressJournalEntryType =
  | 'q0'
  | 'stage_passed'
  | 'stage_stopped'
  | 'stage_limit_reached'
  | 'route_outcome';

export type ProgressJournalEntry = {
  id: string;
  type: ProgressJournalEntryType;
  at: string;
  title: string;
  detail: string;
  stageId?: StageId;
  photo?: { id: string; fileName: string };
};

export const Q0_MILESTONE_ID = 'milestone:q0';
export const OUTCOME_MILESTONE_ID = 'milestone:outcome';

export function stageMilestoneId(stageId: StageId): string {
  return `milestone:stage:${stageId}`;
}

const q0EventTypes = new Set(['intake_answered', 'q0_draft_updated', 'safety_checked']);
const stageActivityEventTypes = new Set([
  'action_recorded',
  'evidence_recorded',
  'check_prepared',
  'wait_ticked',
  'assessment_recorded',
]);

const skillStatusText: Record<SkillStatus, string> = {
  unknown: 'Пока не оценён',
  not_achieved: 'Навык не освоен',
  partial: 'Навык освоен частично',
  achieved: 'Навык освоен',
};

type StopReason = NonNullable<AnyQuestEngineState['stopReason']>;

const stopReasonText: Record<StopReason, string> = {
  risk_reported: 'отмечен риск для питомца; помощь важнее фото, таймера и разбора',
  not_applicable: 'маршрут не подходит по ответам знакомства',
  user: 'остановка по выбору пользователя',
  retry_limit: 'попытки на этапе закончились',
};

const stopReasonShortText: Record<StopReason, string> = {
  risk_reported: 'отмечен риск для питомца',
  not_applicable: 'маршрут не подходит по ответам знакомства',
  user: 'по выбору пользователя',
  retry_limit: 'попытки на этапе закончились',
};

type PassedStage = {
  at: string;
  attempts: number;
};

type AssessmentScan = {
  passed: Map<StageId, PassedStage>;
  attempts: Map<StageId, number>;
  lastNotMet: Map<StageId, { at: string; index: number }>;
};

type TerminalEvent = {
  at: string;
  index: number;
  stageId: StageId | null;
};

function eventType(event: QuestEventRecord): string {
  return event.type.toLowerCase();
}

function asStageId(value: unknown): StageId | null {
  return typeof value === 'string' && (stageIds as readonly string[]).includes(value)
    ? value as StageId
    : null;
}

function eventStageId(event: QuestEventRecord): StageId | null {
  return asStageId(event.data.stageId);
}

function scanAssessments(events: QuestEventRecord[]): AssessmentScan {
  const passed = new Map<StageId, PassedStage>();
  const attempts = new Map<StageId, number>();
  const lastNotMet = new Map<StageId, { at: string; index: number }>();

  events.forEach((event, index) => {
    if (eventType(event) !== 'assessment_recorded') return;
    const stageId = eventStageId(event);
    if (!stageId) return;
    const result = event.data.result;
    if (result === 'unknown') return;
    if (result !== 'not_met' && result !== 'passed') return;

    const attemptCount = (attempts.get(stageId) ?? 0) + 1;
    attempts.set(stageId, attemptCount);
    if (result === 'not_met') {
      lastNotMet.set(stageId, { at: event.at, index });
      return;
    }
    if (!passed.has(stageId)) {
      passed.set(stageId, { at: event.at, attempts: attemptCount });
    }
  });

  return { passed, attempts, lastNotMet };
}

function findTerminalEvent(
  state: AnyQuestEngineState,
  scan: AssessmentScan,
  quest: QuestContent,
): TerminalEvent | undefined {
  const events = state.events;
  const lastEvent = (): TerminalEvent | undefined => {
    const index = events.length - 1;
    if (index < 0) return undefined;
    const event = events[index];
    return { at: event.at, index, stageId: eventStageId(event) };
  };

  if (state.routeStatus === 'stopped') {
    const reason = state.stopReason;
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index];
      const type = eventType(event);
      let matches = false;
      if (reason === 'user') {
        matches = type === 'stop_requested';
      } else if (reason === 'retry_limit') {
        matches = type === 'assessment_recorded' && event.data.result === 'not_met';
      } else if (reason === 'risk_reported') {
        matches = (type === 'safety_checked' || type === 'intake_answered' || type === 'q0_draft_updated')
          && event.data.safety === 'risk_reported';
      } else if (reason === 'not_applicable') {
        matches = (type === 'intake_answered' || type === 'q0_draft_updated')
          && event.data.applicability === 'not_applicable';
      }
      if (matches) return { at: event.at, index, stageId: eventStageId(event) };
    }
    return lastEvent();
  }

  if (state.routeStatus === 'completed') {
    const allPassed = quest.stages.every((stage) => scan.passed.has(stage.id));
    const wantedResult = allPassed ? 'passed' : 'not_met';
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index];
      if (eventType(event) !== 'assessment_recorded') continue;
      if (event.data.result !== wantedResult) continue;
      return { at: event.at, index, stageId: eventStageId(event) };
    }
    return lastEvent();
  }

  return undefined;
}

function resolveTerminalStageId(
  state: AnyQuestEngineState,
  scan: AssessmentScan,
  terminalEvent: TerminalEvent | undefined,
  quest: QuestContent,
): StageId | null {
  if (state.routeStatus !== 'completed' && state.routeStatus !== 'stopped') return null;
  if (state.routeStatus === 'completed' && quest.stages.every((stage) => scan.passed.has(stage.id))) {
    return null;
  }
  if (terminalEvent?.stageId) return terminalEvent.stageId;
  if (state.currentStageId) return state.currentStageId;

  if (state.routeStatus === 'completed') {
    for (let index = state.events.length - 1; index >= 0; index -= 1) {
      const event = state.events[index];
      if (eventType(event) !== 'assessment_recorded' || event.data.result !== 'not_met') continue;
      const stageId = eventStageId(event);
      if (stageId && !scan.passed.has(stageId)) return stageId;
    }
    return null;
  }

  // Older saved stop events may not carry stageId. Infer only when a stage was
  // actually active in the event history, never for a Q0-only stop.
  let lastStageWithActivity: StageId | null = null;
  for (const event of state.events) {
    if (!stageActivityEventTypes.has(eventType(event))) continue;
    const stageId = eventStageId(event);
    if (stageId) lastStageWithActivity = stageId;
  }
  if (lastStageWithActivity) {
    if (!scan.passed.has(lastStageWithActivity)) return lastStageWithActivity;
    return quest.stages.find((stage) => !scan.passed.has(stage.id))?.id ?? null;
  }

  // Legacy stop before any stage activity: a completed Q0 that started the
  // route means the first not-yet-passed stage was active even though the
  // stop event itself has no stageId.
  if (routeWasStarted(state) && !quest.stages.every((stage) => scan.passed.has(stage.id))) {
    return quest.stages.find((stage) => !scan.passed.has(stage.id))?.id ?? null;
  }
  return null;
}

function routeWasStarted(state: AnyQuestEngineState): boolean {
  if (state.q0Status !== 'complete' || state.applicability !== 'applicable') return false;
  if (state.safety === 'clear') return true;
  // A later safety stop keeps the clear intake event that originally started the route.
  return state.events.some((event) => (
    eventType(event) === 'intake_answered'
    && event.data.applicability === 'applicable'
    && event.data.safety === 'clear'
  ));
}

function selectRepresentativePhoto(
  stageId: StageId,
  events: QuestEventRecord[],
  photos: JournalPhoto[],
): { id: string; fileName: string } | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (eventType(event) !== 'evidence_recorded') continue;
    if (eventStageId(event) !== stageId) continue;
    const evidenceId = event.data.evidenceId;
    if (typeof evidenceId !== 'string' || !evidenceId) continue;
    const evidenceKind = typeof event.data.kind === 'string' ? event.data.kind : undefined;
    const photo = photos.find((candidate) => {
      if (candidate.id !== evidenceId) return false;
      if (candidate.stageId !== undefined && candidate.stageId !== stageId) return false;
      if (candidate.evidenceKind !== undefined && evidenceKind !== undefined && candidate.evidenceKind !== evidenceKind) {
        return false;
      }
      return true;
    });
    if (photo) return { id: photo.id, fileName: photo.fileName };
  }
  return undefined;
}

function q0Detail(state: AnyQuestEngineState): string {
  if (state.q0Status === 'complete') return 'Знакомство пройдено.';
  if (state.q0Status === 'needs_clarification') return 'Знакомство требует уточнения.';
  return 'Знакомство начато.';
}

function skillLabel(status: SkillStatus, quest: QuestContent): string {
  if (status === 'unknown' && quest.policyStatus === 'pending_expert_review') {
    return 'Пока не оценён';
  }
  return skillStatusText[status];
}

function parseTime(at: string): number {
  const value = Date.parse(at);
  return Number.isNaN(value) ? Number.POSITIVE_INFINITY : value;
}

export function buildProgressJournal(
  state: AnyQuestEngineState,
  photos: JournalPhoto[],
  quest: QuestContent,
): ProgressJournalEntry[] {
  // A journal is strictly bound to the quest scenario that produced the state.
  // On version/quest mismatch return an empty projection instead of mixing
  // titles, stage maps, and milestones from different scenario versions.
  if (state.questId !== quest.questId || state.questVersion !== quest.version) {
    return [];
  }

  const entries: ProgressJournalEntry[] = [];
  const scan = scanAssessments(state.events);
  const terminalEvent = findTerminalEvent(state, scan, quest);
  const terminalStageId = resolveTerminalStageId(state, scan, terminalEvent, quest);
  const terminalAt = terminalEvent?.at ?? state.events.at(-1)?.at ?? '';

  const q0Event = state.events.find((event) => q0EventTypes.has(eventType(event)));
  if (q0Event) {
    entries.push({
      id: Q0_MILESTONE_ID,
      type: 'q0',
      at: q0Event.at,
      title: 'Знакомство',
      detail: q0Detail(state),
    });
  }

  for (const stage of quest.stages) {
    const passed = scan.passed.get(stage.id);
    if (passed) {
      const photo = selectRepresentativePhoto(stage.id, state.events, photos);
      entries.push({
        id: stageMilestoneId(stage.id),
        type: 'stage_passed',
        at: passed.at,
        title: `Этап пройден · ${stage.title}`,
        detail: `Этап пройден. Попыток: ${passed.attempts}.`,
        stageId: stage.id,
        ...(photo ? { photo } : {}),
      });
      continue;
    }

    if (stage.id !== terminalStageId) continue;
    if (state.routeStatus !== 'completed' && state.routeStatus !== 'stopped') continue;

    const attempts = scan.attempts.get(stage.id) ?? 0;
    const limitReached = state.stopReason === 'retry_limit' || state.routeStatus === 'completed';
    const stageAt = limitReached
      ? (scan.lastNotMet.get(stage.id)?.at ?? terminalAt)
      : (terminalEvent?.at ?? scan.lastNotMet.get(stage.id)?.at ?? terminalAt);
    const photo = selectRepresentativePhoto(stage.id, state.events, photos);
    const attemptsNote = attempts > 0 ? ` Попыток: ${attempts}.` : '';

    if (limitReached) {
      // The educational draft defines no approved repeat limit or achievement
      // criterion; this only reports an explicit test-only engine limit result.
      const stoppedByLimit = state.routeStatus === 'stopped';
      entries.push({
        id: stageMilestoneId(stage.id),
        type: 'stage_limit_reached',
        at: stageAt,
        title: stoppedByLimit
          ? `Этап остановлен · ${stage.title}`
          : `Этап завершён без достижения · ${stage.title}`,
        detail: stoppedByLimit
          ? `Попытки на этапе закончились, маршрут остановлен: этап не пройден.${attemptsNote}`
          : `Попытки на этапе закончились: этап не пройден.${attemptsNote}`,
        stageId: stage.id,
        ...(photo ? { photo } : {}),
      });
      continue;
    }

    const reason = state.stopReason;
    const reasonText = reason ? stopReasonShortText[reason] : 'причина не указана';
    entries.push({
      id: stageMilestoneId(stage.id),
      type: 'stage_stopped',
      at: stageAt,
      title: `Этап остановлен · ${stage.title}`,
      detail: `Маршрут остановлен: ${reasonText}. Этап не завершён.${attemptsNote}`,
      stageId: stage.id,
      ...(photo ? { photo } : {}),
    });
  }

  if (state.routeStatus === 'completed' || state.routeStatus === 'stopped') {
    const skill = skillLabel(state.skillStatus, quest);
    const incompleteStage = terminalStageId && !scan.passed.has(terminalStageId)
      ? quest.stages.find((stage) => stage.id === terminalStageId)
      : undefined;
    let title: string;
    let detail: string;

    if (state.routeStatus === 'stopped') {
      title = 'Маршрут остановлен';
      const reason = state.stopReason ? stopReasonText[state.stopReason] : 'причина не указана';
      const stagePart = incompleteStage ? ` на этапе «${incompleteStage.title}»` : '';
      detail = `Маршрут остановлен${stagePart}. Причина: ${reason}. ${skill}.`;
    } else {
      title = 'Маршрут пройден';
      const allPassed = quest.stages.every((stage) => scan.passed.has(stage.id));
      if (incompleteStage) {
        detail = `Маршрут пройден не полностью: этап «${incompleteStage.title}» не пройден, попытки закончились. ${skill}.`;
      } else if (allPassed) {
        detail = `Маршрут пройден: все этапы пройдены. ${skill}.`;
      } else {
        detail = `Маршрут пройден. ${skill}.`;
      }
    }

    entries.push({
      id: OUTCOME_MILESTONE_ID,
      type: 'route_outcome',
      at: terminalAt,
      title,
      detail,
    });
  }

  return entries
    .map((entry, order) => ({ entry, order, time: parseTime(entry.at) }))
    .sort((left, right) => (
      left.time === right.time
        ? left.order - right.order
        : left.time < right.time
          ? -1
          : 1
    ))
    .map(({ entry }) => entry);
}
