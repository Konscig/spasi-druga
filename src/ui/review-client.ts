import { syntheticReviewCriteria } from '../review/criteria';
import type { ModelPricing, ReviewCostBreakdown } from '../review/image-cost';
import {
  MAX_EVIDENCE_TEXT_LENGTH,
  MAX_PHOTO_BYTES,
  MAX_REVIEW_EVIDENCE,
  MAX_REVIEW_PHOTOS,
  MAX_TOTAL_EVIDENCE_TEXT_LENGTH,
  validateReviewContext,
} from '../review/context';
import type { ReviewReport } from '../review/contract';
import {
  reviewRequestSchema,
  toReviewContext,
  type ReviewRequest,
  type ReviewRequestEvidence,
} from '../review/request';
import type { QuestEngineState } from '../domain/engine';
import type { QuestContent } from '../domain/quest';
import type { StoredPhoto } from '../storage/indexed-db';

export type ReviewHealthState =
  | { status: 'checking' }
  | { status: 'available'; model: string | null; pricing?: ModelPricing | null }
  | { status: 'unavailable' }
  | { status: 'unreachable' };

export type RealReviewProvenance = {
  provider?: string;
  model: string;
  requestedModel?: string;
  promptVersion?: string;
  questVersion?: string;
  snapshotId: string;
  timestamp?: string;
  requestId?: string | null;
  responseFormat?: string;
  latencyMs: number;
  usage?: Record<string, number>;
  finishReason?: string | null;
  photosSent?: number;
  evidenceCount?: number;
  criteriaCount?: number;
  cost?: ReviewCostBreakdown;
};

export type RealReviewResponse = {
  status: 'ok';
  mode: 'real_ai';
  report: ReviewReport;
  provenance: RealReviewProvenance;
};

export type StoredRealReview = {
  snapshotId: string;
  questVersion: string;
  report: ReviewReport;
  provenance: RealReviewProvenance;
  savedAt: string;
};

export type RealReviewErrorInfo = {
  code: string;
  message: string;
};

export class ReviewRequestBuildError extends Error {
  readonly code = 'invalid_request';

  constructor(message: string) {
    super(message);
    this.name = 'ReviewRequestBuildError';
  }
}

export class RealReviewClientError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'RealReviewClientError';
    this.code = code;
  }
}

export const REAL_REVIEW_STORAGE_KEY = 'spasi-druga-real-review-v1';
export const REAL_REVIEW_CLIENT_TIMEOUT_MS = 75_000;

const allowedPhotoTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const evidenceIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const isoDateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const reviewStatuses = new Set(['supported', 'needs_improvement', 'insufficient']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function parseModelPricingValue(value: unknown): ModelPricing | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  if (value.currency !== 'RUB') return undefined;
  const input = value.inputPerMillionRub;
  const output = value.outputPerMillionRub;
  const source = value.source;
  if (typeof input !== 'number' || !Number.isFinite(input) || input < 0) return undefined;
  if (typeof output !== 'number' || !Number.isFinite(output) || output < 0) return undefined;
  if (source !== 'env' && source !== 'model_catalog') return undefined;
  return {
    currency: 'RUB',
    inputPerMillionRub: input,
    outputPerMillionRub: output,
    source,
  };
}

function parseNullableNonNegativeNumber(value: unknown): number | null | undefined {
  if (value === null) return null;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  return undefined;
}

