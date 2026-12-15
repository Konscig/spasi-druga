/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import {
  STORY_TITLE_MAX_LENGTH,
  STORY_TEXT_MAX_LENGTH,
  parseStoryModelResponse,
  storyJsonSchema,
  storyRequestSchema,
} from './story';
import { buildStoryContext, buildStoryPayload } from '../../server/story-context';
import {
  createStoryProcessor,
  DEFAULT_STORY_CACHE_TTL_MS,
  type StoryServiceDeps,
} from '../../server/story-service';
import { getHealthResponse }
  from '../../server/review-service';
import { createReviewServer, MAX_STORY_REQUEST_BYTES } from '../../server/index';
import type { ReviewLogger } from '../../server/review-service';

const TEST_KEY = 'story-secret-key-should-never-leak';
const PRIVATE_TEXT = 'Личное имя и заметка не должны попасть в сказку';
const BASE_ENV = {
  GIGACHAT_API_KEY: TEST_KEY,
  GIGACHAT_MODEL: 'GigaChat/GigaChat-4-708B-A41',
  GIGACHAT_API_BASE_URL: 'https://foundation-models.api.cloud.ru/v1',
};
const GOOD_TITLE = 'Начало маленького приключения';
const GOOD_TEXT = 'Кошка и владелец начинают добрый путь к уютному уголку. Впереди четыре маленьких шага. 🐾';
const GOOD_MODEL_CONTENT = JSON.stringify({ title: GOOD_TITLE, text: GOOD_TEXT });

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
      id: 'story-test',
      model: 'GigaChat-4-708B-A41B:4.0.17.11',
      choices: [{
        finish_reason: 'stop',
        message: {
          content,
          reasoning: 'reasoning must not be used as output',
        },
      }],
      usage: { prompt_tokens: 321, completion_tokens: 111, total_tokens: 432 },
    }), {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'x-request-id': 'story-req-1',
      },
    });
  }) as typeof fetch;
}

describe('quest story post-validation', () => {
  it('accepts a short fairy-tale JSON with title, text and one emoji', () => {
    expect(parseStoryModelResponse(GOOD_MODEL_CONTENT)).toEqual({
      success: true,
      title: GOOD_TITLE,
      text: GOOD_TEXT,
    });
    const normalized = parseStoryModelResponse(JSON.stringify({
      title: `  ${GOOD_TITLE}  `,
      text: `  ${GOOD_TEXT}  `,
    }));
    expect(normalized).toEqual({ success: true, title: GOOD_TITLE, text: GOOD_TEXT });
  });

  it('rejects non-JSON, markdown/prose around JSON, arrays and extra fields', () => {
    for (const content of [
      '',
      'not json',
      '```json\n{"title":"Тёплый старт","text":"Кошка и владелец начинают путь. 🐾"}\n```',
      'Вот история: {"title":"Тёплый старт","text":"Кошка и владелец начинают путь. 🐾"}',
      JSON.stringify(['Тёплый старт', 'Кошка и владелец начинают путь.']),
      JSON.stringify({ title: 'Тёплый старт', text: 'Кошка и владелец начинают путь.', mood: 'happy' }),
      JSON.stringify({ title: 'Тёплый старт' }),
      JSON.stringify({ text: 'Кошка и владелец начинают путь.' }),
    ]) {
      expect(parseStoryModelResponse(content).success, content).toBe(false);
    }
    expect(parseStoryModelResponse(42).success).toBe(false);
  });

  it('rejects empty, long title/text, too many sentences and multiline fields', () => {
    expect(parseStoryModelResponse(JSON.stringify({ title: '', text: GOOD_TEXT })).success).toBe(false);
    expect(parseStoryModelResponse(JSON.stringify({ title: GOOD_TITLE, text: '' })).success).toBe(false);
    expect(parseStoryModelResponse(JSON.stringify({
      title: 'а'.repeat(STORY_TITLE_MAX_LENGTH + 1),
      text: GOOD_TEXT,
    })).success).toBe(false);
    expect(parseStoryModelResponse(JSON.stringify({
      title: GOOD_TITLE,
      text: 'а'.repeat(STORY_TEXT_MAX_LENGTH + 1),
    })).success).toBe(false);
    expect(parseStoryModelResponse(JSON.stringify({
      title: GOOD_TITLE,
      text: 'Первая фраза. Вторая фраза. Третья фраза. Четвёртая фраза.',
    })).success).toBe(false);
    expect(parseStoryModelResponse(JSON.stringify({
      title: 'Строка 1\nСтрока 2',
      text: GOOD_TEXT,
    })).success).toBe(false);
    expect(parseStoryModelResponse(JSON.stringify({
      title: GOOD_TITLE,
      text: 'Строка 1.\nСтрока 2.',
    })).success).toBe(false);
    expect(parseStoryModelResponse(JSON.stringify({
      title: GOOD_TITLE,
      text: 'Первая фраза. Вторая фраза. Третья фраза.',
    })).success).toBe(true);
  });

  it('rejects markdown, questions and prohibited medical/achievement words', () => {
    const invalidPairs = [
      { title: '# Заголовок', text: GOOD_TEXT },
      { title: GOOD_TITLE, text: '- Сделайте шаг.' },
      { title: GOOD_TITLE, text: '**Важно** идти спокойно.' },
      { title: GOOD_TITLE, text: 'Кошка и владелец начинают путь. Что дальше?' },
      { title: GOOD_TITLE, text: 'Нужно уточнить диагноз.' },
      { title: GOOD_TITLE, text: 'Назначим лечение.' },
      { title: GOOD_TITLE, text: 'Дайте лекарства.' },
      { title: GOOD_TITLE, text: 'Увеличьте дозировку.' },
      { title: GOOD_TITLE, text: 'Навык освоен.' },
      { title: GOOD_TITLE, text: 'Это достижение.' },
      { title: GOOD_TITLE, text: 'Ставим балл 5.' },
      { title: GOOD_TITLE, text: 'Хорошая оценка.' },
    ];
    for (const pair of invalidPairs) {
      expect(parseStoryModelResponse(JSON.stringify(pair)).success, JSON.stringify(pair)).toBe(false);
    }
  });

  it('limits total emoji and requires letters in title and text', () => {
    expect(parseStoryModelResponse(JSON.stringify({
      title: 'Путь 🐾',
      text: 'Кошка и владелец начинают путь. ✨ Уют уже рядом. 🏡',
    })).success).toBe(false);
    expect(parseStoryModelResponse(JSON.stringify({ title: '🐾', text: GOOD_TEXT })).success).toBe(false);
    expect(parseStoryModelResponse(JSON.stringify({ title: GOOD_TITLE, text: '✨🐾' })).success).toBe(false);
  });
});

