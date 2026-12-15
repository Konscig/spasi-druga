/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildReviewPayload } from '../src/review/build-payload';
import {
  buildReviewJsonSchema,
  buildReviewReport,
  validateReviewResponse,
  type ReviewReport,
} from '../src/review/contract';
import { validateReviewContext } from '../src/review/context';
import {
  computeReviewCost,
  estimateImageTokens,
  resolveModelPricing,
  type ReviewCostBreakdown,
} from '../src/review/image-cost';
import {
  requestHasConsent,
  reviewRequestSchema,
  toReviewContext,
  type ReviewRequest,
} from '../src/review/request';
import { PhotoValidationError, sanitizePhotoDataUrl } from './photo';
import {
  chatCompletion,
  inspectProviderStatus,
  loadProviderConfig,
  parseStrictJsonContent,
  ProviderError,
  resolveResponseFormat,
  type ProviderConfig,
  type ProviderErrorMeta,
  type ProviderStatus,
  type ResponseFormatMode,
  type TokenUsage,
} from './providers/cloudru-gigachat';

export const REVIEW_PROMPT_VERSION = 'reviewer-v1';

let cachedPrompt: string | null = null;

export function loadReviewerPrompt(): string {
  if (cachedPrompt === null) {
    cachedPrompt = readFileSync(
      fileURLToPath(new URL('../prompts/reviewer.md', import.meta.url)),
      'utf8',
    ).trim();
  }
  return cachedPrompt;
}

export type ReviewLogger = {
  info?: (metadata: Record<string, unknown>) => void;
  error?: (metadata: Record<string, unknown>) => void;
};

function safeLog(
  logger: ReviewLogger | undefined,
  level: 'info' | 'error',
  metadata: Record<string, unknown>,
): void {
  try {
    if (level === 'info') logger?.info?.(metadata);
    else logger?.error?.(metadata);
  } catch {
    // Logging failures must never change the API response.
  }
}

export type ReviewServiceDeps = {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  perfNow?: () => number;
  logger?: ReviewLogger;
  promptText?: string;
  providerConfig?: ProviderConfig;
  responseFormat?: ResponseFormatMode;
  maxTokens?: number;
  timeoutMs?: number;
};

export type ReviewProvenance = {
  provider: 'cloudru_gigachat';
  endpointHost: string;
  model: string;
  requestedModel: string;
  promptVersion: string;
  questVersion: string;
  snapshotId: string;
  timestamp: string;
  requestId: string | null;
  responseFormat: ResponseFormatMode;
  latencyMs: number;
  usage: TokenUsage;
  finishReason: string | null;
  photosSent: number;
  evidenceCount: number;
  criteriaCount: number;
  cost: ReviewCostBreakdown;
};

export type ReviewSuccessResponse = {
  status: 'ok';
  mode: 'real_ai';
  report: ReviewReport;
  provenance: ReviewProvenance;
};

export type ReviewErrorCode =
  | 'consent_required'
  | 'invalid_request'
  | 'invalid_context'
  | 'invalid_photo'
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
  | 'review_validation_failed'
  | 'internal_error';

export type ReviewErrorResponse = {
  status: 'error';
  mode: 'real_ai';
  error: {
    code: ReviewErrorCode;
    message: string;
    issues?: string[];
    upstreamStatus?: number;
    requestId?: string;
    retryAfter?: string;
  };
};

export type ReviewServiceResult = {
  httpStatus: number;
  body: ReviewSuccessResponse | ReviewErrorResponse;
};

const errorMessages: Record<ReviewErrorCode, string> = {
  consent_required: 'Требуется явное согласие на передачу данных.',
  invalid_request: 'Некорректный запрос ревью.',
  invalid_context: 'Некорректный контекст критериев или свидетельств.',
  invalid_photo: 'Изображение не прошло проверку формата или размера.',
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
  provider_invalid_response_json: 'Модель вернула не строгий JSON.',
  provider_truncated_response: 'Ответ модели оборван по лимиту токенов.',
  review_validation_failed: 'Ответ модели не прошёл проверку контракта.',
  internal_error: 'Внутренняя ошибка серверного посредника.',
};

