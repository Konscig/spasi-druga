import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { JournalAlbum, type JournalAlbumEntry } from './JournalAlbum';
import { QuestStoryCard } from './QuestStoryCard';
import { StepNoteCard } from './StepNoteCard';
import { StageBriefCollapsed, StageBriefFull } from './StageBrief';
import { ReviewSources, SourcesNote, StageSources } from './evidenceSources';
import { TestPhotoReviewPreview } from './TestPhotoReviewPreview';
import { CleaningFrequencyQuiz } from './CleaningFrequencyQuiz';
import { ReviewActualCost, ReviewCostNotice } from './ReviewCostNotice';
import { resolveModelPricing } from '../review/image-cost';
import { PhotoPreparationError, preparePhotoForEvidence } from './photo-pipeline';
import { environmentChecklistItems } from './stepCopy';
import { clearQuestStorySeen, hasSeenQuestStory, markQuestStorySeen } from './story-client';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import {
  REAL_REVIEW_CLIENT_TIMEOUT_MS,
  buildRealReviewRequest,
  buildReviewSnapshotId,
  clearStoredRealReview,
  fetchReviewHealth,
  humanReviewErrorMessage,
  loadStoredRealReview,
  normalizeRealReviewError,
  requestRealReview,
  saveStoredRealReview,
  summarizeRealReviewComposition,
  type RealReviewErrorInfo,
  type ReviewHealthState,
  type StoredRealReview,
} from './review-client';
import { quest, type StageId } from '../domain/quest';
import { buildProgressJournal } from '../domain/journal';
import { isReviewResponseApplicable } from '../review/response-guard';
import {
  createInitialQuestState,
  engineTestParametersSchema,
  questEngineStateSchema,
  reduceQuest,
  type EngineTestParameters,
  type QuestEngineState,
  type QuestEvent,
} from '../domain/engine';
import {
  clearSnapshot,
  loadSnapshot,
  saveSnapshot,
  type StoredPhoto,
  type StoredSession,
} from '../storage/indexed-db';
import { createEducationalExampleReport } from '../review/educational-example';
import { syntheticReviewCriteria } from '../review/criteria';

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
  | { kind: 'evidence'; evidenceKind: keyof typeof evidenceLabels; position: number; total: number; revisitingUnknown: boolean }
  | { kind: 'observing' }
  | { kind: 'check'; ready: boolean }
  | { kind: 'awaiting_policy' };
type HomeScreen = 'quests' | 'stages' | 'outcome';
type QuestNodeKind = 'q0' | 'main' | 'future';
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
};

const educationalPreviewParameters: EngineTestParameters = engineTestParametersSchema.parse({
  source: 'test_only',
  label: 'TEST ONLY — not a product or veterinary rule',
  stageRules: {
    L1: {
      requiredEvidenceKinds: ['location_photo', 'environment_checklist', 'knowledge_check'],
      observation: { mode: 'none' },
    },
    L2: {
      requiredEvidenceKinds: ['tray_photo', 'measurements', 'equipment_answers', 'knowledge_check'],
      observation: { mode: 'none' },
    },
    L3: {
      requiredEvidenceKinds: ['use_mark', 'observations', 'knowledge_check'],
      observation: { mode: 'none' },
    },
    L4: {
      requiredEvidenceKinds: ['care_photo', 'observations', 'knowledge_check'],
      observation: { mode: 'none' },
    },
  },
});

const evidenceLabels = {
  location_photo: 'Фото места и расположения лотка',
  environment_checklist: 'Отметка по условиям места',
  tray_photo: 'Фото лотка',
  measurements: 'Размеры текстом',
  equipment_answers: 'Сведения о лотке и наполнителе',
  use_mark: 'Показывали котику лоток?',
  observations: 'Наблюдение или самоотчёт',
  care_photo: 'Фото чистого лотка',
  knowledge_check: 'Проверь себя',
} as const;

const photoKinds = new Set(['location_photo', 'tray_photo', 'care_photo']);
const textEvidenceKinds = new Set(['measurements', 'equipment_answers', 'observations']);
const stageOrder: readonly StageId[] = ['L1', 'L2', 'L3', 'L4'];

// Visual-only locked placeholders for future key quests; no quest content or engine rules exist for them.
const futureQuests = [
  { id: 'fur', title: 'Шерсть вокруг!' },
  { id: 'outside', title: 'На улице' },
] as const;

const mapStatusLabels: Record<MapNodeState, string> = {
  current: 'Сейчас',
  passed: 'Пройдено',
  stopped: 'Остановлено',
  not_achieved: 'Завершено без достижения',
  locked: 'Закрыто',
};

