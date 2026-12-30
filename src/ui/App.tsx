import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { JournalAlbum, type JournalAlbumEntry } from './JournalAlbum';
import { Art, Icon, IllustrationSprite } from './illustrations';
import { QuestStoryCard } from './QuestStoryCard';
import { StepNoteCard } from './StepNoteCard';
import { StageBriefCollapsed, StageBriefFull } from './StageBrief';
import { ReviewSources, SourcesNote, StageSources } from './evidenceSources';
import { TestPhotoReviewPreview } from './TestPhotoReviewPreview';
import { CleaningFrequencyQuiz } from './CleaningFrequencyQuiz';
import { ReviewActualCost, ReviewCostNotice } from './ReviewCostNotice';
import { resolveModelPricing } from '../review/image-cost';
import { PhotoPreparationError, preparePhotoForEvidence } from './photo-pipeline';
import { clearQuestStorySeen, hasSeenQuestStory, markQuestStorySeen } from './story-client';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import {
  REAL_REVIEW_CLIENT_TIMEOUT_MS,
  buildRealReviewRequest,
  buildReviewSnapshotId,
  clearStoredRealReview,
  fetchReviewHealth,
  humanReviewErrorMessage,
  loadStoredRealReviews,
  normalizeRealReviewError,
  requestRealReview,
  saveStoredRealReview,
  summarizeRealReviewComposition,
  type RealReviewErrorInfo,
  type ReviewHealthState,
  type StoredRealReview,
} from './review-client';
import { getQuestById, quest, quests, type EvidenceKind, type QuestContent, type StageId } from '../domain/quest';
import { buildProgressJournal } from '../domain/journal';
import { isReviewResponseApplicable } from '../review/response-guard';
import {
  engineTestParametersSchema,
  reduceQuest,
  type AnyQuestEngineState,
  type EngineTestParameters,
  type QuestEvent,
} from '../domain/engine';
import {
  addQuestPurchase,
  copyIntakeToQuest,
  createAppState,
  ensureQuestState,
  getActiveQuestState,
  migrateStoredState,
  selectQuest,
  storedEntitlementForQuest,
  type AppState,
  type StoredEntitlement,
} from '../domain/app-state';
import { formatRub, priceForQuest } from '../commerce/catalog';
import {
  commerceErrorMessage,
  requestQuestCheckout,
  verifyStoredEntitlement,
} from './commerce-client';
import {
  clearSnapshot,
  loadSnapshot,
  saveSnapshot,
  type StoredPhoto,
  type StoredSession,
} from '../storage/indexed-db';
import { createEducationalExampleReport } from '../review/educational-example';

type StorageStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'error' | 'incompatible';
type MapNodeState = 'current' | 'passed' | 'stopped' | 'not_achieved' | 'locked';
type MapNode = {
  id: string;
  number: number;
  state: MapNodeState;
  statusLabel: string;
  title?: string;
  action?: () => void;
  ariaLabel?: string;
  buttonId?: string;
};
type StepResult = {
  stageId: StageId;
  stageTitle: string;
  nextStageId: StageId | null;
  routeStatus: 'active' | 'completed' | 'stopped';
};
type StepView =
  | { kind: 'result' }
  | { kind: 'retry' }
  | { kind: 'brief' }
  | { kind: 'action' }
  | { kind: 'evidence'; evidenceKind: EvidenceKind; position: number; total: number; revisitingUnknown: boolean }
  | { kind: 'observing' }
  | { kind: 'check'; ready: boolean }
  | { kind: 'awaiting_policy' };
type HomeScreen = 'quests' | 'stages' | 'outcome';
type QuestNodeKind = 'q0' | 'quest';
type QuestNode = {
  id: string;
  kind: QuestNodeKind;
  title: string;
  kicker: string;
  state: MapNodeState;
  statusLabel: string;
  interactive: boolean;
  breathing?: boolean;
  buttonId?: string;
  ariaLabel?: string;
  action?: () => void;
  questId?: string;
  tagline?: string;
  theme?: string;
  passedStages?: number;
  totalStages?: number;
};

function previewParametersFor(questDefinition: QuestContent): EngineTestParameters {
  const stageRules = Object.fromEntries(questDefinition.stages.map((stage) => [
    stage.id,
    { requiredEvidenceKinds: [...stage.candidateEvidenceKinds], observation: { mode: 'none' as const } },
  ]));
  return engineTestParametersSchema.parse({
    source: 'test_only',
    label: 'TEST ONLY — not a product or veterinary rule',
    stageRules,
  });
}

function evidenceLabel(questDefinition: QuestContent, kind: EvidenceKind): string {
  return questDefinition.evidence[kind]?.label ?? 'Запись';
}

function evidenceHint(questDefinition: QuestContent, kind: EvidenceKind): string {
  return questDefinition.evidence[kind]?.hint ?? 'Запишите только то, что действительно заметили.';
}

const stageOrder: readonly StageId[] = ['L1', 'L2', 'L3', 'L4'];

const mapStatusLabels: Record<MapNodeState, string> = {
  current: 'Сейчас',
  passed: 'Пройдено',
  stopped: 'Остановлено',
  not_achieved: 'Завершено без достижения',
  locked: 'Закрыто',
};

const resultMessages: Record<string, string> = {
  invalid_clock: 'Не удалось определить время события. Повторите действие.',
  quest_version_mismatch: 'Сохранение относится к другой версии квеста.',
  route_not_active: 'Маршрут сейчас не активен.',
  safety_not_clear: 'Сначала ответьте на вопрос о безопасности или остановите маршрут.',
  applicability_not_confirmed: 'Сначала подтвердите, что квест подходит вашей ситуации.',
  stage_mismatch: 'Это задание уже сменилось. Обновите страницу и проверьте сохранённый этап.',
  action_required: 'Сначала отметьте выполненное действие.',
  duplicate_action: 'Это действие уже записано.',
  duplicate_evidence: 'Эта запись уже добавлена.',
  policy_missing: 'Этот этап пока недоступен.',
  evidence_missing: 'Не хватает записей для проверки.',
  wait_not_elapsed: 'Время ожидания ещё не наступило. Это не считается неудачей.',
  check_not_ready: 'Этап пока не готов к такой проверке.',
  review_requires_terminal_route: 'Разбор доступен после завершения или остановки маршрута.',
  review_already_pending: 'Разбор уже идёт. Повторный запрос не отправлен.',
  review_not_pending: 'Сначала начните разбор.',
};

function friendlyTime(value: number): string {
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(value);
}

function formatLatency(milliseconds: number): string {
  return milliseconds >= 1000
    ? `${(milliseconds / 1000).toFixed(1).replace('.', ',')} с`
    : `${Math.round(milliseconds)} мс`;
}

function pluralize(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} ${one}`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} ${few}`;
  return `${count} ${many}`;
}

function formatPhotoSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} МБ`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

function hasCurrentStageProgress(state: AnyQuestEngineState): boolean {
  if (state.routeStatus !== 'active' || !state.currentStageId) return false;
  return state.actionRecorded
    || state.evidenceKinds.length > 0
    || state.unknownEvidenceKinds.length > 0
    || (state.completedAttempts[state.currentStageId] ?? 0) > 0;
}

function hasQuestStageProgress(state: AnyQuestEngineState | null): boolean {
  if (!state) return false;
  if (state.actionRecorded || state.evidenceKinds.length > 0 || state.unknownEvidenceKinds.length > 0) return true;
  if (Object.keys(state.completedAttempts).length > 0) return true;
  return state.events.some((event) => (
    event.type === 'action_recorded'
    || event.type === 'evidence_recorded'
    || event.type === 'assessment_recorded'
    || event.type === 'check_prepared'
    || event.type === 'wait_ticked'
  ));
}

function resolveStoppedStageId(state: AnyQuestEngineState): StageId | null {
  if (state.routeStatus !== 'stopped') return null;
  if (state.stopReason === 'not_applicable') return null;

  const routeWasActive = state.events.some((event) => (
    (event.type === 'intake_answered' && event.data.applicability === 'applicable' && event.data.safety === 'clear')
    || (typeof event.data.stageId === 'string' && stageOrder.includes(event.data.stageId as StageId))
  ));
  if (!routeWasActive) return null;

  const passed = new Set(
    state.events
      .filter((event) => event.type === 'assessment_recorded' && event.data.result === 'passed')
      .map((event) => event.data.stageId),
  );

  if (state.currentStageId && !passed.has(state.currentStageId)) return state.currentStageId;

  for (let index = state.events.length - 1; index >= 0; index -= 1) {
    const stageId = state.events[index].data.stageId;
    if (typeof stageId === 'string' && stageOrder.includes(stageId as StageId) && !passed.has(stageId)) {
      return stageId as StageId;
    }
  }

  return stageOrder.find((stageId) => !passed.has(stageId)) ?? null;
}


function CheckIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}







function themeArt(theme?: string): 'home' | 'fur' | 'outside' {
  if (theme === 'fur') return 'fur';
  if (theme === 'outside') return 'outside';
  return 'home';
}

export function App() {
  const [activeTab, setActiveTab] = useState<'home' | 'review' | 'journal'>('home');
  const [homeScreen, setHomeScreen] = useState<HomeScreen>('quests');
  const [stepModalOpen, setStepModalOpen] = useState(false);
  const [stepResult, setStepResult] = useState<StepResult | null>(null);
  const [retryDismissedFor, setRetryDismissedFor] = useState<StageId | null>(null);
  const [evidenceRevisit, setEvidenceRevisit] = useState(false);
  const [q0Open, setQ0Open] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [storyOrigin, setStoryOrigin] = useState<'root' | 'stages' | 'start'>('root');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewPane, setReviewPane] = useState<'home' | 'consent' | 'pending' | 'realSuccess' | 'realError'>('home');
  const [reviewHealth, setReviewHealth] = useState<ReviewHealthState>({ status: 'checking' });
  const [healthCheckNonce, setHealthCheckNonce] = useState(0);
  const [savedReviews, setSavedReviews] = useState<Record<string, StoredRealReview>>(() => loadStoredRealReviews());
  const [purchaseQuestId, setPurchaseQuestId] = useState<string | null>(null);
  const [purchaseStatus, setPurchaseStatus] = useState<'idle' | 'checking' | 'processing' | 'success' | 'error'>('idle');
  const [purchaseError, setPurchaseError] = useState('');
  const [entitlements, setEntitlements] = useState<Record<string, 'checking' | 'owned' | 'invalid' | 'unavailable'>>({});
  const [realReviewError, setRealReviewError] = useState<RealReviewErrorInfo | null>(null);
  const [realStorageNote, setRealStorageNote] = useState('');
  const [appState, setAppState] = useState<AppState | null>(null);
  const [photos, setPhotos] = useState<StoredPhoto[]>([]);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>('loading');
  const [storageMessage, setStorageMessage] = useState('');
  const [loadBlocked, setLoadBlocked] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [profileDraft, setProfileDraft] = useState({ ownerName: '', petName: '' });
  const [applicabilityDraft, setApplicabilityDraft] = useState<'applicable' | 'not_applicable' | 'unknown'>('unknown');
  const [safetyDraft, setSafetyDraft] = useState<'clear' | 'risk_reported' | 'unknown' | null>(null);
  const [editingApplicability, setEditingApplicability] = useState(false);
  const [evidenceDrafts, setEvidenceDrafts] = useState<Record<string, string>>({});
  const [resetting, setResetting] = useState(false);
  const [stopConfirmOpen, setStopConfirmOpen] = useState(false);
  const [safetyChoiceAttempted, setSafetyChoiceAttempted] = useState(false);
  const [briefAcknowledged, setBriefAcknowledged] = useState(false);
  const [briefReady, setBriefReady] = useState(false);
  const [checklistSelections, setChecklistSelections] = useState<Record<string, string[]>>({});
  const [confirmChoices, setConfirmChoices] = useState<Record<string, 'confirm' | 'decline'>>({});
  const [theorySelections, setTheorySelections] = useState<Record<string, string>>({});
  const [theoryFeedback, setTheoryFeedback] = useState<{ stageId: StageId; optionId: string; correct: boolean } | null>(null);
  const stepDialogRef = useRef<HTMLElement | null>(null);
  const stopConfirmDialogRef = useRef<HTMLDivElement | null>(null);
  const stopConfirmOpenRef = useRef(false);
  const q0DialogRef = useRef<HTMLElement | null>(null);
  const stagesDialogRef = useRef<HTMLElement | null>(null);
  const storyDialogRef = useRef<HTMLElement | null>(null);
  const focusStagesOnOpenRef = useRef(false);
  const returnFocusIdRef = useRef('map-open-q0');
  const reviewReturnTabRef = useRef<'home' | 'journal'>('home');
  const reviewInFlightRef = useRef(false);
  const reviewRequestSeqRef = useRef(0);
  const reviewAbortRef = useRef<AbortController | null>(null);
  const skipNextBriefRef = useRef(false);
  const educationalReportRef = useRef<HTMLElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  stopConfirmOpenRef.current = stopConfirmOpen;
  const stateRef = useRef<AnyQuestEngineState | null>(null);
  const appStateRef = useRef<AppState | null>(null);
  const entitlementsRef = useRef<Record<string, 'checking' | 'owned' | 'invalid' | 'unavailable'>>({});
  const verifiedReceiptsRef = useRef<Set<string>>(new Set());
  const purchaseInFlightRef = useRef(false);
  const purchaseDialogRef = useRef<HTMLElement | null>(null);
  const purchaseReturnFocusRef = useRef('');
  const photosRef = useRef<StoredPhoto[]>([]);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const writeRevisionRef = useRef(0);
  const activeQuest = appState ? getQuestById(appState.activeQuestId) ?? quest : quest;
  const engineState = appState ? getActiveQuestState(appState) : null;
  stateRef.current = engineState;

  function applyAppState(next: AppState): AnyQuestEngineState | null {
    appStateRef.current = next;
    const active = getActiveQuestState(next);
    stateRef.current = active;
    setAppState(next);
    return active;
  }

  function syncIntakeDrafts(state: AnyQuestEngineState | null) {
    if (!state) return;
    setProfileDraft({ ownerName: state.profile.ownerName ?? '', petName: state.profile.petName ?? '' });
    setApplicabilityDraft(state.applicability === 'unknown' ? 'unknown' : state.applicability);
    setSafetyDraft(state.safety === 'unknown' ? null : state.safety);
  }

  function setEntitlementStatus(questId: string, status: 'checking' | 'owned' | 'invalid' | 'unavailable') {
    entitlementsRef.current = { ...entitlementsRef.current, [questId]: status };
    setEntitlements({ ...entitlementsRef.current });
  }

  function entitlementStatusFor(questId: string): 'checking' | 'owned' | 'invalid' | 'unavailable' | 'none' {
    const tracked = entitlements[questId] ?? entitlementsRef.current[questId];
    if (tracked) return tracked;
    if (appState?.account.purchases[questId]) return 'checking';
    return 'none';
  }

  function isQuestOwned(questId: string): boolean {
    return entitlementsRef.current[questId] === 'owned';
  }

  async function verifyExistingPurchase(questId: string, entitlement: StoredEntitlement) {
    setEntitlementStatus(questId, 'checking');
    const result = await verifyStoredEntitlement(entitlement);
    const current = appStateRef.current;
    if (!current || current.account.id !== entitlement.accountId || current.account.purchases[questId]?.receiptId !== entitlement.receiptId) {
      return 'invalid' as const;
    }
    if (result === 'valid') {
      verifiedReceiptsRef.current.add(entitlement.receiptId);
      setEntitlementStatus(questId, 'owned');
      return 'owned' as const;
    }
    setEntitlementStatus(questId, result === 'invalid' ? 'invalid' : 'unavailable');
    return result;
  }

  function openPurchase(questId: string) {
    const definition = getQuestById(questId);
    if (!definition) return;
    purchaseReturnFocusRef.current = questId === 'litter-friendship' ? 'map-open-quest' : `map-open-${definition.theme}`;
    setPurchaseQuestId(questId);
    setPurchaseError('');
    const existing = appStateRef.current ? storedEntitlementForQuest(appStateRef.current, questId) : null;
    if (existing && entitlementsRef.current[questId] !== 'owned') {
      setPurchaseStatus('checking');
      void verifyExistingPurchase(questId, existing).then((result) => {
        if (result === 'owned') {
          setPurchaseStatus('success');
        } else if (result === 'invalid') {
          setPurchaseStatus('error');
          setPurchaseError('Покупка не подтверждена. Возможно, она оформлена для другого профиля.');
        } else if (result === 'unavailable') {
          setPurchaseStatus('error');
          setPurchaseError('Не удалось проверить покупку. Проверьте, что локальный сервер запущен, и попробуйте снова.');
        }
      });
    } else {
      setPurchaseStatus('idle');
    }
  }

  function closePurchase() {
    if (purchaseStatus === 'processing') return;
    const returnId = purchaseReturnFocusRef.current;
    setPurchaseQuestId(null);
    setPurchaseStatus('idle');
    setPurchaseError('');
    window.setTimeout(() => {
      const target = (returnId ? document.getElementById(returnId) : null)
        ?? document.getElementById('app-tab-review')
        ?? document.getElementById('map-open-q0')
        ?? document.getElementById('map-open-quest');
      target?.focus();
    }, 0);
  }

  async function confirmPurchase() {
    if (!purchaseQuestId || purchaseStatus === 'processing' || purchaseInFlightRef.current) return;
    const currentApp = appStateRef.current;
    const definition = getQuestById(purchaseQuestId);
    if (!currentApp || !definition) return;
    purchaseInFlightRef.current = true;
    setPurchaseStatus('processing');
    setPurchaseError('');
    try {
      const entitlement = await requestQuestCheckout(definition.questId, currentApp.account.id);
      const latest = appStateRef.current;
      if (!latest || latest.account.id !== currentApp.account.id) return;
      const next = addQuestPurchase(latest, entitlement);
      applyAppState(next);
      entitlementsRef.current = { ...entitlementsRef.current, [definition.questId]: 'owned' };
      setEntitlements({ ...entitlementsRef.current });
      verifiedReceiptsRef.current.add(entitlement.receiptId);
      persistSnapshot(next, photosRef.current);
      setPurchaseStatus('success');
    } catch (error) {
      setPurchaseStatus('error');
      setPurchaseError(commerceErrorMessage(error));
    } finally {
      purchaseInFlightRef.current = false;
    }
  }

  function retryPurchaseVerification() {
    if (!purchaseQuestId) return;
    const existing = appStateRef.current ? storedEntitlementForQuest(appStateRef.current, purchaseQuestId) : null;
    if (!existing) {
      setPurchaseStatus('idle');
      setPurchaseError('');
      return;
    }
    setPurchaseStatus('checking');
    setPurchaseError('');
    void verifyExistingPurchase(purchaseQuestId, existing).then((result) => {
      if (result === 'owned') {
        setPurchaseStatus('success');
      } else if (result === 'invalid') {
        setPurchaseStatus('error');
        setPurchaseError('Покупка не подтверждена. Возможно, она оформлена для другого профиля.');
      } else if (result === 'unavailable') {
        setPurchaseStatus('error');
        setPurchaseError('Не удалось проверить покупку. Проверьте, что локальный сервер запущен, и попробуйте снова.');
      }
    });
  }

  function startPurchasedQuest() {
    const questId = purchaseQuestId;
    setPurchaseQuestId(null);
    setPurchaseStatus('idle');
    setPurchaseError('');
    if (questId) openQuestFromRoot(questId);
  }

  function resetStageLocalUi() {
    setBriefAcknowledged(false);
    setBriefReady(false);
    setTheoryFeedback(null);
    setTheorySelections({});
    setChecklistSelections({});
    setConfirmChoices({});
  }

  function openMapTabFromTabs() {
    setActiveTab('home');
    setHomeScreen('quests');
    setReviewOpen(false);
    setQ0Open(false);
    setStoryOpen(false);
    setStepModalOpen(false);
    setStepResult(null);
    const screen = document.getElementById('screen-scroll');
    if (screen) screen.scrollTop = 0;
  }

  function openStagesScreen() {
    focusStagesOnOpenRef.current = true;
    returnFocusIdRef.current = 'map-open-quest';
    setActiveTab('home');
    setHomeScreen('stages');
    setStoryOpen(false);
    setReviewOpen(false);
    setQ0Open(false);
    setStepModalOpen(false);
    setStepResult(null);
    setEvidenceRevisit(false);
  }

  function openStoryFromRoot(questId: string = activeQuest.questId) {
    setStoryOrigin('root');
    setActiveTab('home');
    setHomeScreen('stages');
    setStoryOpen(true);
    setReviewOpen(false);
    setQ0Open(false);
    setStepModalOpen(false);
    setStepResult(null);
    setEvidenceRevisit(false);
    returnFocusIdRef.current = questId === 'litter-friendship' ? 'map-open-quest' : `map-open-${getQuestById(questId)?.theme ?? questId}`;
  }

  function openStoryFromStages() {
    setStoryOrigin('stages');
    setHomeScreen('stages');
    setStoryOpen(true);
  }

  function activateQuest(questId: string): { questDef: QuestContent; state: AnyQuestEngineState } | null {
    const currentApp = appStateRef.current;
    if (!currentApp) return null;
    const target = getQuestById(questId);
    if (!target || !isQuestOwned(questId)) return null;
    let next = currentApp;
    if (!next.states[questId]) {
      next = copyIntakeToQuest(next, target, Date.now());
      next = ensureQuestState(next, target);
    }
    next = selectQuest(next, questId);
    const active = applyAppState(next);
    setProfileDraft({ ownerName: active?.profile.ownerName ?? '', petName: active?.profile.petName ?? '' });
    setApplicabilityDraft(active?.applicability === 'not_applicable' ? 'not_applicable' : active?.applicability === 'applicable' ? 'applicable' : 'unknown');
    setSafetyDraft(active && active.safety !== 'unknown' ? active.safety : null);
    setRealReviewError(null);
    setRealStorageNote('');
    persistSnapshot(next, photosRef.current);
    return active ? { questDef: target, state: active } : null;
  }

  function switchQuestFromTab(questId: string) {
    if (questId === appStateRef.current?.activeQuestId) return;
    if (!isQuestOwned(questId)) return;
    const opened = activateQuest(questId);
    if (!opened) return;
    setReviewPane('home');
    setRealReviewError(null);
    setRealStorageNote('');
    window.setTimeout(() => {
      const scroller = document.getElementById('screen-scroll');
      if (scroller) scroller.scrollTop = 0;
    }, 0);
  }

  function openQuestFromRoot(questId: string = activeQuest.questId) {
    if (!isQuestOwned(questId)) {
      openPurchase(questId);
      return;
    }
    const opened = activateQuest(questId);
    if (!opened) return;
    if (opened.state.routeStatus === 'not_started') {
      openQ0Screen('quests');
      return;
    }
    if (opened.state.routeStatus === 'completed' || opened.state.routeStatus === 'stopped') {
      openStagesScreen();
      return;
    }
    if (!hasSeenQuestStory(questId)) {
      openStoryFromRoot(questId);
    } else {
      openStagesScreen();
    }
  }

  function closeStory() {
    const origin = storyOrigin;
    markQuestStorySeen(activeQuest.questId);
    setStoryOpen(false);
    if (origin === 'root') {
      setHomeScreen('quests');
      window.setTimeout(() => {
        document.getElementById('map-open-quest')?.focus();
      }, 0);
    } else {
      setHomeScreen('stages');
      window.setTimeout(() => {
        const target = origin === 'start'
          ? document.getElementById('stage-open-step') ?? document.getElementById('stages-q0-button')
          : document.getElementById('stages-history-button');
        target?.focus();
      }, 0);
    }
  }

  function continueQuestStory() {
    const origin = storyOrigin;
    markQuestStorySeen(activeQuest.questId);
    setStoryOpen(false);
    setHomeScreen('stages');
    if (origin === 'start') {
      resetStageLocalUi();
      setStepModalOpen(true);
      returnFocusIdRef.current = 'stage-open-step';
      return;
    }
    focusStagesOnOpenRef.current = true;
  }

  function openJournalFromResult() {
    setStepModalOpen(false);
    setStepResult(null);
    setRetryDismissedFor(null);
    setEvidenceRevisit(false);
    setStopConfirmOpen(false);
    resetStageLocalUi();
    setStoryOpen(false);
    setReviewOpen(false);
    setActiveTab('journal');
  }

  function closeStagesScreen(returnFocusId = 'map-open-quest') {
    returnFocusIdRef.current = returnFocusId;
    setHomeScreen('quests');
    setStepResult(null);
    setRetryDismissedFor(null);
    setEvidenceRevisit(false);
    window.setTimeout(() => {
      const target = document.getElementById(returnFocusId)
        ?? document.getElementById('map-open-quest')
        ?? document.getElementById('map-open-q0');
      target?.focus();
    }, 0);
  }

  function openOutcomeScreen() {
    setActiveTab('home');
    setHomeScreen('outcome');
    window.setTimeout(() => {
      document.getElementById('open-review-button')?.focus();
    }, 0);
  }

  function openReviewScreen() {
    const current = stateRef.current;
    const currentSnapshot = buildReviewSnapshotId(current);
    const lastSuccess = current
      ? [...current.events].reverse().find((event) => event.type === 'review_succeeded')
      : undefined;
    const candidate = currentSnapshot ? savedReviews[currentSnapshot] : undefined;
    const validStored = candidate
      && currentSnapshot
      && candidate.questVersion === activeQuest.version
      ? candidate
      : null;

    setActiveTab('review');
    reviewReturnTabRef.current = 'home';
    setReviewOpen(true);
    setRealStorageNote('');
    if (reviewInFlightRef.current) {
      setReviewPane('pending');
    } else if (current?.reviewStatus === 'ready' && lastSuccess?.data.mode === 'real_ai' && validStored) {
      setRealReviewError(null);
      setReviewPane('realSuccess');
    } else if (current?.reviewStatus === 'failed' && realReviewError) {
      setReviewPane('realError');
    } else {
      setRealReviewError(null);
      setReviewPane('home');
    }
  }

  function openReviewTab() {
    if (!stateRef.current) return;
    reviewReturnTabRef.current = activeTab === 'journal' ? 'journal' : 'home';
    setActiveTab('review');
    if (stateRef.current.routeStatus === 'completed' || stateRef.current.routeStatus === 'stopped') {
      openReviewScreen();
      return;
    }
    // Preview mode: no health check, no review events and no engine transitions.
    setReviewOpen(true);
    setReviewPane('home');
    setRealReviewError(null);
    setRealStorageNote('');
  }

  function focusAfterReviewClose() {
    window.setTimeout(() => {
      const target = document.getElementById('open-review-button')
        ?? document.getElementById('app-tab-review');
      target?.focus();
    }, 0);
  }

  function closeReviewToMap() {
    setReviewOpen(false);
    setReviewPane('home');
    setRealReviewError(null);
    setRealStorageNote('');
    setActiveTab('home');
    setHomeScreen('quests');
    focusAfterReviewClose();
  }

  function openStepModal(returnFocusId = 'stage-open-step') {
    const skipBrief = skipNextBriefRef.current;
    skipNextBriefRef.current = false;
    returnFocusIdRef.current = returnFocusId;
    setActiveTab('home');
    setHomeScreen('stages');
    setReviewOpen(false);
    setQ0Open(false);
    setEvidenceRevisit(false);
    setRetryDismissedFor(null);
    setStepResult(null);
    setStopConfirmOpen(false);
    resetStageLocalUi();
    if (skipBrief) setBriefAcknowledged(true);
    setStepModalOpen(true);
  }

  function closeStepModal() {
    const returnId = returnFocusIdRef.current || 'stage-open-step';
    setStepModalOpen(false);
    setStepResult(null);
    setRetryDismissedFor(null);
    setEvidenceRevisit(false);
    setStopConfirmOpen(false);
    resetStageLocalUi();
    window.setTimeout(() => {
      const target = document.getElementById(returnId)
        ?? document.getElementById('stage-open-step')
        ?? document.getElementById('stages-q0-button')
        ?? document.getElementById('map-open-quest')
        ?? document.getElementById('map-open-q0')
        ?? document.getElementById('open-review-button');
      target?.focus();
    }, 0);
  }

  function openQ0Screen(origin: 'quests' | 'stages' = 'quests') {
    returnFocusIdRef.current = origin === 'stages' ? 'stages-q0-button' : 'map-open-q0';
    setSafetyChoiceAttempted(false);
    setActiveTab('home');
    setHomeScreen(origin);
    setReviewOpen(false);
    setStepModalOpen(false);
    setStepResult(null);
    setRetryDismissedFor(null);
    setEvidenceRevisit(false);
    setQ0Open(true);
  }

  function closeQ0Screen() {
    const returnId = returnFocusIdRef.current || 'map-open-q0';
    setQ0Open(false);
    setEditingApplicability(false);
    setSafetyChoiceAttempted(false);
    window.setTimeout(() => {
      const target = document.getElementById(returnId)
        ?? document.getElementById('map-open-q0')
        ?? document.getElementById('stages-q0-button')
        ?? document.getElementById('map-open-quest')
        ?? document.getElementById('stage-open-step')
        ?? document.getElementById('open-review-button');
      target?.focus();
    }, 0);
  }

  function closeReview() {
    setReviewOpen(false);
    setReviewPane('home');
    setRealReviewError(null);
    setRealStorageNote('');
    if (activeTab === 'review') setActiveTab(reviewReturnTabRef.current);
    focusAfterReviewClose();
  }

  useEffect(() => {
    let mounted = true;
    void loadSnapshot().then((snapshot) => {
      if (!mounted) return;
      photosRef.current = snapshot.photos;
      setPhotos(snapshot.photos);
      if (snapshot.session === null) {
        const initial = createAppState(quest);
        const active = applyAppState(initial);
        skipNextBriefRef.current = false;
        syncIntakeDrafts(active);
        setStorageStatus('ready');
        return;
      }

      const migrated = migrateStoredState(snapshot.session.state);
      const invalid = !migrated
        || !getQuestById(migrated.activeQuestId)
        || Object.entries(migrated.states).some(([id, stored]) => {
          const definition = getQuestById(id);
          return !definition || definition.version !== stored.questVersion;
        });
      if (invalid || !migrated) {
        setStorageMessage('Найдено сохранение другой или неподдерживаемой версии. Оно не перезаписано.');
        setStorageStatus('incompatible');
        return;
      }

      const active = applyAppState(migrated);
      skipNextBriefRef.current = active ? hasCurrentStageProgress(active) : false;
      syncIntakeDrafts(active);
      setStorageStatus('saved');
      setStorageMessage('');
    }).catch((error: unknown) => {
      if (!mounted) return;
      const message = error instanceof Error ? error.message : 'Не удалось прочитать локальные данные.';
      setStorageMessage(message);
      setStorageStatus('error');
      setLoadBlocked(true);
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const purchases = appState?.account.purchases;
    if (!purchases) return;
    let cancelled = false;
    for (const [questId, entitlement] of Object.entries(purchases)) {
      if (entitlementsRef.current[questId] === 'owned' || entitlementsRef.current[questId] === 'checking') continue;
      setEntitlementStatus(questId, 'checking');
      void verifyStoredEntitlement(entitlement).then((result) => {
        if (cancelled) return;
        const current = appStateRef.current;
        if (
          !current
          || current.account.id !== entitlement.accountId
          || current.account.purchases[questId]?.receiptId !== entitlement.receiptId
        ) return;
        if (result === 'valid') {
          verifiedReceiptsRef.current.add(entitlement.receiptId);
          setEntitlementStatus(questId, 'owned');
        } else {
          setEntitlementStatus(questId, result === 'invalid' ? 'invalid' : 'unavailable');
        }
      });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appState?.account.purchases]);

  useEffect(() => {
    const entries = photos.map((photo) => [photo.id, URL.createObjectURL(photo.blob)] as const);
    setPhotoUrls(Object.fromEntries(entries));
    return () => entries.forEach(([, url]) => URL.revokeObjectURL(url));
  }, [photos]);

  useEffect(() => {
    const screen = document.getElementById('screen-scroll');
    if (screen) screen.scrollTop = 0;
  }, [activeTab, homeScreen]);

  function persistSnapshot(nextApp: AppState, nextPhotos: StoredPhoto[]) {
    const revision = ++writeRevisionRef.current;
    const activeDefinition = getQuestById(nextApp.activeQuestId) ?? quest;
    const session: StoredSession = {
      id: 'current',
      questVersion: activeDefinition.version,
      updatedAt: new Date().toISOString(),
      state: nextApp,
    };
    setStorageStatus('saving');
    setStorageMessage('');
    const pending = writeQueueRef.current.catch(() => undefined).then(async () => {
      await saveSnapshot(session, nextPhotos);
      if (revision === writeRevisionRef.current) {
        setStorageStatus('saved');
        setStorageMessage('');
      }
    }).catch((error: unknown) => {
      if (revision === writeRevisionRef.current) {
        setStorageStatus('error');
        setStorageMessage(error instanceof Error ? error.message : 'Не удалось сохранить данные. Изменения не сохранены.');
      }
    });
    writeQueueRef.current = pending;
  }

  function dispatch(event: QuestEvent, nextPhotos = photosRef.current, targetQuestId?: string) {
    const currentApp = appStateRef.current;
    if (!currentApp || loadBlocked || storageStatus === 'incompatible') return undefined;
    const resolvedTargetId = targetQuestId ?? currentApp.activeQuestId;
    const current = currentApp.states[resolvedTargetId] ?? null;
    const questDefinition = getQuestById(resolvedTargetId);
    if (!current || !questDefinition) return undefined;
    const allowedWithoutPurchase = new Set(['Q0_DRAFT_UPDATED', 'INTAKE_ANSWERED', 'SAFETY_CHECKED', 'STOP_REQUESTED']);
    if (!isQuestOwned(resolvedTargetId) && !allowedWithoutPurchase.has(event.type)) {
      if (targetQuestId === undefined) setActionMessage('Сначала купите этот квест.');
      return undefined;
    }

    const now = Date.now();
    const result = reduceQuest(current, event, questDefinition, now, previewParametersFor(questDefinition));
    if (result.outcome === 'ignored' && result.state === current) return result;
    const targetIsActive = currentApp.activeQuestId === resolvedTargetId;

    if (result.state !== current) {
      const nextStates: Record<string, AnyQuestEngineState> = {
        ...currentApp.states,
        [questDefinition.questId]: result.state,
      };
      // Safety is pet-wide: a reported risk stops other unfinished quests too,
      // so an already opened chapter cannot be continued without a fresh check.
      if (result.state.stopReason === 'risk_reported' && current.stopReason !== 'risk_reported') {
        for (const other of quests) {
          if (other.questId === questDefinition.questId) continue;
          const otherState = nextStates[other.questId];
          if (!otherState || otherState.routeStatus === 'completed' || otherState.stopReason === 'risk_reported') continue;
          const stopped = reduceQuest(
            otherState,
            { type: 'SAFETY_CHECKED', safety: 'risk_reported' },
            other,
            now,
            previewParametersFor(other),
          );
          if (stopped.outcome === 'applied') nextStates[other.questId] = stopped.state;
        }
      }
      const nextApp: AppState = { ...currentApp, states: nextStates };
      applyAppState(nextApp);
      photosRef.current = nextPhotos;
      setPhotos(nextPhotos);
      if (targetIsActive) {
        if (result.state.routeStatus === 'active' && current.routeStatus === 'not_started') {
          setQ0Open(false);
          setEditingApplicability(false);
          setActiveTab('home');
          setHomeScreen('quests');
          setStoryOpen(false);
          setStepModalOpen(false);
          setStepResult(null);
          setEvidenceRevisit(false);
          resetStageLocalUi();
          setReviewOpen(false);
        } else if (result.state.routeStatus !== 'active' && result.state.routeStatus !== current.routeStatus) {
          setStepModalOpen(false);
          setStepResult(null);
          setEvidenceRevisit(false);
          setStopConfirmOpen(false);
          resetStageLocalUi();
          setQ0Open(false);
          setReviewOpen(false);
          setHomeScreen('outcome');
          window.setTimeout(() => {
            document.getElementById('open-review-button')?.focus();
          }, 0);
        }
      }
      persistSnapshot(nextApp, nextPhotos);
    }
    if (targetIsActive) {
      setActionMessage(result.reason ? resultMessages[result.reason] ?? 'Действие пока недоступно.' : '');
    }
    return result;
  }

  function resetLocalData() {
    if (!window.confirm('Удалить профиль, покупки, прогресс и все фотографии с этого устройства? Покупки будут потеряны.')) return;
    reviewRequestSeqRef.current += 1;
    reviewInFlightRef.current = false;
    reviewAbortRef.current?.abort();
    reviewAbortRef.current = null;
    setResetting(true);
    setStorageStatus('saving');
    writeRevisionRef.current += 1;
    void writeQueueRef.current.catch(() => undefined).then(() => clearSnapshot()).then(() => {
      const initial = createAppState(quest);
      applyAppState(initial);
      photosRef.current = [];
      setPhotos([]);
      syncIntakeDrafts(getActiveQuestState(initial));
      setEvidenceDrafts({});
      setStopConfirmOpen(false);
      setSafetyChoiceAttempted(false);
      resetStageLocalUi();
      setActiveTab('home');
      setHomeScreen('quests');
      setStepModalOpen(false);
      setStepResult(null);
      setRetryDismissedFor(null);
      setEvidenceRevisit(false);
      setQ0Open(false);
      setReviewOpen(false);
      setReviewPane('home');
      setRealReviewError(null);
      setRealStorageNote('');
      clearStoredRealReview();
      setSavedReviews({});
      entitlementsRef.current = {};
      verifiedReceiptsRef.current.clear();
      setEntitlements({});
      setPurchaseQuestId(null);
      setPurchaseStatus('idle');
      setPurchaseError('');
      quests.forEach((item) => clearQuestStorySeen(item.questId));
      setStoryOpen(false);
      setEditingApplicability(false);
      setStorageStatus('ready');
      setStorageMessage('Локальные данные удалены.');
      window.setTimeout(() => {
        const screen = document.getElementById('screen-scroll');
        if (screen) screen.scrollTop = 0;
      }, 0);
      setActionMessage('');
      setLoadBlocked(false);
      setResetting(false);
    }).catch((error: unknown) => {
      setStorageStatus('error');
      setStorageMessage(error instanceof Error ? error.message : 'Не удалось удалить локальные данные.');
      setResetting(false);
    });
  }

  function submitApplicability() {
    const current = stateRef.current;
    if (!current) return;
    const profile = { ownerName: profileDraft.ownerName, petName: profileDraft.petName };
    setEditingApplicability(false);
    if (applicabilityDraft === 'applicable') {
      dispatch({ type: 'Q0_DRAFT_UPDATED', applicability: 'applicable', profile });
      return;
    }
    dispatch({
      type: 'INTAKE_ANSWERED',
      applicability: applicabilityDraft,
      safety: current.safety,
      profile,
    });
  }

  function submitSafety() {
    const current = stateRef.current;
    if (!current) return;
    if (safetyDraft === null) {
      setSafetyChoiceAttempted(true);
      return;
    }
    dispatch({
      type: 'INTAKE_ANSWERED',
      applicability: current.applicability,
      safety: safetyDraft,
      profile: profileDraft,
    });
  }

  function recordEvidence(stageId: StageId, kind: EvidenceKind, value?: string, unknown = false) {
    const result = dispatch({
      type: 'EVIDENCE_RECORDED',
      stageId,
      evidenceId: `evidence-${stageId}-${kind}-${crypto.randomUUID()}`,
      kind,
      value,
      unknown,
    });
    if (result?.outcome === 'applied') {
      const draftKey = `${stageId}:${kind}`;
      setEvidenceDrafts((previous) => {
        if (!(draftKey in previous)) return previous;
        const next = { ...previous };
        delete next[draftKey];
        return next;
      });
    }
    return result;
  }

  async function uploadPhoto(stageId: StageId, kind: EvidenceKind, file: File | undefined) {
    if (!file || activeQuest.evidence[kind]?.type !== 'photo') return;
    setActionMessage('');
    try {
      const prepared = await preparePhotoForEvidence(file);
      const createdAt = new Date().toISOString();
      const id = `photo-${stageId}-${crypto.randomUUID()}`;
      const photo: StoredPhoto = {
        id,
        blob: prepared.blob,
        fileName: prepared.fileName,
        mimeType: prepared.mimeType,
        createdAt,
        stageId,
        evidenceKind: kind,
      };
      dispatch({ type: 'EVIDENCE_RECORDED', stageId, evidenceId: id, kind }, [...photosRef.current, photo]);
    } catch (error) {
      setActionMessage(
        error instanceof PhotoPreparationError
          ? error.message
          : 'Не удалось обработать фото. Выберите другое изображение.',
      );
    }
  }

  function finishStageAssessment(stageId: StageId) {
    const stage = activeQuest.stages.find((item) => item.id === stageId);
    const result = dispatch({ type: 'ASSESSMENT_RECORDED', stageId, result: 'passed' });
    if (result?.outcome === 'applied' && stage && (result.state.routeStatus === 'active' || result.state.routeStatus === 'completed')) {
      setStepResult({
        stageId,
        stageTitle: stage.title,
        nextStageId: result.state.routeStatus === 'active' ? result.state.currentStageId : null,
        routeStatus: result.state.routeStatus,
      });
      setStepModalOpen(true);
      setEvidenceRevisit(false);
      returnFocusIdRef.current = result.state.routeStatus === 'completed' ? 'open-review-button' : 'stage-open-step';
    }
  }

  function checkStage(stageId: StageId) {
    const prepared = dispatch({ type: 'CHECK_PREPARED', stageId });
    if (prepared?.outcome === 'applied' && prepared.state.stageStatus === 'ready_to_check') {
      finishStageAssessment(stageId);
    }
  }

  function showEducationalReview() {
    // Educational sample: records selection of the static fixture only; no provider request exists.
    const requested = dispatch({ type: 'REVIEW_REQUESTED', mode: 'educational_example' });
    if (requested?.state.reviewStatus !== 'pending') return;
    dispatch({ type: 'REVIEW_SUCCEEDED', mode: 'educational_example' });
  }

  function declineExternalReview() {
    dispatch({ type: 'REVIEW_DECLINED' });
    setReviewPane('home');
    setRealReviewError(null);
  }

  function openEducationalFromError() {
    setRealReviewError(null);
    setReviewPane('home');
    showEducationalReview();
  }

  function dismissReviewError() {
    setRealReviewError(null);
    setReviewOpen(false);
    setReviewPane('home');
    setRealStorageNote('');
    setActiveTab('home');
    setHomeScreen(terminalRoute ? 'outcome' : 'quests');
    window.setTimeout(() => {
      const target = document.getElementById('open-review-button') ?? document.getElementById('app-tab-review');
      target?.focus();
    }, 0);
  }

  function confirmStopRoute() {
    setStopConfirmOpen(false);
    dispatch({ type: 'STOP_REQUESTED' });
  }

  function questStateFor(questId: string): AnyQuestEngineState | null {
    return appStateRef.current?.states[questId] ?? null;
  }

  function reviewIsPending(questId: string = activeQuest.questId): boolean {
    return questStateFor(questId)?.reviewStatus === 'pending';
  }

  async function startRealReview() {
    if (reviewInFlightRef.current) return;
    const reviewQuestId = appStateRef.current?.activeQuestId;
    const reviewQuest = reviewQuestId ? getQuestById(reviewQuestId) : undefined;
    const initialApp = appStateRef.current;
    const initialState = reviewQuestId ? questStateFor(reviewQuestId) : null;
    if (!reviewQuestId || !reviewQuest || !initialApp || !initialState || loadBlocked || storageStatus === 'incompatible') return;
    if (reviewIsPending(reviewQuestId)) return;
    if (!buildReviewSnapshotId(initialState)) {
      setRealReviewError({ code: 'invalid_request', message: 'Разбор доступен после завершения или остановки маршрута.' });
      setReviewPane('realError');
      return;
    }

    reviewInFlightRef.current = true;
    const seq = ++reviewRequestSeqRef.current;
    let requestDispatched = false;
    let requestSnapshotId = buildReviewSnapshotId(initialState) ?? '';
    let controller: AbortController | null = null;
    let timeoutId: number | undefined;
    let timedOut = false;
    let followUpPane: 'realSuccess' | 'realError' | null = null;
    let followUpError: RealReviewErrorInfo | null = null;

    setRealReviewError(null);
    setRealStorageNote('');
    setReviewPane('pending');

    try {
      const request = await buildRealReviewRequest(initialState, photosRef.current, reviewQuest);
      requestSnapshotId = request.snapshotId;
      if (seq !== reviewRequestSeqRef.current) return;
      const targetState = questStateFor(reviewQuestId);
      if (!targetState || buildReviewSnapshotId(targetState) !== request.snapshotId) {
        followUpError = {
          code: 'invalid_request',
          message: 'Сохранение изменилось во время подготовки. Откройте разбор и попробуйте снова.',
        };
        followUpPane = 'realError';
        return;
      }

      const requested = dispatch({ type: 'REVIEW_REQUESTED', mode: 'real_ai' }, photosRef.current, reviewQuestId);
      if (requested?.outcome !== 'applied' || requested.state.reviewStatus !== 'pending') {
        followUpError = {
          code: 'review_not_started',
          message: requested?.reason
            ? resultMessages[requested.reason] ?? 'Не удалось начать разбор.'
            : 'Не удалось начать разбор.',
        };
        followUpPane = 'realError';
        return;
      }
      requestDispatched = true;

      controller = new AbortController();
      reviewAbortRef.current = controller;
      timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller?.abort();
      }, REAL_REVIEW_CLIENT_TIMEOUT_MS);

      const body = await requestRealReview(request, controller.signal);
      if (seq !== reviewRequestSeqRef.current) return;

      const targetNow = questStateFor(reviewQuestId);
      const currentSnapshot = buildReviewSnapshotId(targetNow);
      if (
        !targetNow
        || !isReviewResponseApplicable(body.provenance.snapshotId, currentSnapshot)
        || body.provenance.snapshotId !== request.snapshotId
        || body.provenance.questVersion !== reviewQuest.version
      ) {
        if (
          targetNow
          && isReviewResponseApplicable(request.snapshotId, currentSnapshot)
          && reviewIsPending(reviewQuestId)
        ) {
          dispatch({ type: 'REVIEW_FAILED' }, photosRef.current, reviewQuestId);
          followUpError = {
            code: 'review_validation_failed',
            message: 'Ответ не относится к текущему сохранению. Повторите попытку.',
          };
          followUpPane = 'realError';
        }
        return;
      }

      if (!reviewIsPending(reviewQuestId)) {
        followUpError = {
          code: 'review_validation_failed',
          message: 'Состояние разбора изменилось. Повторите попытку.',
        };
        followUpPane = 'realError';
        return;
      }

      const completed = dispatch({ type: 'REVIEW_SUCCEEDED', mode: 'real_ai' }, photosRef.current, reviewQuestId);
      if (completed?.outcome !== 'applied') {
        if (
          isReviewResponseApplicable(request.snapshotId, currentSnapshot)
          && reviewIsPending(reviewQuestId)
        ) {
          dispatch({ type: 'REVIEW_FAILED' }, photosRef.current, reviewQuestId);
        }
        followUpError = {
          code: 'review_validation_failed',
          message: 'Не удалось сохранить статус разбора. Повторите попытку.',
        };
        followUpPane = 'realError';
        return;
      }

      const record: StoredRealReview = {
        snapshotId: body.provenance.snapshotId,
        questVersion: reviewQuest.version,
        report: body.report,
        provenance: body.provenance,
        savedAt: new Date().toISOString(),
      };
      setSavedReviews((previous) => ({ ...previous, [record.snapshotId]: record }));
      setRealStorageNote(saveStoredRealReview(record) ? '' : 'Отчёт получен, но не сохранён на устройстве.');
      followUpPane = 'realSuccess';
    } catch (error) {
      if (seq !== reviewRequestSeqRef.current) return;
      const info = normalizeRealReviewError(error, timedOut);
      if (requestDispatched && reviewIsPending(reviewQuestId)) {
        const currentSnapshot = buildReviewSnapshotId(questStateFor(reviewQuestId));
        if (isReviewResponseApplicable(requestSnapshotId, currentSnapshot)) {
          dispatch({ type: 'REVIEW_FAILED' }, photosRef.current, reviewQuestId);
        }
      }
      followUpError = info;
      followUpPane = 'realError';
    } finally {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (reviewAbortRef.current === controller) reviewAbortRef.current = null;
      if (seq === reviewRequestSeqRef.current) reviewInFlightRef.current = false;
      // Only update the visible review pane when the user is still on the
      // same quest; otherwise the saved report waits for their return.
      if (seq === reviewRequestSeqRef.current && appStateRef.current?.activeQuestId === reviewQuestId) {
        if (followUpError) setRealReviewError(followUpError);
        if (followUpPane) setReviewPane(followUpPane);
      }
    }
  }

  const busy = storageStatus === 'loading';
  const canInteract = engineState !== null && !busy && !resetting && !loadBlocked && storageStatus !== 'incompatible';
  const currentStage = engineState?.currentStageId
    ? activeQuest.stages.find((stage) => stage.id === engineState.currentStageId)
    : undefined;
  const profileName = engineState?.profile.petName || engineState?.profile.ownerName || 'Профиль';
  const greetingName = profileName !== 'Профиль' && profileName.length <= 16 ? profileName : null;
  const activeEntitlementStatus = entitlementStatusFor(activeQuest.questId);
  const activeQuestOwned = activeEntitlementStatus === 'owned';
  const ownedQuests = quests.filter((item) => entitlementStatusFor(item.questId) === 'owned');
  const purchaseQuest = purchaseQuestId ? getQuestById(purchaseQuestId) : undefined;
  const purchasePrice = purchaseQuestId ? priceForQuest(purchaseQuestId) : null;
  const purchaseExists = Boolean(purchaseQuestId && appState?.account.purchases[purchaseQuestId]);
  const purchaseEntries = appState ? Object.values(appState.account.purchases) : [];
  const questSwitcher = ownedQuests.length > 1 ? (
    <div className="chapter-switch" role="group" aria-label="Выбрать купленный квест">
      {ownedQuests.map((item) => (
        <button
          key={item.questId}
          type="button"
          className={`switch-chip swatch-${item.theme}${item.questId === activeQuest.questId ? ' is-active' : ''}`}
          aria-pressed={item.questId === activeQuest.questId}
          onClick={() => switchQuestFromTab(item.questId)}
        >{item.title}</button>
      ))}
    </div>
  ) : null;
  const journalEntries = engineState ? buildProgressJournal(engineState, photos, activeQuest) : [];
  const albumEntries: JournalAlbumEntry[] = journalEntries.map((entry) => {
    const url = entry.photo ? photoUrls[entry.photo.id] : undefined;
    return {
      id: entry.id,
      type: entry.type,
      at: entry.at,
      title: entry.title,
      detail: entry.detail,
      ...(url && entry.photo ? { photoUrl: url, photoName: entry.photo.fileName } : {}),
    };
  });
  const successfulReview = engineState
    ? [...engineState.events].reverse().find((event) => event.type === 'review_succeeded')
    : undefined;
  const educationalReview = engineState?.reviewStatus === 'ready'
    && successfulReview?.data.mode === 'educational_example'
    ? createEducationalExampleReport(activeQuest)
    : null;
  const currentSnapshotId = engineState ? buildReviewSnapshotId(engineState) : null;
  const storedActiveReview = currentSnapshotId ? savedReviews[currentSnapshotId] : undefined;
  const applicableRealReview = storedActiveReview && storedActiveReview.questVersion === activeQuest.version
    ? storedActiveReview
    : null;
  const realReportReady = Boolean(
    applicableRealReview
    && engineState?.reviewStatus === 'ready'
    && successfulReview?.data.mode === 'real_ai',
  );
  const passedStageIds = new Set(engineState?.events
    .filter((event) => event.type === 'assessment_recorded' && event.data.result === 'passed')
    .map((event) => event.data.stageId));
  const stoppedStageId = engineState ? resolveStoppedStageId(engineState) : null;
  const limitStageId = engineState?.routeStatus === 'completed' && engineState.stageStatus === 'limit_reached'
    ? engineState.currentStageId
    : null;
  const q0Step = engineState?.applicability === 'applicable'
    && engineState.safety !== 'clear'
    && !editingApplicability
    ? 'safety'
    : 'applicability';
  const storageStatusText: Record<StorageStatus, string> = {
    loading: 'Загружаем локальные данные…',
    ready: 'Данные появятся после первого ответа',
    saving: 'Сохраняем на устройстве…',
    saved: 'Сохранено на этом устройстве',
    error: 'Ошибка локального хранилища',
    incompatible: 'Нужна проверка версии сохранения',
  };
  const skillStatusText: Record<AnyQuestEngineState['skillStatus'], string> = {
    unknown: 'Пока не оценён',
    not_achieved: 'Не освоен',
    partial: 'Освоен частично',
    achieved: 'Освоен',
  };
  const skillStatusNote: Record<AnyQuestEngineState['skillStatus'], string> = {
    unknown: 'Мы не оцениваем навык автоматически: смотрите на свои наблюдения и записи.',
    not_achieved: 'Маршрут пройден, но уверенного результата пока нет — это нормально.',
    partial: 'Часть шагов получилась, можно продолжить в своём темпе.',
    achieved: 'Все этапы пройдены — отметьте, как изменилась ситуация.',
  };

  const terminalRoute = engineState?.routeStatus === 'completed' || engineState?.routeStatus === 'stopped';
  const reviewIsPreview = reviewOpen && Boolean(engineState) && !terminalRoute;

  const candidateKinds = currentStage?.candidateEvidenceKinds ?? [];
  const knownEvidenceKinds = engineState?.evidenceKinds ?? [];
  const unknownEvidenceKinds = engineState?.unknownEvidenceKinds ?? [];
  const pendingKinds = candidateKinds.filter((kind) => !knownEvidenceKinds.includes(kind) && !unknownEvidenceKinds.includes(kind));
  const missingKnownKinds = candidateKinds.filter((kind) => !knownEvidenceKinds.includes(kind));
  const unknownCandidateKinds = candidateKinds.filter((kind) => unknownEvidenceKinds.includes(kind));
  const revisitKind = evidenceRevisit && missingKnownKinds.length > 0 ? missingKnownKinds[0] : null;
  const currentStageSavedPhoto = currentStage
    ? [...photos].reverse().find((photo) => photo.stageId === currentStage.id)
    : undefined;
  const savedPhotoKind = currentStageSavedPhoto?.evidenceKind as EvidenceKind | undefined;
  const savedPhotoNextPosition = savedPhotoKind && candidateKinds.includes(savedPhotoKind)
    ? candidateKinds.indexOf(savedPhotoKind) + 2
    : -1;
  const theoryExplanationText = currentStage
    ? currentStage.theory.explanation.replace(/\s*Источники:[\s\S]*$/u, '')
    : '';
  const reviewComposition = engineState ? summarizeRealReviewComposition(engineState, photos) : null;
  const resolvedReviewPricing = reviewHealth.status === 'available'
    ? reviewHealth.pricing ?? resolveModelPricing({}, reviewHealth.model)
    : null;
  const theory = currentStage?.theory;
  const selectedTheoryOptionId = currentStage ? theorySelections[currentStage.id] ?? '' : '';
  const selectedTheoryOption = theory?.options.find((option) => option.id === selectedTheoryOptionId);
  const currentTheoryFeedback = theoryFeedback && currentStage && theoryFeedback.stageId === currentStage.id
    ? theoryFeedback
    : null;
  const theoryIsCorrect = Boolean(
    currentStage
    && selectedTheoryOption
    && currentTheoryFeedback?.correct
    && currentTheoryFeedback.optionId === selectedTheoryOption.id,
  );
  const currentChecklistKind = currentStage?.candidateEvidenceKinds.find((kind) => activeQuest.evidence[kind]?.type === 'checklist');
  const currentChecklistDefinition = currentChecklistKind ? activeQuest.evidence[currentChecklistKind] : undefined;
  const selectedChecklistItems = currentStage ? checklistSelections[currentStage.id] ?? [] : [];
  const allChecklistChecked = Boolean(currentChecklistDefinition?.items?.length)
    && currentChecklistDefinition!.items!.every((item) => selectedChecklistItems.includes(item));

  let stepView: StepView = { kind: 'check', ready: false };
  if (stepResult) {
    stepView = { kind: 'result' };
  } else if (currentStage && engineState) {
    if (!briefAcknowledged) {
      stepView = { kind: 'brief' };
    } else if (engineState.stageStatus === 'observing') {
      stepView = { kind: 'observing' };
    } else if (engineState.stageStatus === 'awaiting_policy') {
      stepView = { kind: 'awaiting_policy' };
    } else if (revisitKind) {
      stepView = {
        kind: 'evidence',
        evidenceKind: revisitKind,
        position: candidateKinds.indexOf(revisitKind) + 1,
        total: candidateKinds.length,
        revisitingUnknown: true,
      };
    } else if (engineState.stageStatus === 'awaiting_evidence') {
      stepView = { kind: 'check', ready: false };
    } else if (engineState.stageStatus === 'ready_to_check') {
      stepView = { kind: 'check', ready: true };
    } else if (
      engineState.stageStatus === 'retry_available'
      && (engineState.completedAttempts[currentStage.id] ?? 0) > 0
      && retryDismissedFor !== currentStage.id
    ) {
      stepView = { kind: 'retry' };
    } else if (!engineState.actionRecorded) {
      stepView = { kind: 'action' };
    } else if (pendingKinds.length > 0) {
      const kind = pendingKinds[0];
      stepView = {
        kind: 'evidence',
        evidenceKind: kind,
        position: candidateKinds.indexOf(kind) + 1,
        total: candidateKinds.length,
        revisitingUnknown: false,
      };
    } else {
      stepView = { kind: 'check', ready: false };
    }
  }

  const stageEvidenceSummary = (() => {
    if (!currentStage || !engineState) return [] as Array<{ kind: EvidenceKind; unknown: boolean; value: string; photo?: StoredPhoto }>;
    const recordedKinds = [...new Set([...knownEvidenceKinds, ...unknownEvidenceKinds])];
    const orderedKinds = [
      ...candidateKinds.filter((kind) => recordedKinds.includes(kind)),
      ...recordedKinds.filter((kind) => !candidateKinds.includes(kind)),
    ];
    return orderedKinds.map((kind) => {
      const isUnknown = unknownEvidenceKinds.includes(kind);
      const record = [...engineState.events].reverse().find((event) => (
        event.type === 'evidence_recorded'
        && event.data.stageId === currentStage.id
        && event.data.kind === kind
        && (isUnknown ? event.data.unknown === true : event.data.unknown !== true)
      ));
      const evidenceId = typeof record?.data.evidenceId === 'string' ? record.data.evidenceId : '';
      const photo = evidenceId ? photos.find((item) => item.id === evidenceId) : undefined;
      const value = typeof record?.data.value === 'string' ? record.data.value : '';
      return { kind, unknown: isUnknown, value, photo };
    });
  })();
  const showCollapsedBrief = Boolean(
    currentStage
    && briefAcknowledged
    && !stepResult
    && stepView.kind !== 'brief'
    && stepView.kind !== 'result'
    && stepView.kind !== 'retry',
  );
  const stepOpen = stepModalOpen && (Boolean(stepResult) || (engineState?.routeStatus === 'active' && Boolean(currentStage)));
  const stepViewKey = stepResult
    ? `result:${stepResult.stageId}`
    : stepView.kind === 'evidence'
      ? `evidence:${currentStage?.id}:${stepView.evidenceKind}:${stepView.revisitingUnknown}`
      : `${stepView.kind}:${currentStage?.id}:${stepView.kind === 'check' && stepView.ready ? 'ready' : ''}`;
  const q0Visible = q0Open && Boolean(engineState) && activeTab === 'home' && !stepOpen && !reviewOpen;
  const storyVisible = storyOpen && Boolean(engineState) && activeTab === 'home' && !stepOpen && !q0Visible && !reviewOpen;
  const stagesVisible = activeTab === 'home' && homeScreen === 'stages' && !storyOpen && !stepOpen && !q0Visible && !reviewOpen;
  const storyContinueLabel = hasQuestStageProgress(engineState) ? 'Продолжить путь' : 'Начать путь';
  const q0Interactive = engineState?.routeStatus === 'not_started';
  const q0ApplicabilityText = engineState?.applicability === 'applicable'
    ? 'Подходит'
    : engineState?.applicability === 'not_applicable'
      ? 'Не подходит'
      : 'Не уточнена';
  const q0SafetyText = engineState?.safety === 'clear'
    ? 'Причины для срочной помощи нет'
    : engineState?.safety === 'risk_reported'
      ? 'Нужна помощь'
      : 'Не уточнена';
  const currentStageNumber = currentStage
    ? stageOrder.indexOf(currentStage.id) + 1
    : stepResult
      ? stageOrder.indexOf(stepResult.stageId) + 1
      : 1;

  const q0State: MapNodeState = engineState?.routeStatus === 'not_started' && engineState.stopReason === null
    ? 'current'
    : engineState?.routeStatus === 'stopped' && stoppedStageId === null
      ? 'stopped'
      : 'passed';

  const stageNodes: MapNode[] = activeQuest.stages.map((stage, index): MapNode => {
    const number = index + 1;
    const passed = passedStageIds.has(stage.id);
    const current = engineState?.routeStatus === 'active' && engineState.currentStageId === stage.id;
    const stopped = stoppedStageId === stage.id;
    const notAchieved = limitStageId === stage.id;

    if (!passed && !current && !stopped && !notAchieved) {
      // Locked stages intentionally carry no title, description, materials or criteria.
      return { id: stage.id, number, state: 'locked', statusLabel: mapStatusLabels.locked };
    }

    const state: MapNodeState = current ? 'current' : stopped ? 'stopped' : notAchieved ? 'not_achieved' : 'passed';
    return {
      id: stage.id,
      number,
      state,
      statusLabel: mapStatusLabels[state],
      title: stage.title,
      ...(current
        ? {
            buttonId: 'stage-open-step',
            ariaLabel: `Открыть задание: ${stage.title}`,
            action: () => openStepModal('stage-open-step'),
          }
        : {}),
    };
  });

  const questNodes: QuestNode[] = [
    {
      id: 'Q0',
      kind: 'q0',
      title: 'Знакомство',
      kicker: 'Старт',
      state: q0State,
      statusLabel: mapStatusLabels[q0State],
      interactive: true,
      breathing: q0State === 'current',
      buttonId: 'map-open-q0',
      ariaLabel: 'Открыть знакомство',
      action: () => openQ0Screen('quests'),
    },
    ...quests.map((item): QuestNode => {
      const stored = appState?.states[item.questId] ?? null;
      const owned = entitlementStatusFor(item.questId) === 'owned';
      const passedStages = stored
        ? new Set(stored.events
          .filter((event) => event.type === 'assessment_recorded' && event.data.result === 'passed')
          .map((event) => event.data.stageId)).size
        : 0;
      const isActive = appState?.activeQuestId === item.questId;
      let state: MapNodeState = 'current';
      let statusLabel = q0State === 'passed' ? 'Закрыто' : 'После знакомства';
      if (stored?.routeStatus === 'completed') {
        state = 'passed';
        statusLabel = 'Пройден';
      } else if (stored?.routeStatus === 'stopped') {
        state = 'stopped';
        statusLabel = 'Остановлен';
      } else if (owned && stored?.routeStatus === 'active') {
        state = 'current';
        statusLabel = 'В работе';
      } else if (owned) {
        statusLabel = 'Куплен';
      }
      const price = priceForQuest(item.questId);
      const lockedAria = !owned && q0State === 'passed' && price !== null
        ? `Купить квест «${item.title}» за ${formatRub(price)}`
        : q0State === 'passed'
          ? `Купить квест «${item.title}»`
          : `Знакомство перед квестом «${item.title}»`;
      return {
        id: item.questId,
        kind: 'quest',
        questId: item.questId,
        theme: item.theme,
        title: item.title,
        tagline: item.tagline,
        kicker: 'Квест',
        state: owned ? state : 'locked',
        statusLabel,
        passedStages,
        totalStages: item.stages.length,
        interactive: true,
        breathing: owned && isActive && stored?.routeStatus === 'active',
        buttonId: item.questId === 'litter-friendship' ? 'map-open-quest' : `map-open-${item.theme}`,
        ariaLabel: owned ? `Открыть квест «${item.title}»` : lockedAria,
        action: q0State !== 'passed'
          ? () => openQ0Screen('quests')
          : owned
            ? () => openQuestFromRoot(item.questId)
            : () => openPurchase(item.questId),
      };
    }),
  ];

  useEffect(() => {
    if (!stepOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (stopConfirmOpenRef.current) {
          setStopConfirmOpen(false);
          window.setTimeout(() => document.querySelector<HTMLElement>('.step-stop-button')?.focus(), 0);
        } else closeStepModal();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    window.setTimeout(() => {
      const scroll = document.querySelector('.step-scroll');
      if (scroll instanceof HTMLElement) scroll.scrollTop = 0;
      stepDialogRef.current?.focus();
    }, 0);
    return () => document.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepOpen, stepViewKey]);

  useEffect(() => {
    if (!educationalReview || reviewPane !== 'home') return;
    const timer = window.setTimeout(() => {
      const report = educationalReportRef.current;
      const scroller = report?.closest('.screen-scroll');
      if (report && scroller instanceof HTMLElement) {
        const reportRect = report.getBoundingClientRect();
        const scrollerRect = scroller.getBoundingClientRect();
        scroller.scrollTop += reportRect.top - scrollerRect.top - 12;
        report.focus({ preventScroll: true });
      }
    }, 40);
    return () => window.clearTimeout(timer);
  }, [educationalReview, reviewPane]);

  useEffect(() => {
    if (!stopConfirmOpen) return;
    const dialog = stopConfirmDialogRef.current;
    const inertTargets = [
      document.querySelector<HTMLElement>('.step-screen > .step-toolbar'),
      document.querySelector<HTMLElement>('.step-screen > .step-body'),
    ].filter((element): element is HTMLElement => element !== null);
    inertTargets.forEach((element) => { element.inert = true; });
    const focusFirst = window.setTimeout(() => dialog?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled)'));
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || active === dialog || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusFirst);
      document.removeEventListener('keydown', onKeyDown);
      inertTargets.forEach((element) => { element.inert = false; });
    };
  }, [stopConfirmOpen]);

  useEffect(() => {
    setBriefAcknowledged(false);
    setTheoryFeedback(null);
    setTheorySelections({});
    setChecklistSelections({});
    setConfirmChoices({});
  }, [currentStage?.id]);

  useEffect(() => {
    if (!stepOpen || stepView.kind !== 'brief') {
      setBriefReady(false);
      return;
    }
    setBriefReady(false);
    const timer = window.setTimeout(() => setBriefReady(true), 1500);
    return () => window.clearTimeout(timer);
  }, [stepOpen, stepView.kind, currentStage?.id, briefAcknowledged]);

  useEffect(() => {
    if (!q0Visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeQ0Screen();
    };
    document.addEventListener('keydown', onKeyDown);
    window.setTimeout(() => {
      const scroll = document.querySelector('.q0-screen .step-scroll');
      if (scroll instanceof HTMLElement) scroll.scrollTop = 0;
      q0DialogRef.current?.focus();
    }, 0);
    return () => document.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q0Visible, q0Step, engineState?.q0Status, engineState?.routeStatus]);

  useEffect(() => {
    if (!reviewOpen || activeTab !== 'review') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeReview();
    };
    document.addEventListener('keydown', onKeyDown);
    window.setTimeout(() => {
      const scroll = document.querySelector('.review-screen')?.closest('.screen-scroll');
      if (scroll instanceof HTMLElement) scroll.scrollTop = 0;
      const heading = document.getElementById('review-title');
      heading?.focus({ preventScroll: true });
    }, 0);
    return () => document.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewOpen, activeTab]);

  useEffect(() => {
    if (!reviewOpen || activeTab !== 'review') return;
    const scroll = document.querySelector('.review-screen')?.closest('.screen-scroll');
    if (scroll instanceof HTMLElement) scroll.scrollTop = 0;
  }, [reviewPane, reviewOpen, activeTab]);

  useEffect(() => {
    if (!stagesVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeStagesScreen();
    };
    document.addEventListener('keydown', onKeyDown);
    if (focusStagesOnOpenRef.current) {
      focusStagesOnOpenRef.current = false;
      window.setTimeout(() => {
        const scroll = document.querySelector('.stages-screen .step-scroll');
        if (scroll instanceof HTMLElement) scroll.scrollTop = 0;
        stagesDialogRef.current?.focus();
      }, 0);
    }
    return () => document.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stagesVisible]);

  useEffect(() => {
    if (!storyVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeStory();
    };
    document.addEventListener('keydown', onKeyDown);
    window.setTimeout(() => {
      const scroll = document.querySelector('.story-screen .step-scroll');
      if (scroll instanceof HTMLElement) scroll.scrollTop = 0;
      storyDialogRef.current?.focus();
    }, 0);
    return () => document.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyVisible]);

  useEffect(() => {
    if (!purchaseQuestId) return;
    window.setTimeout(() => {
      const scroll = document.querySelector('.purchase-screen .step-scroll');
      if (scroll instanceof HTMLElement) scroll.scrollTop = 0;
      purchaseDialogRef.current?.focus();
    }, 0);
  }, [purchaseQuestId]);

  useEffect(() => {
    if (!purchaseQuestId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && purchaseStatus !== 'processing') closePurchase();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purchaseQuestId, purchaseStatus]);

  useEffect(() => {
    if (!reviewOpen || !terminalRoute || !isQuestOwned(activeQuest.questId)) return;
    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 6000);
    setReviewHealth({ status: 'checking' });
    void fetchReviewHealth(controller.signal)
      .then((health) => {
        if (!cancelled) setReviewHealth(health);
      })
      .catch(() => {
        if (!cancelled) setReviewHealth({ status: 'unreachable' });
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [reviewOpen, terminalRoute, healthCheckNonce, activeQuest.questId, entitlements]);

  useEffect(() => {
    if (!engineState) return;
    if (
      engineState.reviewStatus === 'pending'
      && engineState === stateRef.current
      && reviewIsPending(activeQuest.questId)
      && !reviewInFlightRef.current
    ) {
      dispatch({ type: 'REVIEW_FAILED' });
      if (reviewOpen) setReviewPane((pane) => (pane === 'pending' ? 'home' : pane));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineState, reviewPane, reviewOpen]);

  if (storageStatus === 'incompatible') {
    return (
      <div className="device-stage">
        <IllustrationSprite />
        <main className="phone-frame app-shell" id="top">
          <header className="top">
            <a className="brand" href="#top"><span className="seal" aria-hidden="true"><Icon name="paw" /></span><span>спаси друга</span></a>
            <span className="btn profile-chip">{storageStatusText[storageStatus]}</span>
          </header>
          <div className="screen-scroll">
            <section className="panel stack storage-block" role="alert">
              <p className="kicker">Локальные данные</p>
              <h1 className="compact-title">Версия сохранения изменилась</h1>
              <p>{storageMessage}</p>
              <p>Чтобы продолжить, удалите старое локальное сохранение. Вместе с ним удалятся фотографии и покупки на этом устройстве.</p>
              <button className="btn help" type="button" onClick={resetLocalData}>Удалить старое сохранение</button>
            </section>
          </div>
        </main>
      </div>
    );
  }

  if (!appState) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="device-stage">
          <IllustrationSprite />
          <main className="phone-frame app-shell" id="top">
            <header className="top">
              <a className="brand" href="#top" aria-label="Спаси друга — на главную">
                <span className="seal" aria-hidden="true"><Icon name="paw" /></span><span>спаси друга</span>
              </a>
            </header>
            <div className="screen-scroll" id="screen-scroll">
              <section className="panel stack storage-block" role="status">
                <p className="kicker">Локальные данные</p>
                <h1 className="compact-title">{storageStatus === 'error' ? 'Не удалось открыть сохранение' : 'Загружаем…'}</h1>
                {storageStatus === 'error' && <p>{storageMessage}</p>}
                {loadBlocked && (
                  <button className="btn primary" type="button" onClick={() => window.location.reload()}>Попробовать снова</button>
                )}
              </section>
            </div>
          </main>
        </div>
      </MotionConfig>
    );
  }

  const errorNotice = storageStatus === 'error' ? (
    <div className="notice notice-error" role="alert">
      <strong>{storageMessage || 'Изменения не сохранены.'}</strong>
      {loadBlocked && <button className="btn text-link" type="button" onClick={() => window.location.reload()}>Повторить чтение</button>}
    </div>
  ) : null;
  const actionNotice = actionMessage ? <div className="notice" role="status">{actionMessage}</div> : null;

  let evidenceContent: ReactNode = null;
  let evidenceFooter: ReactNode = null;
  if (stepView.kind === 'evidence' && currentStage) {
    const kind = stepView.evidenceKind;
    const definition = activeQuest.evidence[kind];
    const isRevisit = stepView.revisitingUnknown;
    evidenceContent = (
      <>
        {!isRevisit && <p className="kicker">Запись {stepView.position} из {stepView.total}</p>}
        {isRevisit && <p className="kicker">Уточнение</p>}
        <h1 id="active-task-title">{evidenceLabel(activeQuest, kind)}</h1>
        {kind !== 'knowledge_check' && (
          <div className="display-stamp">
            <Art name={activeQuest.evidence[kind]?.type === 'photo' ? 'camera' : themeArt(activeQuest.theme)} />
          </div>
        )}
        {isRevisit
          ? <StepNoteCard evidenceKind={kind} revisitingUnknown />
          : <p className="lead">{evidenceHint(activeQuest, kind)}</p>}
        {currentStageSavedPhoto && stepView.position === savedPhotoNextPosition && !isRevisit && (
          <div className="photo-saved-card" role="status" data-testid="photo-saved-card">
            {photoUrls[currentStageSavedPhoto.id] && (
              <img
                className="photo-saved-thumb"
                src={photoUrls[currentStageSavedPhoto.id]}
                alt={`Сохранённое фото: ${currentStageSavedPhoto.fileName}`}
              />
            )}
            <div className="photo-saved-info">
              <p className="photo-saved-title">
                {definition?.type === 'checklist' ? 'Фото сохранено — отметьте условия' : 'Фото сохранено'}
              </p>
              <p className="photo-saved-file">
                {currentStageSavedPhoto.fileName} · {formatPhotoSize(currentStageSavedPhoto.blob.size)}
              </p>
              <p className="photo-saved-detail">Фото хранится на устройстве. Отправить его на разбор можно после завершения квеста и отдельного согласия.</p>
            </div>
          </div>
        )}
        {kind === 'knowledge_check' ? (
          <>
            <fieldset className="choices theory-options" data-testid="theory-options">
              <legend>{currentStage.theory.question}</legend>
              {currentStage.theory.options.map((option) => (
                <label className="choice" key={option.id}>
                  <input
                    type="radio"
                    name={`theory-${currentStage.id}`}
                    value={option.id}
                    checked={selectedTheoryOptionId === option.id}
                    disabled={!canInteract}
                    onChange={() => {
                      setTheorySelections((previous) => ({ ...previous, [currentStage.id]: option.id }));
                      setTheoryFeedback(null);
                    }}
                  />
                  <span><strong>{option.text}</strong></span>
                </label>
              ))}
            </fieldset>
            {currentTheoryFeedback && (
              <div
                className={`theory-feedback ${currentTheoryFeedback.correct ? 'theory-feedback-correct' : 'theory-feedback-wrong'}`}
                role={currentTheoryFeedback.correct ? 'status' : 'alert'}
                data-testid="theory-feedback"
              >
                <strong>{currentTheoryFeedback.correct ? 'Отлично! Верно.' : 'Не совсем — попробуйте ещё.'}</strong>
                <p>{theoryExplanationText}</p>
                <StageSources sourceIds={currentStage.sources} />
                <SourcesNote />
              </div>
            )}
          </>
        ) : definition?.type === 'checklist' ? (
          <>
            <fieldset className="evidence-checklist-fieldset">
              <legend className="visually-hidden">{definition.label}</legend>
              <ul className="evidence-checklist" aria-label="Что проверить">
                {(definition.items ?? []).map((item) => {
                  const checked = selectedChecklistItems.includes(item);
                  return (
                    <li key={item}>
                      <label className="evidence-checklist-item">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canInteract}
                          onChange={() => {
                            setChecklistSelections((previous) => {
                              const currentItems = previous[currentStage.id] ?? [];
                              const nextItems = checked
                                ? currentItems.filter((value) => value !== item)
                                : [...currentItems, item];
                              return { ...previous, [currentStage.id]: nextItems };
                            });
                          }}
                        />
                        <span>{item}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            <p className="evidence-checklist-caption">
              Отмечено {selectedChecklistItems.length} из {(definition.items ?? []).length}. Отметьте все выполненные условия, затем нажмите «{definition.confirmLabel ?? 'Отметить'}».
            </p>
          </>
        ) : definition?.type === 'photo' ? (
          <p className="quiet small">JPG, PNG или WebP · до 10 МБ · большие фото уменьшим до 768 px по длинной стороне и сожмём для разбора.</p>
        ) : definition?.type === 'text' || definition?.type === 'measurements' ? (
          <div className="evidence-input-group">
            <label className="visually-hidden" htmlFor={`evidence-${kind}`}>
              {definition.label}
            </label>
            <textarea
              id={`evidence-${kind}`}
              rows={4}
              maxLength={500}
              value={evidenceDrafts[`${currentStage.id}:${kind}`] ?? ''}
              disabled={!canInteract}
              placeholder={definition.placeholder ?? 'Короткая запись'}
              onChange={(event) => setEvidenceDrafts({
                ...evidenceDrafts,
                [`${currentStage.id}:${kind}`]: event.target.value,
              })}
            />
          </div>
        ) : definition?.type === 'confirm' ? (
          definition.declineLabel ? (
            <fieldset className="choices confirm-choices">
              <legend className="visually-hidden">{definition.label}</legend>
              <label className="choice">
                <input
                  type="radio"
                  name={`confirm-${currentStage.id}-${kind}`}
                  checked={confirmChoices[`${currentStage.id}:${kind}`] === 'confirm'}
                  disabled={!canInteract}
                  onChange={() => setConfirmChoices((previous) => ({ ...previous, [`${currentStage.id}:${kind}`]: 'confirm' }))}
                />
                <span><strong>{definition.confirmLabel ?? 'Да'}</strong></span>
              </label>
              <label className="choice">
                <input
                  type="radio"
                  name={`confirm-${currentStage.id}-${kind}`}
                  checked={confirmChoices[`${currentStage.id}:${kind}`] === 'decline'}
                  disabled={!canInteract}
                  onChange={() => setConfirmChoices((previous) => ({ ...previous, [`${currentStage.id}:${kind}`]: 'decline' }))}
                />
                <span><strong>{definition.declineLabel}</strong></span>
              </label>
            </fieldset>
          ) : (
            <div className="evidence-confirm-card">
              <span className="evidence-confirm-icon" aria-hidden="true"><CheckIcon /></span>
              <p>{definition.confirmLabel ?? 'Отметить'}</p>
              <span className="quiet small">Если это ещё не сделано, выберите «Пока неизвестно».</span>
            </div>
          )
        ) : null}
        {kind !== 'knowledge_check' && !unknownEvidenceKinds.includes(kind) && (
          <button
            className="btn text-link unknown-button"
            type="button"
            disabled={!canInteract}
            onClick={() => recordEvidence(currentStage.id, kind, 'Пока неизвестно', true)}
          >Пока неизвестно</button>
        )}
      </>
    );

    if (kind === 'knowledge_check') {
      evidenceFooter = theoryIsCorrect && selectedTheoryOption ? (
        <button
          className="btn primary"
          type="button"
          disabled={!canInteract}
          onClick={() => recordEvidence(
            currentStage.id,
            'knowledge_check',
            `Ответ: «${selectedTheoryOption.text}» — верно. ${currentStage.theory.explanation}`,
          )}
        >Продолжить</button>
      ) : (
        <button
          className="btn primary"
          type="button"
          disabled={!canInteract || !selectedTheoryOption}
          onClick={() => {
            if (!selectedTheoryOption) return;
            setTheoryFeedback({
              stageId: currentStage.id,
              optionId: selectedTheoryOption.id,
              correct: selectedTheoryOption.id === currentStage.theory.correctOptionId,
            });
          }}
        >Ответить</button>
      );
    } else if (definition?.type === 'checklist') {
      evidenceFooter = (
        <button
          className="btn primary"
          type="button"
          disabled={!canInteract || !allChecklistChecked}
          onClick={() => {
            const orderedItems = (definition.items ?? []).filter((item) => selectedChecklistItems.includes(item));
            recordEvidence(currentStage.id, kind, `Проверено: ${orderedItems.join('; ')}`);
          }}
        >{definition.confirmLabel ?? 'Отметить'}</button>
      );
    } else if (definition?.type === 'photo') {
      evidenceFooter = (
        <label className="btn primary file-primary-button">
          Добавить фото
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={`Добавить: ${evidenceLabel(activeQuest, kind)}`}
            disabled={!canInteract}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              void uploadPhoto(currentStage.id, kind, file);
            }}
          />
        </label>
      );
    } else if (definition?.type === 'text' || definition?.type === 'measurements') {
      evidenceFooter = (
        <button
          className="btn primary"
          type="button"
          disabled={!canInteract || !evidenceDrafts[`${currentStage.id}:${kind}`]?.trim()}
          onClick={() => recordEvidence(currentStage.id, kind, evidenceDrafts[`${currentStage.id}:${kind}`])}
        >Сохранить и далее</button>
      );
    } else if (definition?.type === 'confirm' && definition.declineLabel) {
      const choiceKey = `${currentStage.id}:${kind}`;
      const choice = confirmChoices[choiceKey];
      evidenceFooter = (
        <button
          className="btn primary"
          type="button"
          disabled={!canInteract || !choice}
          onClick={() => recordEvidence(
            currentStage.id,
            kind,
            choice === 'decline' ? definition.declineLabel! : (definition.confirmLabel ?? 'Отмечено'),
          )}
        >Сохранить</button>
      );
    } else {
      evidenceFooter = (
        <button
          className="btn primary"
          type="button"
          disabled={!canInteract}
          onClick={() => recordEvidence(currentStage.id, kind, definition?.confirmLabel ?? 'Отмечено')}
        >{definition?.confirmLabel ?? 'Отметить'}</button>
      );
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="device-stage">
        <IllustrationSprite />
        <main className="phone-frame app-shell" id="top" data-reduced-motion={reducedMotion ? 'true' : 'false'} data-theme={activeQuest.theme}>
          {purchaseQuest ? (
            <motion.section
              key="purchase-screen"
              className="step-screen screen-shell purchase-screen"
              data-theme={purchaseQuest.theme}
              aria-labelledby="purchase-title"
              tabIndex={-1}
              ref={purchaseDialogRef}
              data-testid="purchase-sheet"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <header className="top step-toolbar">
                <button
                  className="btn back-button"
                  type="button"
                  onClick={closePurchase}
                  disabled={purchaseStatus === 'processing'}
                  aria-label="Назад"
                >
                  <Icon name="back" />
                  <span>Назад</span>
                </button>
                <span className="top-label step-meta">
                  {purchaseStatus === 'success' ? 'Покупка' : `Квест за ${formatRub(purchasePrice ?? 0)}`}
                </span>
                <span className="top-spacer" aria-hidden="true" />
              </header>
              <div className="step-body screen-body">
                <div className="step-scroll screen-scroll">
                  <motion.div
                    key={purchaseStatus}
                    className="step-view-transition screen-pad"
                    initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    <div className="step-content stack">
                      {purchaseStatus === 'success' ? (
                        <>
                          <div className="display-stamp"><Icon name="check" className="stamp-icon" /></div>
                          <p className="kicker">Покупка</p>
                          <h1 id="purchase-title">Квест открыт</h1>
                          <p className="lead">«{purchaseQuest.title}» сохранён в профиле. Можно начинать.</p>
                          <p className="panel quiet">
                            Оплачено: {formatRub(purchaseQuestId ? (appState?.account.purchases[purchaseQuestId]?.amountRub ?? priceForQuest(purchaseQuestId) ?? 0) : 0)} (демо-платёж, деньги не списывались).
                          </p>
                          <p className="panel quiet">
                            Покупка привязана к профилю{profileName !== 'Профиль' ? ` «${profileName}»` : ''} на этом устройстве.
                            Если удалить данные на устройстве, покупка тоже удалится.
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="kicker">Квест за {formatRub(purchasePrice ?? 0)}</p>
                          <h1 id="purchase-title">Купить «{purchaseQuest.title}»</h1>
                          {purchaseStatus === 'error' && (
                            <p className="notice" role="alert" data-testid="purchase-error">{purchaseError}</p>
                          )}
                          <div className="display-stamp"><Art name={themeArt(purchaseQuest.theme)} /></div>
                          <p className="lead">{purchaseQuest.tagline}. Четыре этапа, свидетельства, источники и разбор после завершения.</p>
                          <dl className="panel flush purchase-facts">
                            <div><dt>Что внутри</dt><dd>4 этапа · фото, чек-листы и мини-вопросы · источники · разбор</dd></div>
                            <div><dt>Оплата</dt><dd>{formatRub(purchasePrice ?? 0)} один раз, без подписки</dd></div>
                            <div><dt>Профиль</dt><dd>Покупка привязана к профилю{profileName !== 'Профиль' ? ` «${profileName}»` : ''} на этом устройстве</dd></div>
                          </dl>
                          <div className="panel stack purchase-price-panel">
                            <strong className="purchase-price" data-testid="purchase-price">{formatRub(purchasePrice ?? 0)}</strong>
                            <span className="quiet">Один платёж. Квест остаётся в профиле.</span>
                          </div>
                          <p className="notice notice-soft">Демо-оплата: реальные деньги не списываются, данные карты не запрашиваются.</p>
                          {purchaseStatus === 'checking' && <p className="panel quiet" role="status">Проверяем покупку…</p>}
                          {purchaseStatus === 'processing' && <p className="panel quiet" role="status">Оформляем покупку…</p>}
                        </>
                      )}
                    </div>
                  </motion.div>
                </div>
                <footer className="footer step-footer">
                  {purchaseStatus === 'success' ? (
                    <>
                      <button className="btn primary" type="button" data-testid="purchase-start" onClick={startPurchasedQuest}>Начать квест <Icon name="arrow" /></button>
                      <button className="btn" type="button" onClick={closePurchase}>К карте</button>
                    </>
                  ) : purchaseStatus === 'processing' ? (
                    <button className="btn primary" type="button" disabled>Оформляем покупку…</button>
                  ) : purchaseStatus === 'checking' ? (
                    <button className="btn primary" type="button" disabled>Проверяем покупку…</button>
                  ) : purchaseStatus === 'error' ? (
                    <>
                      <button
                        className="btn primary"
                        type="button"
                        data-testid="purchase-confirm"
                        onClick={purchaseExists ? retryPurchaseVerification : () => { void confirmPurchase(); }}
                      >{purchaseExists ? 'Проверить снова' : 'Повторить'}</button>
                      {purchaseExists && (
                        <button className="btn" type="button" onClick={() => { void confirmPurchase(); }}>Купить заново</button>
                      )}
                      <button className="btn text-link" type="button" onClick={closePurchase}>Не сейчас</button>
                    </>
                  ) : (
                    <>
                      <button className="btn primary" type="button" data-testid="purchase-confirm" onClick={() => { void confirmPurchase(); }}>
                        Купить за {formatRub(purchasePrice ?? 0)}
                      </button>
                      <button className="btn text-link" type="button" onClick={closePurchase}>Не сейчас</button>
                    </>
                  )}
                </footer>
              </div>
            </motion.section>
          ) : stepOpen ? (
            <motion.section
              key="step-screen"
              className="step-screen screen-shell"
              data-theme={activeQuest.theme}
              aria-labelledby="active-task-title"
              tabIndex={-1}
              ref={stepDialogRef}
              data-testid="step-modal"
              data-step-view={stepView.kind}
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <header className="top step-toolbar">
                <button className="btn back-button" type="button" aria-label="Назад" onClick={closeStepModal}>
                  <Icon name="back" />
                  <span>Назад</span>
                </button>
                <span className="top-label step-meta">Этап {currentStageNumber} из 4</span>
                {stopConfirmOpen ? (
                  <span className="top-spacer" aria-hidden="true" />
                ) : (
                  <button
                    className="btn stop step-stop-button"
                    type="button"
                    aria-label="Остановить маршрут"
                    disabled={!canInteract || engineState?.routeStatus !== 'active'}
                    onClick={() => setStopConfirmOpen(true)}
                  >Стоп</button>
                )}
              </header>

              <div
                className="step-body screen-body"
                {...(stepView.kind === 'evidence' ? { 'data-testid': `evidence-${stepView.evidenceKind}` } : {})}
              >
                <div className="step-scroll screen-scroll">
                  {showCollapsedBrief && currentStage && (
                    <StageBriefCollapsed
                      key={`brief-collapsed:${currentStage.id}`}
                      stage={currentStage}
                      stageNumber={currentStageNumber}
                    />
                  )}
                  <motion.div
                    key={stepViewKey}
                    className="step-view-transition screen-pad"
                    initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    {stepView.kind === 'result' && stepResult ? (
                      <div className="step-content stack step-center">
                        {errorNotice}
                        {actionNotice}
                        <div className="display-stamp"><Icon name="check" className="stamp-icon" /></div>
                        <h1 id="active-task-title">Этап пройден</h1>
                        <p className="lead">{stepResult.stageTitle}</p>
                        <p className="quiet">Запись добавлена в дневник.</p>
                        <button className="btn text-link result-diary-link" type="button" onClick={openJournalFromResult}>Открыть дневник</button>
                      </div>
                    ) : stepView.kind === 'brief' && currentStage ? (
                      <StageBriefFull stage={currentStage} stageNumber={currentStageNumber} />
                    ) : stepView.kind === 'retry' ? (
                      <div className="step-content stack step-center">
                        {errorNotice}
                        {actionNotice}
                        <div className="display-stamp"><Icon name="alert" className="stamp-icon" /></div>
                        <p className="kicker">Этап {currentStageNumber} из 4</p>
                        <h1 id="active-task-title">Попробуйте ещё раз</h1>
                        <p className="lead">Нужно уточнить записи на этом этапе.</p>
                      </div>
                    ) : stepView.kind === 'action' && currentStage ? (
                      <div className="step-content stack">
                        {errorNotice}
                        {actionNotice}
                        <h1 id="active-task-title">{currentStage.title}</h1>
                        <div className="display-stamp"><Art name={themeArt(activeQuest.theme)} /></div>
                        <p className="lead">{currentStage.draftContent.instruction}</p>
                        <StepNoteCard key={`${currentStage.id}:action`} text={currentStage.hint} label="Подсказка" />
                      </div>
                    ) : stepView.kind === 'evidence' && currentStage ? (
                      <div className="step-content stack">
                        {errorNotice}
                        {actionNotice}
                        {evidenceContent}
                      </div>
                    ) : stepView.kind === 'observing' && engineState && engineState.waitUntil !== null ? (
                      <div className="step-content stack step-center">
                        {errorNotice}
                        {actionNotice}
                        <div className="display-stamp"><Icon name="clock" className="stamp-icon" /></div>
                        <p className="kicker">Этап {currentStageNumber} из 4</p>
                        <h1 id="active-task-title">Ожидание</h1>
                        <p className="lead">Проверьте в {friendlyTime(engineState.waitUntil)}</p>
                      </div>
                    ) : stepView.kind === 'awaiting_policy' ? (
                      <div className="step-content stack step-center">
                        {errorNotice}
                        {actionNotice}
                        <p className="kicker">Этап {currentStageNumber} из 4</p>
                        <h1 id="active-task-title">Этап пока недоступен</h1>
                        <p className="lead">Попробуйте вернуться к карте и открыть этап ещё раз.</p>
                      </div>
                    ) : (
                      <div className="step-content stack">
                        {errorNotice}
                        {actionNotice}
                        <p className="kicker">Этап {currentStageNumber} из 4 · проверка</p>
                        <h1 id="active-task-title">Проверка этапа</h1>
                        {stepView.kind === 'check' && missingKnownKinds.length > 0 ? (
                          <div className="panel stack">
                            <p className="lead">
                              {unknownCandidateKinds.length > 0 ? 'Некоторые записи ещё нужно уточнить.' : 'Пока не хватает записей.'}
                            </p>
                            <p className="quiet">
                              Не хватает: {missingKnownKinds.map((kind) => evidenceLabel(activeQuest, kind)).join(', ')}.{' '}
                              {unknownCandidateKinds.length > 0 ? 'Уточните их' : 'Добавьте данные'} или остановите маршрут.
                            </p>
                          </div>
                        ) : (
                          <div className="panel stack">
                            <p className="lead">Всё заполнено. Проверьте записи и завершите этап.</p>
                          </div>
                        )}
                        {stepView.kind === 'check' && stageEvidenceSummary.length > 0 && (
                          <ul className="step-summary-list" data-testid="step-evidence-summary" aria-label="Ваши записи по этапу">
                            {stageEvidenceSummary.map((item) => {
                              const imageUrl = item.photo ? photoUrls[item.photo.id] : undefined;
                              return (
                                <li key={item.kind}>
                                  {imageUrl && item.photo && (
                                    <img
                                      className="step-summary-thumb"
                                      src={imageUrl}
                                      alt={`Сохранённое фото: ${item.photo.fileName}`}
                                    />
                                  )}
                                  <span className="step-summary-body">
                                    <strong>{evidenceLabel(activeQuest, item.kind)}</strong>
                                    <span className="quiet">
                                      {item.unknown
                                        ? 'Пока неизвестно'
                                        : item.photo
                                          ? `${item.photo.fileName} · ${formatPhotoSize(item.photo.blob.size)}`
                                          : item.value || 'Отмечено'}
                                    </span>
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    )}
                  </motion.div>
                </div>

                <footer className="footer step-footer">
                  {stepView.kind === 'result' && stepResult ? (
                    stepResult.nextStageId ? (
                      <button
                        className="btn primary"
                        type="button"
                        onClick={() => { setStepResult(null); setEvidenceRevisit(false); resetStageLocalUi(); }}
                      >Следующий этап <Icon name="arrow" /></button>
                    ) : (
                      <button
                        className="btn primary"
                        type="button"
                        onClick={() => { returnFocusIdRef.current = 'open-review-button'; closeStepModal(); }}
                      >К итогу <Icon name="arrow" /></button>
                    )
                  ) : stepView.kind === 'brief' && currentStage ? (
                    briefReady ? (
                      <button
                        className="btn primary"
                        type="button"
                        data-testid="begin-stage-button"
                        onClick={() => setBriefAcknowledged(true)}
                      >Приступить</button>
                    ) : <span className="cta-placeholder" role="status">Спокойно прочитайте справку — кнопка появится через пару секунд.</span>
                  ) : stepView.kind === 'retry' && currentStage ? (
                    <button
                      className="btn primary"
                      type="button"
                      onClick={() => {
                        setRetryDismissedFor(currentStage.id);
                        setTheoryFeedback(null);
                        setTheorySelections({});
                        setChecklistSelections({});
                      }}
                    >Попробовать снова</button>
                  ) : stepView.kind === 'action' && currentStage ? (
                    <button
                      className="btn primary"
                      type="button"
                      disabled={!canInteract}
                      onClick={() => dispatch({ type: 'ACTION_RECORDED', stageId: currentStage.id })}
                    >Отметить действие</button>
                  ) : stepView.kind === 'evidence' && currentStage ? (
                    evidenceFooter
                  ) : stepView.kind === 'observing' && currentStage ? (
                    <button
                      className="btn primary"
                      type="button"
                      disabled={!canInteract}
                      onClick={() => dispatch({ type: 'WAIT_TICKED', stageId: currentStage.id })}
                    >Проверить, прошло ли время</button>
                  ) : stepView.kind === 'awaiting_policy' ? (
                    <button className="btn primary" type="button" onClick={closeStepModal}>К карте</button>
                  ) : stepView.kind === 'check' && !stepView.ready && missingKnownKinds.length > 0 && currentStage ? (
                    <button
                      className="btn primary"
                      type="button"
                      disabled={!canInteract}
                      onClick={() => setEvidenceRevisit(true)}
                    >{unknownCandidateKinds.length > 0 ? 'Уточнить: ' : 'Добавить: '}{evidenceLabel(activeQuest, missingKnownKinds[0])}</button>
                  ) : currentStage ? (
                    <button
                      className="btn primary"
                      type="button"
                      disabled={!canInteract}
                      onClick={() => (
                        stepView.kind === 'check' && stepView.ready
                          ? finishStageAssessment(currentStage.id)
                          : checkStage(currentStage.id)
                      )}
                    >{stepView.kind === 'check' && stepView.ready ? 'Продолжить' : 'Проверить этап'}</button>
                  ) : null}
                  <button
                    className="btn help step-help-button"
                    type="button"
                    disabled={!canInteract}
                    onClick={() => dispatch({ type: 'SAFETY_CHECKED', safety: 'risk_reported' })}
                  >Нужна помощь — остановить маршрут</button>
                </footer>
              </div>
              {stopConfirmOpen && (
                <div className="stop-confirm-backdrop">
                  <div
                    className="stop-confirm-card dialog-card stack"
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby="stop-confirm-title"
                    aria-describedby="stop-confirm-text"
                    tabIndex={-1}
                    ref={stopConfirmDialogRef}
                  >
                    <h2 id="stop-confirm-title">Остановить маршрут?</h2>
                    <p id="stop-confirm-text">Продолжить будет нельзя. Прогресс сохранится в дневнике.</p>
                    <div className="stack stop-confirm-actions">
                      <button
                        className="btn help"
                        type="button"
                        disabled={!canInteract}
                        onClick={confirmStopRoute}
                      >Остановить маршрут</button>
                      <button
                        className="btn"
                        type="button"
                        onClick={() => {
                          setStopConfirmOpen(false);
                          window.setTimeout(() => document.querySelector<HTMLElement>('.step-stop-button')?.focus(), 0);
                        }}
                      >Продолжить этап</button>
                    </div>
                  </div>
                </div>
              )}
            </motion.section>
          ) : q0Visible ? (
            <motion.section
              key="q0-screen"
              className="step-screen screen-shell q0-screen"
              data-theme={activeQuest.theme}
              aria-labelledby="q0-title"
              tabIndex={-1}
              ref={q0DialogRef}
              data-testid="q0-screen"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <header className="top step-toolbar">
                <button
                  className="btn back-button"
                  type="button"
                  aria-label={q0Interactive && q0Step === 'safety' ? 'Назад к вопросу применимости' : 'Назад к карте'}
                  onClick={() => {
                    if (q0Interactive && q0Step === 'safety') {
                      setEditingApplicability(true);
                      setSafetyChoiceAttempted(false);
                    } else closeQ0Screen();
                  }}
                >
                  <Icon name="back" />
                  <span>Назад</span>
                </button>
                <span className="top-label step-meta">
                  {q0Interactive ? (q0Step === 'safety' ? 'Знакомство · 2 из 2' : 'Знакомство · 1 из 2') : 'Знакомство'}
                </span>
                <span className="top-spacer" aria-hidden="true" />
              </header>
              <div className="step-body screen-body">
                <div className="step-scroll screen-scroll">
                  <motion.div
                    key={q0Interactive ? q0Step : 'summary'}
                    className="step-view-transition screen-pad"
                    initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    <div className="step-content stack q0-content">
                      {errorNotice}
                      {actionNotice}
                      {!q0Interactive ? (
                        <>
                          <div className="display-stamp">
                            <Icon name={engineState?.routeStatus === 'stopped' ? 'alert' : 'check'} className="stamp-icon" />
                          </div>
                          <p className="kicker">Знакомство</p>
                          <h1 id="q0-title">
                            {engineState?.routeStatus === 'stopped' ? 'Маршрут остановлен' : 'Знакомство пройдено'}
                          </h1>
                          <p className="lead">
                            {engineState?.routeStatus === 'stopped' ? 'Маршрут остановлен до начала заданий.' : 'Можно переходить к первой главе.'}
                          </p>
                          <dl className="panel flush info-lines">
                            <div><dt>Применимость</dt><dd>{q0ApplicabilityText}</dd></div>
                            <div><dt>Безопасность</dt><dd>{q0SafetyText}</dd></div>
                            {(engineState?.profile.ownerName || engineState?.profile.petName) && (
                              <div>
                                <dt>Профиль</dt>
                                <dd>{[engineState?.profile.ownerName, engineState?.profile.petName].filter(Boolean).join(' · ')}</dd>
                              </div>
                            )}
                            <div>
                              <dt>Покупки</dt>
                              <dd>
                                {purchaseEntries.length === 0
                                  ? 'Пока нет'
                                  : purchaseEntries.map((purchase) => {
                                    const definition = getQuestById(purchase.questId);
                                    const state = entitlementStatusFor(purchase.questId);
                                    const suffix = state === 'owned' ? '' : state === 'checking' ? ' · проверяем' : ' · не подтверждена';
                                    return `${definition?.title ?? purchase.questId} — ${formatRub(purchase.amountRub)}${suffix}`;
                                  }).join('; ')}
                              </dd>
                            </div>
                          </dl>
                          <button className="btn primary" type="button" onClick={closeQ0Screen}>К карте</button>
                        </>
                      ) : q0Step === 'applicability' ? (
                        <>
                          <p className="kicker">Знакомство</p>
                          <h1 id="q0-title">Перед началом</h1>
                          {engineState?.q0Status === 'needs_clarification' && (
                            <p className="notice" role="status">
                              Нужен более определённый ответ, чтобы начать маршрут. Если сомневаетесь, выберите «Есть проблема, которую ещё не оценил ветеринар»: маршрут не запустится, пока проблему не оценит ветеринар.
                            </p>
                          )}
                          <fieldset className="choices">
                            <legend>Подходит ли маршрут вашей ситуации?</legend>
                            <label className="choice">
                              <input type="radio" name="applicability" value="applicable" checked={applicabilityDraft === 'applicable'} onChange={() => setApplicabilityDraft('applicable')} />
                              <span><strong>Профилактическое знакомство или ситуацию уже оценил ветеринар</strong></span>
                            </label>
                            <label className="choice">
                              <input type="radio" name="applicability" value="not_applicable" checked={applicabilityDraft === 'not_applicable'} onChange={() => setApplicabilityDraft('not_applicable')} />
                              <span><strong>Есть проблема, которую ещё не оценил ветеринар</strong></span>
                            </label>
                            <label className="choice">
                              <input type="radio" name="applicability" value="unknown" checked={applicabilityDraft === 'unknown'} onChange={() => setApplicabilityDraft('unknown')} />
                              <span><strong>Не уверен(а)</strong></span>
                            </label>
                          </fieldset>
                          <details className="sources-details optional-profile">
                            <summary>Добавить имя и кличку · необязательно</summary>
                            <div className="stack profile-fields">
                              <label className="field">Ваше имя
                                <input value={profileDraft.ownerName} maxLength={80} onChange={(event) => setProfileDraft({ ...profileDraft, ownerName: event.target.value })} placeholder="Например, Саша" />
                              </label>
                              <label className="field">Кличка питомца
                                <input value={profileDraft.petName} maxLength={80} onChange={(event) => setProfileDraft({ ...profileDraft, petName: event.target.value })} placeholder="Например, Мята" />
                              </label>
                            </div>
                          </details>
                          {editingApplicability && (
                            <button className="btn text-link" type="button" onClick={() => { setEditingApplicability(false); setQ0Open(false); }}>
                              Вернуться к карте
                            </button>
                          )}
                          <p className="quiet small">Учебный прототип. Не ветеринарный протокол.</p>
                        </>
                      ) : (
                        <>
                          <p className="kicker">Знакомство · безопасность</p>
                          <h1 id="q0-title">Перед началом</h1>
                          <StepNoteCard
                            stepId="Q0"
                            note="Если сомневаетесь, выберите «Есть причина или я сомневаюсь» и подтвердите ответ — маршрут остановится, и появится памятка."
                          />
                          <fieldset className="choices">
                            <legend>Нет ли сейчас причины срочно обратиться за помощью?</legend>
                            <label className="choice">
                              <input type="radio" name="safety" value="clear" checked={safetyDraft === 'clear'} onChange={() => { setSafetyDraft('clear'); setSafetyChoiceAttempted(false); }} />
                              <span><strong>Сейчас нет такой причины</strong></span>
                            </label>
                            <label className="choice">
                              <input type="radio" name="safety" value="risk_reported" checked={safetyDraft === 'risk_reported'} onChange={() => { setSafetyDraft('risk_reported'); setSafetyChoiceAttempted(false); }} />
                              <span><strong>Есть причина или я сомневаюсь</strong></span>
                            </label>
                            <label className="choice">
                              <input type="radio" name="safety" value="unknown" checked={safetyDraft === 'unknown'} onChange={() => { setSafetyDraft('unknown'); setSafetyChoiceAttempted(false); }} />
                              <span><strong>Не знаю</strong></span>
                            </label>
                          </fieldset>
                          {(safetyDraft === 'unknown' || (safetyDraft === null && safetyChoiceAttempted)) && (
                            <p className="notice q0-safety-warning" role="status">
                              Нужен более определённый ответ: выберите «Есть причина или я сомневаюсь», чтобы остановиться, или «Сейчас нет такой причины», чтобы продолжить.
                            </p>
                          )}
                          <p className="notice">Если сомневаетесь, остановитесь и свяжитесь с ветеринарной клиникой.</p>
                          <p className="quiet small">Учебный прототип. Не ветеринарный протокол.</p>
                        </>
                      )}
                    </div>
                  </motion.div>
                </div>
                <footer className="footer step-footer">
                  {!q0Interactive ? (
                    <>
                      <button className="btn primary" type="button" onClick={closeQ0Screen}>К карте</button>
                      <button className="btn text-link" type="button" onClick={resetLocalData} disabled={busy || resetting}>Удалить данные с этого устройства</button>
                    </>
                  ) : (
                    <>
                      <button
                        className="btn primary"
                        type="button"
                        disabled={!canInteract}
                        onClick={q0Step === 'applicability' ? submitApplicability : submitSafety}
                      >
                        {q0Step === 'applicability' && applicabilityDraft === 'applicable' ? 'Продолжить' : 'Подтвердить ответ'} <Icon name="arrow" />
                      </button>
                      <button className="btn text-link" type="button" onClick={() => { setEditingApplicability(false); closeQ0Screen(); }}>
                        {editingApplicability ? 'К карте' : 'Позже'}
                      </button>
                    </>
                  )}
                </footer>
              </div>
            </motion.section>
          ) : storyVisible ? (
            <motion.section
              key="story-screen"
              className="step-screen screen-shell story-screen"
              data-theme={activeQuest.theme}
              aria-labelledby="story-title"
              tabIndex={-1}
              ref={storyDialogRef}
              data-testid="quest-story"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <header className="top step-toolbar">
                <button
                  className="btn back-button"
                  type="button"
                  aria-label={storyOrigin === 'root' ? 'Назад к карте' : 'Назад к этапам'}
                  onClick={closeStory}
                >
                  <Icon name="back" />
                  <span>Назад</span>
                </button>
                <span className="top-label step-meta">История</span>
                <span className="top-spacer" aria-hidden="true" />
              </header>
              <div className="step-body screen-body">
                <div className="step-scroll screen-scroll">
                  <motion.div
                    key="story-view"
                    className="step-view-transition screen-pad"
                    initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    <div className="step-content stack story-content">
                      {errorNotice}
                      {actionNotice}
                      <QuestStoryCard questId={activeQuest.questId} />
                    </div>
                  </motion.div>
                </div>
                <footer className="footer step-footer">
                  <button className="btn primary" type="button" onClick={continueQuestStory}>
                    {storyContinueLabel} <Icon name="arrow" />
                  </button>
                </footer>
              </div>
            </motion.section>
          ) : stagesVisible && engineState ? (
            <motion.section
              key="stages-screen"
              className="step-screen screen-shell stages-screen"
              data-theme={activeQuest.theme}
              aria-labelledby="stages-title"
              tabIndex={-1}
              ref={stagesDialogRef}
              data-testid="quest-stages"
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <header className="top step-toolbar">
                <button className="btn back-button" type="button" aria-label="Назад к карте" onClick={() => closeStagesScreen()}>
                  <Icon name="back" />
                  <span>Назад</span>
                </button>
                <span className="top-label step-meta">Тропа</span>
                <button
                  id="stages-history-button"
                  className="btn history-button"
                  type="button"
                  aria-label="Прочитать историю ещё раз"
                  onClick={openStoryFromStages}
                >
                  История
                </button>
              </header>
              <div className="step-body screen-body">
                <div className="step-scroll screen-scroll">
                  <motion.div
                    key={engineState.currentStageId ?? engineState.routeStatus}
                    className="step-view-transition screen-pad"
                    initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    <div className="step-content stack">
                      {errorNotice}
                      <div className="stack">
                        <p className="kicker">Глава {String(quests.findIndex((item) => item.questId === activeQuest.questId) + 1).padStart(2, '0')}</p>
                        <h1 id="stages-title">{activeQuest.title}</h1>
                        <p className="quiet">{activeQuest.tagline}</p>
                      </div>
                      <div className="row between">
                        <span className="pill">{passedStageIds.size} из 4 этапов</span>
                      </div>
                      {engineState.routeStatus === 'not_started' && (
                        <p className="notice" role="status">Сначала пройдите Знакомство.</p>
                      )}
                      <ol className="trail stage-path" aria-label="Этапы квеста">
                        {stageNodes.map((node) => {
                          const locked = node.state === 'locked';
                          if (locked) {
                            return (
                              <li key={node.id} data-locked>
                                <span className="node" aria-hidden="true"><Icon name="lock" /></span>
                                <div className="trail-text">
                                  <h3>Этап {node.number}</h3>
                                  <p className="quiet">Закрыт</p>
                                </div>
                              </li>
                            );
                          }
                          const isCurrent = node.state === 'current';
                          if (isCurrent && node.action) {
                            const waiting = engineState.stageStatus === 'observing';
                            const retry = engineState.stageStatus === 'retry_available';
                            const nowIcon = waiting ? 'clock' : retry ? 'alert' : 'paw';
                            return (
                              <li key={node.id} className="is-current">
                                <motion.span
                                  className="node now"
                                  aria-hidden="true"
                                  animate={!reducedMotion ? { scale: [1, 1.04, 1] } : undefined}
                                  transition={!reducedMotion ? { duration: 3.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
                                >
                                  <Icon name={nowIcon} />
                                </motion.span>
                                <div className="current-card">
                                  <div>
                                    <p className="quiet">
                                      Этап {node.number} · {waiting ? 'Ждём наблюдения' : retry ? 'Нужен повтор' : 'Сейчас'}
                                    </p>
                                    <h3>{node.title}</h3>
                                  </div>
                                  <button
                                    id={node.buttonId}
                                    className="btn primary"
                                    type="button"
                                    aria-label={node.ariaLabel}
                                    onClick={node.action}
                                  >{waiting ? 'К наблюдению' : retry ? 'К этапу' : 'Продолжить'}</button>
                                </div>
                              </li>
                            );
                          }
                          const passed = node.state === 'passed';
                          return (
                            <li key={node.id}>
                              <span className="node" aria-hidden="true">
                                <Icon name={passed ? 'check' : 'alert'} />
                              </span>
                              <div className="trail-text">
                                <h3>{node.title}</h3>
                                <p className="quiet">Этап {node.number} · {passed ? 'пройден' : node.statusLabel.toLowerCase()}</p>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  </motion.div>
                </div>
                {engineState.routeStatus === 'not_started' ? (
                  <footer className="footer step-footer">
                    <button
                      id="stages-q0-button"
                      className="btn primary"
                      type="button"
                      onClick={() => openQ0Screen('stages')}
                    >К знакомству <Icon name="arrow" /></button>
                  </footer>
                ) : terminalRoute ? (
                  <footer className="footer step-footer">
                    <button className="btn primary" type="button" onClick={openOutcomeScreen}>Итог маршрута <Icon name="arrow" /></button>
                  </footer>
                ) : null}
              </div>
            </motion.section>
          ) : (
            <>
              <header className="top">
                <a className="brand" href="#top" aria-label="Спаси друга — на карту" onClick={(event) => { event.preventDefault(); openMapTabFromTabs(); }}>
                  <span className="seal" aria-hidden="true"><Icon name="paw" /></span>
                  <span>спаси друга</span>
                </a>
                <button
                  className="btn profile-chip"
                  type="button"
                  title={profileName}
                  aria-label="Профиль и знакомство"
                  onClick={() => openQ0Screen('quests')}
                >
                  <span className="profile-chip-name">{profileName}</span>
                </button>
              </header>

              <div className="screen-scroll" id="screen-scroll">
                {activeTab === 'home' && errorNotice}
                {activeTab === 'home' && actionNotice && <div className="screen-pad">{actionNotice}</div>}
                {activeTab === 'home' && engineState && terminalRoute && homeScreen === 'outcome' ? (
                  <motion.section
                    className="outcome-screen screen-pad stack"
                    aria-labelledby="outcome-title"
                    initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    <p className="kicker">Итог · {activeQuest.title}</p>
                    <h1 id="outcome-title">{engineState.routeStatus === 'completed' ? 'Маршрут завершён' : 'Маршрут остановлен'}</h1>
                    {engineState.routeStatus === 'stopped' && engineState.stopReason === 'risk_reported' && (
                      <p className="notice safety-copy">Не ждите фото, таймер или разбор. При срочной необходимости обратитесь в ветеринарную клинику.</p>
                    )}
                    {engineState.routeStatus === 'stopped' && engineState.stopReason !== 'risk_reported' && engineState.stopReason !== 'not_applicable' && (
                      <p className="notice safety-copy">Если питомцу плохо — не ждите разбора, обратитесь в ветеринарную клинику.</p>
                    )}
                    <dl className="panel flush outcome-grid">
                      <div><dt>Маршрут</dt><dd>{engineState.routeStatus === 'completed' ? (engineState.stageStatus === 'limit_reached' ? 'Завершён не полностью' : 'Все 4 этапа пройдены') : 'Остановлен'}</dd></div>
                      <div><dt>Навык</dt><dd>{skillStatusText[engineState.skillStatus]}</dd></div>
                    </dl>
                    <p className="quiet">{skillStatusNote[engineState.skillStatus]}</p>
                    {engineState.routeStatus === 'completed' && engineState.stageStatus === 'limit_reached' && (
                      <p className="quiet outcome-note">Попытки на этом этапе закончились. Этап не пройден.</p>
                    )}
                    {stoppedStageId && (
                      <p className="quiet outcome-note">
                        Остановлено на этапе {stageOrder.indexOf(stoppedStageId) + 1} «{activeQuest.stages.find((stage) => stage.id === stoppedStageId)?.title}».
                      </p>
                    )}
                    {engineState.routeStatus === 'stopped' && !stoppedStageId && engineState.stopReason !== 'not_applicable' && (
                      <p className="quiet outcome-note">Маршрут остановлен до начала заданий.</p>
                    )}
                    {engineState.stopReason === 'not_applicable' && (
                      <p className="quiet outcome-note">Этот квест не подходит по вашим ответам — задания не запускались.</p>
                    )}
                    {engineState.stopReason === 'user' && <p className="quiet outcome-note">Маршрут остановлен по вашему выбору.</p>}
                    {engineState.stopReason === 'retry_limit' && <p className="quiet outcome-note">Маршрут остановлен: попытки на этапе закончились.</p>}
                    <div className="stack">
                      {engineState.routeStatus === 'stopped' && engineState.stopReason === 'risk_reported' ? (
                        <>
                          <button
                            id="outcome-map-button"
                            className="btn primary"
                            type="button"
                            onClick={() => setHomeScreen('quests')}
                          >К карте</button>
                          <button
                            id="open-review-button"
                            className="btn"
                            type="button"
                            onClick={openReviewScreen}
                          >Разбор — по желанию</button>
                        </>
                      ) : (
                        <>
                          <button
                            id="open-review-button"
                            className="btn primary"
                            type="button"
                            onClick={openReviewScreen}
                          >Открыть разбор <Icon name="arrow" /></button>
                          <button
                            className="btn"
                            type="button"
                            onClick={() => setHomeScreen('quests')}
                          >К карте</button>
                        </>
                      )}
                    </div>
                    <p className="quiet small">Разбор не меняет прогресс и не заменяет ветеринарную помощь.</p>
                  </motion.section>
                ) : activeTab === 'home' && engineState ? (
                  <motion.section
                    className="quest-map-screen screen-pad stack"
                    aria-labelledby="quest-map-title"
                    data-testid="quest-map"
                    initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    {storageStatus === 'ready' && storageMessage && (
                      <p className="notice" role="status">{storageMessage}</p>
                    )}
                    <section className="cover">
                      <div>
                        <p className="kicker">{greetingName ? 'Карта заботы' : 'Живой альбом'}</p>
                        <h1 id="quest-map-title">{greetingName ? `Привет, ${greetingName}!` : 'Карта заботы'}</h1>
                        <p>{greetingName ? 'Куда сегодня?' : 'Маленькие дела для вашей кошки.'}</p>
                      </div>
                      <Art name="cover" className="cover-art" />
                    </section>
                    {q0State === 'current' && (
                      <div className="q-ribbon">
                        <div>
                          <h2>Знакомство</h2>
                          <p className="quiet">Первый шаг перед заданиями.</p>
                        </div>
                        <button id="map-open-q0" className="btn primary" type="button" onClick={() => openQ0Screen('quests')}>Начать</button>
                      </div>
                    )}
                    <div className="section-title">
                      <h2>Ваши тропы</h2>
                      <p className="quiet">3 главы</p>
                    </div>
                    <ol className="chapters" aria-label="Квесты">
                      {questNodes.filter((node) => node.kind === 'quest').map((node) => {
                        const questId = node.questId ?? '';
                        const index = quests.findIndex((item) => item.questId === questId);
                        const stored = appState?.states[questId];
                        const passed = node.passedStages ?? 0;
                        const isActive = appState?.activeQuestId === questId;
                        const beforeQ0 = q0State !== 'passed';
                        const entStatus = entitlementStatusFor(questId);
                        const owned = entStatus === 'owned';
                        const price = priceForQuest(questId);
                        const serial = String(index + 1).padStart(2, '0');

                        if (!beforeQ0 && !owned) {
                          const unconfirmed = entStatus === 'invalid' || entStatus === 'unavailable';
                          const statusText = entStatus === 'checking'
                            ? 'Проверяем покупку…'
                            : unconfirmed
                              ? 'Покупка не подтверждена'
                              : 'Закрыто';
                          return (
                            <li key={node.id}>
                              <button
                                id={node.buttonId}
                                className={`chapter is-locked swatch-${node.theme ?? 'home'}`}
                                type="button"
                                data-locked="true"
                                aria-label={node.ariaLabel}
                                onClick={node.action}
                              >
                                <span className="chapter-copy">
                                  <span className="row">
                                    <span className="serial" aria-hidden="true">{serial}</span>
                                    <span className="state row"><Icon name={entStatus === 'checking' ? 'clock' : 'lock'} />{statusText}</span>
                                  </span>
                                  <strong className="chapter-title">{node.title}</strong>
                                  <span className="chapter-blur-lines" aria-hidden="true"><span /><span /></span>
                                  <span className="purchase-cta">
                                    <Icon name="lock" />
                                    {unconfirmed ? 'Проверить покупку' : `Купить за ${formatRub(price ?? 0)}`}
                                  </span>
                                </span>
                                <span className="chapter-art-wrap" aria-hidden="true">
                                  <Art name={themeArt(node.theme)} className="chapter-art" />
                                </span>
                              </button>
                            </li>
                          );
                        }

                        let stateLabel = node.statusLabel;
                        let stateIcon: 'lock' | 'arrow' | 'check' | 'alert' = 'arrow';
                        let subtitle = node.tagline ?? '';
                        if (beforeQ0) {
                          stateLabel = q0State === 'stopped' ? 'Знакомство остановлено' : 'После знакомства';
                          stateIcon = q0State === 'stopped' ? 'alert' : 'lock';
                        } else if (node.state === 'passed') {
                          stateLabel = 'Пройден';
                          stateIcon = 'check';
                          subtitle = 'Все 4 этапа · открыть итог и разбор';
                        } else if (node.state === 'stopped') {
                          stateLabel = 'Остановлен';
                          stateIcon = 'alert';
                          subtitle = stored?.stopReason === 'risk_reported'
                            ? 'Сначала позаботьтесь о питомце'
                            : 'Открыть итог и разбор';
                        } else if (stored?.routeStatus === 'active' && hasQuestStageProgress(stored)) {
                          stateLabel = `В пути · ${passed} из 4`;
                          stateIcon = 'arrow';
                          subtitle = passed === 0 ? 'Продолжить первый этап' : `Продолжить с ${passed + 1}-го этапа`;
                        } else {
                          stateLabel = 'Куплен';
                          stateIcon = 'check';
                          subtitle = 'Начать первый этап';
                        }
                        return (
                          <li key={node.id}>
                            <button
                              id={node.buttonId}
                              className={`chapter swatch-${node.theme ?? 'home'}${isActive && stored?.routeStatus === 'active' ? ' is-current' : ''}`}
                              type="button"
                              aria-label={node.ariaLabel}
                              onClick={node.action}
                            >
                              <span className="chapter-copy">
                                <span className="row">
                                  <span className="serial" aria-hidden="true">{serial}</span>
                                  <span className="state row"><Icon name={stateIcon} />{stateLabel}</span>
                                </span>
                                <strong className="chapter-title">{node.title}</strong>
                                <span className="quiet chapter-subtitle">{subtitle}</span>
                              </span>
                              <Art name={themeArt(node.theme)} className="chapter-art" />
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </motion.section>
                ) : null}

                {activeTab === 'review' && reviewOpen && engineState && (
                  <section className="review-screen screen-pad stack" data-testid="final-review">
                    {errorNotice}
                    {actionNotice}
                    {!activeQuestOwned ? (
                      <>
                        <div className="stack">
                          <p className="kicker">{activeQuest.title}</p>
                          <h1 id="review-title" tabIndex={-1}>Разбор</h1>
                          <span className="pill info">Доступен после покупки</span>
                          <p>Купите квест, чтобы открыть критерии разбора, пример отчёта и персональный разбор.</p>
                        </div>
                        <div className="panel stack">
                          <h2>Купить «{activeQuest.title}»</h2>
                          <p className="quiet">Один платёж, без подписки. Квест и разбор останутся в профиле.</p>
                          <button className="btn primary" type="button" onClick={() => openPurchase(activeQuest.questId)}>
                            Купить за {formatRub(priceForQuest(activeQuest.questId) ?? 0)}
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        {questSwitcher}
                        {reviewIsPreview ? (
                      <>
                        <div className="stack">
                          <p className="kicker">{activeQuest.title}</p>
                          <h1 id="review-title" tabIndex={-1}>Разбор</h1>
                          <span className="pill info">Откроется после завершения или остановки</span>
                          <p>Посмотрите, что получилось, что можно улучшить и чего пока не знаем.</p>
                        </div>
                        <details className="sources-details" data-testid="review-criteria">
                          <summary>Что проверяет разбор</summary>
                          <ul className="criteria-list public-criteria">
                            {activeQuest.reviewCriteria.map((criterion) => (
                              <li key={criterion.id}>{criterion.label}</li>
                            ))}
                          </ul>
                        </details>
                        {activeQuest.questId === 'litter-friendship' && <TestPhotoReviewPreview />}
                        <ReviewSources sourceIds={activeQuest.reviewSources} />
                      </>
                    ) : reviewPane === 'home' ? (
                      <>
                        <div className="stack">
                          <p className="kicker">Квест «{activeQuest.title}»</p>
                          <h1 id="review-title" tabIndex={-1}>Разбор маршрута</h1>
                          <p>Посмотрите, что получилось, что можно улучшить и чего пока не знаем.</p>
                        </div>
                        <div className="panel stack" data-testid="real-review-mode">
                          <div className="row between">
                            <h2>Разбор от GigaChat</h2>
                            <span className={`pill status ${reviewHealth.status === 'available' ? 'is-ok' : 'is-warn'}`}>
                              {reviewHealth.status === 'checking'
                                ? 'Проверяем…'
                                : reviewHealth.status === 'available'
                                  ? (realReportReady ? 'Готов' : 'Доступен')
                                  : reviewHealth.status === 'unavailable'
                                    ? 'Недоступен'
                                    : 'Нет связи'}
                            </span>
                          </div>
                          {reviewHealth.status === 'checking' && <p role="status">Проверяем доступность разбора…</p>}
                          {reviewHealth.status === 'available' && (
                            <p className="quiet">
                              {realReportReady
                                ? 'Отчёт по вашему маршруту готов и сохранён на устройстве.'
                                : 'Для разбора можно отправить выбранные фото и записи. Данные уйдут только после вашего согласия.'}
                            </p>
                          )}
                          {reviewHealth.status === 'unavailable' && <p role="status">Разбор от GigaChat сейчас не настроен — можно посмотреть пример отчёта.</p>}
                          {reviewHealth.status === 'unreachable' && <p role="alert">Разбор сейчас недоступен. Попробуйте позже или посмотрите пример.</p>}
                          {(reviewHealth.status === 'unavailable' || reviewHealth.status === 'unreachable') && (
                            <button className="btn text-link" type="button" onClick={() => setHealthCheckNonce((value) => value + 1)}>Проверить снова</button>
                          )}
                          <div className="stack">
                            {realReportReady ? (
                              <>
                                <button className="btn primary" type="button" disabled={!canInteract} onClick={() => setReviewPane('realSuccess')}>Открыть отчёт</button>
                                {reviewHealth.status === 'available' && (
                                  <button className="btn" type="button" disabled={!canInteract} onClick={() => setReviewPane('consent')}>Запросить заново</button>
                                )}
                              </>
                            ) : (
                              <button
                                className="btn primary"
                                type="button"
                                data-testid="start-real-review"
                                disabled={!canInteract || reviewHealth.status !== 'available' || engineState.reviewStatus === 'pending'}
                                onClick={() => setReviewPane('consent')}
                              >Начать разбор</button>
                            )}
                          </div>
                        </div>

                        <div className="panel stack" data-testid="educational-review-mode">
                          <h2>Пример отчёта</h2>
                          <p className="quiet">Пример на тестовых данных. Ваши фото и записи не используются, запрос не отправляется.</p>
                          <button
                            className="btn"
                            type="button"
                            disabled={!canInteract || engineState.reviewStatus === 'pending' || Boolean(educationalReview)}
                            onClick={showEducationalReview}
                          >
                            {educationalReview ? 'Пример открыт' : 'Посмотреть пример'}
                          </button>
                        </div>

                        {engineState.reviewStatus === 'pending' && <p className="notice" role="status">Разбор ждёт результата. Повторный запрос пока недоступен.</p>}
                        {engineState.reviewStatus === 'declined' && <p className="panel" role="status">Ничего не отправлено. Прогресс и дневник сохранены.</p>}
                        {engineState.reviewStatus === 'failed' && !realReviewError && (
                          <p className="notice" role="alert">Разбор не получился. Прогресс маршрута сохранён; можно повторить.</p>
                        )}
                        {engineState.reviewStatus === 'ready' && successfulReview?.data.mode === 'real_ai' && !applicableRealReview && (
                          <p className="notice" role="status">Сохранённый отчёт не найден для текущего состояния. Можно запросить разбор заново.</p>
                        )}

                        {educationalReview && (
                          <>
                            <motion.article
                              ref={educationalReportRef}
                              tabIndex={-1}
                              className="review-report stack"
                              data-testid="educational-review-report"
                              initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
                            >
                              <div className="stack">
                                <p className="kicker">{educationalReview.label}</p>
                                <span className="pill sample">Пример на тестовых данных · без запроса к сервису</span>
                                <h2>Пример разбора · {activeQuest.title}</h2>
                              </div>
                              <p className="panel quiet">{educationalReview.disclaimer}</p>
                              <div className="panel flush review-rows">
                                <section>
                                  <h3>Что получилось</h3>
                                  {educationalReview.strengths.length > 0 ? <ul className="report-list">{educationalReview.strengths.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="quiet">В этом разделе нет замечаний.</p>}
                                </section>
                                <section>
                                  <h3>Что можно улучшить</h3>
                                  {educationalReview.improvements.length > 0 ? <ul className="report-list">{educationalReview.improvements.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="quiet">В этом разделе нет замечаний.</p>}
                                </section>
                                <section>
                                  <h3>Чего пока не знаем</h3>
                                  {educationalReview.unknowns.length > 0 ? <ul className="report-list">{educationalReview.unknowns.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="quiet">В этом разделе нет замечаний.</p>}
                                </section>
                              </div>
                              <ReviewSources sourceIds={activeQuest.reviewSources} />
                            </motion.article>
                            {activeQuest.questId === 'litter-friendship' && <CleaningFrequencyQuiz />}
                          </>
                        )}
                        {!educationalReview && activeQuest.questId === 'litter-friendship' && (
                          <details className="sources-details" data-testid="review-test-photos">
                            <summary>Пример разбора тестовых фото</summary>
                            <div className="details-pad"><TestPhotoReviewPreview /></div>
                          </details>
                        )}
                        {!educationalReview && <ReviewSources sourceIds={activeQuest.reviewSources} />}
                      </>
                    ) : reviewPane === 'consent' ? (
                      <>
                        <div className="stack">
                          <p className="kicker">Разбор от GigaChat</p>
                          <h1 id="review-title" tabIndex={-1}>Перед отправкой</h1>
                          <span className="pill info">GigaChat через Cloud.ru</span>
                        </div>
                        {reviewComposition && (
                          <details className="sources-details" data-testid="consent-summary" open>
                            <summary>
                              Будут отправлены: {reviewComposition.photoNames.length} фото и {pluralize(reviewComposition.evidenceCount, 'запись', 'записи', 'записей')}
                            </summary>
                            <div className="details-pad stack">
                              <p className="quiet">Сервер автоматически берёт до 4 последних подходящих фото и записи этапов. Ниже — точный состав отправки.</p>
                              {reviewComposition.photoNames.length > 0 && (
                                <div>
                                  <p className="section-label">Фото</p>
                                  <ul className="consent-list">
                                    {reviewComposition.photoNames.map((name, index) => (
                                      <li key={`${name}-${index}`}>{name}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {reviewComposition.items.length > 0 && (
                                <div>
                                  <p className="section-label">Записи</p>
                                  <ul className="consent-list">
                                    {reviewComposition.items.map((item, index) => {
                                      const stage = item.stageId
                                        ? activeQuest.stages.find((candidate) => candidate.id === item.stageId)
                                        : undefined;
                                      const kindLabel = activeQuest.evidence[item.kind as EvidenceKind]?.label ?? item.kind;
                                      const text = item.text
                                        ? ` — «${item.text.length > 180 ? `${item.text.slice(0, 180)}…` : item.text}»`
                                        : '';
                                      return (
                                        <li key={`${item.kind}-${index}`}>
                                          {stage ? `${stage.title}: ` : ''}{kindLabel}{item.photoName ? ' — фото' : ''}{text}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                </div>
                              )}
                              <p className="quiet small">Версия сценария, статус маршрута и критерии разбора передаются вместе с этим набором.</p>
                            </div>
                          </details>
                        )}
                        {reviewComposition && reviewComposition.excludedPhotoNames.length > 0 && (
                          <p className="notice" role="status">
                            Не попадут в отправку: {reviewComposition.excludedPhotoNames.join(', ')} — файл больше 2 МБ или формат не JPEG, PNG, WebP.
                          </p>
                        )}
                        <dl className="panel flush consent-details">
                          <div className="consent-block">
                            <dt>Что уйдёт</dt>
                            <dd>
                              <ul className="consent-list">
                                <li>Версия сценария, статус маршрута и критерии разбора.</li>
                                <li>Выбранные записи и до 4 фото без метаданных.</li>
                                <li>Точный список — в блоке «Будут отправлены» выше.</li>
                              </ul>
                            </dd>
                          </div>
                          <div className="consent-block">
                            <dt>Что не уйдёт</dt>
                            <dd>
                              <ul className="consent-list">
                                <li>Имя и кличка, профиль.</li>
                                <li>Полный дневник и история действий.</li>
                                <li>Фото и записи, которых нет в списке отправки.</li>
                              </ul>
                            </dd>
                          </div>
                        </dl>
                        <details className="sources-details">
                          <summary>Как готовим фото</summary>
                          <div className="details-pad quiet small">
                            На устройстве большие фото сжимаются до 768 px по длинной стороне (≈200 КБ), метаданные удаляются.
                            Сервер принимает JPEG, PNG и WebP до 2 МБ.
                          </div>
                        </details>
                        {reviewComposition && (
                          <details className="sources-details">
                            <summary>Оценка стоимости и токены</summary>
                            <div className="details-pad">
                              <ReviewCostNotice
                                photoCount={reviewComposition.photoNames.length}
                                pricing={resolvedReviewPricing}
                                model={reviewHealth.status === 'available' ? reviewHealth.model : null}
                              />
                            </div>
                          </details>
                        )}
                        <p className="quiet">Путь и дневник сохранятся, даже если вы ничего не отправите. Отправка — только после нажатия кнопки.</p>
                        <div className="stack review-actions review-actions-sticky">
                          <button className="btn primary" type="button" disabled={!canInteract} onClick={() => { void startRealReview(); }}>Разрешить отправку и получить разбор</button>
                          <button className="btn" type="button" disabled={!canInteract} onClick={declineExternalReview}>Не отправлять</button>
                        </div>
                      </>
                    ) : reviewPane === 'pending' ? (
                      <>
                        <div className="stack step-center">
                          <div className="display-stamp"><Icon name="clock" className="stamp-icon" /></div>
                          <p className="kicker">Разбор от GigaChat</p>
                          <h1 id="review-title" tabIndex={-1}>Готовим разбор…</h1>
                          <p className="lead">Обычно это занимает до минуты. Можно вернуться к карте — результат сохранится.</p>
                        </div>
                        <div className="stack review-actions">
                          <button className="btn primary" type="button" disabled>GigaChat смотрит материалы…</button>
                        </div>
                      </>
                    ) : reviewPane === 'realError' ? (
                      <>
                        <div className="stack">
                          <p className="kicker">Разбор от GigaChat</p>
                          <h1 id="review-title" tabIndex={-1}>Не удалось получить разбор</h1>
                          <p className="notice" role="alert">{realReviewError?.message ?? humanReviewErrorMessage('internal_error')}</p>
                          <p className="quiet">Это не связано с вашими ответами. Прогресс и дневник сохранены. Пример отчёта не подставляется автоматически.</p>
                        </div>
                        <div className="stack review-actions review-actions-sticky">
                          <button className="btn primary" type="button" disabled={!canInteract} onClick={() => { void startRealReview(); }}>Повторить</button>
                          <button className="btn" type="button" disabled={!canInteract} onClick={openEducationalFromError}>Посмотреть пример</button>
                          <button className="btn text-link" type="button" disabled={!canInteract} onClick={dismissReviewError}>Не повторять</button>
                        </div>
                      </>
                    ) : reviewPane === 'realSuccess' && applicableRealReview ? (
                      <>
                        <div className="stack">
                          <p className="kicker">Разбор от GigaChat</p>
                          <h1 id="review-title" tabIndex={-1}>Разбор готов</h1>
                          <span className="pill info">GigaChat через Cloud.ru</span>
                        </div>
                        <article className="stack review-report" data-testid="real-review-report">
                          <div className="panel flush review-rows">
                            <section>
                              <h3>Что получилось</h3>
                              {applicableRealReview.report.strengths.length > 0 ? <ul className="report-list">{applicableRealReview.report.strengths.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="quiet">В этом разделе нет замечаний.</p>}
                            </section>
                            <section>
                              <h3>Что можно улучшить</h3>
                              {applicableRealReview.report.improvements.length > 0 ? <ul className="report-list">{applicableRealReview.report.improvements.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="quiet">В этом разделе нет замечаний.</p>}
                            </section>
                            <section>
                              <h3>Чего пока не знаем</h3>
                              {applicableRealReview.report.unknowns.length > 0 ? <ul className="report-list">{applicableRealReview.report.unknowns.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="quiet">В этом разделе нет замечаний.</p>}
                            </section>
                          </div>
                          <p className="quiet">Разбор не меняет прогресс и не заменяет ветеринарную помощь.</p>
                          {realStorageNote && <p className="quiet small">{realStorageNote}</p>}
                          <details className="sources-details">
                            <summary>Стоимость и сведения о запросе</summary>
                            <div className="details-pad stack">
                              <p className="quiet small">Модель: {applicableRealReview.provenance.model} · {formatLatency(applicableRealReview.provenance.latencyMs)}</p>
                              <ReviewActualCost
                                provenance={applicableRealReview.provenance}
                                healthPricing={resolvedReviewPricing}
                              />
                            </div>
                          </details>
                          <ReviewSources sourceIds={activeQuest.reviewSources} />
                        </article>
                        {activeQuest.questId === 'litter-friendship' && <CleaningFrequencyQuiz />}
                        <div className="stack review-actions">
                          <button className="btn primary" type="button" onClick={closeReviewToMap}>К карте</button>
                          <button className="btn" type="button" onClick={() => setReviewPane('home')}>Другой вариант</button>
                        </div>
                      </>
                    ) : reviewPane === 'realSuccess' ? (
                      <>
                        <div className="stack">
                          <p className="kicker">Разбор от GigaChat</p>
                          <h1 id="review-title" tabIndex={-1}>Отчёт недоступен</h1>
                          <p className="lead">Сохранение изменилось, поэтому прежний отчёт не показан.</p>
                        </div>
                        <div className="stack review-actions">
                          <button className="btn primary" type="button" onClick={closeReviewToMap}>К карте</button>
                        </div>
                      </>
                    ) : null}
                      </>
                    )}
                  </section>
                )}

                {activeTab === 'journal' && (
                  <div className="screen-pad stack">
                    {questSwitcher}
                    {activeQuestOwned ? (
                      <JournalAlbum
                        entries={albumEntries}
                        questTitle={activeQuest.title}
                        onGoMap={openMapTabFromTabs}
                      />
                    ) : (
                      <section className="panel stack" data-testid="journal-locked">
                        <p className="kicker">{activeQuest.title}</p>
                        <h1>Дневник откроется после покупки</h1>
                        <p className="quiet">Купите квест, чтобы вести записи и видеть пройденные этапы.</p>
                        <button className="btn primary" type="button" onClick={() => openPurchase(activeQuest.questId)}>
                          Купить за {formatRub(priceForQuest(activeQuest.questId) ?? 0)}
                        </button>
                      </section>
                    )}
                  </div>
                )}
              </div>

              <nav className="app-tabs nav" aria-label="Разделы приложения">
                <button
                  type="button"
                  className={activeTab === 'home' ? 'is-active' : undefined}
                  aria-current={activeTab === 'home' ? 'page' : undefined}
                  onClick={openMapTabFromTabs}
                >
                  <Icon name="map" />
                  <span>Карта</span>
                </button>
                <button
                  id="app-tab-review"
                  type="button"
                  className={activeTab === 'review' ? 'is-active' : undefined}
                  aria-current={activeTab === 'review' ? 'page' : undefined}
                  onClick={openReviewTab}
                >
                  <Icon name="review" />
                  <span>Разбор</span>
                </button>
                <button
                  type="button"
                  className={activeTab === 'journal' ? 'is-active' : undefined}
                  aria-current={activeTab === 'journal' ? 'page' : undefined}
                  onClick={() => { setReviewOpen(false); setActiveTab('journal'); }}
                >
                  <Icon name="book" />
                  <span>Дневник</span>
                </button>
              </nav>
            </>
          )}
        </main>
      </div>
    </MotionConfig>
  );
}
