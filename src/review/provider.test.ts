import { describe, expect, it } from 'vitest';
import {
  chatCompletion,
  inspectProviderStatus,
  listModels,
  loadProviderConfig,
  loadProviderEndpoint,
  parseStrictJsonContent,
  ProviderError,
  validateProviderBaseUrl,
  type ProviderConfig,
} from '../../server/providers/cloudru-gigachat';

const TEST_KEY = 'test-secret-key-should-never-leak';
const TEST_CONFIG: ProviderConfig = {
  apiKey: TEST_KEY,
  baseUrl: 'https://foundation-models.api.cloud.ru/v1',
  model: 'GigaChat/GigaChat-4-708B-A41',
  timeoutMs: 5_000,
};

function expectProviderError(error: unknown, code: string): ProviderError {
  expect(error).toBeInstanceOf(ProviderError);
  const providerError = error as ProviderError;
  expect(providerError.code).toBe(code);
  expect(providerError.message).not.toContain(TEST_KEY);
  expect(JSON.stringify(providerError.meta)).not.toContain(TEST_KEY);
  return providerError;
}

describe('Cloud.ru GigaChat provider configuration', () => {
  it('accepts only the fixed HTTPS Cloud.ru Foundation Models base URL', () => {
    expect(validateProviderBaseUrl('https://foundation-models.api.cloud.ru/v1')).toBe(
      'https://foundation-models.api.cloud.ru/v1',
    );
    expect(validateProviderBaseUrl('https://foundation-models.api.cloud.ru/v1/')).toBe(
      'https://foundation-models.api.cloud.ru/v1',
    );
    for (const invalid of [
      'http://foundation-models.api.cloud.ru/v1',
      'https://api.giga.chat/v1',
      'https://foundation-models.api.cloud.ru/v2',
      'https://user:pass@foundation-models.api.cloud.ru/v1',
      'https://foundation-models.api.cloud.ru/v1?x=1',
      'https://foundation-models.api.cloud.ru/v1#fragment',
      'not a url',
    ]) {
      expect(() => validateProviderBaseUrl(invalid)).toThrow(ProviderError);
    }
  });

  it('reads the server key from env with GIGACHAT_API_KEY precedence and LLM_API_KEY fallback', () => {
    const withPrimary = loadProviderConfig({
      GIGACHAT_API_KEY: 'primary-key',
      LLM_API_KEY: 'fallback-key',
      GIGACHAT_API_BASE_URL: 'https://foundation-models.api.cloud.ru/v1',
      GIGACHAT_MODEL: 'GigaChat/GigaChat-4-708B-A41',
    });
    expect(withPrimary.apiKey).toBe('primary-key');

    const withFallback = loadProviderEndpoint({
      LLM_API_KEY: 'fallback-key',
    });
    expect(withFallback.apiKey).toBe('fallback-key');
    expect(withFallback.baseUrl).toBe('https://foundation-models.api.cloud.ru/v1');

    expect(() => loadProviderEndpoint({})).toThrow(ProviderError);
    expect(() => loadProviderConfig({ GIGACHAT_API_KEY: 'key' })).toThrow(ProviderError);
    expect(() => loadProviderConfig({
      GIGACHAT_API_KEY: 'key',
      GIGACHAT_MODEL: 'model',
      GIGACHAT_RESPONSE_FORMAT: 'xml',
    })).toThrow(ProviderError);
  });

  it('reports health status without exposing key or raw URL', () => {
    const status = inspectProviderStatus({
      GIGACHAT_API_KEY: TEST_KEY,
      GIGACHAT_MODEL: 'GigaChat/GigaChat-4-708B-A41',
    });
    expect(status.configured).toBe(true);
    expect(status.apiKeyConfigured).toBe(true);
    expect(status.model).toBe('GigaChat/GigaChat-4-708B-A41');
    expect(status.pricing).toEqual({
      currency: 'RUB',
      inputPerMillionRub: 0,
      outputPerMillionRub: 0,
      source: 'model_catalog',
    });
    expect(JSON.stringify(status)).not.toContain(TEST_KEY);
    expect(JSON.stringify(status)).not.toContain('foundation-models.api.cloud.ru');

    const envPriced = inspectProviderStatus({
      GIGACHAT_API_KEY: TEST_KEY,
      GIGACHAT_MODEL: 'vendor/unknown-model',
      GIGACHAT_INPUT_COST_RUB_PER_MILLION: '10',
      GIGACHAT_OUTPUT_COST_RUB_PER_MILLION: '20',
    });
    expect(envPriced.pricing).toEqual({
      currency: 'RUB',
      inputPerMillionRub: 10,
      outputPerMillionRub: 20,
      source: 'env',
    });

    const unknownModel = inspectProviderStatus({
      GIGACHAT_API_KEY: TEST_KEY,
      GIGACHAT_MODEL: 'vendor/unknown-model',
    });
    expect(unknownModel.pricing).toBeNull();

    const unconfigured = inspectProviderStatus({ GIGACHAT_API_BASE_URL: 'http://bad.example/v1' });
    expect(unconfigured.configured).toBe(false);
    expect(unconfigured.pricing).toBeNull();
    expect(unconfigured.issues).toContain('missing_api_key');
    expect(unconfigured.issues).toContain('invalid_base_url');
  });
});

