import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { validateReviewResponse, reviewJsonSchema } from '../src/review/contract';

const IMAGE_LIMIT_BYTES = 15 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 60_000;
const API_HOST = 'api.giga.chat';
const TOKEN_HOST = 'ngw.devices.sberbank.ru';
const allowedScopes = ['GIGACHAT_API_PERS', 'GIGACHAT_API_B2B', 'GIGACHAT_API_CORP'] as const;

class SpikeFailure extends Error {
  constructor(
    readonly stage: string,
    readonly code: string,
    readonly httpStatus?: number,
    readonly details?: string[],
  ) {
    super(code);
  }
}

const uploadResponseSchema = z.object({ id: z.string().min(1) });
const tokenResponseSchema = z.object({ access_token: z.string().min(1) });
const modelsResponseSchema = z.object({ data: z.array(z.object({ id: z.string().min(1) })) });

function readHttpsUrl(value: string, hostname: string, path: string, port = ''): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new SpikeFailure('configuration', 'invalid_url');
  }
  if (url.protocol !== 'https:' || url.hostname !== hostname || url.pathname !== path || url.port !== port || url.username || url.password || url.search || url.hash) {
    throw new SpikeFailure('configuration', 'unsupported_url');
  }
  return url;
}

async function readJsonResponse(response: Response, stage: string): Promise<unknown> {
  if (!response.ok) throw new SpikeFailure(stage, 'http_error', response.status);
  try {
    return await response.json();
  } catch {
    throw new SpikeFailure(stage, 'invalid_json', response.status);
  }
}

async function fetchWithTimeout(url: URL | string, init: RequestInit): Promise<Response> {
  return fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

async function getAccessToken(tokenUrl: URL, authorizationKey: string, scope: string): Promise<string> {
  const response = await fetchWithTimeout(tokenUrl, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      authorization: `Basic ${authorizationKey}`,
      'content-type': 'application/x-www-form-urlencoded',
      RqUID: randomUUID(),
    },
    body: new URLSearchParams({ scope }),
  });
  const payload = tokenResponseSchema.safeParse(await readJsonResponse(response, 'authorization'));
  if (!payload.success) throw new SpikeFailure('authorization', 'invalid_token_response');
  return payload.data.access_token;
}

async function listModels(apiBase: URL, accessToken: string): Promise<string[]> {
  const endpoint = new URL('/v1/models', apiBase);
  const response = await fetchWithTimeout(endpoint, {
    headers: { accept: 'application/json', authorization: `Bearer ${accessToken}` },
  });
  const payload = modelsResponseSchema.safeParse(await readJsonResponse(response, 'model_list'));
  if (!payload.success) throw new SpikeFailure('model_list', 'invalid_models_response');
  return payload.data.data.map((model) => model.id);
}

async function uploadImage(apiBase: URL, accessToken: string, fileUrl: URL): Promise<string> {
  const filePath = fileURLToPath(fileUrl);
  const fileInfo = await stat(filePath);
  if (fileInfo.size === 0 || fileInfo.size > IMAGE_LIMIT_BYTES) {
    throw new SpikeFailure('upload', 'image_size_out_of_range');
  }
  const bytes = await readFile(filePath);
  const form = new FormData();
  form.set('file', new Blob([bytes], { type: 'image/png' }), basename(filePath));
  form.set('purpose', 'general');

  const response = await fetchWithTimeout(new URL('/v1/files', apiBase), {
    method: 'POST',
    headers: { accept: 'application/json', authorization: `Bearer ${accessToken}` },
    body: form,
  });
  const payload = uploadResponseSchema.safeParse(await readJsonResponse(response, 'upload'));
  if (!payload.success) throw new SpikeFailure('upload', 'invalid_upload_response');
  return payload.data.id;
}

async function deleteUploadedImage(apiBase: URL, accessToken: string, fileId: string): Promise<boolean> {
  const response = await fetchWithTimeout(new URL(`/v1/files/${encodeURIComponent(fileId)}/delete`, apiBase), {
    method: 'POST',
    headers: { accept: 'application/json', authorization: `Bearer ${accessToken}` },
  });
  return response.ok;
}