function parseReviewCostBreakdown(value: unknown): ReviewCostBreakdown | undefined {
  if (!isRecord(value)) return undefined;
  if (value.currency !== 'RUB') return undefined;
  const pricing = 'pricing' in value ? parseModelPricingValue(value.pricing) : null;
  if (pricing === undefined) return undefined;
  if (typeof value.estimatedImageTokens !== 'number' || !Number.isFinite(value.estimatedImageTokens) || value.estimatedImageTokens < 0) {
    return undefined;
  }
  const promptTokens = parseNullableNonNegativeNumber(value.promptTokens);
  const completionTokens = parseNullableNonNegativeNumber(value.completionTokens);
  const totalTokens = parseNullableNonNegativeNumber(value.totalTokens);
  const inputCostRub = parseNullableNonNegativeNumber(value.inputCostRub);
  const outputCostRub = parseNullableNonNegativeNumber(value.outputCostRub);
  const estimatedImageInputCostRub = parseNullableNonNegativeNumber(value.estimatedImageInputCostRub);
  const estimatedTextInputCostRub = parseNullableNonNegativeNumber(value.estimatedTextInputCostRub);
  const totalCostRub = parseNullableNonNegativeNumber(value.totalCostRub);
  if (
    promptTokens === undefined
    || completionTokens === undefined
    || totalTokens === undefined
    || inputCostRub === undefined
    || outputCostRub === undefined
    || estimatedImageInputCostRub === undefined
    || estimatedTextInputCostRub === undefined
    || totalCostRub === undefined
  ) {
    return undefined;
  }
  return {
    currency: 'RUB',
    pricing,
    estimatedImageTokens: value.estimatedImageTokens,
    promptTokens,
    completionTokens,
    totalTokens,
    inputCostRub,
    outputCostRub,
    estimatedImageInputCostRub,
    estimatedTextInputCostRub,
    totalCostRub,
  };
}

export function buildReviewSnapshotId(state: QuestEngineState | null): string | null {
  if (!state) return null;
  if (state.routeStatus !== 'completed' && state.routeStatus !== 'stopped') return null;

  // Review events and blocked review commands must not change the snapshot id,
  // otherwise a pending request would become stale as soon as REVIEW_REQUESTED
  // is recorded in the event stream.
  const lastRelevant = [...state.events].reverse().find((event) => (
    !event.type.startsWith('review_') && event.type !== 'command_blocked'
  ));
  const raw = [
    'sdr1',
    state.questId,
    state.questVersion,
    state.routeStatus,
    state.skillStatus,
    lastRelevant?.id ?? 'none',
    lastRelevant?.at ?? 'none',
  ].join(':');
  return raw.slice(0, 128);
}

function normalizedIsoTime(value: unknown): string | undefined {
  return typeof value === 'string' && isoDateTimePattern.test(value) ? value : undefined;
}

function resolveEvidenceId(eventId: string, rawEvidenceId: unknown, seen: Set<string>): string {
  const preferred = typeof rawEvidenceId === 'string' ? rawEvidenceId.trim() : '';
  const candidates = [preferred, eventId, `${eventId}-ev`];
  for (const candidate of candidates) {
    if (evidenceIdPattern.test(candidate) && !seen.has(candidate)) return candidate;
  }
  const base = evidenceIdPattern.test(eventId) ? eventId : 'evt';
  let counter = 1;
  while (counter < 1000) {
    const suffix = `-${counter}`;
    const candidate = `${base.slice(0, 64 - suffix.length)}${suffix}`;
    if (!seen.has(candidate)) return candidate;
    counter += 1;
  }
  return `${base.slice(0, 60)}-x`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('photo_read_failed'));
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('photo_read_failed'));
    };
    reader.readAsDataURL(blob);
  });
}

type CollectedReviewRecord = {
  event: QuestEngineState['events'][number];
  kind: string;
  unknown: boolean;
  text: string | undefined;
  stageId: string | undefined;
  observedAt: string | undefined;
  storedPhoto: StoredPhoto | undefined;
  photo: StoredPhoto | undefined;
};