describe('Cloud.ru GigaChat chat completions', () => {
  it('sends an OpenAI-compatible multimodal JSON request and parses usage and latency', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;
    const fetchImpl = (async (url: URL | RequestInfo, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(JSON.stringify({
        id: 'chatcmpl-test',
        model: 'GigaChat/GigaChat-4-708B-A41',
        choices: [{
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({ criteria: [] }),
            reasoning: 'ignored reasoning text',
          },
        }],
        usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
      }), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-request-id': 'req-success-1',
        },
      });
    }) as typeof fetch;

    const started = performance.now();
    const result = await chatCompletion({
      config: TEST_CONFIG,
      messages: [
        { role: 'system', content: 'system prompt' },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'synthetic context' },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
          ],
        },
      ],
      responseFormat: 'json_schema',
      jsonSchema: { type: 'object' },
      fetchImpl,
      now: () => 1_000,
    });
    expect(performance.now() - started).toBeGreaterThanOrEqual(0);

    expect(capturedUrl).toBe('https://foundation-models.api.cloud.ru/v1/chat/completions');
    expect(capturedInit?.method).toBe('POST');
    expect(capturedInit?.redirect).toBe('error');
    expect(capturedInit?.signal).toBeInstanceOf(AbortSignal);
    expect((capturedInit?.headers as Record<string, string>).authorization).toBe(`Bearer ${TEST_KEY}`);
    const body = JSON.parse(String(capturedInit?.body));
    expect(body.model).toBe('GigaChat/GigaChat-4-708B-A41');
    expect(body.stream).toBe(false);
    expect(body.temperature).toBe(0);
    expect(body.messages).toHaveLength(2);
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'review_response', strict: true, schema: { type: 'object' } },
    });

    expect(result.content).toBe(JSON.stringify({ criteria: [] }));
    expect(result.model).toBe('GigaChat/GigaChat-4-708B-A41');
    expect(result.requestId).toBe('req-success-1');
    expect(result.finishReason).toBe('stop');
    expect(result.usage).toEqual({ prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('supports json_object and no response_format modes explicitly', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchImpl = (async (_url: URL | RequestInfo, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({
        model: 'model',
        choices: [{ finish_reason: 'stop', message: { content: '{}' } }],
      }), { status: 200 });
    }) as typeof fetch;

    await chatCompletion({
      config: TEST_CONFIG,
      messages: [{ role: 'user', content: 'test' }],
      responseFormat: 'json_object',
      fetchImpl,
    });
    await chatCompletion({
      config: TEST_CONFIG,
      messages: [{ role: 'user', content: 'test' }],
      responseFormat: 'none',
      fetchImpl,
    });
    expect(bodies[0].response_format).toEqual({ type: 'json_object' });
    expect(bodies[1]).not.toHaveProperty('response_format');
  });

  it.each([
    [401, 'unauthorized', undefined],
    [403, 'forbidden', undefined],
    [429, 'rate_limited', '12'],
    [400, 'provider_bad_request', undefined],
    [404, 'provider_not_found', undefined],
    [422, 'provider_validation_error', undefined],
    [500, 'provider_http_error', undefined],
  ] as const)('maps HTTP %i to %s without exposing provider body', async (status, code, retryAfter) => {
    const fetchImpl = (async () => new Response(JSON.stringify({
      error: { message: `provider body with ${TEST_KEY}` },
    }), {
      status,
      headers: {
        'content-type': 'application/json',
        'x-request-id': `req-${status}`,
        ...(retryAfter ? { 'retry-after': retryAfter } : {}),
      },
    })) as typeof fetch;

    let caught: unknown;
    try {
      await chatCompletion({
        config: TEST_CONFIG,
        messages: [{ role: 'user', content: 'test' }],
        responseFormat: 'none',
        fetchImpl,
      });
    } catch (error) {
      caught = error;
    }
    const providerError = expectProviderError(caught, code);
    expect(providerError.meta.httpStatus).toBe(status);
    expect(providerError.meta.requestId).toBe(`req-${status}`);
    if (retryAfter) expect(providerError.meta.retryAfter).toBe(retryAfter);
    expect(JSON.stringify(providerError)).not.toContain('provider body');
  });

  it('maps network errors, timeouts and malformed responses to explicit codes', async () => {
    const networkFetch = (async () => {
      throw new TypeError('network failed with secret?');
    }) as typeof fetch;
    await expect(chatCompletion({
      config: TEST_CONFIG,
      messages: [{ role: 'user', content: 'test' }],
      responseFormat: 'none',
      fetchImpl: networkFetch,
    })).rejects.toMatchObject({ code: 'network_error' });

    const timeoutFetch = ((_url: URL | RequestInfo, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) {
        reject(Object.assign(new Error('no signal'), { name: 'AbortError' }));
        return;
      }
      signal.addEventListener('abort', () => {
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      }, { once: true });
    })) as typeof fetch;
    let timeoutCaught: unknown;
    try {
      await chatCompletion({
        config: TEST_CONFIG,
        messages: [{ role: 'user', content: 'test' }],
        responseFormat: 'none',
        fetchImpl: timeoutFetch,
        timeoutMs: 10,
      });
    } catch (error) {
      timeoutCaught = error;
    }
    expectProviderError(timeoutCaught, 'timeout');

    const invalidJsonFetch = (async () => new Response('not-json', { status: 200 })) as typeof fetch;
    await expect(chatCompletion({
      config: TEST_CONFIG,
      messages: [{ role: 'user', content: 'test' }],
      responseFormat: 'none',
      fetchImpl: invalidJsonFetch,
    })).rejects.toMatchObject({ code: 'invalid_json' });

    const invalidCompletionFetch = (async () => new Response(JSON.stringify({ choices: [] }), {
      status: 200,
    })) as typeof fetch;
    await expect(chatCompletion({
      config: TEST_CONFIG,
      messages: [{ role: 'user', content: 'test' }],
      responseFormat: 'none',
      fetchImpl: invalidCompletionFetch,
    })).rejects.toMatchObject({ code: 'invalid_completion_response' });

    const truncatedFetch = (async () => new Response(JSON.stringify({
      model: 'model',
      choices: [{ finish_reason: 'length', message: { content: '{"partial":' } }],
    }), { status: 200 })) as typeof fetch;
    await expect(chatCompletion({
      config: TEST_CONFIG,
      messages: [{ role: 'user', content: 'test' }],
      responseFormat: 'none',
      fetchImpl: truncatedFetch,
    })).rejects.toMatchObject({ code: 'truncated_response' });
  });

  it('parses model metadata costs and rejects invalid model list shape', async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({
      object: 'list',
      data: [
        {
          id: 'GigaChat/GigaChat-4-708B-A41',
          owned_by: 'GigaChat',
          max_model_len: 8192,
          metadata: { prompt_tokens_cost: 0, generated_tokens_cost: 0 },
        },
        { id: 'other/model', metadata: {} },
      ],
    }), { status: 200 })) as typeof fetch;
    const models = await listModels(
      { apiKey: TEST_KEY, baseUrl: TEST_CONFIG.baseUrl, timeoutMs: 1_000 },
      { fetchImpl },
    );
    expect(models).toHaveLength(2);
    expect(models[0]).toMatchObject({
      id: 'GigaChat/GigaChat-4-708B-A41',
      maxModelLen: 8192,
      promptTokensCost: 0,
      generatedTokensCost: 0,
    });
    expect(models[1].promptTokensCost).toBeNull();

    const badFetch = (async () => new Response(JSON.stringify({ data: 'nope' }), { status: 200 })) as typeof fetch;
    await expect(listModels(
      { apiKey: TEST_KEY, baseUrl: TEST_CONFIG.baseUrl, timeoutMs: 1_000 },
      { fetchImpl: badFetch },
    )).rejects.toMatchObject({ code: 'invalid_json' });
  });

  it('parses only strict JSON objects from model content', () => {
    expect(parseStrictJsonContent('{"criteria":[]}')).toEqual({ criteria: [] });
    expect(() => parseStrictJsonContent('```json\n{"criteria":[]}\n```')).toThrow(ProviderError);
    expect(() => parseStrictJsonContent('Here is JSON: {"criteria":[]}')).toThrow(ProviderError);
    expect(() => parseStrictJsonContent('[1,2,3]')).toThrow(ProviderError);
    expect(() => parseStrictJsonContent('')).toThrow(ProviderError);
  });
});
