/// <reference types="node" />
import { z } from 'zod';
import type { ChatMessage } from '../../src/review/build-payload';
import { resolveModelPricing, type ModelPricing } from '../../src/review/image-cost';

export const CLOUDRU_DEFAULT_BASE_URL = 'https://foundation-models.api.cloud.ru/v1';
export const CLOUDRU_ALLOWED_HOST = 'foundation-models.api.cloud.ru';
export const DEFAULT_TIMEOUT_MS = 60_000;
export const MAX_RESPONSE_CHARS = 2_000_000;

export const responseFormatModes = ['json_schema', 'json_object', 'none'] as const;
export type ResponseFormatMode = (typeof responseFormatModes)[number];
// Updated only after an actual live check; see scripts/spike-ai.ts and docs/harness.md.
export const DEFAULT_RESPONSE_FORMAT: ResponseFormatMode = 'json_schema';

export type ProviderErrorCode =
  | 'provider_not_configured'
  | 'invalid_base_url'
  | 'timeout'
  | 'network_error'
  | 'unauthorized'
  | 'forbidden'
  | 'rate_limited'
  | 'provider_bad_request'
  | 'provider_not_found'
  | 'provider_validation_error'
  | 'provider_http_error'
  | 'response_too_large'
  | 'invalid_json'
  | 'invalid_completion_response'
  | 'invalid_response_json'
  | 'truncated_response';

export type ProviderErrorMeta = {
  httpStatus?: number;
  requestId?: string;
  retryAfter?: string;
  model?: string;
  latencyMs?: number;
  reason?: string;
};

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly meta: ProviderErrorMeta;

  constructor(code: ProviderErrorCode, meta: ProviderErrorMeta = {}) {
    // Error messages intentionally contain only the code, never keys, prompts,
    // response bodies, or photo bytes.
    super(code);
    this.name = 'ProviderError';
    this.code = code;
    this.meta = meta;
  }
}

export type ProviderEndpoint = {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
};

export type ProviderConfig = ProviderEndpoint & {
  model: string;
};

export type ProviderStatus = {
  configured: boolean;
  apiKeyConfigured: boolean;
  baseUrlValid: boolean;
  modelConfigured: boolean;
  model: string | null;
  responseFormat: ResponseFormatMode | null;
  pricing: ModelPricing | null;
  issues: string[];
};

export type ModelInfo = {
  id: string;
  ownedBy: string | null;
  maxModelLen: number | null;
  promptTokensCost: number | null;
  generatedTokensCost: number | null;
};

export type TokenUsage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
};

export type ChatCompletionResult = {
  content: string;
  model: string;
  requestId: string | null;
  finishReason: string | null;
  usage: TokenUsage;
  latencyMs: number;
};

export type ProviderDeps = {
  fetchImpl?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
};

function readEnv(env: NodeJS.ProcessEnv, name: string): string {
  return (env[name] ?? '').trim();
}

export function resolveApiKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const explicit = readEnv(env, 'GIGACHAT_API_KEY');
  const fallback = readEnv(env, 'LLM_API_KEY');
  const key = explicit || fallback;
  if (!key) return null;
  if (key.length > 4096 || /[\s\r\n]/.test(key)) {
    throw new ProviderError('provider_not_configured', { reason: 'invalid_api_key_format' });
  }
  return key;
}

export function validateProviderBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ProviderError('invalid_base_url');
  }
  const normalizedPath = url.pathname.replace(/\/+$/, '');
  if (
    url.protocol !== 'https:'
    || url.hostname !== CLOUDRU_ALLOWED_HOST
    || url.port !== ''
    || url.username !== ''
    || url.password !== ''
    || url.search !== ''
    || url.hash !== ''
    || normalizedPath !== '/v1'
  ) {
    throw new ProviderError('invalid_base_url');
  }
  return `${url.origin}/v1`;
}

export function resolveTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = readEnv(env, 'GIGACHAT_TIMEOUT_MS');
  if (!raw) return DEFAULT_TIMEOUT_MS;
  if (!/^\d+$/.test(raw)) {
    throw new ProviderError('provider_not_configured', { reason: 'invalid_timeout' });
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1_000 || parsed > 120_000) {
    throw new ProviderError('provider_not_configured', { reason: 'invalid_timeout' });
  }
  return parsed;
}

export function resolveResponseFormat(env: NodeJS.ProcessEnv = process.env): ResponseFormatMode {
  const raw = readEnv(env, 'GIGACHAT_RESPONSE_FORMAT');
  if (!raw) return DEFAULT_RESPONSE_FORMAT;
  if (!(responseFormatModes as readonly string[]).includes(raw)) {
    throw new ProviderError('provider_not_configured', { reason: 'invalid_response_format' });
  }
  return raw as ResponseFormatMode;
}

