/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import {
  COMMENT_MAX_LENGTH,
  commentJsonSchema,
  commentRequestSchema,
  parseCommentModelResponse,
  validateCommentText,
} from './comment';
import { buildCommentContext, buildCommentPayload } from '../../server/comment-context';
import {
  createCommentProcessor,
  DEFAULT_COMMENT_CACHE_TTL_MS,
  type CommentServiceDeps,
} from '../../server/comment-service';
import { getHealthResponse } from '../../server/review-service';
import { createReviewServer, MAX_COMMENT_REQUEST_BYTES } from '../../server/index';
import type { ReviewLogger } from '../../server/review-service';

const TEST_KEY = 'comment-secret-key-should-never-leak';
const PRIVATE_TEXT = 'Личное имя питомца и заметка не должны попасть в запрос';
const BASE_ENV = {
  GIGACHAT_API_KEY: TEST_KEY,
  GIGACHAT_MODEL: 'GigaChat/GigaChat-4-708B-A41',
  GIGACHAT_API_BASE_URL: 'https://foundation-models.api.cloud.ru/v1',
};
const GOOD_COMMENT = 'Поставьте лоток в тихом месте, подальше от еды и воды. 🐾';
const GOOD_MODEL_CONTENT = JSON.stringify({ text: GOOD_COMMENT });

function captureLogger(): { logger: ReviewLogger; logs: Record<string, unknown>[] } {
  const logs: Record<string, unknown>[] = [];
  return {
    logs,
    logger: {
      info: (metadata) => logs.push(metadata),
      error: (metadata) => logs.push(metadata),
    },
  };
}

function successFetch(
  content: string = GOOD_MODEL_CONTENT,
  onRequest?: (url: string, init?: RequestInit) => void,
): typeof fetch {
  return (async (url: URL | RequestInfo, init?: RequestInit) => {
    onRequest?.(String(url), init);
    return new Response(JSON.stringify({
      id: 'coach-test',
      model: 'GigaChat-4-708B-A41B:1.2.17.11',
      choices: [{
        finish_reason: 'stop',
        message: {
          content,
          reasoning: 'reasoning must not be used as output',
        },
      }],
      usage: { prompt_tokens: 123, completion_tokens: 24, total_tokens: 147 },
    }), {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'x-request-id': 'comment-req-1',
      },
    });
  }) as typeof fetch;
}