function collectReviewRecords(state: QuestEngineState, photos: StoredPhoto[]): CollectedReviewRecord[] {
  return state.events
    .filter((event) => event.type === 'evidence_recorded')
    .map((event) => {
      const rawKind = typeof event.data.kind === 'string' ? event.data.kind.trim() : '';
      const kind = rawKind.slice(0, 64);
      const unknown = event.data.unknown === true;
      const rawValue = typeof event.data.value === 'string' ? event.data.value.trim() : '';
      const text = !unknown && rawValue ? rawValue.slice(0, MAX_EVIDENCE_TEXT_LENGTH) : undefined;
      const rawStageId = typeof event.data.stageId === 'string' ? event.data.stageId.trim() : '';
      const stageId = rawStageId && rawStageId.length <= 16 ? rawStageId : undefined;
      const observedAt = normalizedIsoTime(event.at);
      const rawEvidenceId = typeof event.data.evidenceId === 'string' ? event.data.evidenceId : '';
      const storedPhoto = rawEvidenceId ? photos.find((photo) => photo.id === rawEvidenceId) : undefined;
      const photo = !unknown
        && storedPhoto
        && allowedPhotoTypes.has(storedPhoto.mimeType)
        && storedPhoto.blob.size > 0
        && storedPhoto.blob.size <= MAX_PHOTO_BYTES
        ? storedPhoto
        : undefined;
      return { event, kind, unknown, text, stageId, observedAt, storedPhoto, photo };
    })
    .filter((record) => record.kind.length > 0)
    .slice(-MAX_REVIEW_EVIDENCE);
}

function selectReviewPhotoIndexes(records: CollectedReviewRecord[]): Set<number> {
  const selectedPhotoIndexes = new Set<number>();
  const seenPhotoIds = new Set<string>();
  for (let index = records.length - 1; index >= 0 && selectedPhotoIndexes.size < MAX_REVIEW_PHOTOS; index -= 1) {
    const photo = records[index].photo;
    if (!photo || seenPhotoIds.has(photo.id)) continue;
    seenPhotoIds.add(photo.id);
    selectedPhotoIndexes.add(index);
  }
  return selectedPhotoIndexes;
}

export type ReviewComposition = {
  photoNames: string[];
  excludedPhotoNames: string[];
  evidenceCount: number;
};

/**
 * Mirrors the outgoing payload selection so the consent screen can name the
 * exact photos and evidence count without sending anything.
 */
export function summarizeRealReviewComposition(
  state: QuestEngineState,
  photos: StoredPhoto[],
): ReviewComposition {
  if (state.routeStatus !== 'completed' && state.routeStatus !== 'stopped') {
    return { photoNames: [], excludedPhotoNames: [], evidenceCount: 0 };
  }
  const records = collectReviewRecords(state, photos);
  const selectedPhotoIndexes = selectReviewPhotoIndexes(records);
  const photoNames: string[] = [];
  const excludedPhotoNames: string[] = [];
  records.forEach((record, index) => {
    if (record.unknown || !record.storedPhoto) return;
    if (selectedPhotoIndexes.has(index) && record.photo) {
      photoNames.push(record.storedPhoto.fileName);
    } else {
      excludedPhotoNames.push(record.storedPhoto.fileName);
    }
  });

  let evidenceCount = 0;
  let totalTextLength = 0;
  records.forEach((record, index) => {
    let text: string | undefined;
    if (record.text) {
      const remaining = MAX_TOTAL_EVIDENCE_TEXT_LENGTH - totalTextLength;
      if (remaining > 0) {
        const candidate = record.text.slice(0, Math.min(MAX_EVIDENCE_TEXT_LENGTH, remaining)).trim();
        if (candidate) {
          text = candidate;
          totalTextLength += candidate.length;
        }
      }
    }
    if (!text && !selectedPhotoIndexes.has(index)) return;
    if (evidenceCount >= MAX_REVIEW_EVIDENCE) return;
    evidenceCount += 1;
  });

  return { photoNames, excludedPhotoNames, evidenceCount };
}