export function loadProviderEndpoint(env: NodeJS.ProcessEnv = process.env): ProviderEndpoint {
  const apiKey = resolveApiKey(env);
  if (!apiKey) {
    throw new ProviderError('provider_not_configured', { reason: 'missing_api_key' });
  }
  const rawBaseUrl = readEnv(env, 'GIGACHAT_API_BASE_URL') || CLOUDRU_DEFAULT_BASE_URL;
  const baseUrl = validateProviderBaseUrl(rawBaseUrl);
  const timeoutMs = resolveTimeoutMs(env);
  return { apiKey, baseUrl, timeoutMs };
}

export function loadProviderConfig(env: NodeJS.ProcessEnv = process.env): ProviderConfig {
  const endpoint = loadProviderEndpoint(env);
  const model = readEnv(env, 'GIGACHAT_MODEL');
  if (!model) {
    throw new ProviderError('provider_not_configured', { reason: 'missing_model' });
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(model)) {
    throw new ProviderError('provider_not_configured', { reason: 'invalid_model_id' });
  }
  // Validate response format at config load so misconfiguration fails before any network call.
  resolveResponseFormat(env);
  return { ...endpoint, model };
}

export function inspectProviderStatus(env: NodeJS.ProcessEnv = process.env): ProviderStatus {
  const issues: string[] = [];
  let apiKey: string | null = null;
  let keyProblem: string | null = null;
  try {
    apiKey = resolveApiKey(env);
  } catch (error) {
    if (error instanceof ProviderError) {
      keyProblem = error.meta.reason ?? 'invalid_api_key_format';
    }
  }
  if (keyProblem) {
    issues.push(keyProblem);
  } else if (!apiKey) {
    issues.push('missing_api_key');
  }

  let baseUrlValid = true;
  try {
    validateProviderBaseUrl(readEnv(env, 'GIGACHAT_API_BASE_URL') || CLOUDRU_DEFAULT_BASE_URL);
  } catch {
    baseUrlValid = false;
    issues.push('invalid_base_url');
  }

  const model = readEnv(env, 'GIGACHAT_MODEL') || null;
  if (!model) issues.push('missing_model');
  else if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(model)) issues.push('invalid_model_id');

  let responseFormat: ResponseFormatMode | null = null;
  try {
    responseFormat = resolveResponseFormat(env);
  } catch (error) {
    if (error instanceof ProviderError) issues.push(error.meta.reason ?? 'invalid_response_format');
  }

  try {
    resolveTimeoutMs(env);
  } catch (error) {
    if (error instanceof ProviderError) issues.push(error.meta.reason ?? 'invalid_timeout');
  }

  return {
    configured: issues.length === 0,
    apiKeyConfigured: Boolean(apiKey),
    baseUrlValid,
    modelConfigured: Boolean(model),
    model,
    responseFormat,
    pricing: resolveModelPricing(env, model),
    issues,
  };
}

function sanitizeHeader(value: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 128);
}

function mapHttpStatus(status: number): ProviderErrorCode {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 429) return 'rate_limited';
  if (status === 400) return 'provider_bad_request';
  if (status === 404) return 'provider_not_found';
  if (status === 422) return 'provider_validation_error';
  return 'provider_http_error';
}

function isAbortLike(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

async function requestJson(args: {
  url: URL;
  init: RequestInit;
  fetchImpl: typeof fetch;
  now: () => number;
  timeoutMs: number;
  model?: string;
}): Promise<{ raw: unknown; requestId: string | null; latencyMs: number }> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, args.timeoutMs);
  const startedAt = args.now();

  try {
    let response: Response;
    try {
      response = await args.fetchImpl(args.url, {
        ...args.init,
        redirect: 'error',
        signal: controller.signal,
      });
    } catch (error) {
      const latencyMs = Math.round(args.now() - startedAt);
      if (timedOut || controller.signal.aborted || isAbortLike(error)) {
        throw new ProviderError('timeout', { latencyMs, model: args.model });
      }
      throw new ProviderError('network_error', { latencyMs, model: args.model });
    }

    const requestId = sanitizeHeader(
      response.headers.get('x-request-id') ?? response.headers.get('request-id'),
    ) ?? null;
    const baseMeta: ProviderErrorMeta = {
      httpStatus: response.status,
      requestId: requestId ?? undefined,
      model: args.model,
      latencyMs: Math.round(args.now() - startedAt),
    };

    if (!response.ok) {
      const retryAfter = sanitizeHeader(response.headers.get('retry-after'));
      throw new ProviderError(mapHttpStatus(response.status), {
        ...baseMeta,
        ...(retryAfter !== undefined ? { retryAfter } : {}),
      });
    }

    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      if (timedOut || controller.signal.aborted || isAbortLike(error)) {
        throw new ProviderError('timeout', {
          ...baseMeta,
          latencyMs: Math.round(args.now() - startedAt),
        });
      }
      throw new ProviderError('network_error', {
        ...baseMeta,
        latencyMs: Math.round(args.now() - startedAt),
      });
    }

    const latencyMs = Math.round(args.now() - startedAt);
    if (text.length > MAX_RESPONSE_CHARS) {
      throw new ProviderError('response_too_large', { ...baseMeta, latencyMs });
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new ProviderError('invalid_json', { ...baseMeta, latencyMs });
    }
    return { raw, requestId, latencyMs };
  } finally {
    clearTimeout(timer);
  }
}

