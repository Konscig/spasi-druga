/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  commentJsonSchema,
  commentRequestSchema,
  parseCommentModelResponse,
  type CommentEvidenceKind,
  type CommentRequest,
  type CommentStepId,
} from '../src/review/comment';
import { buildCommentPayload } from './comment-context';
import {
  chatCompletion,
  loadProviderConfig,
  ProviderError,
  type ProviderConfig,
  type ProviderErrorCode,
  type TokenUsage,
} from './providers/cloudru-gigachat';
import type { ReviewLogger } from './review-service';

export const COMMENT_PROMPT_VERSION = 'coach-v1';
export const DEFAULT_COMMENT_CACHE_TTL_MS = 45 * 60 * 1000;
export const MAX_COMMENT_CACHE_ENTRIES = 128;

let cachedCoachPrompt: string | null = null;

export function loadCoachPrompt(): string {
  if (cachedCoachPrompt !== null) return cachedCoachPrompt;
  cachedCoachPrompt = readFileSync(
    fileURLToPath(new URL('../prompts/coach.md', import.meta.url)),
    'utf8',
  ).trim();
  return cachedCoachPrompt;
}

export type CommentServiceDeps = {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  perfNow?: () => number;
  nowMs?: () => number;
  logger?: ReviewLogger;
  promptText?: string;
  providerConfig?: ProviderConfig;
  timeoutMs?: number;
  maxTokens?: number;
  temperature?: number;
  cacheTtlMs?: number;
};

export type CommentProvenance = {
  provider: 'cloudru_gigachat';
  model: string;
  requestedModel: string;
  promptVersion: string;
  stepId: CommentStepId;
  evidenceKind?: CommentEvidenceKind;
  timestamp: string;
  requestId: string | null;
  latencyMs: number;
  usage: TokenUsage;
};

export type CommentSuccessResponse = {
  status: 'ok';
  mode: 'real_ai';
  text: string;
  provenance: CommentProvenance;
};

export type CommentErrorCode =
  | 'invalid_request'
  | 'provider_not_configured'
  | 'provider_timeout'
  | 'provider_network_error'
  | 'provider_unauthorized'
  | 'provider_forbidden'
  | 'provider_rate_limited'
  | 'provider_bad_request'
  | 'provider_not_found'
  | 'provider_validation_error'
  | 'provider_http_error'
  | 'provider_response_too_large'
  | 'provider_invalid_json'
  | 'provider_invalid_completion'
  | 'provider_invalid_response_json'
  | 'provider_truncated_response'
  | 'comment_validation_failed'
  | 'internal_error';

export type CommentErrorResponse = {
  status: 'error';
  mode: 'real_ai';
  error: {
    code: CommentErrorCode;
    message: string;
  };
};

export type CommentServiceResult = {
  httpStatus: number;
  body: CommentSuccessResponse | CommentErrorResponse;
};

export type CommentProcessor = {
  handle: (rawInput: unknown, overrides?: CommentServiceDeps) => Promise<CommentServiceResult>;
  clearCache: () => void;
  cacheSize: () => number;
};

const errorMessages: Record<CommentErrorCode, string> = {
  invalid_request: 'Некорректный запрос комментария.',
  provider_not_configured: 'Серверный провайдер ИИ не настроен.',
  provider_timeout: 'Превышено время ожидания ответа ИИ.',
  provider_network_error: 'Нет сетевого доступа к провайдеру ИИ.',
  provider_unauthorized: 'Провайдер отклонил авторизацию.',
  provider_forbidden: 'Доступ к модели запрещён.',
  provider_rate_limited: 'Превышен лимит запросов к провайдеру.',
  provider_bad_request: 'Провайдер отклонил параметры запроса.',
  provider_not_found: 'Ресурс или модель у провайдера не найдены.',
  provider_validation_error: 'Провайдер отклонил запрос при валидации.',
  provider_http_error: 'Провайдер вернул HTTP-ошибку.',
  provider_response_too_large: 'Ответ провайдера превысил допустимый размер.',
  provider_invalid_json: 'Провайдер вернул некорректный JSON.',
  provider_invalid_completion: 'Ответ провайдера не соответствует формату completion.',
  provider_invalid_response_json: 'Ответ модели не является корректным JSON.',
  provider_truncated_response: 'Ответ модели оборван по лимиту токенов.',
  comment_validation_failed: 'Комментарий модели не прошёл проверку формата и безопасности.',
  internal_error: 'Внутренняя ошибка серверного посредника.',
};