describe('quest story request and public payload', () => {
  it('accepts only tray_quest_intro cue and rejects any user data', () => {
    expect(storyRequestSchema.safeParse({ cue: 'tray_quest_intro' }).success).toBe(true);
    for (const invalid of [
      { cue: 'other' },
      {},
      { cue: 'tray_quest_intro', name: 'Мурка' },
      { cue: 'tray_quest_intro', profile: { petName: 'Мурка' } },
      { cue: 'tray_quest_intro', photoDataUrl: 'data:image/png;base64,AAAA' },
      { cue: 'tray_quest_intro', text: PRIVATE_TEXT },
      { cue: 'tray_quest_intro', locale: 'ru' },
    ]) {
      expect(storyRequestSchema.safeParse(invalid).success, JSON.stringify(invalid)).toBe(false);
    }
  });

  it('builds fixed quest context with four route stages and no user data', () => {
    const context = buildStoryContext({ cue: 'tray_quest_intro' });
    expect(context.cue).toBe('tray_quest_intro');
    expect(context.quest.title).toBe('Дружба с лотком');
    expect(context.quest.route).toEqual(['Уютный уголок', 'Подходящий лоток', 'Первое знакомство', 'Закрепление']);
    expect(context.quest.characters).toContain('кличка');
    expect(context.quest.characters).toContain('не придумывай');

    const { messages } = buildStoryPayload({ cue: 'tray_quest_intro' }, 'STORY SYSTEM PROMPT');
    expect(messages[0]).toEqual({ role: 'system', content: 'STORY SYSTEM PROMPT' });
    expect(typeof messages[1].content).toBe('string');
    const serialized = JSON.stringify(messages);
    expect(serialized).not.toContain('Мурка');
    expect(serialized).not.toContain(PRIVATE_TEXT);
    expect(serialized).not.toContain('data:image');
    expect(serialized).not.toContain('photoDataUrl');
    expect(serialized).not.toContain('email');
  });

  it('sends response_format json_schema {title,text} and returns validated story with safe provenance', async () => {
    const { logger, logs } = captureLogger();
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const processor = createStoryProcessor({
      env: BASE_ENV,
      fetchImpl: successFetch(GOOD_MODEL_CONTENT, (url, init) => {
        capturedUrl = url;
        capturedInit = init;
      }),
      logger,
      promptText: 'STORY SYSTEM PROMPT',
      now: () => new Date('2026-12-15T14:00:00.000Z'),
      perfNow: () => 50,
    });

    const result = await processor.handle({ cue: 'tray_quest_intro' });
    expect(result.httpStatus).toBe(200);
    expect(result.body.status).toBe('ok');
    if (result.body.status !== 'ok') return;
    expect(result.body.mode).toBe('real_ai');
    expect(result.body.title).toBe(GOOD_TITLE);
    expect(result.body.text).toBe(GOOD_TEXT);
    expect(result.body.provenance).toEqual({
      provider: 'cloudru_gigachat',
      model: 'GigaChat-4-708B-A41B:4.0.17.11',
      requestedModel: 'GigaChat/GigaChat-4-708B-A41',
      promptVersion: 'story-v1',
      cue: 'tray_quest_intro',
      timestamp: '2026-12-15T14:00:00.000Z',
      requestId: 'story-req-1',
      latencyMs: result.body.provenance.latencyMs,
      usage: { prompt_tokens: 321, completion_tokens: 111, total_tokens: 432 },
    });

    expect(capturedUrl).toBe('https://foundation-models.api.cloud.ru/v1/chat/completions');
    expect(capturedInit?.redirect).toBe('error');
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Bearer ${TEST_KEY}`);
    const body = JSON.parse(String(capturedInit?.body));
    expect(body.model).toBe('GigaChat/GigaChat-4-708B-A41');
    expect(body.stream).toBe(false);
    expect(body.temperature).toBe(0.5);
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: {
        name: 'quest_story',
        strict: true,
        schema: storyJsonSchema,
      },
    });
    expect(body.response_format.json_schema.schema).toEqual({
      type: 'object',
      additionalProperties: false,
      required: ['title', 'text'],
      properties: {
        title: { type: 'string', minLength: 1, maxLength: STORY_TITLE_MAX_LENGTH },
        text: { type: 'string', minLength: 1, maxLength: STORY_TEXT_MAX_LENGTH },
      },
    });
    expect(body.messages).toHaveLength(2);
    const serializedMessages = JSON.stringify(body.messages);
    expect(serializedMessages).toContain('Дружба с лотком');
    expect(serializedMessages).toContain('Уютный уголок');
    expect(serializedMessages).not.toContain(PRIVATE_TEXT);
    expect(serializedMessages).not.toContain('data:image');
    expect(serializedMessages).not.toContain('Мурка');

    const logText = JSON.stringify(logs);
    expect(logText).not.toContain(TEST_KEY);
    expect(logText).not.toContain(GOOD_TITLE);
    expect(logText).not.toContain(GOOD_TEXT);
    expect(logText).not.toContain('Дружба с лотком');
    expect(logText).not.toContain('data:image');
    expect(logs[0]).toMatchObject({
      event: 'story_request_succeeded',
      cue: 'tray_quest_intro',
      model: 'GigaChat-4-708B-A41B:4.0.17.11',
      requestId: 'story-req-1',
    });
    expect((logs[0] as { titleChars?: number }).titleChars).toBe(GOOD_TITLE.length);
    expect((logs[0] as { textChars?: number }).textChars).toBe(GOOD_TEXT.length);
  });

  it('rejects invalid cue/input with 400 and zero provider calls without logging private data', async () => {
    let calls = 0;
    const fetchSpy = (async () => {
      calls += 1;
      throw new Error('must not be called');
    }) as typeof fetch;
    const { logger, logs } = captureLogger();
    const processor = createStoryProcessor({
      env: BASE_ENV,
      fetchImpl: fetchSpy,
      logger,
      promptText: 'PROMPT',
    });

    for (const invalid of [
      { cue: 'other' },
      { cue: 'tray_quest_intro', name: 'Мурка' },
      { cue: 'tray_quest_intro', text: PRIVATE_TEXT },
      { cue: 'tray_quest_intro', profile: { petName: 'Мурка' } },
    ]) {
      const result = await processor.handle(invalid);
      expect(result.httpStatus).toBe(400);
      expect(result.body).toEqual({
        status: 'error',
        mode: 'real_ai',
        error: { code: 'invalid_request', message: 'Некорректный запрос сказочного вступления.' },
      });
    }
    expect(calls).toBe(0);
    const logText = JSON.stringify(logs);
    expect(logText).not.toContain(TEST_KEY);
    expect(logText).not.toContain(PRIVATE_TEXT);
    expect(logText).not.toContain('Мурка');
  });
});

describe('quest story cache and provider failures', () => {
  it('caches successful stories by cue and does not cache failures', async () => {
    let calls = 0;
    const processor = createStoryProcessor({
      env: BASE_ENV,
      fetchImpl: (async () => {
        calls += 1;
        return new Response(JSON.stringify({
          model: 'model',
          choices: [{ finish_reason: 'stop', message: { content: GOOD_MODEL_CONTENT } }],
        }), { status: 200 });
      }) as typeof fetch,
      promptText: 'PROMPT',
      cacheTtlMs: DEFAULT_STORY_CACHE_TTL_MS,
    });
    const first = await processor.handle({ cue: 'tray_quest_intro' });
    const second = await processor.handle({ cue: 'tray_quest_intro' });
    expect(first.httpStatus).toBe(200);
    expect(second.httpStatus).toBe(200);
    expect(calls).toBe(1);
    expect(processor.cacheSize()).toBe(1);
    if (first.body.status === 'ok' && second.body.status === 'ok') {
      expect(first.body.title).toBe(second.body.title);
      expect(first.body.text).toBe(second.body.text);
      expect(first.body.provenance.requestId).toBe(second.body.provenance.requestId);
    }

    let failCalls = 0;
    const flakyFetch = (async () => {
      failCalls += 1;
      if (failCalls === 1) {
        return new Response(JSON.stringify({ error: { message: 'denied' } }), {
          status: 401,
          headers: { 'content-type': 'application/json', 'x-request-id': 'req-story-fail' },
        });
      }
      return new Response(JSON.stringify({
        model: 'model',
        choices: [{ finish_reason: 'stop', message: { content: GOOD_MODEL_CONTENT } }],
      }), { status: 200 });
    }) as typeof fetch;
    const flakyProcessor = createStoryProcessor({
      env: BASE_ENV,
      fetchImpl: flakyFetch,
      promptText: 'PROMPT',
    });
    const failed = await flakyProcessor.handle({ cue: 'tray_quest_intro' });
    expect(failed.httpStatus).toBe(502);
    if (failed.body.status === 'error') expect(failed.body.error.code).toBe('provider_unauthorized');
    expect(flakyProcessor.cacheSize()).toBe(0);
    const retried = await flakyProcessor.handle({ cue: 'tray_quest_intro' });
    expect(retried.httpStatus).toBe(200);
    expect(failCalls).toBe(2);

    let validationCalls = 0;
    const invalidThenValid = (async () => {
      validationCalls += 1;
      return new Response(JSON.stringify({
        model: 'model',
        choices: [{
          finish_reason: 'stop',
          message: {
            content: validationCalls === 1
              ? JSON.stringify({ title: GOOD_TITLE, text: 'Нужен диагноз.' })
              : GOOD_MODEL_CONTENT,
          },
        }],
      }), { status: 200 });
    }) as typeof fetch;
    const validationProcessor = createStoryProcessor({
      env: BASE_ENV,
      fetchImpl: invalidThenValid,
      promptText: 'PROMPT',
    });
    const rejected = await validationProcessor.handle({ cue: 'tray_quest_intro' });
    expect(rejected.httpStatus).toBe(502);
    if (rejected.body.status === 'error') expect(rejected.body.error.code).toBe('story_validation_failed');
    expect(validationProcessor.cacheSize()).toBe(0);
    const accepted = await validationProcessor.handle({ cue: 'tray_quest_intro' });
    expect(accepted.httpStatus).toBe(200);
    expect(validationCalls).toBe(2);
  });

  it('expires cache entries after TTL and coalesces parallel duplicate requests', async () => {
    let clock = 1_000;
    let calls = 0;
    const processor = createStoryProcessor({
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
    await processor.handle({ cue: 'tray_quest_intro' });
    expect(calls).toBe(1);
    clock = 1_099;
    await processor.handle({ cue: 'tray_quest_intro' });
    expect(calls).toBe(1);
    clock = 1_101;
    await processor.handle({ cue: 'tray_quest_intro' });
    expect(calls).toBe(2);

    let resolveFetch: ((response: Response) => void) | undefined;
    let inflightCalls = 0;
    const deferredFetch = (() => {
      inflightCalls += 1;
      return new Promise<Response>((resolvePromise) => {
        resolveFetch = resolvePromise;
      });
    }) as unknown as typeof fetch;
    const parallelProcessor = createStoryProcessor({
      env: BASE_ENV,
      fetchImpl: deferredFetch,
      promptText: 'PROMPT',
    });
    const p1 = parallelProcessor.handle({ cue: 'tray_quest_intro' });
    const p2 = parallelProcessor.handle({ cue: 'tray_quest_intro' });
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
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-story-401' },
      })) as typeof fetch,
      expectedHttp: 502,
      expectedCode: 'provider_unauthorized',
    },
    {
      name: '429',
      fetchFactory: () => (async () => new Response(JSON.stringify({ error: { message: `secret ${TEST_KEY}` } }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-story-429', 'retry-after': '4' },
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
    const processor = createStoryProcessor({
      env: BASE_ENV,
      fetchImpl: testCase.fetchFactory(),
      logger,
      promptText: 'PROMPT',
    });
    const result = await processor.handle({ cue: 'tray_quest_intro' });
    expect(result.httpStatus).toBe(testCase.expectedHttp);
    expect(result.body.status).toBe('error');
    if (result.body.status === 'error') {
      expect(result.body.error.code).toBe(testCase.expectedCode);
      expect(result.body.error).not.toHaveProperty('issues');
    }
    expect(result.body).not.toHaveProperty('title');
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
    const timeoutProcessor = createStoryProcessor({
      env: BASE_ENV,
      fetchImpl: timeoutFetch,
      promptText: 'PROMPT',
      timeoutMs: 10,
    });
    const timeoutResult = await timeoutProcessor.handle({ cue: 'tray_quest_intro' });
    expect(timeoutResult.httpStatus).toBe(504);
    if (timeoutResult.body.status === 'error') {
      expect(timeoutResult.body.error.code).toBe('provider_timeout');
    }

    const invalidCompletionFetch = (async () => new Response(JSON.stringify({ choices: [] }), { status: 200 })) as typeof fetch;
    const invalidCompletion = await createStoryProcessor({
      env: BASE_ENV,
      fetchImpl: invalidCompletionFetch,
      promptText: 'PROMPT',
    }).handle({ cue: 'tray_quest_intro' });
    expect(invalidCompletion.httpStatus).toBe(502);
    if (invalidCompletion.body.status === 'error') {
      expect(invalidCompletion.body.error.code).toBe('provider_invalid_completion');
    }

    const truncatedFetch = (async () => new Response(JSON.stringify({
      model: 'model',
      choices: [{ finish_reason: 'length', message: { content: '{"title":"оборвано' } }],
    }), { status: 200 })) as typeof fetch;
    const truncated = await createStoryProcessor({
      env: BASE_ENV,
      fetchImpl: truncatedFetch,
      promptText: 'PROMPT',
    }).handle({ cue: 'tray_quest_intro' });
    expect(truncated.httpStatus).toBe(502);
    if (truncated.body.status === 'error') {
      expect(truncated.body.error.code).toBe('provider_truncated_response');
    }

    const cases = [
      'not json at all',
      '```json\n{"title":"Старт","text":"Кошка идёт вперёд. 🐾"}\n```',
      JSON.stringify({ title: GOOD_TITLE, text: GOOD_TEXT, extra: true }),
      JSON.stringify({ title: 'а'.repeat(STORY_TITLE_MAX_LENGTH + 1), text: GOOD_TEXT }),
      JSON.stringify({ title: GOOD_TITLE, text: 'а'.repeat(STORY_TEXT_MAX_LENGTH + 1) }),
      JSON.stringify({ title: GOOD_TITLE, text: 'Строка 1.\nСтрока 2.' }),
      JSON.stringify({ title: GOOD_TITLE, text: 'Что дальше?' }),
      JSON.stringify({ title: GOOD_TITLE, text: '**Важно** идти спокойно.' }),
      JSON.stringify({ title: GOOD_TITLE, text: 'Нужен диагноз.' }),
      JSON.stringify({ title: GOOD_TITLE, text: 'Один. Два. Три. Четыре.' }),
      JSON.stringify({ title: 'Путь 🐾', text: 'Идём вперёд. ✨ Уют рядом. 🏡' }),
    ];
    for (const content of cases) {
      const { logger, logs } = captureLogger();
      const processor = createStoryProcessor({
        env: BASE_ENV,
        fetchImpl: successFetch(content),
        logger,
        promptText: 'PROMPT',
      });
      const result = await processor.handle({ cue: 'tray_quest_intro' });
      expect(result.httpStatus, content).toBe(502);
      expect(result.body).toEqual({
        status: 'error',
        mode: 'real_ai',
        error: {
          code: 'story_validation_failed',
          message: 'Сказочное вступление модели не прошло проверку формата и безопасности.',
        },
      });
      expect(processor.cacheSize()).toBe(0);
      const logText = JSON.stringify(logs);
      expect(logText).not.toContain(TEST_KEY);
      expect(logText).not.toContain('Нужен диагноз');
      expect(logText).not.toContain('Строка 1');
      expect(logText).not.toContain('аааааа');
    }
  });

  it('reports missing provider configuration without external calls', async () => {
    let calls = 0;
    const fetchSpy = (async () => {
      calls += 1;
      throw new Error('must not be called');
    }) as typeof fetch;
    const result = await createStoryProcessor({
      env: {},
      fetchImpl: fetchSpy,
      promptText: 'PROMPT',
    }).handle({ cue: 'tray_quest_intro' });
    expect(result.httpStatus).toBe(503);
    if (result.body.status === 'error') {
      expect(result.body.error.code).toBe('provider_not_configured');
    }
    expect(calls).toBe(0);
  });
});

describe('quest story HTTP endpoint and health', () => {
  it('exposes POST /api/story with strict input, cache, health and safe logs', async () => {
    let calls = 0;
    const { logger, logs } = captureLogger();
    const deps: StoryServiceDeps = {
      env: BASE_ENV,
      fetchImpl: successFetch(GOOD_MODEL_CONTENT, () => {
        calls += 1;
      }),
      logger,
      promptText: 'STORY SYSTEM PROMPT',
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
      expect(health.story).toEqual({ available: true });
      expect(JSON.stringify(health)).not.toContain(TEST_KEY);
      expect(JSON.stringify(health)).not.toContain('foundation-models.api.cloud.ru');

      const unconfiguredHealth = getHealthResponse({});
      expect(unconfiguredHealth.story).toEqual({ available: false });
      expect(unconfiguredHealth.comment).toEqual({ available: false });
      expect(JSON.stringify(unconfiguredHealth)).not.toContain('GIGACHAT_API_KEY');

      const first = await fetch(`${baseUrl}/api/story`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cue: 'tray_quest_intro' }),
      });
      expect(first.status).toBe(200);
      const firstBody = await first.json();
      expect(firstBody.status).toBe('ok');
      expect(firstBody.mode).toBe('real_ai');
      expect(firstBody.title).toBe(GOOD_TITLE);
      expect(firstBody.text).toBe(GOOD_TEXT);
      expect(calls).toBe(1);

      const cached = await fetch(`${baseUrl}/api/story`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cue: 'tray_quest_intro' }),
      });
      expect(cached.status).toBe(200);
      expect(calls).toBe(1);

      const extra = await fetch(`${baseUrl}/api/story`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cue: 'tray_quest_intro', name: PRIVATE_TEXT }),
      });
      expect(extra.status).toBe(400);
      expect((await extra.json()).error.code).toBe('invalid_request');
      expect(calls).toBe(1);

      const badCue = await fetch(`${baseUrl}/api/story`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cue: 'unknown' }),
      });
      expect(badCue.status).toBe(400);
      expect((await badCue.json()).error.code).toBe('invalid_request');

      const invalidJson = await fetch(`${baseUrl}/api/story`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{bad',
      });
      expect(invalidJson.status).toBe(400);
      expect((await invalidJson.json()).error.code).toBe('invalid_json');

      const wrongType = await fetch(`${baseUrl}/api/story`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: '{}',
      });
      expect(wrongType.status).toBe(415);

      const wrongMethod = await fetch(`${baseUrl}/api/story`);
      expect(wrongMethod.status).toBe(405);
      expect(wrongMethod.headers.get('allow')).toBe('POST');

      const oversized = await fetch(`${baseUrl}/api/story`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cue: 'tray_quest_intro', padding: 'x'.repeat(MAX_STORY_REQUEST_BYTES + 100) }),
      });
      expect(oversized.status).toBe(413);

      const logText = JSON.stringify(logs);
      expect(logText).not.toContain(TEST_KEY);
      expect(logText).not.toContain(GOOD_TITLE);
      expect(logText).not.toContain(GOOD_TEXT);
      expect(logText).not.toContain(PRIVATE_TEXT);
      expect(logText).not.toContain('data:image');
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });
});