const resultMessages: Record<string, string> = {
  invalid_clock: 'Не удалось определить время события. Повторите действие.',
  quest_version_mismatch: 'Сохранение относится к другой версии сценария.',
  route_not_active: 'Маршрут сейчас не активен.',
  safety_not_clear: 'Сначала уточните вопрос безопасности или остановите маршрут.',
  applicability_not_confirmed: 'Сначала подтвердите применимость учебного маршрута.',
  stage_mismatch: 'Это задание уже сменилось. Обновите страницу и проверьте сохранённый этап.',
  action_required: 'Сначала отметьте выполненное действие владельца.',
  duplicate_action: 'Это действие уже записано для текущей попытки.',
  duplicate_evidence: 'Этот вид свидетельства уже записан для текущей попытки.',
  policy_missing: 'Для этого перехода не настроено учебное правило.',
  evidence_missing: 'Не хватает свидетельств для проверки.',
  wait_not_elapsed: 'Время ожидания ещё не наступило. Это не считается неудачей.',
  check_not_ready: 'Этап пока не готов к такой проверке.',
  review_requires_terminal_route: 'Итоговый экран доступен после завершения или остановки маршрута.',
  review_already_pending: 'Ревью уже выполняется. Повторный запрос не отправлен.',
  review_not_pending: 'Сначала начните итоговое ревью.',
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

function hasCurrentStageProgress(state: QuestEngineState): boolean {
  if (state.routeStatus !== 'active' || !state.currentStageId) return false;
  return state.actionRecorded
    || state.evidenceKinds.length > 0
    || state.unknownEvidenceKinds.length > 0
    || (state.completedAttempts[state.currentStageId] ?? 0) > 0;
}

function hasQuestStageProgress(state: QuestEngineState | null): boolean {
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

function resolveStoppedStageId(state: QuestEngineState): StageId | null {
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

function PawIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <ellipse cx="12" cy="15.2" rx="5.1" ry="4.1" fill="currentColor" />
      <circle cx="6.3" cy="10.3" r="2.1" fill="currentColor" />
      <circle cx="10" cy="6.5" r="2.1" fill="currentColor" />
      <circle cx="14" cy="6.5" r="2.1" fill="currentColor" />
      <circle cx="17.7" cy="10.3" r="2.1" fill="currentColor" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <path d="M14.5 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="34" height="34" aria-hidden="true" focusable="false">
      <path d="M4 8.5h3.2L8.7 6h6.6l1.5 2.5H20v10H4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="12" cy="13.2" r="3.3" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function MapTabIcon() {
  return (
    <svg className="icon tab-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <circle cx="6" cy="17" r="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="11" r="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="18" cy="6" r="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M7.7 15.6c1.8-1.8 2.2-3.5 4.2-4.3M13.8 9.4c1.8-.8 2.2-2.2 4.2-3.1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="1 3" />
    </svg>
  );
}

function BookTabIcon() {
  return (
    <svg className="icon tab-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <rect x="5" y="4" width="14" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M9 4v16M12.5 8.5h3.5M12.5 12h3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ReviewTabIcon() {
  return (
    <svg className="icon tab-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <rect x="5" y="4" width="14" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8.5 9h7M8.5 12.5h7M8.5 16h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M10 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19H10M14 8l4 4-4 4M18 12H9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function App() {
  const [demoSession, setDemoSession] = useState(() => window.sessionStorage.getItem('spasi-demo-session') === 'active');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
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
  const [savedRealReview, setSavedRealReview] = useState<StoredRealReview | null>(() => loadStoredRealReview());
  const [realReviewError, setRealReviewError] = useState<RealReviewErrorInfo | null>(null);
  const [realStorageNote, setRealStorageNote] = useState('');
  const [engineState, setEngineState] = useState<QuestEngineState | null>(null);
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
  const [theorySelections, setTheorySelections] = useState<Record<string, string>>({});
  const [theoryFeedback, setTheoryFeedback] = useState<{ stageId: StageId; optionId: string; correct: boolean } | null>(null);
  const stepDialogRef = useRef<HTMLElement | null>(null);
  const stopConfirmDialogRef = useRef<HTMLDivElement | null>(null);
  const stopConfirmOpenRef = useRef(false);
  const q0DialogRef = useRef<HTMLElement | null>(null);
  const reviewDialogRef = useRef<HTMLElement | null>(null);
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
  const stateRef = useRef<QuestEngineState | null>(null);
  const photosRef = useRef<StoredPhoto[]>([]);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const writeRevisionRef = useRef(0);

  function enterDemo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loginEmail.trim() || !loginPassword) return;
    // DEMO AUTH PLACEHOLDER: this is only a tab-scoped flag; there is no account service.
    window.sessionStorage.setItem('spasi-demo-session', 'active');
    setLoginPassword('');
    setDemoSession(true);
  }

  function resetStageLocalUi() {
    setBriefAcknowledged(false);
    setBriefReady(false);
    setTheoryFeedback(null);
    setTheorySelections({});
    setChecklistSelections({});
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

  function leaveDemo() {
    window.sessionStorage.removeItem('spasi-demo-session');
    setLoginEmail('');
    setLoginPassword('');
    setDemoSession(false);
    setActiveTab('home');
    setHomeScreen('quests');
    setStepModalOpen(false);
    setStepResult(null);
    setRetryDismissedFor(null);
    setEvidenceRevisit(false);
    setQ0Open(false);
    setStoryOpen(false);
    setReviewOpen(false);
    setReviewPane('home');
    setRealReviewError(null);
    setRealStorageNote('');
    setStopConfirmOpen(false);
    setSafetyChoiceAttempted(false);
    resetStageLocalUi();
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

  function openStoryFromRoot() {
    setStoryOrigin('root');
    setActiveTab('home');
    setHomeScreen('stages');
    setStoryOpen(true);
    setReviewOpen(false);
    setQ0Open(false);
    setStepModalOpen(false);
    setStepResult(null);
    setEvidenceRevisit(false);
  }

  function openStoryFromStages() {
    setStoryOrigin('stages');
    setHomeScreen('stages');
    setStoryOpen(true);
  }

  function openQuestFromRoot() {
    if (!hasSeenQuestStory(quest.questId)) {
      openStoryFromRoot();
    } else {
      openStagesScreen();
    }
  }

  function closeStory() {
    const origin = storyOrigin;
    markQuestStorySeen(quest.questId);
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
    markQuestStorySeen(quest.questId);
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
    const validStored = savedRealReview
      && currentSnapshot
      && savedRealReview.snapshotId === currentSnapshot
      && savedRealReview.questVersion === quest.version
      ? savedRealReview
      : null;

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

  function handleReviewBack() {
    if (reviewIsPreview) {
      closeReviewToMap();
    } else if (reviewPane === 'consent' || reviewPane === 'realSuccess' || reviewPane === 'realError') {
      setReviewPane('home');
    } else {
      closeReview();
    }
  }

  useEffect(() => {
    let mounted = true;
    void loadSnapshot().then((snapshot) => {
      if (!mounted) return;
      if (snapshot.session === null) {
        const initial = createInitialQuestState(quest);
        stateRef.current = initial;
        photosRef.current = [];
        setEngineState(initial);
        setPhotos([]);
        setStorageStatus('ready');
        return;
      }

      const parsed = questEngineStateSchema.safeParse(snapshot.session.state);
      const sameVersion = snapshot.session.questVersion === quest.version
        && parsed.success
        && parsed.data.questId === quest.questId
        && parsed.data.questVersion === quest.version;
      if (!sameVersion || !parsed.success) {
        setStorageMessage('Найдено сохранение другой или неподдерживаемой версии. Оно не перезаписано.');
        setStorageStatus('incompatible');
        return;
      }

      stateRef.current = parsed.data;
      photosRef.current = snapshot.photos;
      setEngineState(parsed.data);
      setPhotos(snapshot.photos);
      skipNextBriefRef.current = hasCurrentStageProgress(parsed.data);
      setProfileDraft({
        ownerName: parsed.data.profile.ownerName ?? '',
        petName: parsed.data.profile.petName ?? '',
      });
      setApplicabilityDraft(parsed.data.applicability === 'unknown' ? 'unknown' : parsed.data.applicability);
      setSafetyDraft(parsed.data.safety === 'unknown' ? null : parsed.data.safety);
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
    const entries = photos.map((photo) => [photo.id, URL.createObjectURL(photo.blob)] as const);
    setPhotoUrls(Object.fromEntries(entries));
    return () => entries.forEach(([, url]) => URL.revokeObjectURL(url));
  }, [photos]);

  useEffect(() => {
    const screen = document.getElementById('screen-scroll');
    if (screen) screen.scrollTop = 0;
  }, [activeTab, homeScreen, demoSession]);

  function persistSnapshot(state: QuestEngineState, nextPhotos: StoredPhoto[]) {
    const revision = ++writeRevisionRef.current;
    const session: StoredSession = {
      id: 'current',
      questVersion: quest.version,
      updatedAt: new Date().toISOString(),
      state,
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

  function dispatch(event: QuestEvent, nextPhotos = photosRef.current) {
    const current = stateRef.current;
    if (!current || loadBlocked || storageStatus === 'incompatible') return undefined;

    const result = reduceQuest(current, event, quest, Date.now(), educationalPreviewParameters);
    if (result.outcome === 'ignored' && result.state === current) return result;

    if (result.state !== current) {
      stateRef.current = result.state;
      photosRef.current = nextPhotos;
      setEngineState(result.state);
      setPhotos(nextPhotos);
      if (result.state.routeStatus === 'active' && current.routeStatus === 'not_started') {
        setQ0Open(false);
        setEditingApplicability(false);
        setHomeScreen('stages');
        returnFocusIdRef.current = 'stage-open-step';
        setStepResult(null);
        setEvidenceRevisit(false);
        resetStageLocalUi();
        setReviewOpen(false);
        if (hasSeenQuestStory(quest.questId)) {
          setStoryOpen(false);
          setStepModalOpen(true);
        } else {
          setStoryOrigin('start');
          setStepModalOpen(false);
          setStoryOpen(true);
        }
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
      persistSnapshot(result.state, nextPhotos);
    }
    setActionMessage(result.reason ? resultMessages[result.reason] ?? 'Действие пока недоступно.' : '');
    return result;
  }

  function resetLocalData() {
    if (!window.confirm('Удалить профиль, прогресс, события и все фотографии с этого устройства?')) return;
    reviewRequestSeqRef.current += 1;
    reviewInFlightRef.current = false;
    reviewAbortRef.current?.abort();
    reviewAbortRef.current = null;
    setResetting(true);
    setStorageStatus('saving');
    writeRevisionRef.current += 1;
    void writeQueueRef.current.catch(() => undefined).then(() => clearSnapshot()).then(() => {
      const initial = createInitialQuestState(quest);
      stateRef.current = initial;
      photosRef.current = [];
      setEngineState(initial);
      setPhotos([]);
      setProfileDraft({ ownerName: '', petName: '' });
      setApplicabilityDraft('unknown');
      setSafetyDraft(null);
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
      setSavedRealReview(null);
      clearQuestStorySeen(quest.questId);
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

  function recordEvidence(stageId: StageId, kind: keyof typeof evidenceLabels, value?: string, unknown = false) {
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

  async function uploadPhoto(stageId: StageId, kind: keyof typeof evidenceLabels, file: File | undefined) {
    if (!file || !photoKinds.has(kind)) return;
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
    const stage = quest.stages.find((item) => item.id === stageId);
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
    // EDUCATIONAL AI PLACEHOLDER: records selection of the static fixture only; no provider request exists.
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
    closeReview();
  }

  function confirmStopRoute() {
    setStopConfirmOpen(false);
    dispatch({ type: 'STOP_REQUESTED' });
  }

  function reviewIsPending(): boolean {
    return stateRef.current?.reviewStatus === 'pending';
  }

  async function startRealReview() {
    if (reviewInFlightRef.current || reviewIsPending()) return;
    const initialState = stateRef.current;
    if (!initialState || loadBlocked || storageStatus === 'incompatible') return;
    if (!buildReviewSnapshotId(initialState)) {
      setRealReviewError({ code: 'invalid_request', message: 'Ревью доступно только после завершения или остановки маршрута.' });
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

    setRealReviewError(null);
    setRealStorageNote('');
    setReviewPane('pending');

    try {
      const request = await buildRealReviewRequest(initialState, photosRef.current, quest);
      requestSnapshotId = request.snapshotId;
      if (seq !== reviewRequestSeqRef.current) return;
      if (buildReviewSnapshotId(stateRef.current) !== request.snapshotId) {
        setRealReviewError({
          code: 'invalid_request',
          message: 'Сохранение изменилось во время подготовки. Откройте ревью и попробуйте снова.',
        });
        setReviewPane('realError');
        return;
      }

      const requested = dispatch({ type: 'REVIEW_REQUESTED', mode: 'real_ai' });
      if (requested?.outcome !== 'applied' || requested.state.reviewStatus !== 'pending') {
        setRealReviewError({
          code: 'review_not_started',
          message: requested?.reason
            ? resultMessages[requested.reason] ?? 'Не удалось начать ревью.'
            : 'Не удалось начать ревью.',
        });
        setReviewPane('realError');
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

      const currentSnapshot = buildReviewSnapshotId(stateRef.current);
      if (
        !isReviewResponseApplicable(body.provenance.snapshotId, currentSnapshot)
        || body.provenance.snapshotId !== request.snapshotId
        || body.provenance.questVersion !== quest.version
      ) {
        if (
          isReviewResponseApplicable(request.snapshotId, currentSnapshot)
          && reviewIsPending()
        ) {
          dispatch({ type: 'REVIEW_FAILED' });
          setRealReviewError({
            code: 'review_validation_failed',
            message: 'Ответ не относится к текущему сохранению. Повторите попытку.',
          });
          setReviewPane('realError');
        }
        return;
      }

      if (!reviewIsPending()) {
        setRealReviewError({
          code: 'review_validation_failed',
          message: 'Состояние ревью изменилось. Повторите попытку.',
        });
        setReviewPane('realError');
        return;
      }

      const completed = dispatch({ type: 'REVIEW_SUCCEEDED', mode: 'real_ai' });
      if (completed?.outcome !== 'applied') {
        if (
          isReviewResponseApplicable(request.snapshotId, currentSnapshot)
          && reviewIsPending()
        ) {
          dispatch({ type: 'REVIEW_FAILED' });
        }
        setRealReviewError({
          code: 'review_validation_failed',
          message: 'Не удалось сохранить статус ревью. Повторите попытку.',
        });
        setReviewPane('realError');
        return;
      }

      const record: StoredRealReview = {
        snapshotId: body.provenance.snapshotId,
        questVersion: quest.version,
        report: body.report,
        provenance: body.provenance,
        savedAt: new Date().toISOString(),
      };
      setSavedRealReview(record);
      setRealStorageNote(saveStoredRealReview(record) ? '' : 'Отчёт получен, но не сохранён на устройстве.');
      setReviewPane('realSuccess');
    } catch (error) {
      if (seq !== reviewRequestSeqRef.current) return;
      const info = normalizeRealReviewError(error, timedOut);
      if (requestDispatched && reviewIsPending()) {
        const currentSnapshot = buildReviewSnapshotId(stateRef.current);
        if (isReviewResponseApplicable(requestSnapshotId, currentSnapshot)) {
          dispatch({ type: 'REVIEW_FAILED' });
        }
      }
      setRealReviewError(info);
      setReviewPane('realError');
    } finally {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      if (reviewAbortRef.current === controller) reviewAbortRef.current = null;
      if (seq === reviewRequestSeqRef.current) reviewInFlightRef.current = false;
    }
  }

  const busy = storageStatus === 'loading';
  const canInteract = engineState !== null && !busy && !resetting && !loadBlocked && storageStatus !== 'incompatible';
  const currentStage = engineState?.currentStageId
    ? quest.stages.find((stage) => stage.id === engineState.currentStageId)
    : undefined;
  const profileName = engineState?.profile.petName || engineState?.profile.ownerName || 'Профиль';
  const journalEntries = engineState ? buildProgressJournal(engineState, photos, quest) : [];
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
    ? createEducationalExampleReport()
    : null;
  const currentSnapshotId = engineState ? buildReviewSnapshotId(engineState) : null;
  const applicableRealReview = savedRealReview
    && currentSnapshotId
    && savedRealReview.snapshotId === currentSnapshotId
    && savedRealReview.questVersion === quest.version
    ? savedRealReview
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
  const skillStatusText: Record<QuestEngineState['skillStatus'], string> = {
    unknown: 'Неизвестно',
    not_achieved: 'Не освоен по критерию движка',
    partial: 'Частичное освоение',
    achieved: 'Освоен по критерию движка',
  };
  const skillStatusNote: Record<QuestEngineState['skillStatus'], string> = {
    unknown: 'Критерий освоения не утверждён — навык не оценён.',
    not_achieved: 'Навык не освоен по критерию движка.',
    partial: 'Частичное освоение по критерию движка.',
    achieved: 'Навык освоен по критерию движка.',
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
  const savedPhotoKind = currentStageSavedPhoto?.evidenceKind as keyof typeof evidenceLabels | undefined;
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
  const selectedChecklistItems = currentStage ? checklistSelections[currentStage.id] ?? [] : [];
  const allChecklistChecked = environmentChecklistItems.every((item) => selectedChecklistItems.includes(item));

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
    if (!currentStage || !engineState) return [] as Array<{ kind: keyof typeof evidenceLabels; unknown: boolean; value: string; photo?: StoredPhoto }>;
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
  const mainState: MapNodeState = engineState?.routeStatus === 'completed'
    ? 'passed'
    : engineState?.routeStatus === 'stopped'
      ? 'stopped'
      : 'current';
  const mainStatusLabel = engineState?.routeStatus === 'active'
    ? 'В работе'
    : engineState?.routeStatus === 'completed'
      ? 'Пройден'
      : engineState?.routeStatus === 'stopped'
        ? 'Остановлен'
        : 'После знакомства';
  const mainBreathing = engineState?.routeStatus === 'not_started' || engineState?.routeStatus === 'active';

  const stageNodes: MapNode[] = quest.stages.map((stage, index): MapNode => {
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
      ariaLabel: 'Открыть знакомство Q0',
      action: () => openQ0Screen('quests'),
    },
    {
      id: 'litter',
      kind: 'main',
      title: 'Дружба с лотком',
      kicker: 'Квест',
      state: mainState,
      statusLabel: mainStatusLabel,
      interactive: true,
      breathing: mainBreathing,
      buttonId: 'map-open-quest',
      ariaLabel: 'Открыть квест «Дружба с лотком»',
      action: openQuestFromRoot,
    },
    ...futureQuests.map((future): QuestNode => ({
      id: future.id,
      kind: 'future',
      title: future.title,
      kicker: 'Квест',
      state: 'locked',
      statusLabel: 'Скоро',
      interactive: false,
    })),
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
      const scroller = report?.closest('.step-scroll');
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
    if (!reviewOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeReview();
    };
    document.addEventListener('keydown', onKeyDown);
    window.setTimeout(() => {
      const scroll = document.querySelector('.review-screen .step-scroll');
      if (scroll instanceof HTMLElement) scroll.scrollTop = 0;
      reviewDialogRef.current?.focus();
    }, 0);
    return () => document.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewOpen]);

  useEffect(() => {
    if (!reviewOpen) return;
    const scroll = document.querySelector('.review-screen .step-scroll');
    if (scroll instanceof HTMLElement) scroll.scrollTop = 0;
  }, [reviewPane, reviewOpen]);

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
    if (!reviewOpen || !terminalRoute) return;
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
  }, [reviewOpen, terminalRoute, healthCheckNonce]);

  useEffect(() => {
    if (!engineState) return;
    const snapshotId = buildReviewSnapshotId(engineState);
    if (
      savedRealReview
      && (!snapshotId || savedRealReview.snapshotId !== snapshotId || savedRealReview.questVersion !== quest.version)
    ) {
      setSavedRealReview(null);
      clearStoredRealReview();
      if (reviewPane === 'realSuccess') setReviewPane('home');
    }
    if (
      engineState.reviewStatus === 'pending'
      && engineState === stateRef.current
      && reviewIsPending()
      && !reviewInFlightRef.current
    ) {
      dispatch({ type: 'REVIEW_FAILED' });
      if (reviewOpen) setReviewPane((pane) => (pane === 'pending' ? 'home' : pane));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineState, savedRealReview, reviewPane, reviewOpen]);

  if (storageStatus === 'incompatible') {
    return (
      <div className="device-stage">
        <main className="phone-frame" id="top">
          <header className="topbar">
            <a className="brand" href="#top"><span className="brand-mark" aria-hidden="true"><PawIcon /></span><span>спаси друга</span></a>
            <span className="profile-chip">{storageStatusText[storageStatus]}</span>
          </header>
          <div className="screen-scroll">
            <section className="quest-card storage-block" role="alert">
              <p className="eyebrow">ЛОКАЛЬНОЕ СОХРАНЕНИЕ</p>
              <h1 className="compact-title">Версия сценария изменилась</h1>
              <p>{storageMessage}</p>
              <p>Чтобы продолжить, удалите старое локальное сохранение. Это действие удалит также связанные фотографии.</p>
              <button className="danger-button full-button" type="button" onClick={resetLocalData}>Удалить старое сохранение</button>
            </section>
          </div>
        </main>
      </div>
    );
  }

  if (!demoSession) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="device-stage">
          <main className="phone-frame landing-shell" id="top">
            <header className="topbar landing-topbar">
              <a className="brand" href="#top" aria-label="Спаси друга — на главную">
                <span className="brand-mark" aria-hidden="true"><PawIcon /></span><span>спаси друга</span>
              </a>
              <span className="prototype-pill">ДЕМО-ПРОТОТИП</span>
            </header>
            <div className="screen-scroll landing-scroll">
              <section className="landing-hero" aria-labelledby="landing-title">
                <div className="landing-copy">
                  <p className="eyebrow">МАЛЕНЬКИЕ ШАГИ · БОЛЬШАЯ ДРУЖБА</p>
                  <h1 id="landing-title">Квест начинается<br />с одного шага</h1>
                  <p className="hero-description">Карта маршрута, задания по шагам и дневник маленьких открытий.</p>
                </div>
                <form className="demo-login-card" onSubmit={enterDemo} aria-labelledby="login-title">
                  <p className="eyebrow">ЛОКАЛЬНЫЙ РЕЖИМ</p>
                  <h2 id="login-title">Войти в демо</h2>
                  <p>Укажите любые тестовые данные. Они не отправляются на сервер, а пароль сразу забывается.</p>
                  <label className="field">Электронная почта
                    <input type="email" autoComplete="off" required value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} placeholder="name@example.com" />
                  </label>
                  <label className="field">Пароль для демонстрации
                    <input type="password" autoComplete="new-password" required value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} placeholder="Любой набор символов" />
                  </label>
                  <button className="primary-button full-button" type="submit">Открыть карту <span aria-hidden="true">→</span></button>
                  <small>Это не настоящая регистрация: учётной записи и облачной синхронизации нет.</small>
                </form>
              </section>
              <div className="landing-disclaimer">Учебный сценарий · синтетические данные · ветеринарный протокол не подключён</div>
            </div>
          </main>
        </div>
      </MotionConfig>
    );
  }

  const errorNotice = storageStatus === 'error' ? (
    <div className="notice notice-error" role="alert">
      <strong>{storageMessage || 'Изменения не сохранены.'}</strong>
      {loadBlocked && <button className="text-button" type="button" onClick={() => window.location.reload()}>Повторить чтение</button>}
    </div>
  ) : null;
  const actionNotice = actionMessage ? <div className="notice" role="status">{actionMessage}</div> : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="device-stage">
        <main className="phone-frame app-shell" id="top" data-reduced-motion={reducedMotion ? 'true' : 'false'}>
          {stepOpen ? (
            <motion.section
              key="step-screen"
              className="step-screen"
              aria-labelledby="active-task-title"
              tabIndex={-1}
              ref={stepDialogRef}
              data-testid="step-modal"
              data-step-view={stepView.kind}
              initial={reducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <header className="step-toolbar">
                <button className="back-button" type="button" aria-label="Назад к карте" onClick={closeStepModal}>
                  <BackIcon />
                  <span>Назад</span>
                </button>
                <span className="step-meta">Этап {currentStageNumber} из 4</span>
                {stopConfirmOpen ? (
                  <span className="step-toolbar-spacer" aria-hidden="true" />
                ) : (
                  <button
                    className="step-stop-button"
                    type="button"
                    aria-label="Остановить маршрут"
                    disabled={!canInteract || engineState?.routeStatus !== 'active'}
                    onClick={() => setStopConfirmOpen(true)}
                  >Стоп</button>
                )}
              </header>

              <div
                className="step-body"
                {...(stepView.kind === 'evidence' ? { 'data-testid': `evidence-${stepView.evidenceKind}` } : {})}
              >
                <div className="step-scroll">
                  {showCollapsedBrief && currentStage && (
                    <StageBriefCollapsed
                      key={`brief-collapsed:${currentStage.id}`}
                      stage={currentStage}
                      stageNumber={currentStageNumber}
                    />
                  )}
                  <motion.div
                    key={stepViewKey}
                    className="step-view-transition"
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                  {stepView.kind === 'result' && stepResult ? (
                    <div className="step-content step-center">
                      {errorNotice}
                      {actionNotice}
                      <span className="result-badge" aria-hidden="true"><CheckIcon /></span>
                      <h1 id="active-task-title">Этап пройден</h1>
                      <p className="step-lead">{stepResult.stageTitle}</p>
                      <p className="result-note">Запись добавлена в дневник.</p>
                      <button className="text-button result-diary-link" type="button" onClick={openJournalFromResult}>Открыть дневник</button>
                    </div>
                  ) : stepView.kind === 'brief' && currentStage ? (
                    <StageBriefFull stage={currentStage} stageNumber={currentStageNumber} />
                  ) : stepView.kind === 'retry' ? (
                    <div className="step-content step-center">
                      {errorNotice}
                      {actionNotice}
                      <span className="result-badge result-badge-stopped" aria-hidden="true">!</span>
                      <p className="eyebrow">Этап {currentStageNumber} из 4 · проверка</p>
                      <h1 id="active-task-title">Нужно уточнить</h1>
                      <p className="step-lead">Попробуйте пройти этап ещё раз.</p>
                    </div>
                  ) : stepView.kind === 'action' && currentStage ? (
                    <div className="step-content">
                      {errorNotice}
                      {actionNotice}
                      <p className="eyebrow">Учебный черновик</p>
                      <h1 id="active-task-title">{currentStage.title}</h1>
                      <p className="step-lead">{currentStage.draftContent.instruction}</p>
                      <StepNoteCard key={`${currentStage.id}:action`} stepId={currentStage.id} />
                    </div>
                  ) : stepView.kind === 'evidence' && currentStage ? (
                    <div className="step-content">
                      {errorNotice}
                      {actionNotice}
                      <p className="eyebrow">Свидетельство {stepView.position} из {stepView.total}</p>
                      <h1 id="active-task-title">{evidenceLabels[stepView.evidenceKind]}</h1>
                      {currentStageSavedPhoto && stepView.position === savedPhotoNextPosition && !stepView.revisitingUnknown && (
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
                              {stepView.evidenceKind === 'environment_checklist'
                                ? 'Фото сохранено — отметьте условия'
                                : 'Фото сохранено'}
                            </p>
                            <p className="photo-saved-file">
                              {currentStageSavedPhoto.fileName} · {formatPhotoSize(currentStageSavedPhoto.blob.size)}
                            </p>
                            <p className="photo-saved-detail">GigaChat рассмотрит в ревью после согласия.</p>
                          </div>
                        </div>
                      )}
                      {stepView.evidenceKind === 'knowledge_check' ? (
                        <>
                          <fieldset className="choice-group theory-options" data-testid="theory-options">
                            <legend>{currentStage.theory.question}</legend>
                            {currentStage.theory.options.map((option) => (
                              <label className="choice-card" key={option.id}>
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
                              <strong>{currentTheoryFeedback.correct ? 'Отлично! Верно.' : 'Не совсем — попробуй ещё.'}</strong>
                              <p>{theoryExplanationText}</p>
                              <StageSources stageId={currentStage.id} />
                              <SourcesNote />
                            </div>
                          )}
                        </>
                      ) : stepView.evidenceKind === 'environment_checklist' ? (
                        <>
                          <fieldset className="evidence-checklist-fieldset">
                            <legend className="visually-hidden">Условия для лотка</legend>
                            <ul className="evidence-checklist" aria-label="Что проверить">
                              {environmentChecklistItems.map((item) => {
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
                          <p className="evidence-checklist-caption">Отметьте выполненные условия, затем нажмите «Отметить».</p>
                        </>
                      ) : photoKinds.has(stepView.evidenceKind) ? (
                        <div className="upload-zone">
                          <CameraIcon />
                          <span>JPG, PNG или WebP · до 10 МБ</span>
                          <span className="upload-zone-hint">Большие фото уменьшим до 768 px по длинной стороне и сожмём для ревью — детали сохранятся.</span>
                        </div>
                      ) : textEvidenceKinds.has(stepView.evidenceKind) ? (
                        <div className="evidence-input-group">
                          <label className="visually-hidden" htmlFor={`evidence-${stepView.evidenceKind}`}>
                            {evidenceLabels[stepView.evidenceKind]}
                          </label>
                          <textarea
                            id={`evidence-${stepView.evidenceKind}`}
                            rows={4}
                            maxLength={500}
                            value={evidenceDrafts[`${currentStage.id}:${stepView.evidenceKind}`] ?? ''}
                            disabled={!canInteract}
                            placeholder="Короткая запись"
                            onChange={(event) => setEvidenceDrafts({
                              ...evidenceDrafts,
                              [`${currentStage.id}:${stepView.evidenceKind}`]: event.target.value,
                            })}
                          />
                        </div>
                      ) : null}
                      {stepView.evidenceKind !== 'knowledge_check' && !unknownEvidenceKinds.includes(stepView.evidenceKind) && (
                        <button
                          className="text-button unknown-button"
                          type="button"
                          disabled={!canInteract}
                          onClick={() => recordEvidence(currentStage.id, stepView.evidenceKind, 'Пока неизвестно', true)}
                        >Пока неизвестно</button>
                      )}
                      <StepNoteCard
                        key={`${currentStage.id}:evidence:${stepView.evidenceKind}`}
                        stepId={currentStage.id}
                        evidenceKind={stepView.evidenceKind}
                        revisitingUnknown={stepView.revisitingUnknown}
                      />
                    </div>
                  ) : stepView.kind === 'observing' && engineState && engineState.waitUntil !== null ? (
                    <div className="step-content step-center">
                      {errorNotice}
                      {actionNotice}
                      <p className="eyebrow">Этап {currentStageNumber} из 4 · ожидание</p>
                      <h1 id="active-task-title">Ожидание</h1>
                      <p className="step-lead">Проверьте в {friendlyTime(engineState.waitUntil)}</p>
                    </div>
                  ) : stepView.kind === 'awaiting_policy' ? (
                    <div className="step-content step-center">
                      {errorNotice}
                      {actionNotice}
                      <p className="eyebrow">Этап {currentStageNumber} из 4</p>
                      <h1 id="active-task-title">Переход не настроен</h1>
                      <p className="step-lead">Учебное правило для этапа пока не задано.</p>
                    </div>
                  ) : (
                    <div className="step-content step-center">
                      {errorNotice}
                      {actionNotice}
                      <p className="eyebrow">Этап {currentStageNumber} из 4 · проверка</p>
                      <h1 id="active-task-title">Проверка этапа</h1>
                      {stepView.kind === 'check' && missingKnownKinds.length > 0 ? (
                        <>
                          <p className="step-lead">
                            {unknownCandidateKinds.length > 0 ? 'Есть неизвестные свидетельства.' : 'Не хватает свидетельств.'}
                          </p>
                          <p className="field-hint">
                            Не хватает: {missingKnownKinds.map((kind) => evidenceLabels[kind]).join(', ')}.{' '}
                            {unknownCandidateKinds.length > 0 ? 'Уточните их' : 'Добавьте данные'} или остановите маршрут.
                          </p>
                        </>
                      ) : (
                        <p className="step-lead">Этап заполнен. Проверьте его и завершите.</p>
                      )}
                      {stepView.kind === 'check' && stageEvidenceSummary.length > 0 && (
                        <ul className="step-summary-list" data-testid="step-evidence-summary" aria-label="Зафиксированные свидетельства">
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
                                  <strong>{evidenceLabels[item.kind]}</strong>
                                  <span>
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

                <footer className="step-footer">
                  {stepView.kind === 'result' && stepResult ? (
                    stepResult.nextStageId ? (
                      <button
                        className="primary-button full-button"
                        type="button"
                        onClick={() => { setStepResult(null); setEvidenceRevisit(false); resetStageLocalUi(); }}
                      >Следующий этап <span aria-hidden="true">→</span></button>
                    ) : (
                      <button
                        className="primary-button full-button"
                        type="button"
                        onClick={() => { returnFocusIdRef.current = 'open-review-button'; closeStepModal(); }}
                      >К итогу <span aria-hidden="true">→</span></button>
                    )
                  ) : stepView.kind === 'brief' && currentStage ? (
                    briefReady ? (
                      <button
                        className="primary-button full-button"
                        type="button"
                        data-testid="begin-stage-button"
                        onClick={() => setBriefAcknowledged(true)}
                      >Приступить</button>
                    ) : null
                  ) : stepView.kind === 'retry' && currentStage ? (
                    <button
                      className="primary-button full-button"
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
                      className="primary-button full-button"
                      type="button"
                      disabled={!canInteract}
                      onClick={() => dispatch({ type: 'ACTION_RECORDED', stageId: currentStage.id })}
                    >Отметить действие</button>
                  ) : stepView.kind === 'evidence' && currentStage ? (
                    stepView.evidenceKind === 'knowledge_check' ? (
                      theoryIsCorrect && selectedTheoryOption ? (
                        <button
                          className="primary-button full-button"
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
                          className="primary-button full-button"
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
                      )
                    ) : stepView.evidenceKind === 'environment_checklist' ? (
                      <button
                        className="primary-button full-button"
                        type="button"
                        disabled={!canInteract || !allChecklistChecked}
                        onClick={() => {
                          const orderedItems = environmentChecklistItems.filter((item) => selectedChecklistItems.includes(item));
                          recordEvidence(currentStage.id, 'environment_checklist', `Проверено: ${orderedItems.join('; ')}`);
                        }}
                      >Отметить</button>
                    ) : photoKinds.has(stepView.evidenceKind) ? (
                      <label className="primary-button full-button file-primary-button">
                        Добавить фото
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          aria-label={`Добавить: ${evidenceLabels[stepView.evidenceKind]}`}
                          disabled={!canInteract}
                          onChange={(event) => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = '';
                            void uploadPhoto(currentStage.id, stepView.evidenceKind, file);
                          }}
                        />
                      </label>
                    ) : textEvidenceKinds.has(stepView.evidenceKind) ? (
                      <button
                        className="primary-button full-button"
                        type="button"
                        disabled={!canInteract || !evidenceDrafts[`${currentStage.id}:${stepView.evidenceKind}`]?.trim()}
                        onClick={() => recordEvidence(currentStage.id, stepView.evidenceKind, evidenceDrafts[`${currentStage.id}:${stepView.evidenceKind}`])}
                      >Сохранить и далее</button>
                    ) : (
                      <button
                        className="primary-button full-button"
                        type="button"
                        disabled={!canInteract}
                        onClick={() => recordEvidence(currentStage.id, stepView.evidenceKind, 'Отмечено владельцем')}
                      >Отметить</button>
                    )
                  ) : stepView.kind === 'observing' && currentStage ? (
                    <button
                      className="primary-button full-button"
                      type="button"
                      disabled={!canInteract}
                      onClick={() => dispatch({ type: 'WAIT_TICKED', stageId: currentStage.id })}
                    >Проверить ожидание</button>
                  ) : stepView.kind === 'awaiting_policy' ? (
                    <button className="primary-button full-button" type="button" onClick={closeStepModal}>К карте</button>
                  ) : stepView.kind === 'check' && !stepView.ready && missingKnownKinds.length > 0 && currentStage ? (
                    <button
                      className="primary-button full-button"
                      type="button"
                      disabled={!canInteract}
                      onClick={() => setEvidenceRevisit(true)}
                    >{unknownCandidateKinds.length > 0 ? 'Уточнить: ' : 'Добавить: '}{evidenceLabels[missingKnownKinds[0]]}</button>
                  ) : currentStage ? (
                    <button
                      className="primary-button full-button"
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
                    className="danger-button step-help-button full-button"
                    type="button"
                    disabled={!canInteract}
                    onClick={() => dispatch({ type: 'SAFETY_CHECKED', safety: 'risk_reported' })}
                  >Нужна помощь — остановить маршрут</button>
                </footer>
              </div>
              {stopConfirmOpen && (
                <div className="stop-confirm-backdrop">
                  <div
                    className="stop-confirm-card"
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby="stop-confirm-title"
                    aria-describedby="stop-confirm-text"
                    tabIndex={-1}
                    ref={stopConfirmDialogRef}
                  >
                    <h2 id="stop-confirm-title">Остановить маршрут?</h2>
                    <p id="stop-confirm-text">Продолжить будет нельзя. Прогресс сохранится в дневнике.</p>
                    <div className="stop-confirm-actions">
                      <button
                        className="danger-button full-button"
                        type="button"
                        disabled={!canInteract}
                        onClick={confirmStopRoute}
                      >Остановить маршрут</button>
                      <button
                        className="outline-button full-button"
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
              className="step-screen q0-screen"
              aria-labelledby="q0-title"
              tabIndex={-1}
              ref={q0DialogRef}
              data-testid="q0-screen"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <header className="step-toolbar">
                <button
                  className="back-button"
                  type="button"
                  aria-label={q0Interactive && q0Step === 'safety' ? 'Назад к вопросу применимости' : 'Назад к карте'}
                  onClick={() => {
                    if (q0Interactive && q0Step === 'safety') {
                      setEditingApplicability(true);
                      setSafetyChoiceAttempted(false);
                    } else closeQ0Screen();
                  }}
                >
                  <BackIcon />
                  <span>Назад</span>
                </button>
                <span className="step-meta">{q0Interactive && q0Step === 'safety' ? 'Безопасность' : 'Знакомство'}</span>
                <span className="step-toolbar-spacer" aria-hidden="true" />
              </header>
              <div className="step-body">
                <div className="step-scroll">
                  <motion.div
                    key={q0Interactive ? q0Step : 'summary'}
                    className="step-view-transition"
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    <div className={q0Interactive ? 'step-content' : 'step-content step-center'}>
                      {errorNotice}
                      {actionNotice}
                      {!q0Interactive ? (
                        <>
                          <span className={engineState?.routeStatus === 'stopped' ? 'result-badge result-badge-stopped' : 'result-badge'} aria-hidden="true">
                            {engineState?.routeStatus === 'stopped' ? '!' : <CheckIcon />}
                          </span>
                          <p className="eyebrow">Q0 · знакомство</p>
                          <h1 id="q0-title">Знакомство</h1>
                          <p className="step-lead">
                            {engineState?.routeStatus === 'stopped' ? 'Маршрут остановлен до начала заданий.' : 'Знакомство пройдено.'}
                          </p>
                          <div className="info-lines">
                            <div><span>Применимость</span><strong>{q0ApplicabilityText}</strong></div>
                            <div><span>Безопасность</span><strong>{q0SafetyText}</strong></div>
                            {(engineState?.profile.ownerName || engineState?.profile.petName) && (
                              <div>
                                <span>Профиль</span>
                                <strong>{[engineState?.profile.ownerName, engineState?.profile.petName].filter(Boolean).join(' · ')}</strong>
                              </div>
                            )}
                          </div>
                        </>
                      ) : q0Step === 'applicability' ? (
                        <>
                          <p className="eyebrow">Q0 · знакомство</p>
                          <h1 id="q0-title">Перед началом</h1>
                          <StepNoteCard stepId="Q0" />
                          {engineState?.q0Status === 'needs_clarification' && (
                            <p className="notice notice-warn" role="status">
                              Нужен более определённый ответ, чтобы начать маршрут. Если сомневаетесь, выберите «Есть проблема, которую ещё не оценил ветеринар»: маршрут не запустится, пока проблему не оценит ветеринар.
                            </p>
                          )}
                          <fieldset className="choice-group">
                            <legend>Подходит ли маршрут вашей ситуации?</legend>
                            <label className="choice-card">
                              <input type="radio" name="applicability" value="applicable" checked={applicabilityDraft === 'applicable'} onChange={() => setApplicabilityDraft('applicable')} />
                              <span><strong>Профилактическое знакомство или ситуацию уже оценил ветеринар</strong></span>
                            </label>
                            <label className="choice-card">
                              <input type="radio" name="applicability" value="not_applicable" checked={applicabilityDraft === 'not_applicable'} onChange={() => setApplicabilityDraft('not_applicable')} />
                              <span><strong>Есть проблема, которую ещё не оценил ветеринар</strong></span>
                            </label>
                            <label className="choice-card">
                              <input type="radio" name="applicability" value="unknown" checked={applicabilityDraft === 'unknown'} onChange={() => setApplicabilityDraft('unknown')} />
                              <span><strong>Не уверен(а)</strong></span>
                            </label>
                          </fieldset>
                          <div className="optional-profile">
                            <p className="form-label">Необязательно</p>
                            <label className="field">Ваше имя <span>можно пропустить</span>
                              <input value={profileDraft.ownerName} maxLength={80} onChange={(event) => setProfileDraft({ ...profileDraft, ownerName: event.target.value })} placeholder="Например, Саша" />
                            </label>
                            <label className="field">Кличка питомца <span>можно пропустить</span>
                              <input value={profileDraft.petName} maxLength={80} onChange={(event) => setProfileDraft({ ...profileDraft, petName: event.target.value })} placeholder="Например, Мята" />
                            </label>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="eyebrow">Q0 · безопасность</p>
                          <h1 id="q0-title">Перед началом</h1>
                          <StepNoteCard
                            stepId="Q0"
                            note="Если сомневаетесь, выберите «Есть причина или я сомневаюсь» и подтвердите ответ — маршрут остановится, и появится памятка."
                          />
                          <fieldset className="choice-group">
                            <legend>Нет ли сейчас причины срочно обратиться за помощью?</legend>
                            <p className="field-hint">Если сомневаетесь, остановитесь и свяжитесь с ветеринарной клиникой.</p>
                            <label className="choice-card">
                              <input type="radio" name="safety" value="clear" checked={safetyDraft === 'clear'} onChange={() => { setSafetyDraft('clear'); setSafetyChoiceAttempted(false); }} />
                              <span><strong>Сейчас нет такой причины</strong></span>
                            </label>
                            <label className="choice-card">
                              <input type="radio" name="safety" value="risk_reported" checked={safetyDraft === 'risk_reported'} onChange={() => { setSafetyDraft('risk_reported'); setSafetyChoiceAttempted(false); }} />
                              <span><strong>Есть причина или я сомневаюсь</strong></span>
                            </label>
                            <label className="choice-card">
                              <input type="radio" name="safety" value="unknown" checked={safetyDraft === 'unknown'} onChange={() => { setSafetyDraft('unknown'); setSafetyChoiceAttempted(false); }} />
                              <span><strong>Не знаю</strong></span>
                            </label>
                          </fieldset>
                        </>
                      )}
                      {q0Interactive && <p className="draft-warning">Учебный черновик · не ветеринарный протокол.</p>}
                    </div>
                  </motion.div>
                </div>
                <footer className="step-footer">
                  {q0Interactive && q0Step === 'safety' && (safetyDraft === 'unknown' || (safetyDraft === null && safetyChoiceAttempted)) && (
                    <p className="notice notice-warn q0-safety-warning" role="status">
                      Выберите «Есть причина или я сомневаюсь» и нажмите «Подтвердить ответ», чтобы остановить маршрут и получить памятку, или «Сейчас нет такой причины», чтобы продолжить. При сомнениях обратитесь в ветеринарную клинику.
                    </p>
                  )}
                  {!q0Interactive ? (
                    <button className="primary-button full-button" type="button" onClick={closeQ0Screen}>К карте</button>
                  ) : (
                    <button
                      className="primary-button full-button"
                      type="button"
                      disabled={!canInteract}
                      onClick={q0Step === 'applicability' ? submitApplicability : submitSafety}
                    >
                      {q0Step === 'applicability' && applicabilityDraft === 'applicable' ? 'Продолжить' : 'Подтвердить ответ'} <span aria-hidden="true">→</span>
                    </button>
                  )}
                </footer>
              </div>
            </motion.section>
          ) : storyVisible ? (
            <motion.section
              key="story-screen"
              className="step-screen story-screen"
              aria-labelledby="story-title"
              tabIndex={-1}
              ref={storyDialogRef}
              data-testid="quest-story"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <header className="step-toolbar">
                <button
                  className="back-button"
                  type="button"
                  aria-label={storyOrigin === 'root' ? 'Назад к карте пути' : 'Назад к этапам'}
                  onClick={closeStory}
                >
                  <BackIcon />
                  <span>Назад</span>
                </button>
                <span className="step-meta">История</span>
                <span className="step-toolbar-spacer" aria-hidden="true" />
              </header>
              <div className="step-body">
                <div className="step-scroll">
                  <motion.div
                    key="story-view"
                    className="step-view-transition"
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    <div className="step-content step-center story-content">
                      {errorNotice}
                      {actionNotice}
                      <QuestStoryCard />
                    </div>
                  </motion.div>
                </div>
                <footer className="step-footer">
                  <button className="primary-button full-button" type="button" onClick={continueQuestStory}>
                    {storyContinueLabel} <span aria-hidden="true">→</span>
                  </button>
                </footer>
              </div>
            </motion.section>
          ) : stagesVisible && engineState ? (
            <motion.section
              key="stages-screen"
              className="step-screen stages-screen"
              aria-labelledby="stages-title"
              tabIndex={-1}
              ref={stagesDialogRef}
              data-testid="quest-stages"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <header className="step-toolbar">
                <button className="back-button" type="button" aria-label="Назад к карте пути" onClick={() => closeStagesScreen()}>
                  <BackIcon />
                  <span>Назад</span>
                </button>
                <span className="step-meta">Дружба с лотком</span>
                <button
                  id="stages-history-button"
                  className="stage-history-button"
                  type="button"
                  aria-label="Проиграть историю ещё раз"
                  onClick={openStoryFromStages}
                >
                  <BookTabIcon />
                  <span>История</span>
                </button>
              </header>
              <div className="step-body">
                <div className="step-scroll">
                  <motion.div
                    key={engineState.currentStageId ?? engineState.routeStatus}
                    className="step-view-transition"
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    <div className="step-content">
                      {errorNotice}
                      <div className="map-head">
                        <p className="eyebrow">Квест · этапы</p>
                        <h1 id="stages-title">Дружба с лотком</h1>
                      </div>
                      {engineState.routeStatus === 'not_started' && (
                        <p className="notice notice-warn" role="status">Сначала пройдите Знакомство.</p>
                      )}
                      <div className="trail-wrap">
                        <svg className="trail-line" viewBox="0 0 76 100" preserveAspectRatio="none" aria-hidden="true">
                          <path className="trail-path" d="M38 0 C 12 12, 64 24, 38 36 C 12 48, 64 60, 38 72 C 12 84, 64 94, 38 100" />
                        </svg>
                        <ol className="map-path stage-path" aria-label="Этапы квеста">
                        {stageNodes.map((node) => {
                          const locked = node.state === 'locked';
                          const markerContent = locked
                            ? <LockIcon />
                            : node.state === 'passed'
                              ? <CheckIcon />
                              : node.state === 'current'
                                ? <PawIcon />
                                : node.state === 'stopped' ? '!' : '–';
                          const marker = (
                            <motion.span
                              className={`map-node-marker map-node-marker-${node.state}`}
                              aria-hidden="true"
                              animate={node.state === 'current' && !reducedMotion ? { scale: [1, 1.04, 1] } : undefined}
                              transition={node.state === 'current' && !reducedMotion ? { duration: 3.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
                            >
                              {markerContent}
                            </motion.span>
                          );
                          const detail = locked ? (
                            <span className="map-node-detail">
                              <strong>Этап {node.number}</strong>
                              <em className="map-node-status map-node-status-locked">{node.statusLabel}</em>
                            </span>
                          ) : (
                            <span className="map-node-detail">
                              <span className="map-node-kicker">Этап {node.number}</span>
                              <strong>{node.title}</strong>
                              <em className={`map-node-status map-node-status-${node.state}`}>{node.statusLabel}</em>
                            </span>
                          );
                          if (node.state === 'current' && node.action) {
                            return (
                              <li className={`map-node map-node-${node.state}`} key={node.id}>
                                <motion.button
                                  id={node.buttonId}
                                  className="map-node-button"
                                  type="button"
                                  aria-label={node.ariaLabel}
                                  onClick={node.action}
                                  whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                                  transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 480, damping: 28, mass: 0.55 }}
                                >
                                  {marker}
                                  {detail}
                                </motion.button>
                              </li>
                            );
                          }
                          return (
                            <li className={`map-node map-node-${node.state}`} key={node.id}>
                              <div className="map-node-static">
                                {marker}
                                {detail}
                              </div>
                            </li>
                          );
                        })}
                        </ol>
                      </div>
                    </div>
                  </motion.div>
                </div>
                {engineState.routeStatus === 'not_started' ? (
                  <footer className="step-footer">
                    <button
                      id="stages-q0-button"
                      className="primary-button full-button"
                      type="button"
                      onClick={() => openQ0Screen('stages')}
                    >К знакомству <span aria-hidden="true">→</span></button>
                  </footer>
                ) : terminalRoute ? (
                  <footer className="step-footer">
                    <button className="primary-button full-button" type="button" onClick={openOutcomeScreen}>Итог маршрута <span aria-hidden="true">→</span></button>
                  </footer>
                ) : null}
              </div>
            </motion.section>
          ) : reviewOpen && engineState ? (
            <motion.section
              key="review-screen"
              className="step-screen review-screen"
              aria-labelledby="review-title"
              tabIndex={-1}
              ref={reviewDialogRef}
              data-testid="final-review"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            >
              <header className="step-toolbar">
                <button
                  className="back-button"
                  type="button"
                  aria-label={reviewIsPreview ? 'Назад к разделам' : reviewPane === 'home' || reviewPane === 'pending' ? 'Назад к итогу' : 'Назад к режимам ревью'}
                  onClick={handleReviewBack}
                >
                  <BackIcon />
                  <span>Назад</span>
                </button>
                <span className="step-meta">Ревью</span>
                <span className="step-toolbar-spacer" aria-hidden="true" />
              </header>
              <div className="step-body">
                <div className="step-scroll">
                  <motion.div
                    key={reviewPane}
                    className="step-view-transition"
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    <div className={reviewPane === 'pending' || reviewPane === 'realError' ? 'step-content step-center' : 'step-content'}>
                      {errorNotice}
                      {actionNotice}
                      {reviewIsPreview && (
                        <>
                          <p className="eyebrow">Предпросмотр ревью</p>
                          <h1 id="review-title">Итоговое ревью</h1>
                          <p className="step-lead">Ревью откроется после завершения или остановки маршрута. Сейчас можно посмотреть, как оно устроено, и примеры разбора тестовых фото.</p>
                          <section className="review-criteria" data-testid="review-criteria" aria-labelledby="review-criteria-title">
                            <h2 id="review-criteria-title">Что проверяет ревью</h2>
                            <ul className="criteria-list">
                              {syntheticReviewCriteria.map((criterion) => (
                                <li key={criterion.id}>{criterion.label}</li>
                              ))}
                            </ul>
                          </section>
                          <TestPhotoReviewPreview />
                          <ReviewSources />
                        </>
                      )}
                      {!reviewIsPreview && reviewPane === 'home' && (
                        <>
                          <p className="eyebrow">Финальный этап</p>
                          <h1 id="review-title">Итоговое ревью</h1>

                          <div className="review-mode real-review-card" data-testid="real-review-mode">
                            <div className="review-row">
                              <h3>Реальное ИИ-ревью (GigaChat)</h3>
                              <span className={`status-pill ${reviewHealth.status === 'available' ? 'status-pill-available' : 'status-pill-unavailable'}`}>
                                {reviewHealth.status === 'checking'
                                  ? 'Проверка…'
                                  : reviewHealth.status === 'available'
                                    ? 'GigaChat готов'
                                    : reviewHealth.status === 'unavailable'
                                      ? 'Недоступно'
                                      : 'Сервер недоступен'}
                              </span>
                            </div>
                            {reviewHealth.status === 'checking' && <p role="status">Проверяем доступность сервера…</p>}
                            {reviewHealth.status === 'available' && (
                              <p>
                                {realReportReady
                                  ? 'Отчёт по вашему маршруту готов и сохранён на устройстве.'
                                  : 'Разбор свидетельств через GigaChat. Данные уйдут только после отдельного согласия.'}
                              </p>
                            )}
                            {reviewHealth.status === 'unavailable' && <p role="status">Недоступно: серверный ИИ не настроен.</p>}
                            {reviewHealth.status === 'unreachable' && <p role="alert">Сервер ревью недоступен. Проверьте, что сервер запущен.</p>}
                            {(reviewHealth.status === 'unavailable' || reviewHealth.status === 'unreachable') && (
                              <button className="text-button" type="button" onClick={() => setHealthCheckNonce((value) => value + 1)}>Проверить снова</button>
                            )}
                            <div className="button-row">
                              {realReportReady ? (
                                <>
                                  <button className="primary-button" type="button" disabled={!canInteract} onClick={() => setReviewPane('realSuccess')}>Открыть отчёт</button>
                                  {reviewHealth.status === 'available' && (
                                    <button className="outline-button" type="button" disabled={!canInteract} onClick={() => setReviewPane('consent')}>Запросить заново</button>
                                  )}
                                </>
                              ) : (
                                <button
                                  className="primary-button"
                                  type="button"
                                  data-testid="start-real-review"
                                  disabled={!canInteract || reviewHealth.status !== 'available' || engineState.reviewStatus === 'pending'}
                                  onClick={() => setReviewPane('consent')}
                                >Реальное ИИ-ревью</button>
                              )}
                            </div>
                          </div>

                          <div className="review-choice" data-testid="educational-review-mode">
                            <h3>Учебный пример</h3>
                            <p>Синтетический отчёт без сети. Ваш маршрут и фото не используются.</p>
                            <div className="button-row">
                              {/* EDUCATIONAL AI PLACEHOLDER: opens a static synthetic example; it never calls a model. */}
                              <button
                                className={reviewHealth.status === 'available' ? 'outline-button' : 'primary-button'}
                                type="button"
                                disabled={!canInteract || engineState.reviewStatus === 'pending' || Boolean(educationalReview)}
                                onClick={showEducationalReview}
                              >
                                {educationalReview ? 'Учебный пример открыт' : 'Посмотреть учебный пример'}
                              </button>
                            </div>
                          </div>

                          {!educationalReview && (
                            <details className="review-test-photos" data-testid="review-test-photos">
                              <summary>Пример разбора тестовых фото</summary>
                              <TestPhotoReviewPreview />
                            </details>
                          )}

                          {engineState.reviewStatus === 'pending' && <p className="notice notice-warn" role="status">Ревью ожидает результата. Повторный запрос заблокирован.</p>}
                          {engineState.reviewStatus === 'declined' && <p className="notice" role="status">Вы отказались от внешней передачи. Маршрут и локальная история сохранены.</p>}
                          {engineState.reviewStatus === 'failed' && !realReviewError && (
                            <p className="notice notice-warn" role="alert">Ревью завершилось ошибкой. Прогресс маршрута сохранён; можно повторить.</p>
                          )}
                          {engineState.reviewStatus === 'ready' && successfulReview?.data.mode === 'real_ai' && !applicableRealReview && (
                            <p className="notice notice-warn" role="status">Сохранённый реальный отчёт не найден для текущего сохранения. Можно запросить ревью заново.</p>
                          )}

                          {educationalReview && (
                            <>
                            <motion.article
                              ref={educationalReportRef}
                              tabIndex={-1}
                              className="review-report"
                              data-testid="educational-review-report"
                              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={reducedMotion ? { duration: 0 } : { duration: 0.24 }}
                            >
                              <div className="review-report-heading">
                                <div>
                                  <p className="eyebrow">{educationalReview.label}</p>
                                  <h3>Пример отчёта по синтетическим данным</h3>
                                </div>
                                <span className="status-pill">ИИ не вызывался</span>
                              </div>
                              <p className="notice notice-warn">{educationalReview.disclaimer}</p>
                              <p>{educationalReview.summary}</p>
                              <div className="review-sections">
                                <section aria-labelledby="review-strengths-title">
                                  <h4 id="review-strengths-title">Сильные стороны</h4>
                                  {educationalReview.strengths.length > 0 ? <ul>{educationalReview.strengths.map((item) => <li key={item}>{item}</li>)}</ul> : <p>В этом примере раздел пуст.</p>}
                                </section>
                                <section aria-labelledby="review-improvements-title">
                                  <h4 id="review-improvements-title">Зоны для внимания</h4>
                                  {educationalReview.improvements.length > 0 ? <ul>{educationalReview.improvements.map((item) => <li key={item}>{item}</li>)}</ul> : <p>В этом примере раздел пуст.</p>}
                                </section>
                                <section aria-labelledby="review-unknowns-title">
                                  <h4 id="review-unknowns-title">Неизвестные данные</h4>
                                  {educationalReview.unknowns.length > 0 ? <ul>{educationalReview.unknowns.map((item) => <li key={item}>{item}</li>)}</ul> : <p>В этом примере раздел пуст.</p>}
                                </section>
                              </div>
                              <p className="field-hint">Статусы разделов получены из проверенных статусов критериев.</p>
                              <ReviewSources />
                            </motion.article>
                            <CleaningFrequencyQuiz />
                            </>
                          )}
                          {!educationalReview && <ReviewSources />}
                        </>
                      )}

                      {!reviewIsPreview && reviewPane === 'consent' && (
                        <>
                          <p className="eyebrow">Реальное ИИ-ревью · GigaChat</p>
                          <h1 id="review-title">Перед отправкой</h1>
                          {reviewComposition && (
                            <p className="consent-summary" data-testid="consent-summary">
                              <strong>Будут отправлены:</strong> {reviewComposition.photoNames.length} фото
                              {reviewComposition.photoNames.length > 0 ? ` (${reviewComposition.photoNames.join(', ')})` : ''}, {pluralize(reviewComposition.evidenceCount, 'свидетельство', 'свидетельства', 'свидетельств')}.
                            </p>
                          )}
                          {reviewComposition && reviewComposition.excludedPhotoNames.length > 0 && (
                            <p className="notice notice-warn" role="status">
                              Не попадут в отправку: {reviewComposition.excludedPhotoNames.join(', ')} — файл больше 2 МБ или формат не JPEG, PNG, WebP.
                            </p>
                          )}
                          <div className="consent-details">
                            <div className="consent-block">
                              <p className="section-label">Что уйдёт</p>
                              <ul className="consent-list">
                                <li>Версия сценария и статус маршрута.</li>
                                <li>Критерии оценки и записи-свидетельства.</li>
                                <li>Фото — до 4; на устройстве сжимаем до 768 px по длинной стороне (≈200 КБ), EXIF вырезается; сервер принимает JPEG/PNG/WebP до 2 МБ.</li>
                              </ul>
                            </div>
                            <div className="consent-block">
                              <p className="section-label">Что не уйдёт</p>
                              <ul className="consent-list">
                                <li>Имя и кличка, профиль.</li>
                                <li>Полный дневник и события движка.</li>
                                <li>Почта и пароль.</li>
                              </ul>
                            </div>
                          </div>
                          {reviewComposition && (
                            <ReviewCostNotice
                              photoCount={reviewComposition.photoNames.length}
                              pricing={resolvedReviewPricing}
                              model={reviewHealth.status === 'available' ? reviewHealth.model : null}
                            />
                          )}
                          <p className="field-hint">Отправка только после нажатия кнопки. Прогресс и дневник не изменятся.</p>
                        </>
                      )}

                      {!reviewIsPreview && reviewPane === 'pending' && (
                        <>
                          <span className="review-pending-dot" aria-hidden="true"><PawIcon /></span>
                          <p className="eyebrow">Реальное ИИ-ревью</p>
                          <h1 id="review-title" className="review-pending-title">GigaChat анализирует свидетельства…</h1>
                          <p className="step-lead">Обычно это занимает до минуты. Экран можно закрыть — результат сохранится.</p>
                        </>
                      )}

                      {!reviewIsPreview && reviewPane === 'realError' && (
                        <>
                          <span className="result-badge result-badge-stopped" aria-hidden="true">!</span>
                          <p className="eyebrow">Реальное ИИ-ревью</p>
                          <h1 id="review-title">Не удалось получить ревью</h1>
                          <p className="step-lead">{realReviewError?.message ?? humanReviewErrorMessage('internal_error')}</p>
                          <p className="field-hint">Это не связано с вашими ответами.</p>
                          <p className="field-hint">Прогресс и дневник сохранены. Учебный пример не подставляется автоматически.</p>
                          <p className="field-hint">Попытка отправки уже была выполнена. «Не повторять» закроет экран ревью без нового запроса.</p>
                        </>
                      )}

                      {!reviewIsPreview && reviewPane === 'realSuccess' && applicableRealReview && (
                        <>
                          <p className="eyebrow">Реальное ИИ-ревью · GigaChat</p>
                          <h1 id="review-title">Разбор готов</h1>
                          <article className="review-report" data-testid="real-review-report">
                            <div className="review-report-heading">
                              <p className="field-hint">Модель: {applicableRealReview.provenance.model} · <span className="nowrap">{formatLatency(applicableRealReview.provenance.latencyMs)}</span></p>
                              <span className="status-pill status-pill-available">GigaChat</span>
                            </div>
                            <ReviewActualCost
                              provenance={applicableRealReview.provenance}
                              healthPricing={resolvedReviewPricing}
                            />
                            <p>{applicableRealReview.report.summary}</p>
                            <div className="review-sections">
                              <section aria-labelledby="real-review-strengths-title">
                                <h4 id="real-review-strengths-title">Сильные стороны</h4>
                                {applicableRealReview.report.strengths.length > 0 ? <ul>{applicableRealReview.report.strengths.map((item) => <li key={item}>{item}</li>)}</ul> : <p>В этом отчёте раздел пуст.</p>}
                              </section>
                              <section aria-labelledby="real-review-improvements-title">
                                <h4 id="real-review-improvements-title">Зоны для внимания</h4>
                                {applicableRealReview.report.improvements.length > 0 ? <ul>{applicableRealReview.report.improvements.map((item) => <li key={item}>{item}</li>)}</ul> : <p>В этом отчёте раздел пуст.</p>}
                              </section>
                              <section aria-labelledby="real-review-unknowns-title">
                                <h4 id="real-review-unknowns-title">Неизвестные данные</h4>
                                {applicableRealReview.report.unknowns.length > 0 ? <ul>{applicableRealReview.report.unknowns.map((item) => <li key={item}>{item}</li>)}</ul> : <p>В этом отчёте раздел пуст.</p>}
                              </section>
                            </div>
                            <p className="field-hint">Отчёт не меняет маршрут и навык и не является диагнозом или лечением.</p>
                            {realStorageNote && <p className="field-hint">{realStorageNote}</p>}
                            <ReviewSources />
                          </article>
                          <CleaningFrequencyQuiz />
                        </>
                      )}
                      {!reviewIsPreview && reviewPane === 'realSuccess' && !applicableRealReview && (
                        <>
                          <p className="eyebrow">Реальное ИИ-ревью · GigaChat</p>
                          <h1 id="review-title">Отчёт недоступен</h1>
                          <p className="step-lead">Сохранение изменилось, поэтому прежний отчёт не показан.</p>
                        </>
                      )}
                    </div>
                  </motion.div>
                </div>

                {reviewIsPreview && (
                  <footer className="step-footer">
                    <button className="primary-button full-button" type="button" onClick={closeReviewToMap}>К карте</button>
                  </footer>
                )}
                {!reviewIsPreview && reviewPane === 'consent' && (
                  <footer className="step-footer">
                    <button className="primary-button full-button" type="button" disabled={!canInteract} onClick={() => { void startRealReview(); }}>Отправить и получить разбор</button>
                    <button className="outline-button full-button" type="button" disabled={!canInteract} onClick={declineExternalReview}>Не передавать данные</button>
                  </footer>
                )}
                {!reviewIsPreview && reviewPane === 'realError' && (
                  <footer className="step-footer">
                    <button className="primary-button full-button" type="button" disabled={!canInteract} onClick={() => { void startRealReview(); }}>Повторить</button>
                    <button className="outline-button full-button" type="button" disabled={!canInteract} onClick={openEducationalFromError}>Открыть учебный пример</button>
                    <button className="text-button full-button" type="button" disabled={!canInteract} onClick={dismissReviewError}>Не повторять</button>
                  </footer>
                )}
                {!reviewIsPreview && reviewPane === 'realSuccess' && applicableRealReview && (
                  <footer className="step-footer">
                    <button className="primary-button full-button" type="button" onClick={closeReviewToMap}>К карте</button>
                    <button className="outline-button full-button" type="button" onClick={() => setReviewPane('home')}>Другие режимы</button>
                  </footer>
                )}
                {!reviewIsPreview && reviewPane === 'pending' && (
                  <footer className="step-footer">
                    <button className="primary-button full-button" type="button" disabled>GigaChat анализирует…</button>
                  </footer>
                )}
              </div>
            </motion.section>
          ) : (
            <>
              <header className="topbar">
                <a className="brand" href="#top" aria-label="Спаси друга — на главную">
                  <span className="brand-mark" aria-hidden="true"><PawIcon /></span>
                  <span>спаси друга</span>
                </a>
                <div className="profile-actions">
                  <span className="profile-chip" title={profileName}><span aria-hidden="true">♡</span><span className="profile-chip-name">{profileName}</span></span>
                  <button className="icon-button logout-button" type="button" aria-label="Выйти из демо" title="Выйти из демо" onClick={leaveDemo}>
                    <LogoutIcon />
                  </button>
                </div>
              </header>

              <div className="screen-scroll" id="screen-scroll">
                {errorNotice}
                {activeTab === 'home' && actionNotice}
                {activeTab === 'home' && engineState && terminalRoute && homeScreen === 'outcome' ? (
                  <motion.section
                    className="outcome-screen"
                    aria-labelledby="outcome-title"
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    <p className="eyebrow">Итог маршрута</p>
                    <h1 id="outcome-title">{engineState.routeStatus === 'completed' ? 'Учебный маршрут завершён' : 'Маршрут остановлен'}</h1>
                    {engineState.routeStatus === 'stopped' && engineState.stopReason === 'risk_reported' && (
                      <p className="safety-copy">Не ждите фото, таймер или итоговое ревью. При срочной необходимости обратитесь в ветеринарную клинику.</p>
                    )}
                    {engineState.routeStatus === 'stopped' && engineState.stopReason !== 'risk_reported' && engineState.stopReason !== 'not_applicable' && (
                      <p className="safety-copy">Если питомцу плохо — не ждите ревью, обратитесь в ветеринарную клинику.</p>
                    )}
                    <div className="outcome-grid">
                      <div><span>Маршрут</span><strong>{engineState.routeStatus === 'completed' ? 'Завершён' : 'Остановлен'}</strong></div>
                      <div><span>Навык</span><strong>{skillStatusText[engineState.skillStatus]}</strong></div>
                    </div>
                    <p className="outcome-note">{skillStatusNote[engineState.skillStatus]}</p>
                    {engineState.routeStatus === 'completed' && engineState.stageStatus === 'limit_reached' && (
                      <p className="outcome-note">Этап завершён без достижения: достигнут учебный лимит попыток.</p>
                    )}
                    {stoppedStageId && (
                      <p className="outcome-note">
                        Остановлено на этапе {stageOrder.indexOf(stoppedStageId) + 1} «{quest.stages.find((stage) => stage.id === stoppedStageId)?.title}».
                      </p>
                    )}
                    {engineState.routeStatus === 'stopped' && !stoppedStageId && engineState.stopReason !== 'not_applicable' && (
                      <p className="outcome-note">Маршрут остановлен до начала заданий.</p>
                    )}
                    {engineState.stopReason === 'not_applicable' && (
                      <p className="outcome-note">По выбранному ответу этот учебный маршрут не подходит. Задание не запускалось.</p>
                    )}
                    {engineState.stopReason === 'user' && <p className="outcome-note">Маршрут остановлен по вашему выбору.</p>}
                    {engineState.stopReason === 'retry_limit' && <p className="outcome-note">Маршрут остановлен по учебному лимиту попыток.</p>}
                    <button
                      id="open-review-button"
                      className="primary-button full-button"
                      type="button"
                      onClick={openReviewScreen}
                    >Итоговое ревью <span aria-hidden="true">→</span></button>
                    <button
                      className="outline-button full-button"
                      type="button"
                      onClick={() => setHomeScreen('quests')}
                    >К карте пути</button>
                    <p className="outcome-note">Ревью не меняет прогресс маршрута и статус навыка.</p>
                  </motion.section>
                ) : activeTab === 'home' && engineState ? (
                  <motion.section
                    className="quest-map-screen"
                    aria-labelledby="quest-map-title"
                    data-testid="quest-map"
                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                  >
                    {storageStatus === 'ready' && storageMessage && (
                      <p className="notice" role="status">{storageMessage}</p>
                    )}
                    <div className="map-head">
                      <p className="eyebrow">Ключевые квесты</p>
                      <h1 id="quest-map-title">Карта пути</h1>
                    </div>
                    <ul className="quest-grid" aria-label="Ключевые квесты">
                      {questNodes.map((node) => {
                        const markerContent = node.kind === 'future'
                          ? <LockIcon />
                          : node.state === 'passed'
                            ? <CheckIcon />
                            : node.state === 'stopped'
                              ? '!'
                              : node.kind === 'q0'
                                ? 'Q0'
                                : <PawIcon />;
                        const marker = (
                          <motion.span
                            className={`quest-marker quest-marker-${node.kind} quest-marker-${node.state}`}
                            aria-hidden="true"
                            animate={node.kind === 'q0' && node.breathing && !reducedMotion ? { scale: [1, 1.04, 1] } : undefined}
                            transition={node.kind === 'q0' && node.breathing && !reducedMotion ? { duration: 3.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
                          >
                            {markerContent}
                          </motion.span>
                        );
                        const card = (
                          <motion.span
                            className="quest-card quest-card-tile"
                            animate={node.kind === 'main' && node.breathing && !reducedMotion ? { scale: [1, 1.04, 1] } : undefined}
                            transition={node.kind === 'main' && node.breathing && !reducedMotion ? { duration: 3.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
                          >
                            <span className="quest-tile-head">
                              {marker}
                              <span className="quest-card-kicker">{node.kicker}</span>
                            </span>
                            <strong>{node.title}</strong>
                            <em className={`quest-card-status quest-card-status-${node.state}`}>{node.statusLabel}</em>
                          </motion.span>
                        );
                        const tileClass = `quest-tile quest-tile-${node.kind} quest-tile-${node.state}${node.breathing ? ' is-breathing' : ''}${(node.id === 'Q0' && engineState?.routeStatus === 'not_started') || (node.id === 'litter' && engineState?.routeStatus === 'active') ? ' is-primary' : ''}`;
                        if (node.interactive && node.action) {
                          return (
                            <li className={tileClass} key={node.id}>
                              <motion.button
                                id={node.buttonId}
                                className="quest-tile-button"
                                type="button"
                                aria-label={node.ariaLabel}
                                onClick={node.action}
                                whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                                transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 480, damping: 28, mass: 0.55 }}
                              >
                                {card}
                              </motion.button>
                            </li>
                          );
                        }
                        return (
                          <li className={tileClass} key={node.id}>
                            <div className="quest-tile-static">
                              {card}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </motion.section>
                ) : null}

                {activeTab === 'journal' && (
                  <JournalAlbum entries={albumEntries} />
                )}

                <footer className="site-footer compact-footer">
                  <button className="text-button" type="button" onClick={resetLocalData} disabled={busy || resetting}>Удалить локальные данные</button>
                </footer>
              </div>

              <nav className="app-tabs" aria-label="Разделы приложения">
                <button
                  type="button"
                  className={activeTab === 'home' ? 'app-tab is-active' : 'app-tab'}
                  aria-current={activeTab === 'home' ? 'page' : undefined}
                  onClick={openMapTabFromTabs}
                >
                  <MapTabIcon />
                  <span>Карта</span>
                </button>
                <button
                  id="app-tab-review"
                  type="button"
                  className={activeTab === 'review' ? 'app-tab is-active' : 'app-tab'}
                  aria-current={activeTab === 'review' ? 'page' : undefined}
                  onClick={openReviewTab}
                >
                  <ReviewTabIcon />
                  <span>Ревью</span>
                </button>
                <button
                  type="button"
                  className={activeTab === 'journal' ? 'app-tab is-active' : 'app-tab'}
                  aria-current={activeTab === 'journal' ? 'page' : undefined}
                  onClick={() => { setReviewOpen(false); setActiveTab('journal'); }}
                >
                  <BookTabIcon />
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