function errorResult(httpStatus: number, code: CommentErrorCode): CommentServiceResult {
  return {
    httpStatus,
    body: {
      status: 'error',
      mode: 'real_ai',
      error: { code, message: errorMessages[code] },
    },
  };
}

function mapProviderCode(code: ProviderErrorCode): CommentErrorCode {
  switch (code) {
    case 'provider_not_configured':
    case 'invalid_base_url':
      return 'provider_not_configured';
    case 'timeout':
      return 'provider_timeout';
    case 'network_error':
      return 'provider_network_error';
    case 'unauthorized':
      return 'provider_unauthorized';
    case 'forbidden':
      return 'provider_forbidden';
    case 'rate_limited':
      return 'provider_rate_limited';
    case 'provider_bad_request':
      return 'provider_bad_request';
    case 'provider_not_found':
      return 'provider_not_found';
    case 'provider_validation_error':
      return 'provider_validation_error';
    case 'provider_http_error':
      return 'provider_http_error';
    case 'response_too_large':
      return 'provider_response_too_large';
    case 'invalid_json':
      return 'provider_invalid_json';
    case 'invalid_completion_response':
      return 'provider_invalid_completion';
    case 'invalid_response_json':
      return 'provider_invalid_response_json';
    case 'truncated_response':
      return 'provider_truncated_response';
  }
}

function mapProviderFailure(error: ProviderError): { httpStatus: number; code: CommentErrorCode } {
  const code = mapProviderCode(error.code);
  let httpStatus = 502;
  if (code === 'provider_not_configured') httpStatus = 503;
  else if (code === 'provider_timeout') httpStatus = 504;
  else if (code === 'provider_rate_limited') httpStatus = 429;
  return { httpStatus, code };
}

function cacheKey(request: CommentRequest): string {
  return request.evidenceKind ? `${request.stepId}:${request.evidenceKind}` : request.stepId;
}

function cloneBody(body: CommentSuccessResponse): CommentSuccessResponse {
  return {
    ...body,
    provenance: {
      ...body.provenance,
      usage: { ...body.provenance.usage },
    },
  };
}

