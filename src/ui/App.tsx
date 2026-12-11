import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { JournalAlbum, type JournalAlbumEntry } from './JournalAlbum';
import { quest, type StageId } from '../domain/quest';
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

type StorageStatus = 'loading' | 'ready' | 'saving' | 'saved' | 'error' | 'incompatible';

const educationalPreviewParameters: EngineTestParameters = engineTestParametersSchema.parse({
  source: 'test_only',
  label: 'TEST ONLY — not a product or veterinary rule',
  stageRules: {
    L1: {
      requiredEvidenceKinds: ['location_photo', 'environment_checklist'],
      observation: { mode: 'none' },
    },
    L2: {
      requiredEvidenceKinds: ['tray_photo', 'measurements', 'equipment_answers'],
      observation: { mode: 'none' },
    },
    L3: {
      requiredEvidenceKinds: ['use_mark', 'observations'],
      observation: { mode: 'none' },
    },
    L4: {
      requiredEvidenceKinds: ['care_photo', 'observations'],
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
  use_mark: 'Отметка о показе расположения',
  observations: 'Наблюдение или самоотчёт',
  care_photo: 'Фото чистого лотка',
} as const;

const photoKinds = new Set(['location_photo', 'tray_photo', 'care_photo']);
const textEvidenceKinds = new Set(['measurements', 'equipment_answers', 'observations']);
const maximumPhotoBytes = 10 * 1024 * 1024;
const allowedPhotoTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

const stageOrder: readonly StageId[] = ['L1', 'L2', 'L3', 'L4'];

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

function lastEvidenceValue(state: QuestEngineState, kind: string): string {
  const latest = [...state.events].reverse().find((event) => event.type === 'evidence_recorded' && event.data.kind === kind);
  return typeof latest?.data.value === 'string' ? latest.data.value : 'Отмечено в учебном режиме';
}

type JournalEntry = {
  id: string;
  type: string;
  at: string;
  title: string;
  detail: string;
  photo?: StoredPhoto;
};

function buildJournalEntries(state: QuestEngineState, photos: StoredPhoto[]): JournalEntry[] {
  const attempts = new Map<string, number>();
  return state.events.map((event) => {
    const stageId = typeof event.data.stageId === 'string' ? event.data.stageId : '';
    const stageTitle = quest.stages.find((stage) => stage.id === stageId)?.title;
    const stageLabel = stageTitle ? ` · ${stageTitle}` : '';
    const value = typeof event.data.value === 'string' ? event.data.value : '';

    if (event.type === 'assessment_recorded' && stageId && event.data.result !== 'unknown') {
      attempts.set(stageId, (attempts.get(stageId) ?? 0) + 1);
    }

    if (event.type === 'q0_draft_updated') {
      return {
        id: event.id, type: event.type, at: event.at,
        title: 'Ответ Q0 сохранён',
        detail: 'Карточка и применимость сохранены локально.',
      };
    }
    if (event.type === 'intake_answered') {
      const applicability = event.data.applicability === 'applicable'
        ? 'маршрут подходит по ответу пользователя'
        : event.data.applicability === 'not_applicable' ? 'маршрут не подходит' : 'применимость не подтверждена';
      const safety = event.data.safety === 'clear' ? 'срочная помощь не отмечена' : event.data.safety === 'risk_reported' ? 'отмечена необходимость помощи' : 'безопасность не подтверждена';
      return {
        id: event.id, type: event.type, at: event.at,
        title: 'Знакомство Q0',
        detail: `${applicability}; ${safety}.`,
      };
    }
    if (event.type === 'action_recorded') {
      return {
        id: event.id, type: event.type, at: event.at,
        title: `Действие владельца записано${stageLabel}`,
        detail: 'Отметка не подтверждает навык питомца.',
      };
    }
    if (event.type === 'evidence_recorded') {
      const kind = typeof event.data.kind === 'string' && event.data.kind in evidenceLabels
        ? event.data.kind as keyof typeof evidenceLabels
        : null;
      const photo = typeof event.data.evidenceId === 'string'
        ? photos.find((item) => item.id === event.data.evidenceId)
        : undefined;
      const unknown = event.data.unknown === true;
      return {
        id: event.id, type: event.type, at: event.at,
        title: `${unknown ? 'Неизвестное свидетельство' : 'Свидетельство записано'}${stageLabel}`,
        detail: `${kind ? evidenceLabels[kind] : 'Данные'}${value ? ` · ${value}` : ''}`,
        ...(photo ? { photo } : {}),
      };
    }
    if (event.type === 'assessment_recorded') {
      const attempt = attempts.get(stageId) ?? 0;
      const result = event.data.result === 'passed'
        ? 'учебный переход выполнен'
        : event.data.result === 'not_met' ? 'критерий не подтверждён' : 'данных пока недостаточно';
      return {
        id: event.id, type: event.type, at: event.at,
        title: `Проверка${stageLabel}${attempt > 0 ? ` · попытка ${attempt}` : ''}`,
        detail: `${result}. Навык оценивается отдельно и остаётся неизвестным.`,
      };
    }
    if (event.type === 'check_prepared') {
      return {
        id: event.id, type: event.type, at: event.at,
        title: `Запрошена проверка${stageLabel}`,
        detail: 'Движок проверил наличие учебных свидетельств.',
      };
    }
    if (event.type === 'wait_ticked') {
      return {
        id: event.id, type: event.type, at: event.at,
        title: `Проверено ожидание${stageLabel}`,
        detail: 'Проверка выполнена по времени, переданному движку.',
      };
    }
    if (event.type === 'command_blocked') {
      const reason = typeof event.data.reason === 'string'
        ? resultMessages[event.data.reason] ?? 'Команда пока недоступна.'
        : 'Команда пока недоступна.';
      return {
        id: event.id, type: event.type, at: event.at,
        title: `Действие отложено${stageLabel}`,
        detail: reason,
      };
    }
    if (event.type === 'safety_checked') {
      return {
        id: event.id, type: event.type, at: event.at,
        title: event.data.safety === 'risk_reported' ? 'Маршрут остановлен по безопасности' : 'Проверка безопасности',
        detail: event.data.safety === 'risk_reported'
          ? 'Переходы по маршруту прекращены.'
          : 'Статус безопасности сохранён.',
      };
    }
    if (event.type === 'stop_requested') {
      return {
        id: event.id, type: event.type, at: event.at,
        title: 'Маршрут остановлен',
        detail: 'Остановка доступна на любом этапе.',
      };
    }
    const reviewTitles: Record<string, string> = {
      review_requested: 'Ревью запрошено',
      review_succeeded: 'Ревью готово',
      review_failed: 'Ревью завершилось ошибкой',
      review_declined: 'Передача данных отклонена',
    };
    const reviewDetail = event.type === 'review_requested'
      ? event.data.mode === 'educational_example'
        ? 'Выбран локальный синтетический пример; данные не передаются.'
        : 'Запрошено реальное ревью.'
      : event.type === 'review_succeeded' && event.data.mode === 'educational_example'
        ? 'Учебный пример, ИИ не вызывался. Использованы только синтетические данные.'
        : event.type === 'review_declined'
          ? 'Внешняя передача данных отклонена; маршрут и фотографии остаются на устройстве.'
          : 'Статус ревью не меняет прогресс маршрута или навык.';
    return {
      id: event.id,
      type: event.type,
      at: event.at,
      title: reviewTitles[event.type] ?? 'Событие маршрута',
      detail: event.type.startsWith('review_')
        ? reviewDetail
        : 'Сохранено в истории маршрута.',
    };
  });
}

export function App() {
  const [demoSession, setDemoSession] = useState(() => window.sessionStorage.getItem('spasi-demo-session') === 'active');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [activeTab, setActiveTab] = useState<'home' | 'journal'>('home');
  const [stepModalOpen, setStepModalOpen] = useState(false);
  const [engineState, setEngineState] = useState<QuestEngineState | null>(null);
  const [photos, setPhotos] = useState<StoredPhoto[]>([]);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>('loading');
  const [storageMessage, setStorageMessage] = useState('');
  const [loadBlocked, setLoadBlocked] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [profileDraft, setProfileDraft] = useState({ ownerName: '', petName: '' });
  const [applicabilityDraft, setApplicabilityDraft] = useState<'applicable' | 'not_applicable' | 'unknown'>('unknown');
  const [safetyDraft, setSafetyDraft] = useState<'clear' | 'risk_reported' | 'unknown'>('unknown');
  const [editingApplicability, setEditingApplicability] = useState(false);
  const [evidenceDrafts, setEvidenceDrafts] = useState<Record<string, string>>({});
  const [resetting, setResetting] = useState(false);
  const stepDialogRef = useRef<HTMLElement | null>(null);
  const modalReturnFocusRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useReducedMotion();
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

  function leaveDemo() {
    window.sessionStorage.removeItem('spasi-demo-session');
    setLoginEmail('');
    setLoginPassword('');
    setDemoSession(false);
    setActiveTab('home');
    setStepModalOpen(false);
  }

  function openStepModal() {
    modalReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setActiveTab('home');
    setStepModalOpen(true);
  }

  function closeStepModal() {
    setStepModalOpen(false);
    window.setTimeout(() => modalReturnFocusRef.current?.focus(), 0);
  }

  useEffect(() => {
    if (!stepModalOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeStepModal();
    };
    document.addEventListener('keydown', closeOnEscape);
    window.setTimeout(() => stepDialogRef.current?.focus(), 0);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [stepModalOpen]);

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
      setProfileDraft({
        ownerName: parsed.data.profile.ownerName ?? '',
        petName: parsed.data.profile.petName ?? '',
      });
      setApplicabilityDraft(parsed.data.applicability === 'unknown' ? 'unknown' : parsed.data.applicability);
      setSafetyDraft(parsed.data.safety);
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
      if (result.state.routeStatus === 'active' && result.state.currentStageId !== current.currentStageId) {
        setActiveTab('home');
        setStepModalOpen(true);
      } else if (result.state.routeStatus !== 'active') {
        setStepModalOpen(false);
      }
      persistSnapshot(result.state, nextPhotos);
    }
    setActionMessage(result.reason ? resultMessages[result.reason] ?? 'Действие пока недоступно.' : '');
    return result;
  }

  function resetLocalData() {
    if (!window.confirm('Удалить профиль, прогресс, события и все фотографии с этого устройства?')) return;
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
      setSafetyDraft('unknown');
      setEvidenceDrafts({});
      setActiveTab('home');
      setStepModalOpen(false);
      setStorageStatus('ready');
      setStorageMessage('Локальные данные удалены.');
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
    dispatch({
      type: 'INTAKE_ANSWERED',
      applicability: current.applicability,
      safety: safetyDraft,
      profile: profileDraft,
    });
  }

  function recordEvidence(stageId: StageId, kind: keyof typeof evidenceLabels, value?: string, unknown = false) {
    dispatch({
      type: 'EVIDENCE_RECORDED',
      stageId,
      evidenceId: `evidence-${stageId}-${kind}-${crypto.randomUUID()}`,
      kind,
      value,
      unknown,
    });
  }

  function uploadPhoto(stageId: StageId, kind: keyof typeof evidenceLabels, file: File | undefined) {
    if (!file || !photoKinds.has(kind)) return;
    if (!allowedPhotoTypes.has(file.type)) {
      setActionMessage('Поддерживаются изображения JPG, PNG и WebP.');
      return;
    }
    if (file.size > maximumPhotoBytes) {
      setActionMessage('Размер изображения должен быть не больше 10 МБ.');
      return;
    }

    const createdAt = new Date().toISOString();
    const id = `photo-${stageId}-${crypto.randomUUID()}`;
    const photo: StoredPhoto = {
      id,
      blob: file,
      fileName: file.name,
      mimeType: file.type,
      createdAt,
      stageId,
      evidenceKind: kind,
    };
    dispatch({ type: 'EVIDENCE_RECORDED', stageId, evidenceId: id, kind }, [...photosRef.current, photo]);
  }

  function continueEducationalStage(stageId: StageId) {
    const prepared = dispatch({ type: 'CHECK_PREPARED', stageId });
    if (prepared?.state.stageStatus !== 'ready_to_check') return;
    dispatch({ type: 'ASSESSMENT_RECORDED', stageId, result: 'passed' });
  }

  function showEducationalReview() {
    // EDUCATIONAL AI PLACEHOLDER: records selection of the static fixture only; no provider request exists.
    const requested = dispatch({ type: 'REVIEW_REQUESTED', mode: 'educational_example' });
    if (requested?.state.reviewStatus !== 'pending') return;
    dispatch({ type: 'REVIEW_SUCCEEDED', mode: 'educational_example' });
  }

  function declineExternalReview() {
    dispatch({ type: 'REVIEW_DECLINED' });
  }

  const busy = storageStatus === 'loading';
  const canInteract = engineState !== null && !busy && !resetting && !loadBlocked && storageStatus !== 'incompatible';
  const currentStage = engineState?.currentStageId
    ? quest.stages.find((stage) => stage.id === engineState.currentStageId)
    : undefined;
  const profileName = engineState?.profile.petName || engineState?.profile.ownerName || 'мой профиль';
  const currentStagePhotos = currentStage
    ? photos.filter((photo) => photo.stageId === currentStage.id)
    : [];
  const journalEntries = engineState ? buildJournalEntries(engineState, photos) : [];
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
  const passedStageIds = new Set(engineState?.events
    .filter((event) => event.type === 'assessment_recorded' && event.data.result === 'passed')
    .map((event) => event.data.stageId));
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
  const reviewStatusText: Record<string, string> = {
    not_requested: 'Не выбрано',
    pending: 'Ожидает результата',
    ready: educationalReview ? 'Учебный пример открыт' : 'Отчёт готов',
    failed: 'Ошибка',
    declined: 'Передача отклонена',
  };
  const mapNodes = [
    {
      id: 'Q0', title: 'Знакомство', summary: 'Короткая карточка профиля необязательна. Применимость и безопасность проверяются до задания.',
      state: engineState?.routeStatus === 'not_started' && engineState.stopReason === null ? 'current' : engineState?.stopReason ? 'stopped' : 'passed',
      action: engineState?.routeStatus === 'not_started' && engineState.stopReason === null
        ? () => document.getElementById('q0')?.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'center' })
        : undefined,
      number: 0,
    },
    ...quest.stages.map((stage, index) => {
      const current = engineState?.routeStatus === 'active' && engineState.currentStageId === stage.id;
      const stopped = engineState?.routeStatus === 'stopped' && engineState.currentStageId === stage.id;
      const passed = passedStageIds.has(stage.id);
      return {
        id: stage.id,
        title: stage.title,
        summary: stage.draftContent.rationale,
        state: current ? 'current' : stopped ? 'stopped' : passed ? 'passed' : 'locked',
        action: current ? openStepModal : undefined,
        number: index + 1,
      };
    }),
  ];

  if (storageStatus === 'incompatible') {
    return (
      <main className="page-shell">
        <header className="topbar">
          <a className="brand" href="#top"><span className="brand-mark" aria-hidden="true">✳</span><span>спаси друга</span></a>
          <span className="profile-chip">{storageStatusText[storageStatus]}</span>
        </header>
        <section className="quest-card storage-block" role="alert">
          <p className="eyebrow">ЛОКАЛЬНОЕ СОХРАНЕНИЕ</p>
          <h1 className="compact-title">Версия сценария изменилась</h1>
          <p>{storageMessage}</p>
          <p>Чтобы продолжить, удалите старое локальное сохранение. Это действие удалит также связанные фотографии.</p>
          <button className="danger-button" type="button" onClick={resetLocalData}>Удалить старое сохранение</button>
        </section>
      </main>
    );
  }

  if (!demoSession) {
    return (
      <MotionConfig reducedMotion="user">
        <main className="landing-shell page-shell" id="top">
          <header className="topbar landing-topbar">
            <a className="brand" href="#top" aria-label="Спаси друга — на главную">
              <span className="brand-mark" aria-hidden="true">✳</span><span>спаси друга</span>
            </a>
            <span className="prototype-pill">ДЕМО-ПРОТОТИП</span>
          </header>

          <section className="landing-hero" aria-labelledby="landing-title">
            <div className="landing-copy">
              <p className="eyebrow">МАЛЕНЬКИЕ ШАГИ · БОЛЬШАЯ ДРУЖБА</p>
              <h1 id="landing-title">Квест начинается<br />с одного шага</h1>
              <p className="hero-description">Карта маршрута, задания по шагам и дневник важных моментов — в одном месте.</p>
              <div className="landing-map-preview" aria-label="Предпросмотр карты квеста">
                <span className="landing-map-line" aria-hidden="true" />
                <span className="preview-dot preview-dot-one">Q0</span>
                <span className="preview-dot preview-dot-two">1</span>
                <span className="preview-dot preview-dot-three">2</span>
                <span className="preview-dot preview-dot-four">3</span>
                <span className="preview-dot preview-dot-five">4</span>
              </div>
              <div className="landing-snippets" aria-label="Примеры записей дневника">
                <motion.article
                  className="drift-snippet drift-snippet-one"
                  initial={false}
                  animate={reducedMotion ? { y: 0, opacity: 0.92 } : { y: [0, -6, 0], opacity: [0.72, 1, 0.72] }}
                  transition={reducedMotion ? { duration: 0 } : { duration: 7, repeat: Infinity, ease: 'easeInOut' }}
                ><small>ПРИМЕР ЗАПИСИ</small><strong>Костя и Бьянка завершили знакомство!</strong></motion.article>
                <motion.article
                  className="drift-snippet drift-snippet-two"
                  initial={false}
                  animate={reducedMotion ? { y: 0, opacity: 0.9 } : { y: [0, 5, 0], opacity: [0.8, 0.55, 0.8] }}
                  transition={reducedMotion ? { duration: 0 } : { duration: 8, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
                ><small>ПРИМЕР СТИКЕРА</small><strong>Первая попытка — лоток установлен</strong></motion.article>
              </div>
            </div>
            <form className="demo-login-card" onSubmit={enterDemo} aria-labelledby="login-title">
              <span className="login-sparkle" aria-hidden="true">✦</span>
              <p className="eyebrow">ЛОКАЛЬНЫЙ РЕЖИМ</p>
              <h2 id="login-title">Войти в демо</h2>
              <p>Укажите любые тестовые данные. Они не отправляются на сервер, а пароль сразу забывается.</p>
              <label>Электронная почта
                <input type="email" autoComplete="off" required value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} placeholder="name@example.com" />
              </label>
              <label>Пароль для демонстрации
                <input type="password" autoComplete="new-password" required value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} placeholder="Любой набор символов" />
              </label>
              <button className="primary-button full-button" type="submit">Открыть карту <span aria-hidden="true">→</span></button>
              <small>Это не настоящая регистрация: учётной записи, облачной синхронизации и передачи данных нет.</small>
            </form>
          </section>

          <div className="landing-disclaimer">Учебный сценарий · синтетические данные · ветеринарный протокол не подключён</div>
        </main>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
    <main className="page-shell app-shell" id="top" data-reduced-motion={reducedMotion ? 'true' : 'false'}>
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Спаси друга — на главную">
          <span className="brand-mark" aria-hidden="true">✳</span>
          <span>спаси друга</span>
        </a>
        <div className="profile-actions">
          <span className="profile-chip"><span aria-hidden="true">♡</span> {profileName}</span>
          <button className="text-button logout-button" type="button" onClick={leaveDemo}>Выйти из демо</button>
        </div>
      </header>

      <nav className="app-tabs" aria-label="Разделы приложения">
        <button type="button" className={activeTab === 'home' ? 'app-tab is-active' : 'app-tab'} aria-current={activeTab === 'home' ? 'page' : undefined} onClick={() => setActiveTab('home')}>Главная</button>
        <button type="button" className={activeTab === 'journal' ? 'app-tab is-active' : 'app-tab'} aria-current={activeTab === 'journal' ? 'page' : undefined} onClick={() => { setStepModalOpen(false); setActiveTab('journal'); }}>Дневник</button>
      </nav>

      <section className="app-welcome" aria-labelledby="welcome-title">
        <div className="app-welcome-copy">
          <p className="eyebrow">ОДИН МАРШРУТ · ШАГ ЗА ШАГОМ</p>
          <h1 id="welcome-title">Большая дружба<br />начинается с малого</h1>
          <p className="hero-description">Проходите задания в своём темпе и сохраняйте маленькие победы в дневнике.</p>
          {engineState?.routeStatus === 'active' && currentStage ? (
            <button className="primary-button" type="button" onClick={openStepModal}>Открыть текущее задание <span aria-hidden="true">→</span></button>
          ) : engineState && (engineState.routeStatus === 'completed' || engineState.routeStatus === 'stopped') ? (
            <button className="primary-button" type="button" onClick={() => document.getElementById('final-review-section')?.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' })}>К итоговому ревью <span aria-hidden="true">→</span></button>
          ) : (
            <button className="primary-button" type="button" onClick={() => document.getElementById('q0')?.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'center' })}>Продолжить знакомство <span aria-hidden="true">→</span></button>
          )}
          <p className="privacy-note"><span aria-hidden="true">⌑</span> Учебный сценарий · экспертная проверка не проведена</p>
        </div>
        <div className="hero-art" role="img" aria-label="Иллюстрация: кот рядом с уютным домиком">
          <div className="sun-orbit" />
          <div className="plant plant-left"><i /><i /><i /><b /></div>
          <div className="plant plant-right"><i /><i /><i /><b /></div>
          <div className="house"><div className="roof" /><div className="house-front"><span className="door" /></div></div>
          <div className="cat">
            <span className="cat-ear ear-left" /><span className="cat-ear ear-right" />
            <span className="cat-face"><i className="eye eye-left" /><i className="eye eye-right" /><i className="nose" /><i className="muzzle" /></span>
            <span className="cat-body" /><span className="cat-tail" />
          </div>
          <span className="sparkle sparkle-one">✦</span><span className="sparkle sparkle-two">✧</span>
        </div>
      </section>

      <div className="app-status-row">
        <div className="status-strip" aria-live="polite">
          <span className={`save-indicator save-${storageStatus}`} aria-hidden="true" />
          <span>{storageStatusText[storageStatus]}</span>
        </div>
        <span className="storage-caption">Без облачной синхронизации</span>
      </div>
      {storageStatus === 'error' && (
        <div className="notice notice-error" role="alert">
          <strong>{storageMessage || 'Изменения не сохранены.'}</strong>
          {loadBlocked && <button className="text-button" type="button" onClick={() => window.location.reload()}>Повторить чтение</button>}
        </div>
      )}

      {actionMessage && <div className="notice" role="status">{actionMessage}</div>}

      {activeTab === 'home' && engineState && (
        <section className="quest-card map-card" aria-labelledby="map-title" data-testid="quest-map">
          <div className="map-heading">
            <div>
              <p className="eyebrow">КАРТА ПУТИ</p>
              <h2 id="map-title">{quest.title}</h2>
              <p className="quest-copy">Один доступный маршрут · четыре последовательных шага</p>
            </div>
            <span className="quest-icon map-icon" aria-hidden="true">⌂</span>
          </div>
          <ol className="map-path" aria-label="Этапы квеста">
            {mapNodes.map((node, index) => {
              const statusLabel = node.state === 'current' ? 'Сейчас' : node.state === 'passed' ? 'Пройдено' : node.state === 'stopped' ? 'Остановлено' : 'Закрыто';
              const marker = node.state === 'passed' ? '✓' : node.state === 'locked' ? '⌑' : node.id === 'Q0' ? 'Q0' : String(node.number ?? '');
              const nodeBody = (
                <>
                  <span className="map-node-marker" aria-hidden="true">{marker}</span>
                  <span className="map-node-detail">
                    <strong>{node.title}</strong>
                    <span>{node.summary}</span>
                    <em>{statusLabel}</em>
                  </span>
                </>
              );
              return (
                <li className={`map-node map-node-${node.state}`} key={node.id} style={{ '--map-index': index } as CSSProperties}>
                  {node.action ? (
                    <motion.button
                      className="map-node-button"
                      type="button"
                      aria-label={node.id === 'Q0' ? 'Перейти к знакомству Q0' : `Открыть задание: ${node.title}`}
                      onClick={node.action}
                      animate={node.state === 'current' && !reducedMotion ? { opacity: [1, 0.82, 1] } : undefined}
                      transition={node.state === 'current' && !reducedMotion ? { duration: 3.8, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 }}
                    >{nodeBody}</motion.button>
                  ) : <div className="map-node-static" role="group" tabIndex={0} aria-label={`${node.title}. ${statusLabel}. ${node.summary}`}>{nodeBody}</div>}
                </li>
              );
            })}
          </ol>
          <p className="map-footnote">Будущие шаги откроются по порядку. Карта показывает статус, но сама не выбирает задания.</p>
          <p className="ai-boundary-note">ИИ не выбирает задания и не меняет прогресс. В будущем он может появиться только в финальном ревью; сейчас реальных вызовов нет.</p>
        </section>
      )}

      {activeTab === 'home' && engineState && engineState.routeStatus === 'not_started' && (
        <section className="quest-card flow-card" id="q0" aria-labelledby="q0-title">
          <div className="quest-heading">
            <div>
              <p className="eyebrow">Q0 · ЗНАКОМСТВО</p>
              <h2 id="q0-title">Перед началом</h2>
            </div>
            <span className="quest-icon" aria-hidden="true">♡</span>
          </div>
          <p className="quest-copy">Имя и кличку можно пропустить. Проверка применимости и безопасности обязательна.</p>
          {engineState.q0Status === 'needs_clarification' && (
            <div className="notice notice-warn" role="status">
              Пока не хватает уверенного ответа. Уточните его или остановите маршрут — задание не начнётся.
            </div>
          )}

          {q0Step === 'applicability' ? (
            <div className="form-stack">
              <fieldset className="choice-group">
                <legend>Какой вариант подходит вашей ситуации?</legend>
                <label className="choice-card">
                  <input type="radio" name="applicability" value="applicable" checked={applicabilityDraft === 'applicable'} onChange={() => setApplicabilityDraft('applicable')} />
                  <span><strong>Профилактическое знакомство или ситуацию уже оценил ветеринар</strong><small>Подходит для учебного маршрута по текущему черновику.</small></span>
                </label>
                <label className="choice-card">
                  <input type="radio" name="applicability" value="not_applicable" checked={applicabilityDraft === 'not_applicable'} onChange={() => setApplicabilityDraft('not_applicable')} />
                  <span><strong>Есть проблема, которую ещё не оценил ветеринар</strong><small>Поведенческий маршрут не запускается.</small></span>
                </label>
                <label className="choice-card">
                  <input type="radio" name="applicability" value="unknown" checked={applicabilityDraft === 'unknown'} onChange={() => setApplicabilityDraft('unknown')} />
                  <span><strong>Не уверен(а)</strong><small>Мне нужно сначала уточнить, подходит ли маршрут.</small></span>
                </label>
              </fieldset>

              <div className="optional-profile">
                <p className="form-label">Необязательная карточка</p>
                <label>Ваше имя <span>можно пропустить</span>
                  <input value={profileDraft.ownerName} maxLength={80} onChange={(event) => setProfileDraft({ ...profileDraft, ownerName: event.target.value })} placeholder="Например, Саша" />
                </label>
                <label>Кличка питомца <span>можно пропустить</span>
                  <input value={profileDraft.petName} maxLength={80} onChange={(event) => setProfileDraft({ ...profileDraft, petName: event.target.value })} placeholder="Например, Мята" />
                </label>
              </div>
              <button className="primary-button full-button" type="button" disabled={!canInteract} onClick={submitApplicability}>
                {applicabilityDraft === 'applicable' ? 'Сохранить и продолжить' : 'Подтвердить ответ'} <span aria-hidden="true">→</span>
              </button>
            </div>
          ) : (
            <div className="form-stack">
              <fieldset className="choice-group">
                <legend>Нет ли сейчас причины срочно обратиться за помощью?</legend>
                <p className="field-hint">Этот прототип не оценивает здоровье. Если вы сомневаетесь, остановитесь и свяжитесь с ветеринарной клиникой.</p>
                <label className="choice-card">
                  <input type="radio" name="safety" value="clear" checked={safetyDraft === 'clear'} onChange={() => setSafetyDraft('clear')} />
                  <span><strong>Сейчас нет такой причины</strong><small>Я готов(а) посмотреть учебный маршрут.</small></span>
                </label>
                <label className="choice-card">
                  <input type="radio" name="safety" value="risk_reported" checked={safetyDraft === 'risk_reported'} onChange={() => setSafetyDraft('risk_reported')} />
                  <span><strong>Есть причина или я сомневаюсь</strong><small>Остановить маршрут и обратиться за помощью.</small></span>
                </label>
                <label className="choice-card">
                  <input type="radio" name="safety" value="unknown" checked={safetyDraft === 'unknown'} onChange={() => setSafetyDraft('unknown')} />
                  <span><strong>Не знаю</strong><small>Не переходить к заданию до уточнения.</small></span>
                </label>
              </fieldset>
              <div className="button-row">
                <button className="outline-button" type="button" onClick={() => setEditingApplicability(true)}>Назад</button>
                <button className="primary-button" type="button" disabled={!canInteract} onClick={submitSafety}>
                  Подтвердить ответ <span aria-hidden="true">→</span>
                </button>
              </div>
            </div>
          )}
          <p className="draft-warning">Учебный прототип · сценарий — исследовательский черновик, не ветеринарный протокол.</p>
        </section>
      )}

      {activeTab === 'home' && engineState && engineState.routeStatus === 'active' && (
        <>
          {currentStage && stepModalOpen && (
            <AnimatePresence initial={false}>
            <motion.div
              className="step-modal-backdrop"
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.18 }}
              onMouseDown={(event) => { if (event.target === event.currentTarget) closeStepModal(); }}
            >
            <motion.section
              className="step-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="active-task-title"
              tabIndex={-1}
              ref={stepDialogRef}
              data-testid="step-modal"
              initial={reducedMotion ? false : { opacity: 0, y: 22, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.99 }}
              transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 27 }}
            >
              <div className="step-dialog-toolbar">
                <span>ШАГ {stageOrder.indexOf(currentStage.id) + 1} ИЗ 4</span>
                <button className="dialog-close" type="button" aria-label="Закрыть задание" onClick={closeStepModal}>×</button>
              </div>
              <div className="step-dialog-scroll">
              <section className="quest-card flow-card active-task" aria-labelledby="active-task-title">
              <div className="quest-heading">
                <div>
                  <p className="eyebrow">{currentStage.id} · УЧЕБНЫЙ ЧЕРНОВИК</p>
                  <h2 id="active-task-title">{currentStage.title}</h2>
                </div>
                <span className="task-number">{stageOrder.indexOf(currentStage.id) + 1} / 4</span>
              </div>

              <div className="notice notice-warn">
                Этот экран показывает механику приложения. Текст этапа взят из исследовательского черновика и не подтверждён ветеринарным специалистом.
              </div>
              <div className="task-section">
                <p className="section-label">Черновое действие</p>
                <p>{currentStage.draftContent.instruction}</p>
                <p className="field-hint">Для этой демонстрации отметка ниже означает только действие владельца, а не результат для питомца.</p>
                <button
                  className={engineState.actionRecorded ? 'outline-button action-done' : 'outline-button'}
                  type="button"
                  disabled={!canInteract || engineState.actionRecorded}
                  onClick={() => dispatch({ type: 'ACTION_RECORDED', stageId: currentStage.id })}
                >
                  {engineState.actionRecorded ? 'Действие записано' : 'Отметить действие владельца'}
                </button>
              </div>

              <div className="task-section">
                <p className="section-label">Зачем это в черновике</p>
                <p>{currentStage.draftContent.rationale}</p>
              </div>

              <div className="task-section criterion-box">
                <p className="section-label">Критерий</p>
                <p>{currentStage.draftContent.criterion}</p>
                <small>Порог освоения навыка не настроен. Его статус останется «неизвестно».</small>
              </div>

              <div className="task-section">
                <div className="section-heading-row">
                  <div>
                    <p className="section-label">Свидетельства из черновика</p>
                    <p className="field-hint">Неизвестное остаётся неизвестным и не считается отрицательным результатом.</p>
                  </div>
                  <span className="evidence-count">{engineState.evidenceKinds.length} записано</span>
                </div>
                <div className="evidence-list">
                  {currentStage.candidateEvidenceKinds.map((kind, evidenceIndex) => {
                    const known = engineState.evidenceKinds.includes(kind);
                    const unknown = engineState.unknownEvidenceKinds.includes(kind);
                    const existingPhoto = currentStagePhotos.find((photo) => photo.evidenceKind === kind);
                    const isPhoto = photoKinds.has(kind);
                    const needsText = textEvidenceKinds.has(kind);
                    const draftKey = `${currentStage.id}:${kind}`;
                    return (
                              <motion.div
                        className="evidence-item"
                        data-testid={`evidence-${kind}`}
                        key={kind}
                        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={reducedMotion ? { duration: 0 } : { delay: evidenceIndex * 0.055, duration: 0.22 }}
                      >
                        <div className="evidence-title-row">
                          <strong>{evidenceLabels[kind]}</strong>
                          <span className={known ? 'evidence-status evidence-status-known' : unknown ? 'evidence-status' : 'evidence-status'}>
                            {known ? 'Записано' : unknown ? 'Неизвестно' : 'Не записано'}
                          </span>
                        </div>
                        {isPhoto ? (
                          existingPhoto ? (
                            <figure className="photo-preview">
                              {photoUrls[existingPhoto.id] && <img src={photoUrls[existingPhoto.id]} alt={evidenceLabels[kind]} />}
                              <figcaption>Сохранено локально · {existingPhoto.fileName}</figcaption>
                            </figure>
                          ) : (
                            <>
                              <label className="file-button">
                                <span>Добавить фото</span>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  aria-label={`Добавить: ${evidenceLabels[kind]}`}
                                  disabled={!canInteract}
                                  onChange={(event) => {
                                    uploadPhoto(currentStage.id, kind, event.currentTarget.files?.[0]);
                                    event.currentTarget.value = '';
                                  }}
                                />
                              </label>
                              <small className="field-hint">JPG, PNG или WebP · до 10 МБ. Используйте синтетические изображения; не фотографируйте кошку во время туалета. Фото не отправляется в сеть.</small>
                            </>
                          )
                        ) : known ? (
                          <p className="evidence-value">{lastEvidenceValue(engineState, kind)}</p>
                        ) : needsText ? (
                          <div className="evidence-input-group">
                            <label className="visually-hidden" htmlFor={`evidence-${kind}`}>{evidenceLabels[kind]}</label>
                            <textarea
                              id={`evidence-${kind}`}
                              rows={2}
                              maxLength={500}
                              value={evidenceDrafts[draftKey] ?? ''}
                              disabled={!canInteract}
                              placeholder="Короткая запись. Укажите только то, что известно."
                              onChange={(event) => setEvidenceDrafts({ ...evidenceDrafts, [draftKey]: event.target.value })}
                            />
                            <div className="button-row evidence-actions">
                              <button className="outline-button" type="button" disabled={!canInteract || !evidenceDrafts[draftKey]?.trim()} onClick={() => recordEvidence(currentStage.id, kind, evidenceDrafts[draftKey])}>Сохранить запись</button>
                              <button className="text-button" type="button" disabled={!canInteract} onClick={() => recordEvidence(currentStage.id, kind, 'Пока неизвестно', true)}>Пока неизвестно</button>
                            </div>
                          </div>
                        ) : (
                          <div className="button-row evidence-actions">
                            <button className="outline-button" type="button" disabled={!canInteract || known} onClick={() => recordEvidence(currentStage.id, kind, 'Отмечено владельцем')}>Добавить учебную отметку</button>
                            <button className="text-button" type="button" disabled={!canInteract || unknown} onClick={() => recordEvidence(currentStage.id, kind, 'Пока неизвестно', true)}>Пока неизвестно</button>
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </div>
              </div>

              {engineState.stageStatus === 'observing' && engineState.waitUntil !== null && (
                <div className="notice notice-warn" role="status">
                  Ожидание сохранено до {friendlyTime(engineState.waitUntil)}. Ранняя проверка не считается неуспехом.
                  <button className="text-button" type="button" onClick={() => dispatch({ type: 'WAIT_TICKED', stageId: currentStage.id })}>Проверить ожидание</button>
                </div>
              )}
              {engineState.stageStatus === 'awaiting_evidence' && (
                <div className="notice notice-warn" role="status">Этап остаётся открытым. Добавьте недостающее известное свидетельство или оставьте его неизвестным.</div>
              )}
              {engineState.stageStatus === 'awaiting_policy' && (
                <div className="notice notice-warn" role="status">Дальнейший переход не настроен и не будет выбран автоматически.</div>
              )}

              <div className="educational-policy-note">
                <strong>Демонстрационный переход</strong>
                <span>Проверяет только наличие отметок из черновика. Это тестовый порог, он не оценивает навык и не является рекомендацией.</span>
              </div>
              <button
                className="primary-button full-button"
                type="button"
                disabled={!canInteract || !engineState.actionRecorded || currentStage.candidateEvidenceKinds.some((kind) => !engineState.evidenceKinds.includes(kind))}
                onClick={() => continueEducationalStage(currentStage.id)}
              >
                Продолжить учебный маршрут <span aria-hidden="true">→</span>
              </button>
              <p className="transition-hint">Для обычного перехода нужны действие владельца и все кандидатные свидетельства. Остановка доступна всегда.</p>
              <div className="safety-bar" role="note">
                <p>Если появилась срочная причина обратиться за помощью, остановите маршрут и свяжитесь с ветеринарной клиникой.</p>
                <button className="danger-button" type="button" disabled={!canInteract} onClick={() => dispatch({ type: 'SAFETY_CHECKED', safety: 'risk_reported' })}>Нужна помощь — остановить</button>
              </div>
              <button className="text-button stop-link" type="button" disabled={!canInteract} onClick={() => dispatch({ type: 'STOP_REQUESTED' })}>Остановить маршрут</button>
              </section>
              </div>
            </motion.section>
            </motion.div>
            </AnimatePresence>
          )}
        </>
      )}

      {activeTab === 'home' && engineState && (engineState.routeStatus === 'completed' || engineState.routeStatus === 'stopped') && (
        <section className="quest-card flow-card outcome-card" aria-labelledby="outcome-title">
          <p className="eyebrow">ИТОГ МАРШРУТА</p>
          <h2 id="outcome-title">{engineState.routeStatus === 'completed' ? 'Учебный маршрут завершён' : 'Маршрут остановлен'}</h2>
          <div className="outcome-grid">
            <div><span>Маршрут</span><strong>{engineState.routeStatus === 'completed' ? 'Завершён' : 'Остановлен'}</strong></div>
            <div><span>Навык</span><strong>{engineState.skillStatus === 'unknown' ? 'Неизвестно' : engineState.skillStatus === 'achieved' ? 'Освоен по критерию движка' : engineState.skillStatus === 'partial' ? 'Частичное освоение' : 'Не освоен по критерию движка'}</strong></div>
            <div><span>Ревью</span><strong>{reviewStatusText[engineState.reviewStatus]}</strong></div>
          </div>
          <div className="notice notice-warn">
            Прохождение этого учебного сценария не подтверждает навык. Достижение не присвоено, поскольку критерий освоения не утверждён.
          </div>
          {engineState.stopReason === 'risk_reported' && (
            <p className="safety-copy">Не ждите фото, таймер или итоговое ревью. Обратитесь в ветеринарную клинику, если считаете, что питомцу нужна срочная помощь.</p>
          )}
          {engineState.stopReason === 'not_applicable' && (
            <p className="safety-copy">По выбранному ответу этот учебный маршрут не подходит. Задание не запускалось.</p>
          )}
          {engineState.stopReason === 'user' && <p className="field-hint">Маршрут остановлен по вашему выбору.</p>}
          <p className="field-hint">Прогресс маршрута и статус навыка не зависят от ревью.</p>
        </section>
      )}

      {activeTab === 'home' && engineState && (engineState.routeStatus === 'completed' || engineState.routeStatus === 'stopped') && (
        <section id="final-review-section" className="quest-card flow-card review-card" aria-labelledby="review-title" data-testid="final-review">
          <p className="eyebrow">ФИНАЛЬНЫЙ ЭТАП</p>
          <h2 id="review-title">Итоговое ревью</h2>
          <p className="quest-copy">Выберите, что показать. Отказ от внешней передачи не меняет маршрут или локальные данные.</p>

          {/* REAL AI PLACEHOLDER: no provider adapter, request, or fallback to a fabricated result exists. */}
          <div className="review-mode unavailable-review" data-testid="real-review-unavailable">
            <div>
              <h3>Реальное ИИ-ревью не подключено</h3>
              <p><strong>Реальное ИИ-ревью не подключено; данные не отправляются.</strong> Доступ к API не настроен, реальный вызов не проверен. В будущем, только после отдельного согласия, ревью могло бы рассмотреть накопленные фотографии и записи и собрать черновик сильных сторон, зон внимания и неизвестных. Оно не выбирает задания, не меняет прогресс, не присваивает достижение, не диагностирует и не назначает лечение.</p>
              <p className="field-hint">Внешняя передача может быть включена только после проверки API и отдельного согласия перед отправкой.</p>
            </div>
            <span className="status-pill">Не подключено</span>
          </div>

          <div className="review-choice">
            <div>
              <h3>Учебный пример</h3>
              <p>Показывает формат отчёта на синтетическом наборе критериев и свидетельств. Данные вашего маршрута и фотографии не используются.</p>
            </div>
            <div className="button-row">
              {/* EDUCATIONAL AI PLACEHOLDER: opens a static synthetic example; it never calls a model. */}
              <button
                className="primary-button"
                type="button"
                disabled={!canInteract || engineState.reviewStatus === 'pending' || Boolean(educationalReview)}
                onClick={showEducationalReview}
              >
                {educationalReview ? 'Учебный пример открыт' : 'Посмотреть учебный пример'}
              </button>
              <button
                className="outline-button"
                type="button"
                disabled={!canInteract || engineState.reviewStatus === 'pending' || engineState.reviewStatus === 'declined' || Boolean(educationalReview)}
                onClick={declineExternalReview}
              >
                Не передавать данные
              </button>
            </div>
          </div>

          {engineState.reviewStatus === 'pending' && <p className="notice notice-warn" role="status">Ревью ожидает результата. Повторный запрос заблокирован.</p>}
          {engineState.reviewStatus === 'declined' && <p className="notice" role="status">Вы отказались от внешней передачи. Маршрут и локальная история сохранены.</p>}
          {engineState.reviewStatus === 'failed' && <p className="notice notice-warn" role="alert">Ревью завершилось ошибкой. Прогресс маршрута сохранён; можно выбрать учебный пример без передачи данных.</p>}

          {educationalReview && (
            <motion.article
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
              <p className="field-hint">Статусы разделов получены из проверенных статусов критериев. Структурная проверка не доказывает истинность распознавания.</p>
            </motion.article>
          )}
        </section>
      )}

      {activeTab === 'home' && engineState && engineState.routeStatus === 'not_started' && engineState.stopReason === null && engineState.safety === 'risk_reported' && (
        <section className="quest-card flow-card outcome-card" role="status">
          <h2>Маршрут не начат</h2>
          <p>Если питомцу может требоваться срочная помощь, остановите учебный сценарий и свяжитесь с ветеринарной клиникой.</p>
        </section>
      )}

      {activeTab === 'journal' && (
        <JournalAlbum entries={albumEntries} />
      )}

      {activeTab === 'home' && engineState && engineState.routeStatus !== 'not_started' && (
        <section className="privacy-panel" aria-label="Информация о данных">
          <span>Версия сценария: {engineState.questVersion}</span>
          <span>Локальных событий: {engineState.events.length}</span>
          <span>Фотографий на устройстве: {photos.length}</span>
        </section>
      )}

      <footer className="site-footer">
        <span>Бережно к питомцу, шаг за шагом</span>
        <button className="text-button" type="button" onClick={resetLocalData} disabled={busy || resetting}>Удалить локальные данные</button>
      </footer>
    </main>
    </MotionConfig>
  );
}