describe('short comment post-validation', () => {
  it('accepts a short warm comment with one emoji and normalizes whitespace', () => {
    const result = validateCommentText(`  ${GOOD_COMMENT}  `);
    expect(result).toEqual({ success: true, text: GOOD_COMMENT });

    const twoSentences = validateCommentText('Поставьте лоток в тихом месте. Уберите миску подальше от еды. 🐾');
    expect(twoSentences.success).toBe(true);
  });

  it('rejects empty, non-string, too long text and more than two sentences', () => {
    expect(validateCommentText('   ').success).toBe(false);
    expect(validateCommentText(42).success).toBe(false);
    expect(validateCommentText('а'.repeat(COMMENT_MAX_LENGTH + 1)).success).toBe(false);
    expect(validateCommentText('Раз. Два. Три.').success).toBe(false);
  });

  it('rejects multiline text, markdown lists/headings/formatting and questions', () => {
    expect(validateCommentText('Первая строка.\nВторая строка.').success).toBe(false);
    expect(validateCommentText('- Поставьте лоток.').success).toBe(false);
    expect(validateCommentText('# Подсказка').success).toBe(false);
    expect(validateCommentText('**Важно** поставить лоток.').success).toBe(false);
    expect(validateCommentText('```json\n{"text":"x"}\n```').success).toBe(false);
    expect(validateCommentText('Поставить лоток?').success).toBe(false);
  });

  it('rejects prohibited medical, achievement and score words', () => {
    for (const content of [
      'Нужно уточнить диагноз.',
      'Назначим лечение.',
      'Дайте лекарства питомцу.',
      'Увеличьте дозировку.',
      'Навык освоен.',
      'Это достижение.',
      'Ставлю балл 5.',
      'Хорошая оценка.',
    ]) {
      const result = validateCommentText(content);
      expect(result.success, content).toBe(false);
    }
  });

  it('limits emoji count and requires actual words', () => {
    expect(validateCommentText('Всё готово 🐾🐱✨').success).toBe(false);
    expect(validateCommentText('🐾🐱').success).toBe(false);
  });

  it('parses strict {"text"} JSON only, without markdown or extra fields', () => {
    expect(parseCommentModelResponse(GOOD_MODEL_CONTENT)).toEqual({ success: true, text: GOOD_COMMENT });
    expect(parseCommentModelResponse('```json\n{"text":"Привет."}\n```').success).toBe(false);
    expect(parseCommentModelResponse('Вот комментарий: {"text":"Привет."}').success).toBe(false);
    expect(parseCommentModelResponse('{"text":"Привет."}').success).toBe(true);
    expect(parseCommentModelResponse(JSON.stringify({ text: 'Привет.', mood: 'happy' })).success).toBe(false);
    expect(parseCommentModelResponse(JSON.stringify({ text: '' })).success).toBe(false);
    expect(parseCommentModelResponse(JSON.stringify({ text: 'а'.repeat(COMMENT_MAX_LENGTH + 1) })).success).toBe(false);
    expect(parseCommentModelResponse(JSON.stringify({ text: 'Нужен диагноз.' })).success).toBe(false);
    expect(parseCommentModelResponse(JSON.stringify({ text: 'Строка 1.\nСтрока 2.' })).success).toBe(false);
    expect(parseCommentModelResponse('["not object"]').success).toBe(false);
  });
});