export function createCommentProcessor(deps: CommentServiceDeps = {}): CommentProcessor {
  const env = deps.env ?? process.env;
  const logger = deps.logger;
  const now = deps.now ?? (() => new Date());
  const perfNow = deps.perfNow ?? (() => performance.now());
  const nowMs = deps.nowMs ?? (() => Date.now());
  const cacheTtlMs = deps.cacheTtlMs ?? DEFAULT_COMMENT_CACHE_TTL_MS;
  const cache = new Map<string, { body: CommentSuccessResponse; expiresAt: number }>();
  const inFlight = new Map<string, Promise<CommentServiceResult>>();

  async function runCall(
    request: CommentRequest,
    callStartedAt: number,
    overrides: CommentServiceDeps,
  ): Promise<CommentServiceResult> {
    let config: ProviderConfig;
    try {
      config = overrides.providerConfig ?? loadProviderConfig(overrides.env ?? env);
    } catch (error) {
      if (error instanceof ProviderError) {
        const mapped = mapProviderFailure(error);
        logger?.error?.({
          event: 'comment_request_failed',
          status: 'error',
          errorCode: mapped.code,
          providerCode: error.code,
          reason: error.meta.reason,
          httpStatus: mapped.httpStatus,
          stepId: request.stepId,
          ...(request.evidenceKind ? { evidenceKind: request.evidenceKind } : {}),
          latencyMs: Math.round(perfNow() - callStartedAt),
        });
        return errorResult(mapped.httpStatus, mapped.code);
      }
      throw error;
    }

    const promptText = overrides.promptText ?? deps.promptText ?? loadCoachPrompt();
    const payload = buildCommentPayload(request, promptText);

    let completion;
    try {
      completion = await chatCompletion({
        config,
        messages: payload.messages,
        responseFormat: 'json_schema',
        jsonSchema: commentJsonSchema,
        jsonSchemaName: 'coach_comment',
        maxTokens: overrides.maxTokens ?? deps.maxTokens ?? 320,
        temperature: overrides.temperature ?? deps.temperature ?? 0.3,
        fetchImpl: overrides.fetchImpl ?? deps.fetchImpl,
        now: overrides.perfNow ?? deps.perfNow,
        timeoutMs: overrides.timeoutMs ?? deps.timeoutMs,
      });
    } catch (error) {
      if (error instanceof ProviderError) {
        const mapped = mapProviderFailure(error);
        logger?.error?.({
          event: 'comment_request_failed',
          status: 'error',
          errorCode: mapped.code,
          providerCode: error.code,
          httpStatus: mapped.httpStatus,
          ...(error.meta.httpStatus !== undefined ? { upstreamStatus: error.meta.httpStatus } : {}),
          ...(error.meta.requestId !== undefined ? { requestId: error.meta.requestId } : {}),
          stepId: request.stepId,
          ...(request.evidenceKind ? { evidenceKind: request.evidenceKind } : {}),
          model: config.model,
          latencyMs: error.meta.latencyMs ?? Math.round(perfNow() - callStartedAt),
        });
        return errorResult(mapped.httpStatus, mapped.code);
      }
      logger?.error?.({
        event: 'comment_request_failed',
        status: 'error',
        errorCode: 'internal_error',
        httpStatus: 500,
        stepId: request.stepId,
        ...(request.evidenceKind ? { evidenceKind: request.evidenceKind } : {}),
        model: config.model,
        latencyMs: Math.round(perfNow() - callStartedAt),
      });
      return errorResult(500, 'internal_error');
    }

    const validation = parseCommentModelResponse(completion.content);
    if (!validation.success) {
      logger?.error?.({
        event: 'comment_request_failed',
        status: 'error',
        errorCode: 'comment_validation_failed',
        httpStatus: 502,
        issueCodes: validation.issues,
        stepId: request.stepId,
        ...(request.evidenceKind ? { evidenceKind: request.evidenceKind } : {}),
        model: completion.model,
        requestId: completion.requestId ?? undefined,
        latencyMs: completion.latencyMs,
      });
      return errorResult(502, 'comment_validation_failed');
    }

    const body: CommentSuccessResponse = {
      status: 'ok',
      mode: 'real_ai',
      text: validation.text,
      provenance: {
        provider: 'cloudru_gigachat',
        model: completion.model,
        requestedModel: config.model,
        promptVersion: COMMENT_PROMPT_VERSION,
        stepId: request.stepId,
        ...(request.evidenceKind ? { evidenceKind: request.evidenceKind } : {}),
        timestamp: now().toISOString(),
        requestId: completion.requestId,
        latencyMs: completion.latencyMs,
        usage: completion.usage,
      },
    };

    if (cacheTtlMs > 0) {
      if (cache.size >= MAX_COMMENT_CACHE_ENTRIES) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey !== undefined) cache.delete(oldestKey);
      }
      cache.set(cacheKey(request), { body, expiresAt: nowMs() + cacheTtlMs });
    }

    logger?.info?.({
      event: 'comment_request_succeeded',
      status: 'ok',
      stepId: request.stepId,
      ...(request.evidenceKind ? { evidenceKind: request.evidenceKind } : {}),
      model: completion.model,
      requestedModel: config.model,
      promptVersion: COMMENT_PROMPT_VERSION,
      responseFormat: 'json_schema',
      requestId: completion.requestId ?? undefined,
      latencyMs: completion.latencyMs,
      usage: completion.usage,
      textChars: validation.text.length,
    });

    return { httpStatus: 200, body: cloneBody(body) };
  }

  async function handle(
    rawInput: unknown,
    overrides: CommentServiceDeps = {},
  ): Promise<CommentServiceResult> {
    const startedAt = perfNow();
    const parsed = commentRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      logger?.error?.({
        event: 'comment_request_rejected',
        status: 'error',
        errorCode: 'invalid_request',
        httpStatus: 400,
        issueCount: parsed.error.issues.length,
        latencyMs: Math.round(perfNow() - startedAt),
      });
      return errorResult(400, 'invalid_request');
    }

    const request = parsed.data;
    const key = cacheKey(request);
    const ttl = overrides.cacheTtlMs ?? cacheTtlMs;

    if (ttl > 0) {
      const cached = cache.get(key);
      if (cached) {
        if (cached.expiresAt > nowMs()) {
          logger?.info?.({
            event: 'comment_cache_hit',
            status: 'ok',
            stepId: request.stepId,
            ...(request.evidenceKind ? { evidenceKind: request.evidenceKind } : {}),
          });
          return { httpStatus: 200, body: cloneBody(cached.body) };
        }
        cache.delete(key);
      }
    }

    const existing = inFlight.get(key);
    if (existing) return existing;

    const pending = runCall(request, startedAt, overrides).finally(() => {
      if (inFlight.get(key) === pending) inFlight.delete(key);
    });
    inFlight.set(key, pending);
    return pending;
  }

  return {
    handle,
    clearCache: () => cache.clear(),
    cacheSize: () => cache.size,
  };
}

export async function processCommentRequest(
  rawInput: unknown,
  deps: CommentServiceDeps = {},
): Promise<CommentServiceResult> {
  return createCommentProcessor(deps).handle(rawInput);
}