function readNumberField(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

const modelsResponseSchema = z.object({
  data: z.array(z.object({
    id: z.string().min(1),
    owned_by: z.unknown().optional(),
    max_model_len: z.unknown().optional(),
    metadata: z.unknown().optional(),
  }).loose()),
}).loose();

export async function listModels(
  endpoint: ProviderEndpoint,
  deps: ProviderDeps = {},
): Promise<ModelInfo[]> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? (() => performance.now());
  const timeoutMs = deps.timeoutMs ?? endpoint.timeoutMs;
  const url = new URL(`${endpoint.baseUrl}/models`);
  const { raw } = await requestJson({
    url,
    init: {
      method: 'GET',
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${endpoint.apiKey}`,
      },
    },
    fetchImpl,
    now,
    timeoutMs,
  });

  const parsed = modelsResponseSchema.safeParse(raw);
  if (!parsed.success) throw new ProviderError('invalid_json');
  return parsed.data.data.map((entry) => {
    const metadata = toRecord(entry.metadata);
    return {
      id: entry.id,
      ownedBy: typeof entry.owned_by === 'string' ? entry.owned_by : null,
      maxModelLen: typeof entry.max_model_len === 'number' ? entry.max_model_len : null,
      promptTokensCost: readNumberField(metadata, 'prompt_tokens_cost'),
      generatedTokensCost: readNumberField(metadata, 'generated_tokens_cost'),
    };
  });
}

const completionResponseSchema = z.object({
  id: z.string().optional(),
  model: z.string().min(1),
  choices: z.array(z.object({
    finish_reason: z.string().nullable().optional(),
    message: z.object({
      content: z.string(),
    }).loose(),
  }).loose()).min(1),
  usage: z.object({
    prompt_tokens: z.number().int().nonnegative().optional(),
    completion_tokens: z.number().int().nonnegative().optional(),
    total_tokens: z.number().int().nonnegative().optional(),
  }).loose().optional(),
}).loose();

export type ChatCompletionParams = {
  config: ProviderConfig;
  messages: ChatMessage[];
  responseFormat: ResponseFormatMode;
  jsonSchema?: unknown;
  jsonSchemaName?: string;
  maxTokens?: number;
  temperature?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
};

export async function chatCompletion(params: ChatCompletionParams): Promise<ChatCompletionResult> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const now = params.now ?? (() => performance.now());
  const timeoutMs = params.timeoutMs ?? params.config.timeoutMs;
  const url = new URL(`${params.config.baseUrl}/chat/completions`);

  const requestBody: Record<string, unknown> = {
    model: params.config.model,
    messages: params.messages,
    stream: false,
    temperature: params.temperature ?? 0,
    max_tokens: params.maxTokens ?? 1800,
  };

  if (params.responseFormat === 'json_schema') {
    if (!params.jsonSchema) throw new ProviderError('provider_not_configured', { reason: 'missing_json_schema' });
    requestBody.response_format = {
      type: 'json_schema',
      json_schema: {
        name: params.jsonSchemaName ?? 'review_response',
        strict: true,
        schema: params.jsonSchema,
      },
    };
  } else if (params.responseFormat === 'json_object') {
    requestBody.response_format = { type: 'json_object' };
  }

  const { raw, requestId, latencyMs } = await requestJson({
    url,
    init: {
      method: 'POST',
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${params.config.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    },
    fetchImpl,
    now,
    timeoutMs,
    model: params.config.model,
  });

  const parsed = completionResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ProviderError('invalid_completion_response', {
      requestId: requestId ?? undefined,
      model: params.config.model,
      latencyMs,
    });
  }

  const choice = parsed.data.choices[0];
  if (choice.finish_reason === 'length') {
    throw new ProviderError('truncated_response', {
      requestId: requestId ?? undefined,
      model: parsed.data.model,
      latencyMs,
    });
  }

  const usage: TokenUsage = {
    ...(parsed.data.usage?.prompt_tokens !== undefined
      ? { prompt_tokens: parsed.data.usage.prompt_tokens }
      : {}),
    ...(parsed.data.usage?.completion_tokens !== undefined
      ? { completion_tokens: parsed.data.usage.completion_tokens }
      : {}),
    ...(parsed.data.usage?.total_tokens !== undefined
      ? { total_tokens: parsed.data.usage.total_tokens }
      : {}),
  };

  return {
    content: choice.message.content,
    model: parsed.data.model,
    requestId,
    finishReason: choice.finish_reason ?? null,
    usage,
    latencyMs,
  };
}

export function parseStrictJsonContent(content: string): unknown {
  const trimmed = content.trim();
  if (!trimmed) throw new ProviderError('invalid_response_json');
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new ProviderError('invalid_response_json');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new ProviderError('invalid_response_json');
  }
  return parsed;
}