async function generateReview(apiBase: URL, accessToken: string, model: string, fileIds: string[]) {
  const response = await fetchWithTimeout(new URL('/v1/chat/completions', apiBase), {
    method: 'POST',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        {
          role: 'user',
          content: 'Синтетическое изображение A: учебная иллюстрация места с лотком. Оцени только C01 и C02 по E01. Не делай выводов о поведении, здоровье или условиях вне видимой области.',
          attachments: [fileIds[0]],
        },
        {
          role: 'user',
          content: 'Синтетическое изображение B (E04): контрастная учебная иллюстрация. Сопоставь видимую область только с теми критериями, для которых она подходит.',
          attachments: [fileIds[1]],
        },
        {
          role: 'user',
          content: [
            'Критерии — черновые и служат только для API smoke test: C01 — видимый свободный подход; C02 — отсутствие мисок рядом в видимой области; C03 — уровень шума; C04.1 — удаление твёрдых отходов; C04.2 — удаление мочи/загрязнённого наполнителя; C04.3 — запись о полной замене наполнителя.',
            'E02 — синтетический самоотчёт: твёрдые отходы убираются после эпизода, полная замена указана еженедельно. Данных об уровне шума и удалении мочи/загрязнённого наполнителя нет.',
            'Верни только JSON по схеме. Используй каждый точный criterion_id ровно один раз. Ссылайся только на разрешённые evidence_ids. Если обязательных данных нет — status insufficient. Не придумывай пороги, частоту, медицинские правила, диагнозы, лечение или вывод об освоении навыка.',
          ].join('\n'),
        },
      ],
      response_format: { type: 'json_schema', schema: reviewJsonSchema, strict: true },
    }),
  });

  const raw = await readJsonResponse(response, 'generation');
  const completion = z.object({
    model: z.string(),
    choices: z.array(z.object({
      finish_reason: z.string().nullable().optional(),
      message: z.object({ content: z.string() }),
    })).min(1),
    usage: z.object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
      total_tokens: z.number().optional(),
    }).optional(),
  }).safeParse(raw);
  if (!completion.success) throw new SpikeFailure('generation', 'invalid_completion_response');

  let responseContent: unknown;
  try {
    responseContent = JSON.parse(completion.data.choices[0].message.content);
  } catch {
    throw new SpikeFailure('response_validation', 'invalid_response_json');
  }

  const validation = validateReviewResponse(responseContent);
  if (!validation.success) {
    throw new SpikeFailure('response_validation', 'review_schema_rejected', undefined, validation.issues);
  }

  return {
    model: completion.data.model,
    finishReason: completion.data.choices[0].finish_reason ?? 'unknown',
    usage: completion.data.usage ?? {},
    criterionStatuses: validation.data.criteria.map(({ criterion_id, status }) => ({ criterionId: criterion_id, status })),
  };
}