export async function buildRealReviewRequest(
  state: QuestEngineState,
  photos: StoredPhoto[],
  quest: QuestContent,
): Promise<ReviewRequest> {
  const snapshotId = buildReviewSnapshotId(state);
  if (!snapshotId) {
    throw new ReviewRequestBuildError('Ревью доступно только после завершения или остановки маршрута.');
  }
  if (state.routeStatus !== 'completed' && state.routeStatus !== 'stopped') {
    throw new ReviewRequestBuildError('Ревью доступно только после завершения или остановки маршрута.');
  }

  const records = collectReviewRecords(state, photos);
  const selectedPhotoIndexes = selectReviewPhotoIndexes(records);

  const photoDataUrls = new Map<number, string>();
  await Promise.all(Array.from(selectedPhotoIndexes).map(async (index) => {
    const photo = records[index].photo;
    if (!photo) return;
    try {
      const dataUrl = await blobToDataUrl(photo.blob);
      if (/^data:image\/(?:jpeg|png|webp);base64,/.test(dataUrl)) {
        photoDataUrls.set(index, dataUrl);
      }
    } catch {
      // An unreadable photo is simply not sent; text and other evidence remain usable.
    }
  }));

  const evidence: ReviewRequestEvidence[] = [];
  const seenIds = new Set<string>();
  let totalTextLength = 0;

  records.forEach((record, index) => {
    let text: string | undefined;
    if (record.text) {
      const remaining = MAX_TOTAL_EVIDENCE_TEXT_LENGTH - totalTextLength;
      if (remaining > 0) {
        const candidate = record.text.slice(0, Math.min(MAX_EVIDENCE_TEXT_LENGTH, remaining)).trim();
        if (candidate) {
          text = candidate;
          totalTextLength += candidate.length;
        }
      }
    }
    const photoDataUrl = photoDataUrls.get(index);
    if (!text && !photoDataUrl) return;
    if (evidence.length >= MAX_REVIEW_EVIDENCE) return;

    const id = resolveEvidenceId(record.event.id, record.event.data.evidenceId, seenIds);
    seenIds.add(id);
    evidence.push({
      id,
      kind: record.kind,
      ...(record.stageId ? { stageId: record.stageId } : {}),
      ...(record.observedAt ? { observedAt: record.observedAt } : {}),
      ...(text ? { text } : {}),
      ...(photoDataUrl ? { photoDataUrl } : {}),
    });
  });

  const candidateRequest = {
    consent: true as const,
    questVersion: quest.version,
    snapshotId,
    routeStatus: state.routeStatus,
    criteria: syntheticReviewCriteria,
    evidence,
  };

  const parsed = reviewRequestSchema.safeParse(candidateRequest);
  if (!parsed.success) {
    throw new ReviewRequestBuildError('Не удалось собрать запрос ревью: данные не прошли локальную проверку.');
  }
  const contextValidation = validateReviewContext(toReviewContext(parsed.data));
  if (!contextValidation.success) {
    throw new ReviewRequestBuildError('Не удалось подготовить контекст ревью: проверьте свидетельства.');
  }
  return parsed.data;
}

function parseReviewReport(value: unknown): ReviewReport | null {
  if (!isRecord(value)) return null;
  if (!isStringArray(value.strengths) || !isStringArray(value.improvements) || !isStringArray(value.unknowns)) {
    return null;
  }
  if (typeof value.summary !== 'string' || !Array.isArray(value.criteria)) return null;
  const criteria = [];
  for (const item of value.criteria) {
    if (!isRecord(item)) return null;
    if (typeof item.criterion_id !== 'string' || !Array.isArray(item.evidence_ids)) return null;
    if (!item.evidence_ids.every((id) => typeof id === 'string')) return null;
    if (typeof item.status !== 'string' || !reviewStatuses.has(item.status)) return null;
    if (typeof item.explanation !== 'string') return null;
    criteria.push({
      criterion_id: item.criterion_id,
      evidence_ids: item.evidence_ids as string[],
      status: item.status as 'supported' | 'needs_improvement' | 'insufficient',
      explanation: item.explanation,
    });
  }
  return {
    criteria,
    strengths: value.strengths,
    improvements: value.improvements,
    unknowns: value.unknowns,
    summary: value.summary,
  };
}