function errorResult(
  httpStatus: number,
  code: ReviewErrorCode,
  extra: {
    issues?: string[];
    upstreamStatus?: number;
    requestId?: string;
    retryAfter?: string;
  } = {},
): ReviewServiceResult {
  return {
    httpStatus,
    body: {
      status: 'error',
      mode: 'real_ai',
      error: {
        code,
        message: errorMessages[code],
        ...(extra.issues && extra.issues.length > 0 ? { issues: extra.issues } : {}),
        ...(extra.upstreamStatus !== undefined ? { upstreamStatus: extra.upstreamStatus } : {}),
        ...(extra.requestId !== undefined ? { requestId: extra.requestId } : {}),
        ...(extra.retryAfter !== undefined ? { retryAfter: extra.retryAfter } : {}),
      },
    },
  };
}

function safeRequestIssues(issues: Array<{ path: PropertyKey[]; code: string; message: string }>): string[] {
  return issues.map((issue) => {
    const path = issue.path.map(String).join('.') || 'request';
    if (issue.code === 'custom') return `${path}:${issue.message}`;
    return `${path}:${issue.code}`;
  });
}

function mapProviderFailure(error: ProviderError): ReviewServiceResult {
  const meta: ProviderErrorMeta = error.meta;
  const common = {
    ...(meta.httpStatus !== undefined ? { upstreamStatus: meta.httpStatus } : {}),
    ...(meta.requestId !== undefined ? { requestId: meta.requestId } : {}),
  };

  switch (error.code) {
    case 'provider_not_configured':
      return errorResult(503, 'provider_not_configured', {
        ...common,
        ...(meta.reason ? { issues: [meta.reason] } : {}),
      });
    case 'invalid_base_url':
      return errorResult(503, 'provider_not_configured', {
        ...common,
        issues: ['invalid_base_url'],
      });
    case 'timeout':
      return errorResult(504, 'provider_timeout', common);
    case 'network_error':
      return errorResult(502, 'provider_network_error', common);
    case 'unauthorized':
      return errorResult(502, 'provider_unauthorized', common);
    case 'forbidden':
      return errorResult(502, 'provider_forbidden', common);
    case 'rate_limited':
      return errorResult(429, 'provider_rate_limited', {
        ...common,
        ...(meta.retryAfter !== undefined ? { retryAfter: meta.retryAfter } : {}),
      });
    case 'provider_bad_request':
      return errorResult(502, 'provider_bad_request', common);
    case 'provider_not_found':
      return errorResult(502, 'provider_not_found', common);
    case 'provider_validation_error':
      return errorResult(502, 'provider_validation_error', common);
    case 'provider_http_error':
      return errorResult(502, 'provider_http_error', common);
    case 'response_too_large':
      return errorResult(502, 'provider_response_too_large', common);
    case 'invalid_json':
      return errorResult(502, 'provider_invalid_json', common);
    case 'invalid_completion_response':
      return errorResult(502, 'provider_invalid_completion', common);
    case 'invalid_response_json':
      return errorResult(502, 'provider_invalid_response_json', common);
    case 'truncated_response':
      return errorResult(502, 'provider_truncated_response', common);
  }
}

export function getHealthResponse(env: NodeJS.ProcessEnv = process.env): {
  status: 'ok';
  service: 'spasi-druga-review-mediator';
  provider: ProviderStatus;
} {
  const provider = inspectProviderStatus(env);
  return {
    status: 'ok',
    service: 'spasi-druga-review-mediator',
    provider,
  };
}