async function main() {
  const startedAt = performance.now();
  const authorizationKey = process.env.GIGACHAT_AUTHORIZATION_KEY?.trim();
  const scope = process.env.GIGACHAT_SCOPE?.trim();
  const missingCredentials = [
    !authorizationKey && 'GIGACHAT_AUTHORIZATION_KEY',
    !scope && 'GIGACHAT_SCOPE',
  ].filter(Boolean) as string[];

  if (missingCredentials.length > 0) {
    console.log(JSON.stringify({ status: 'blocked', stage: 'configuration', missing: missingCredentials, apiCalls: 0 }));
    process.exitCode = 2;
    return;
  }

  if (!allowedScopes.includes(scope as (typeof allowedScopes)[number])) {
    throw new SpikeFailure('configuration', 'invalid_scope');
  }

  const tokenUrl = readHttpsUrl(
    process.env.GIGACHAT_TOKEN_URL ?? 'https://ngw.devices.sberbank.ru:9443/api/v2/oauth',
    TOKEN_HOST,
    '/api/v2/oauth',
    '9443',
  );
  const apiBase = readHttpsUrl(process.env.GIGACHAT_API_BASE_URL ?? 'https://api.giga.chat', API_HOST, '/');
  const accessToken = await getAccessToken(tokenUrl, authorizationKey!, scope!);
  const availableModels = await listModels(apiBase, accessToken);
  const model = process.env.GIGACHAT_MODEL?.trim();

  if (!model) {
    console.log(JSON.stringify({
      status: 'blocked',
      stage: 'model_selection',
      availableModels,
      reason: 'Set GIGACHAT_MODEL after reviewing the accessible models; no image was uploaded.',
      durationMs: Math.round(performance.now() - startedAt),
    }));
    process.exitCode = 2;
    return;
  }

  if (!availableModels.includes(model)) {
    throw new SpikeFailure('model_selection', 'selected_model_unavailable', undefined, availableModels);
  }

  if (process.env.GIGACHAT_ALLOW_BILLABLE_REQUESTS !== 'true') {
    console.log(JSON.stringify({
      status: 'blocked',
      stage: 'generation',
      model,
      reason: 'Set GIGACHAT_ALLOW_BILLABLE_REQUESTS=true only after an API budget is authorized.',
      durationMs: Math.round(performance.now() - startedAt),
    }));
    process.exitCode = 2;
    return;
  }

  const fixtureUrls = [
    new URL('../fixtures/litter-corner-clear.png', import.meta.url),
    new URL('../fixtures/litter-corner-bowl.png', import.meta.url),
  ];
  const uploadedIds: string[] = [];
  let result: Awaited<ReturnType<typeof generateReview>> | undefined;
  let failure: SpikeFailure | undefined;
  let cleanupFailures = 0;

  try {
    for (const fixtureUrl of fixtureUrls) uploadedIds.push(await uploadImage(apiBase, accessToken, fixtureUrl));
    result = await generateReview(apiBase, accessToken, model, uploadedIds);
  } catch (error) {
    failure = error instanceof SpikeFailure
      ? error
      : new SpikeFailure('generation', error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'unexpected_error');
  } finally {
    for (const fileId of [...uploadedIds].reverse()) {
      try {
        if (!await deleteUploadedImage(apiBase, accessToken, fileId)) cleanupFailures += 1;
      } catch {
        cleanupFailures += 1;
      }
    }
  }

  const cleanupSummary = uploadedIds.length === 0
    ? 'no files uploaded'
    : cleanupFailures === 0
      ? `delete request accepted for ${uploadedIds.length} upload(s)`
      : `delete request accepted for ${uploadedIds.length - cleanupFailures}/${uploadedIds.length} upload(s)`;

  if (failure) {
    console.error(JSON.stringify({
      status: 'failed',
      stage: failure.stage,
      errorCode: failure.code,
      ...(failure.httpStatus ? { httpStatus: failure.httpStatus } : {}),
      ...(failure.details ? { details: failure.details } : {}),
      uploadedFileCleanup: cleanupSummary,
    }));
    process.exitCode = 1;
    return;
  }

  const status = cleanupFailures === 0 ? 'pass' : 'failed';
  console.log(JSON.stringify({
    status,
    stage: 'multimodal_json_schema',
    imageMessages: fixtureUrls.length,
    model: result?.model,
    finishReason: result?.finishReason,
    usage: result?.usage,
    criterionStatuses: result?.criterionStatuses,
    uploadedFileCleanup: cleanupSummary,
    durationMs: Math.round(performance.now() - startedAt),
  }));
  if (cleanupFailures > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  const failure = error instanceof SpikeFailure
    ? { stage: error.stage, errorCode: error.code, ...(error.httpStatus ? { httpStatus: error.httpStatus } : {}), ...(error.details ? { details: error.details } : {}) }
    : { stage: 'unknown', errorCode: error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : error instanceof TypeError ? 'network_error' : 'unexpected_error' };
  console.error(JSON.stringify({ status: 'failed', ...failure }));
  process.exitCode = 1;
});