function parseProvenance(value: unknown): RealReviewProvenance | null {
  if (!isRecord(value)) return null;
  if (typeof value.snapshotId !== 'string' || !value.snapshotId.trim()) return null;
  if (typeof value.model !== 'string' || !value.model.trim()) return null;
  if (typeof value.latencyMs !== 'number' || !Number.isFinite(value.latencyMs) || value.latencyMs < 0) return null;

  const usage = isRecord(value.usage)
    ? Object.fromEntries(Object.entries(value.usage).filter((entry): entry is [string, number] => (
      typeof entry[1] === 'number' && Number.isFinite(entry[1])
    )))
    : undefined;
  const cost = value.cost === undefined || value.cost === null
    ? undefined
    : parseReviewCostBreakdown(value.cost);

  return {
    snapshotId: value.snapshotId,
    model: value.model,
    latencyMs: value.latencyMs,
    ...(typeof value.provider === 'string' ? { provider: value.provider } : {}),
    ...(typeof value.requestedModel === 'string' ? { requestedModel: value.requestedModel } : {}),
    ...(typeof value.promptVersion === 'string' ? { promptVersion: value.promptVersion } : {}),
    ...(typeof value.questVersion === 'string' ? { questVersion: value.questVersion } : {}),
    ...(typeof value.timestamp === 'string' ? { timestamp: value.timestamp } : {}),
    ...(typeof value.requestId === 'string' || value.requestId === null ? { requestId: value.requestId } : {}),
    ...(typeof value.responseFormat === 'string' ? { responseFormat: value.responseFormat } : {}),
    ...(usage ? { usage } : {}),
    ...(typeof value.finishReason === 'string' || value.finishReason === null ? { finishReason: value.finishReason } : {}),
    ...(typeof value.photosSent === 'number' && Number.isFinite(value.photosSent) ? { photosSent: value.photosSent } : {}),
    ...(typeof value.evidenceCount === 'number' && Number.isFinite(value.evidenceCount) ? { evidenceCount: value.evidenceCount } : {}),
    ...(typeof value.criteriaCount === 'number' && Number.isFinite(value.criteriaCount) ? { criteriaCount: value.criteriaCount } : {}),
    ...(cost ? { cost } : {}),
  };
}

function parseSuccessBody(value: unknown): RealReviewResponse | null {
  if (!isRecord(value) || value.status !== 'ok' || value.mode !== 'real_ai') return null;
  const report = parseReviewReport(value.report);
  const provenance = parseProvenance(value.provenance);
  if (!report || !provenance) return null;
  return { status: 'ok', mode: 'real_ai', report, provenance };
}

export function humanReviewErrorMessage(code: string): string {
  const messages: Record<string, string> = {
    consent_required: 'Нужно явное согласие на отправку данных.',
    invalid_request: 'Не удалось собрать корректный запрос ревью.',
    invalid_context: 'Контекст критериев или свидетельств не прошёл проверку.',
    invalid_photo: 'Фото не прошло проверку формата или размера.',
    provider_not_configured: 'Серверный ИИ не настроен. Разбор сейчас недоступен.',
    provider_timeout: 'Превышено время ожидания ответа GigaChat. Попробуйте ещё раз.',
    provider_network_error: 'Нет сетевого доступа к GigaChat. Попробуйте ещё раз позже.',
    provider_unauthorized: 'Провайдер отклонил авторизацию. Нужна проверка серверного ключа.',
    provider_forbidden: 'Доступ к модели запрещён.',
    provider_rate_limited: 'Превышен лимит запросов к GigaChat. Попробуйте позже.',
    provider_bad_request: 'Провайдер отклонил параметры запроса.',
    provider_not_found: 'Модель или ресурс у провайдера не найдены.',
    provider_validation_error: 'Провайдер отклонил запрос при проверке параметров.',
    provider_http_error: 'Провайдер вернул ошибку. Попробуйте ещё раз позже.',
    provider_response_too_large: 'Ответ модели оказался слишком большим.',
    provider_invalid_json: 'Провайдер вернул некорректный ответ.',
    provider_invalid_completion: 'Ответ провайдера пришёл в неожиданном формате.',
    provider_invalid_response_json: 'Модель вернула ответ не в формате JSON.',
    provider_truncated_response: 'Ответ модели оборвался по лимиту длины.',
    review_validation_failed: 'Ответ модели не прошёл проверку. Повторите попытку.',
    internal_error: 'Внутренняя ошибка сервера ревью. Попробуйте ещё раз.',
    network_error: 'Не удалось связаться с сервером ревью. Проверьте, что сервер запущен.',
    invalid_response: 'Сервер вернул некорректный ответ. Повторите попытку.',
  };
  return messages[code] ?? 'Не удалось получить ревью. Попробуйте ещё раз.';
}