export async function processReviewRequest(
  rawInput: unknown,
  deps: ReviewServiceDeps = {},
): Promise<ReviewServiceResult> {
  const env = deps.env ?? process.env;
  const logger = deps.logger;
  const now = deps.now ?? (() => new Date());
  const perfNow = deps.perfNow ?? (() => performance.now());
  const startedAt = perfNow();

  if (!requestHasConsent(rawInput)) {
    safeLog(logger, 'error', {
      event: 'review_request_rejected',
      status: 'error',
      errorCode: 'consent_required',
      httpStatus: 403,
      latencyMs: Math.round(perfNow() - startedAt),
    });
    return errorResult(403, 'consent_required');
  }

  const parsedRequest = reviewRequestSchema.safeParse(rawInput);
  if (!parsedRequest.success) {
    const issues = safeRequestIssues(parsedRequest.error.issues);
    safeLog(logger, 'error', {
      event: 'review_request_rejected',
      status: 'error',
      errorCode: 'invalid_request',
      httpStatus: 400,
      issueCount: issues.length,
      latencyMs: Math.round(perfNow() - startedAt),
    });
    return errorResult(400, 'invalid_request', { issues });
  }

  const request = parsedRequest.data;
  const context = toReviewContext(request);
  const contextValidation = validateReviewContext(context);
  if (!contextValidation.success) {
    safeLog(logger, 'error', {
      event: 'review_request_rejected',
      status: 'error',
      errorCode: 'invalid_context',
      httpStatus: 400,
      issueCount: contextValidation.issues.length,
      latencyMs: Math.round(perfNow() - startedAt),
    });
    return errorResult(400, 'invalid_context', { issues: contextValidation.issues });
  }

  const sanitizedEvidence: ReviewRequest['evidence'] = [];
  const photoIssues: string[] = [];
  let estimatedImageTokens = 0;
  for (const evidence of request.evidence) {
    if (evidence.photoDataUrl === undefined) {
      sanitizedEvidence.push(evidence);
      continue;
    }
    try {
      const sanitized = sanitizePhotoDataUrl(evidence.photoDataUrl);
      estimatedImageTokens += estimateImageTokens(sanitized.width ?? 0, sanitized.height ?? 0);
      sanitizedEvidence.push({ ...evidence, photoDataUrl: sanitized.dataUrl });
    } catch (error) {
      if (error instanceof PhotoValidationError) {
        photoIssues.push(`${evidence.id}:${error.code}`);
      } else {
        photoIssues.push(`${evidence.id}:malformed_photo`);
      }
    }
  }
  if (photoIssues.length > 0) {
    safeLog(logger, 'error', {
      event: 'review_request_rejected',
      status: 'error',
      errorCode: 'invalid_photo',
      httpStatus: 400,
      issueCount: photoIssues.length,
      latencyMs: Math.round(perfNow() - startedAt),
    });
    return errorResult(400, 'invalid_photo', { issues: photoIssues });
  }
  const sanitizedRequest: ReviewRequest = { ...request, evidence: sanitizedEvidence };

  let config: ProviderConfig;
  let responseFormat: ResponseFormatMode;
  try {
    config = deps.providerConfig ?? loadProviderConfig(env);
    responseFormat = deps.responseFormat ?? resolveResponseFormat(env);
  } catch (error) {
    if (error instanceof ProviderError) {
      safeLog(logger, 'error', {
        event: 'review_request_failed',
        status: 'error',
        errorCode: 'provider_not_configured',
        reason: error.meta.reason ?? error.code,
        httpStatus: 503,
        latencyMs: Math.round(perfNow() - startedAt),
      });
      return mapProviderFailure(error);
    }
    throw error;
  }

  const promptText = deps.promptText ?? loadReviewerPrompt();
  const payload = buildReviewPayload(sanitizedRequest, promptText);
  const jsonSchema = buildReviewJsonSchema(context);

  let completion: Awaited<ReturnType<typeof chatCompletion>>;
  try {
    completion = await chatCompletion({
      config,
      messages: payload.messages,
      responseFormat,
      jsonSchema,
      maxTokens: deps.maxTokens ?? 1800,
      fetchImpl: deps.fetchImpl,
      now: deps.perfNow,
      timeoutMs: deps.timeoutMs,
    });
  } catch (error) {
    if (error instanceof ProviderError) {
      const result = mapProviderFailure(error);
      safeLog(logger, 'error', {
        event: 'review_request_failed',
        status: 'error',
        errorCode: result.body.status === 'error' ? result.body.error.code : 'internal_error',
        providerCode: error.code,
        httpStatus: result.httpStatus,
        ...(error.meta.httpStatus !== undefined ? { upstreamStatus: error.meta.httpStatus } : {}),
        ...(error.meta.requestId !== undefined ? { requestId: error.meta.requestId } : {}),
        model: config.model,
        latencyMs: error.meta.latencyMs ?? Math.round(perfNow() - startedAt),
      });
      return result;
    }
    safeLog(logger, 'error', {
      event: 'review_request_failed',
      status: 'error',
      errorCode: 'internal_error',
      stage: 'provider_call',
      model: config.model,
      latencyMs: Math.round(perfNow() - startedAt),
    });
    return errorResult(500, 'internal_error');
  }

  let parsedContent: unknown;
  try {
    parsedContent = parseStrictJsonContent(completion.content);
  } catch (error) {
    if (error instanceof ProviderError) {
      const enriched = new ProviderError(error.code, {
        requestId: completion.requestId ?? undefined,
        model: completion.model,
        latencyMs: completion.latencyMs,
      });
      const result = mapProviderFailure(enriched);
      safeLog(logger, 'error', {
        event: 'review_request_failed',
        status: 'error',
        errorCode: result.body.status === 'error' ? result.body.error.code : 'internal_error',
        providerCode: error.code,
        httpStatus: result.httpStatus,
        model: completion.model,
        requestId: completion.requestId ?? undefined,
        latencyMs: completion.latencyMs,
      });
      return result;
    }
    throw error;
  }

  const validation = validateReviewResponse(parsedContent, context);
  if (!validation.success) {
    safeLog(logger, 'error', {
      event: 'review_request_failed',
      status: 'error',
      errorCode: 'review_validation_failed',
      httpStatus: 502,
      issueCount: validation.issues.length,
      issueCodes: validation.issues,
      model: completion.model,
      requestId: completion.requestId ?? undefined,
      latencyMs: completion.latencyMs,
    });
    return errorResult(502, 'review_validation_failed', {
      issues: validation.issues,
      requestId: completion.requestId ?? undefined,
    });
  }

  const report = buildReviewReport(validation.data, context);
  const cost = computeReviewCost({
    usage: completion.usage,
    estimatedImageTokens,
    pricing: resolveModelPricing(env, config.model),
  });
  const body: ReviewSuccessResponse = {
    status: 'ok',
    mode: 'real_ai',
    report,
    provenance: {
      provider: 'cloudru_gigachat',
      endpointHost: new URL(config.baseUrl).hostname,
      model: completion.model,
      requestedModel: config.model,
      promptVersion: REVIEW_PROMPT_VERSION,
      questVersion: request.questVersion,
      snapshotId: request.snapshotId,
      timestamp: now().toISOString(),
      requestId: completion.requestId,
      responseFormat,
      latencyMs: completion.latencyMs,
      usage: completion.usage,
      finishReason: completion.finishReason,
      photosSent: payload.stats.photoCount,
      evidenceCount: payload.stats.evidenceCount,
      criteriaCount: payload.stats.criteriaCount,
      cost,
    },
  };

  safeLog(logger, 'info', {
    event: 'review_request_succeeded',
    status: 'ok',
    model: completion.model,
    requestedModel: config.model,
    promptVersion: REVIEW_PROMPT_VERSION,
    questVersion: request.questVersion,
    snapshotId: request.snapshotId,
    responseFormat,
    requestId: completion.requestId ?? undefined,
    latencyMs: completion.latencyMs,
    usage: completion.usage,
    photosSent: payload.stats.photoCount,
    evidenceCount: payload.stats.evidenceCount,
    criteriaCount: payload.stats.criteriaCount,
    estimatedImageTokens,
    promptCostRub: cost.inputCostRub,
    totalCostRub: cost.totalCostRub,
    pricingSource: cost.pricing?.source ?? null,
  });

  return { httpStatus: 200, body };
}