describe('short comment request and public payload', () => {
  it('accepts only stepId and optional known evidenceKind, rejecting any user-provided content', () => {
    expect(commentRequestSchema.safeParse({ stepId: 'L1' }).success).toBe(true);
    expect(commentRequestSchema.safeParse({ stepId: 'L2', evidenceKind: 'tray_photo' }).success).toBe(true);
    for (const stepId of ['Q0', 'L1', 'L2', 'L3', 'L4']) {
      expect(commentRequestSchema.safeParse({ stepId }).success).toBe(true);
    }
    for (const invalid of [
      { stepId: 'L9' },
      { stepId: 'L1', evidenceKind: 'unknown_kind' },
      { stepId: 'L1', text: PRIVATE_TEXT },
      { stepId: 'L1', name: 'Мурка' },
      { stepId: 'L1', profile: { petName: 'Мурка' } },
      { stepId: 'L1', photoDataUrl: 'data:image/png;base64,AAAA' },
      { stepId: 'L1', locale: 'ru' },
    ]) {
      expect(commentRequestSchema.safeParse(invalid).success, JSON.stringify(invalid)).toBe(false);
    }
  });

  it('builds context from the fixed quest dictionary and evidence focus without user data', () => {
    const l1 = buildCommentContext({ stepId: 'L1' });
    expect(l1.step.id).toBe('L1');
    expect(l1.step.title).toBeTruthy();
    expect(l1.step.focus).toContain('Где поставить лоток');
    expect(l1.step.draft.instruction).toContain('лотка');
    expect(l1.step.draft.rationale).toBeTruthy();
    expect(l1.step.draft.criterion).toBeTruthy();
    expect(l1.evidence).toBeUndefined();

    const tray = buildCommentContext({ stepId: 'L2', evidenceKind: 'tray_photo' });
    expect(tray.evidence?.kind).toBe('tray_photo');
    expect(tray.evidence?.focus).toContain('целиком при свете');

    const measurements = buildCommentContext({ stepId: 'L2', evidenceKind: 'measurements' });
    expect(measurements.evidence?.focus).toContain('Пока неизвестно');

    const q0 = buildCommentContext({ stepId: 'Q0' });
    expect(q0.step.focus).toContain('применимости и безопасности');

    const { messages } = buildCommentPayload(
      { stepId: 'L1', evidenceKind: 'location_photo' },
      'COACH SYSTEM PROMPT',
    );
    expect(messages[0]).toEqual({ role: 'system', content: 'COACH SYSTEM PROMPT' });
    const userMessage = messages[1].content;
    expect(typeof userMessage).toBe('string');
    const serialized = JSON.stringify(messages);
    expect(serialized).not.toContain('Мурка');
    expect(serialized).not.toContain('data:image');
    expect(serialized).not.toContain('photoDataUrl');
    expect(serialized).not.toContain('email');
  });

  it('sends comment API payload with response_format json_schema {"text"} and only public context', async () => {
    const { logger, logs } = captureLogger();
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const processor = createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: successFetch(GOOD_MODEL_CONTENT, (url, init) => {
        capturedUrl = url;
        capturedInit = init;
      }),
      logger,
      promptText: 'COACH SYSTEM PROMPT',
      now: () => new Date('2026-12-15T13:00:00.000Z'),
      perfNow: () => 100,
      maxTokens: 320,
      temperature: 0.3,
    });

    const result = await processor.handle({ stepId: 'L1', evidenceKind: 'location_photo' });
    expect(result.httpStatus).toBe(200);
    expect(result.body.status).toBe('ok');
    if (result.body.status !== 'ok') return;
    expect(result.body.mode).toBe('real_ai');
    expect(result.body.text).toBe(GOOD_COMMENT);
    expect(result.body.provenance).toMatchObject({
      provider: 'cloudru_gigachat',
      model: 'GigaChat-4-708B-A41B:1.2.17.11',
      requestedModel: 'GigaChat/GigaChat-4-708B-A41',
      promptVersion: 'coach-v1',
      stepId: 'L1',
      evidenceKind: 'location_photo',
      timestamp: '2026-12-15T13:00:00.000Z',
      requestId: 'comment-req-1',
      usage: { prompt_tokens: 123, completion_tokens: 24, total_tokens: 147 },
    });
    expect(result.body.provenance.latencyMs).toBeGreaterThanOrEqual(0);

    expect(capturedUrl).toBe('https://foundation-models.api.cloud.ru/v1/chat/completions');
    expect(capturedInit?.redirect).toBe('error');
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Bearer ${TEST_KEY}`);
    const body = JSON.parse(String(capturedInit?.body));
    expect(body.model).toBe('GigaChat/GigaChat-4-708B-A41');
    expect(body.stream).toBe(false);
    expect(body.temperature).toBe(0.3);
    expect(body.max_tokens).toBe(320);
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: {
        name: 'coach_comment',
        strict: true,
        schema: commentJsonSchema,
      },
    });
    expect(body.response_format.json_schema.schema).toEqual({
      type: 'object',
      additionalProperties: false,
      required: ['text'],
      properties: {
        text: { type: 'string', minLength: 1, maxLength: COMMENT_MAX_LENGTH },
      },
    });
    expect(body.messages).toHaveLength(2);
    const serializedMessages = JSON.stringify(body.messages);
    expect(serializedMessages).toContain('L1');
    expect(serializedMessages).toContain('location_photo');
    expect(serializedMessages).not.toContain(PRIVATE_TEXT);
    expect(serializedMessages).not.toContain('data:image');
    expect(serializedMessages).not.toContain('Мурка');

    const logText = JSON.stringify(logs);
    expect(logText).not.toContain(TEST_KEY);
    expect(logText).not.toContain(GOOD_COMMENT);
    expect(logText).not.toContain('тихом месте');
    expect(logText).not.toContain('data:image');
    expect(logs[0]).toMatchObject({
      event: 'comment_request_succeeded',
      stepId: 'L1',
      evidenceKind: 'location_photo',
      model: 'GigaChat-4-708B-A41B:1.2.17.11',
      requestId: 'comment-req-1',
    });
    expect((logs[0] as { textChars?: number }).textChars).toBe(GOOD_COMMENT.length);
  });

  it('rejects invalid request input with zero provider calls and no private field logging', async () => {
    let calls = 0;
    const fetchSpy = (async () => {
      calls += 1;
      throw new Error('must not be called');
    }) as typeof fetch;
    const { logger, logs } = captureLogger();
    const processor = createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: fetchSpy,
      logger,
      promptText: 'PROMPT',
    });

    for (const invalid of [
      { stepId: 'L1', text: PRIVATE_TEXT },
      { stepId: 'L1', name: 'Мурка' },
      { stepId: 'L9' },
      { stepId: 'L1', evidenceKind: 'other' },
    ]) {
      const result = await processor.handle(invalid);
      expect(result.httpStatus).toBe(400);
      expect(result.body).toEqual({
        status: 'error',
        mode: 'real_ai',
        error: { code: 'invalid_request', message: 'Некорректный запрос комментария.' },
      });
    }
    expect(calls).toBe(0);
    const logText = JSON.stringify(logs);
    expect(logText).not.toContain(PRIVATE_TEXT);
    expect(logText).not.toContain('Мурка');
    expect(logText).not.toContain(TEST_KEY);
  });
});

describe('short comment cache and provider failures', () => {
  it('caches successful comments by stepId+evidenceKind in memory and does not cache errors', async () => {
    let calls = 0;
    const fetchMock = (async (_url: URL | RequestInfo, init?: RequestInit) => {
      calls += 1;
      const body = JSON.parse(String(init?.body));
      const promptText = JSON.stringify(body.messages);
      if (promptText.includes('"stepId":"L2"') || promptText.includes('"id":"L2"')) {
        return new Response(JSON.stringify({
          model: 'model',
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ text: 'Проверьте размер и вход лотка. 🐱' }) } }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        model: 'model',
        choices: [{ finish_reason: 'stop', message: { content: GOOD_MODEL_CONTENT } }],
      }), { status: 200 });
    }) as typeof fetch;

    const processor = createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: fetchMock,
      promptText: 'PROMPT',
      cacheTtlMs: DEFAULT_COMMENT_CACHE_TTL_MS,
    });
    const first = await processor.handle({ stepId: 'L1' });
    const second = await processor.handle({ stepId: 'L1' });
    expect(first.httpStatus).toBe(200);
    expect(second.httpStatus).toBe(200);
    expect(calls).toBe(1);
    expect(processor.cacheSize()).toBe(1);
    if (first.body.status === 'ok' && second.body.status === 'ok') {
      expect(first.body.text).toBe(second.body.text);
      expect(first.body.provenance.requestId).toBe(second.body.provenance.requestId);
    }

    const withEvidence = await processor.handle({ stepId: 'L1', evidenceKind: 'location_photo' });
    expect(withEvidence.httpStatus).toBe(200);
    expect(calls).toBe(2);

    const differentStep = await processor.handle({ stepId: 'L2' });
    expect(differentStep.httpStatus).toBe(200);
    expect(calls).toBe(3);

    // Failed provider call must not be cached; next request retries.
    let failCalls = 0;
    const flakyFetch = (async () => {
      failCalls += 1;
      if (failCalls === 1) {
        return new Response(JSON.stringify({ error: { message: 'denied' } }), {
          status: 401,
          headers: { 'content-type': 'application/json', 'x-request-id': 'req-fail-1' },
        });
      }
      return new Response(JSON.stringify({
        model: 'model',
        choices: [{ finish_reason: 'stop', message: { content: GOOD_MODEL_CONTENT } }],
      }), { status: 200 });
    }) as typeof fetch;
    const flakyProcessor = createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: flakyFetch,
      promptText: 'PROMPT',
    });
    const failed = await flakyProcessor.handle({ stepId: 'L3' });
    expect(failed.httpStatus).toBe(502);
    if (failed.body.status === 'error') expect(failed.body.error.code).toBe('provider_unauthorized');
    expect(flakyProcessor.cacheSize()).toBe(0);
    const retried = await flakyProcessor.handle({ stepId: 'L3' });
    expect(retried.httpStatus).toBe(200);
    expect(failCalls).toBe(2);

    // Validation failure must not be cached either.
    let validationCalls = 0;
    const invalidThenValid = (async () => {
      validationCalls += 1;
      return new Response(JSON.stringify({
        model: 'model',
        choices: [{
          finish_reason: 'stop',
          message: {
            content: validationCalls === 1 ? JSON.stringify({ text: 'Нужен диагноз.' }) : GOOD_MODEL_CONTENT,
          },
        }],
      }), { status: 200 });
    }) as typeof fetch;
    const validationProcessor = createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: invalidThenValid,
      promptText: 'PROMPT',
    });
    const rejected = await validationProcessor.handle({ stepId: 'L4' });
    expect(rejected.httpStatus).toBe(502);
    if (rejected.body.status === 'error') expect(rejected.body.error.code).toBe('comment_validation_failed');
    expect(validationProcessor.cacheSize()).toBe(0);
    const accepted = await validationProcessor.handle({ stepId: 'L4' });
    expect(accepted.httpStatus).toBe(200);
    expect(validationCalls).toBe(2);
  });

  it('expires cache entries after TTL and coalesces parallel duplicate requests', async () => {
    let clock = 1_000;
    let calls = 0;
    const processor = createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: (async () => {
        calls += 1;
        return new Response(JSON.stringify({
          model: 'model',
          choices: [{ finish_reason: 'stop', message: { content: GOOD_MODEL_CONTENT } }],
        }), { status: 200 });
      }) as typeof fetch,
      promptText: 'PROMPT',
      cacheTtlMs: 100,
      nowMs: () => clock,
    });
    await processor.handle({ stepId: 'L1' });
    expect(calls).toBe(1);
    clock = 1_099;
    await processor.handle({ stepId: 'L1' });
    expect(calls).toBe(1);
    clock = 1_101;
    await processor.handle({ stepId: 'L1' });
    expect(calls).toBe(2);

    let resolveFetch: ((response: Response) => void) | undefined;
    let inflightCalls = 0;
    const deferredFetch = (() => {
      inflightCalls += 1;
      return new Promise<Response>((resolvePromise) => {
        resolveFetch = resolvePromise;
      });
    }) as unknown as typeof fetch;
    const parallelProcessor = createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: deferredFetch,
      promptText: 'PROMPT',
    });
    const p1 = parallelProcessor.handle({ stepId: 'L2' });
    const p2 = parallelProcessor.handle({ stepId: 'L2' });
    expect(inflightCalls).toBe(1);
    resolveFetch?.(new Response(JSON.stringify({
      model: 'model',
      choices: [{ finish_reason: 'stop', message: { content: GOOD_MODEL_CONTENT } }],
    }), { status: 200 }));
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.httpStatus).toBe(200);
    expect(r2.httpStatus).toBe(200);
    expect(inflightCalls).toBe(1);
  });

  it.each([
    {
      name: '401',
      fetchFactory: () => (async () => new Response(JSON.stringify({ error: { message: `secret ${TEST_KEY}` } }), {
        status: 401,
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-401' },
      })) as typeof fetch,
      expectedHttp: 502,
      expectedCode: 'provider_unauthorized',
    },
    {
      name: '429',
      fetchFactory: () => (async () => new Response(JSON.stringify({ error: { message: `secret ${TEST_KEY}` } }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-429', 'retry-after': '4' },
      })) as typeof fetch,
      expectedHttp: 429,
      expectedCode: 'provider_rate_limited',
    },
    {
      name: 'invalid provider JSON',
      fetchFactory: () => (async () => new Response('not-json', { status: 200 })) as typeof fetch,
      expectedHttp: 502,
      expectedCode: 'provider_invalid_json',
    },
  ])('maps $name to explicit error without secrets or caching', async (testCase) => {
    const { logger, logs } = captureLogger();
    const processor = createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: testCase.fetchFactory(),
      logger,
      promptText: 'PROMPT',
    });
    const result = await processor.handle({ stepId: 'L1' });
    expect(result.httpStatus).toBe(testCase.expectedHttp);
    expect(result.body.status).toBe('error');
    if (result.body.status === 'error') {
      expect(result.body.error.code).toBe(testCase.expectedCode);
      expect(result.body.error).not.toHaveProperty('issues');
    }
    expect(result.body).not.toHaveProperty('text');
    expect(JSON.stringify(result.body)).not.toContain(TEST_KEY);
    expect(JSON.stringify(result.body)).not.toContain('secret');
    expect(processor.cacheSize()).toBe(0);
    const logText = JSON.stringify(logs);
    expect(logText).not.toContain(TEST_KEY);
    expect(logText).not.toContain('secret');
    expect(logText).not.toContain('data:image');
  });

  it('reports timeout, invalid completion, truncated content and validation failures explicitly', async () => {
    const timeoutFetch = ((_url: URL | RequestInfo, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      }, { once: true });
    })) as typeof fetch;
    const timeoutProcessor = createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: timeoutFetch,
      promptText: 'PROMPT',
      timeoutMs: 10,
    });
    const timeoutResult = await timeoutProcessor.handle({ stepId: 'L1' });
    expect(timeoutResult.httpStatus).toBe(504);
    if (timeoutResult.body.status === 'error') {
      expect(timeoutResult.body.error.code).toBe('provider_timeout');
    }

    const invalidCompletionFetch = (async () => new Response(JSON.stringify({ choices: [] }), { status: 200 })) as typeof fetch;
    const invalidCompletion = await createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: invalidCompletionFetch,
      promptText: 'PROMPT',
    }).handle({ stepId: 'L1' });
    expect(invalidCompletion.httpStatus).toBe(502);
    if (invalidCompletion.body.status === 'error') {
      expect(invalidCompletion.body.error.code).toBe('provider_invalid_completion');
    }

    const truncatedFetch = (async () => new Response(JSON.stringify({
      model: 'model',
      choices: [{ finish_reason: 'length', message: { content: '{"text":"оборвано' } }],
    }), { status: 200 })) as typeof fetch;
    const truncated = await createCommentProcessor({
      env: BASE_ENV,
      fetchImpl: truncatedFetch,
      promptText: 'PROMPT',
    }).handle({ stepId: 'L1' });
    expect(truncated.httpStatus).toBe(502);
    if (truncated.body.status === 'error') {
      expect(truncated.body.error.code).toBe('provider_truncated_response');
    }

    const cases = [
      'not json at all',
      '```json\n{"text":"Привет."}\n```',
      JSON.stringify({ text: 'Привет.', extra: true }),
      JSON.stringify({ text: 'а'.repeat(COMMENT_MAX_LENGTH + 1) }),
      JSON.stringify({ text: 'Нужен диагноз.' }),
      JSON.stringify({ text: 'Первая строка.\nВторая строка.' }),
      JSON.stringify({ text: 'Один. Два. Три.' }),
    ];
    for (const content of cases) {
      const { logger, logs } = captureLogger();
      const processor = createCommentProcessor({
        env: BASE_ENV,
        fetchImpl: successFetch(content),
        logger,
        promptText: 'PROMPT',
      });
      const result = await processor.handle({ stepId: 'L1' });
      expect(result.httpStatus, content).toBe(502);
      expect(result.body).toEqual({
        status: 'error',
        mode: 'real_ai',
        error: {
          code: 'comment_validation_failed',
          message: 'Комментарий модели не прошёл проверку формата и безопасности.',
        },
      });
      expect(processor.cacheSize()).toBe(0);
      const logText = JSON.stringify(logs);
      expect(logText).not.toContain(TEST_KEY);
      expect(logText).not.toContain('Нужен диагноз');
      expect(logText).not.toContain('Первая строка');
      expect(logText).not.toContain('аааааа');
    }
  });

  it('reports missing provider configuration without external calls', async () => {
    let calls = 0;
    const fetchSpy = (async () => {
      calls += 1;
      throw new Error('must not be called');
    }) as typeof fetch;
    const result = await createCommentProcessor({
      env: {},
      fetchImpl: fetchSpy,
      promptText: 'PROMPT',
    }).handle({ stepId: 'L1' });
    expect(result.httpStatus).toBe(503);
    if (result.body.status === 'error') {
      expect(result.body.error.code).toBe('provider_not_configured');
    }
    expect(calls).toBe(0);
  });
});

describe('short comment HTTP endpoint and health', () => {
  it('exposes POST /api/comment with validation, cache and safe health reporting', async () => {
    let calls = 0;
    const { logger, logs } = captureLogger();
    const deps: CommentServiceDeps = {
      env: BASE_ENV,
      fetchImpl: successFetch(GOOD_MODEL_CONTENT, () => {
        calls += 1;
      }),
      logger,
      promptText: 'COACH SYSTEM PROMPT',
    };
    const server = createReviewServer(deps);
    await new Promise<void>((resolvePromise) => server.listen(0, '127.0.0.1', resolvePromise));
    const address = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const healthResponse = await fetch(`${baseUrl}/api/health`);
      expect(healthResponse.status).toBe(200);
      const health = await healthResponse.json();
      expect(health.status).toBe('ok');
      expect(health.provider.configured).toBe(true);
      expect(health.comment).toEqual({ available: true });
      expect(JSON.stringify(health)).not.toContain(TEST_KEY);
      expect(JSON.stringify(health)).not.toContain('foundation-models.api.cloud.ru');

      const unconfiguredHealth = getHealthResponse({});
      expect(unconfiguredHealth.comment).toEqual({ available: false });
      expect(JSON.stringify(unconfiguredHealth)).not.toContain('GIGACHAT_API_KEY');

      const first = await fetch(`${baseUrl}/api/comment`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ stepId: 'L1' }),
      });
      expect(first.status).toBe(200);
      const firstBody = await first.json();
      expect(firstBody.status).toBe('ok');
      expect(firstBody.mode).toBe('real_ai');
      expect(firstBody.text).toBe(GOOD_COMMENT);
      expect(calls).toBe(1);

      const cached = await fetch(`${baseUrl}/api/comment`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ stepId: 'L1' }),
      });
      expect(cached.status).toBe(200);
      expect(calls).toBe(1);

      const extra = await fetch(`${baseUrl}/api/comment`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ stepId: 'L1', text: PRIVATE_TEXT }),
      });
      expect(extra.status).toBe(400);
      expect((await extra.json()).error.code).toBe('invalid_request');
      expect(calls).toBe(1);

      const wrongType = await fetch(`${baseUrl}/api/comment`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: '{}',
      });
      expect(wrongType.status).toBe(415);

      const wrongMethod = await fetch(`${baseUrl}/api/comment`);
      expect(wrongMethod.status).toBe(405);
      expect(wrongMethod.headers.get('allow')).toBe('POST');

      const invalidJson = await fetch(`${baseUrl}/api/comment`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{bad',
      });
      expect(invalidJson.status).toBe(400);
      expect((await invalidJson.json()).error.code).toBe('invalid_json');

      const oversized = await fetch(`${baseUrl}/api/comment`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ stepId: 'L1', padding: 'x'.repeat(MAX_COMMENT_REQUEST_BYTES + 100) }),
      });
      expect(oversized.status).toBe(413);

      const logText = JSON.stringify(logs);
      expect(logText).not.toContain(TEST_KEY);
      expect(logText).not.toContain(GOOD_COMMENT);
      expect(logText).not.toContain(PRIVATE_TEXT);
      expect(logText).not.toContain('data:image');
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });
});