export function normalizeRealReviewError(error: unknown, timedOut = false): RealReviewErrorInfo {
  if (error instanceof RealReviewClientError) {
    return { code: error.code, message: error.message };
  }
  if (error instanceof ReviewRequestBuildError) {
    return { code: error.code, message: error.message };
  }
  if (timedOut) {
    return { code: 'provider_timeout', message: humanReviewErrorMessage('provider_timeout') };
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return { code: 'network_error', message: humanReviewErrorMessage('network_error') };
  }
  if (error instanceof TypeError) {
    return { code: 'network_error', message: humanReviewErrorMessage('network_error') };
  }
  return { code: 'internal_error', message: humanReviewErrorMessage('internal_error') };
}

export async function fetchReviewHealth(signal?: AbortSignal): Promise<ReviewHealthState> {
  const response = await fetch('/api/health', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) return { status: 'unreachable' };
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { status: 'unreachable' };
  }
  if (!isRecord(body) || body.status !== 'ok' || !isRecord(body.provider)) {
    return { status: 'unreachable' };
  }
  const configured = body.provider.configured === true;
  const apiKeyConfigured = body.provider.apiKeyConfigured === true;
  if (!configured || !apiKeyConfigured) return { status: 'unavailable' };
  const pricing = 'pricing' in body.provider
    ? parseModelPricingValue(body.provider.pricing)
    : undefined;
  return {
    status: 'available',
    model: typeof body.provider.model === 'string' ? body.provider.model : null,
    ...(pricing !== undefined ? { pricing } : {}),
  };
}

export async function requestRealReview(
  request: ReviewRequest,
  signal?: AbortSignal,
): Promise<RealReviewResponse> {
  let response: Response;
  try {
    response = await fetch('/api/review', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(request),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new RealReviewClientError('network_error', humanReviewErrorMessage('network_error'));
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new RealReviewClientError(
      'invalid_response',
      response.ok
        ? humanReviewErrorMessage('invalid_response')
        : humanReviewErrorMessage('internal_error'),
    );
  }

  if (isRecord(body) && body.status === 'error') {
    const code = isRecord(body.error) && typeof body.error.code === 'string'
      ? body.error.code
      : 'internal_error';
    throw new RealReviewClientError(code, humanReviewErrorMessage(code));
  }
  if (!response.ok) {
    throw new RealReviewClientError('internal_error', humanReviewErrorMessage('internal_error'));
  }

  const parsed = parseSuccessBody(body);
  if (!parsed) {
    throw new RealReviewClientError('review_validation_failed', humanReviewErrorMessage('review_validation_failed'));
  }
  return parsed;
}

export function loadStoredRealReview(): StoredRealReview | null {
  try {
    const raw = window.localStorage.getItem(REAL_REVIEW_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (typeof parsed.snapshotId !== 'string' || !parsed.snapshotId.trim()) return null;
    if (typeof parsed.questVersion !== 'string' || !parsed.questVersion.trim()) return null;
    if (typeof parsed.savedAt !== 'string') return null;
    const report = parseReviewReport(parsed.report);
    const provenance = parseProvenance(parsed.provenance);
    if (!report || !provenance) return null;
    if (provenance.snapshotId !== parsed.snapshotId) return null;
    return {
      snapshotId: parsed.snapshotId,
      questVersion: parsed.questVersion,
      report,
      provenance,
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function saveStoredRealReview(record: StoredRealReview): boolean {
  try {
    window.localStorage.setItem(REAL_REVIEW_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredRealReview(): void {
  try {
    window.localStorage.removeItem(REAL_REVIEW_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions; the in-memory report is still not restored after reload.
  }
}
