/// <reference types="node" />
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getHealthResponse,
  processReviewRequest,
  type ReviewLogger,
  type ReviewServiceDeps,
} from './review-service';
import {
  createCommentProcessor,
  type CommentProcessor,
} from './comment-service';
import {
  createStoryProcessor,
  type StoryProcessor,
} from './story-service';

export const MAX_REQUEST_BYTES = 12 * 1024 * 1024;
export const MAX_COMMENT_REQUEST_BYTES = 16 * 1024;
export const MAX_STORY_REQUEST_BYTES = 8 * 1024;
export const DEFAULT_REVIEW_SERVER_PORT = 8787;
export const REVIEW_SERVER_HOST = '127.0.0.1';

export type ReviewServerDeps = ReviewServiceDeps & {
  commentProcessor?: CommentProcessor;
  commentCacheTtlMs?: number;
  storyProcessor?: StoryProcessor;
  storyCacheTtlMs?: number;
};

class HttpRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpRequestError';
  }
}

function createDefaultLogger(): ReviewLogger {
  const write = (level: 'info' | 'error', metadata: Record<string, unknown>) => {
    try {
      process.stderr.write(`${JSON.stringify({ level, ...metadata })}\n`);
    } catch {
      // Logging must never break request handling.
    }
  };
  return {
    info: (metadata) => write('info', metadata),
    error: (metadata) => write('error', metadata),
  };
}

function writeJson(response: ServerResponse, statusCode: number, body: unknown): void {
  if (response.headersSent) return;
  const payload = JSON.stringify(body);
  response.statusCode = statusCode;
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.setHeader('cache-control', 'no-store');
  response.setHeader('x-content-type-options', 'nosniff');
  response.end(payload);
}

function writeApiError(
  response: ServerResponse,
  statusCode: number,
  code: string,
  message: string,
): void {
  writeJson(response, statusCode, {
    status: 'error',
    mode: 'real_ai',
    error: { code, message },
  });
}

function readJsonBody(request: IncomingMessage, maxBytes: number = MAX_REQUEST_BYTES): Promise<unknown> {
  return new Promise((resolvePromise, reject) => {
    const declaredLength = request.headers['content-length'];
    if (declaredLength !== undefined) {
      const parsedLength = Number(declaredLength);
      if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
        request.resume();
        reject(new HttpRequestError(413, 'payload_too_large', 'Тело запроса превышает допустимый размер.'));
        return;
      }
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (error: HttpRequestError) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    request.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      totalBytes += buffer.length;
      if (totalBytes > maxBytes) {
        fail(new HttpRequestError(413, 'payload_too_large', 'Тело запроса превышает допустимый размер.'));
        request.resume();
        return;
      }
      chunks.push(buffer);
    });

    request.on('end', () => {
      if (settled) return;
      settled = true;
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text.trim()) {
        reject(new HttpRequestError(400, 'invalid_json', 'Пустое тело запроса.'));
        return;
      }
      try {
        resolvePromise(JSON.parse(text));
      } catch {
        reject(new HttpRequestError(400, 'invalid_json', 'Некорректный JSON в теле запроса.'));
      }
    });

    request.on('error', () => {
      fail(new HttpRequestError(400, 'request_error', 'Не удалось прочитать тело запроса.'));
    });
  });
}

export function createReviewHttpHandler(
  deps: ReviewServerDeps = {},
): (request: IncomingMessage, response: ServerResponse) => void {
  const logger = deps.logger ?? createDefaultLogger();
  const {
    commentProcessor: providedCommentProcessor,
    commentCacheTtlMs,
    storyProcessor: providedStoryProcessor,
    storyCacheTtlMs,
    ...serviceDeps
  } = deps;
  const resolvedDeps: ReviewServiceDeps = { ...serviceDeps, logger };
  const commentProcessor = providedCommentProcessor ?? createCommentProcessor({
    ...serviceDeps,
    logger,
    ...(commentCacheTtlMs !== undefined ? { cacheTtlMs: commentCacheTtlMs } : {}),
  });
  const storyProcessor = providedStoryProcessor ?? createStoryProcessor({
    ...serviceDeps,
    logger,
    ...(storyCacheTtlMs !== undefined ? { cacheTtlMs: storyCacheTtlMs } : {}),
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', `http://${REVIEW_SERVER_HOST}`);
    const method = request.method ?? 'GET';

    if (url.pathname === '/api/health') {
      if (method !== 'GET') {
        response.setHeader('allow', 'GET');
        writeApiError(response, 405, 'method_not_allowed', 'Метод не поддерживается.');
        return;
      }
      writeJson(response, 200, getHealthResponse(resolvedDeps.env ?? process.env));
      return;
    }

    if (url.pathname === '/api/comment') {
      if (method !== 'POST') {
        response.setHeader('allow', 'POST');
        writeApiError(response, 405, 'method_not_allowed', 'Метод не поддерживается.');
        return;
      }

      const contentType = request.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
      if (contentType !== 'application/json') {
        writeApiError(response, 415, 'unsupported_media_type', 'Ожидается Content-Type: application/json.');
        return;
      }

      let body: unknown;
      try {
        body = await readJsonBody(request, MAX_COMMENT_REQUEST_BYTES);
      } catch (error) {
        if (error instanceof HttpRequestError) {
          writeApiError(response, error.status, error.code, error.message);
          return;
        }
        throw error;
      }

      const result = await commentProcessor.handle(body);
      writeJson(response, result.httpStatus, result.body);
      return;
    }

    if (url.pathname === '/api/story') {
      if (method !== 'POST') {
        response.setHeader('allow', 'POST');
        writeApiError(response, 405, 'method_not_allowed', 'Метод не поддерживается.');
        return;
      }

      const contentType = request.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
      if (contentType !== 'application/json') {
        writeApiError(response, 415, 'unsupported_media_type', 'Ожидается Content-Type: application/json.');
        return;
      }

      let body: unknown;
      try {
        body = await readJsonBody(request, MAX_STORY_REQUEST_BYTES);
      } catch (error) {
        if (error instanceof HttpRequestError) {
          writeApiError(response, error.status, error.code, error.message);
          return;
        }
        throw error;
      }

      const result = await storyProcessor.handle(body);
      writeJson(response, result.httpStatus, result.body);
      return;
    }

    if (url.pathname === '/api/review') {
      if (method !== 'POST') {
        response.setHeader('allow', 'POST');
        writeApiError(response, 405, 'method_not_allowed', 'Метод не поддерживается.');
        return;
      }

      const contentType = request.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
      if (contentType !== 'application/json') {
        writeApiError(response, 415, 'unsupported_media_type', 'Ожидается Content-Type: application/json.');
        return;
      }

      let body: unknown;
      try {
        body = await readJsonBody(request);
      } catch (error) {
        if (error instanceof HttpRequestError) {
          writeApiError(response, error.status, error.code, error.message);
          return;
        }
        throw error;
      }

      const result = await processReviewRequest(body, resolvedDeps);
      writeJson(response, result.httpStatus, result.body);
      return;
    }

    writeApiError(response, 404, 'not_found', 'Маршрут не найден.');
  }

  return (request, response) => {
    void handle(request, response).catch(() => {
      logger.error?.({
        event: 'review_http_failed',
        status: 'error',
        errorCode: 'internal_error',
        httpStatus: 500,
      });
      if (!response.headersSent) {
        writeApiError(response, 500, 'internal_error', 'Внутренняя ошибка серверного посредника.');
      } else if (!response.writableEnded) {
        response.end();
      }
    });
  };
}

export function createReviewServer(deps: ReviewServerDeps = {}): Server {
  return createServer(createReviewHttpHandler(deps));
}

export function resolveReviewServerPort(env: NodeJS.ProcessEnv = process.env): number {
  const raw = (env.REVIEW_SERVER_PORT ?? '').trim();
  if (!raw) return DEFAULT_REVIEW_SERVER_PORT;
  if (!/^\d+$/.test(raw)) {
    throw new Error('REVIEW_SERVER_PORT must be an integer between 0 and 65535.');
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('REVIEW_SERVER_PORT must be an integer between 0 and 65535.');
  }
  return port;
}

export function startReviewServer(deps: ReviewServerDeps = {}): Server {
  const env = deps.env ?? process.env;
  const logger = deps.logger ?? createDefaultLogger();
  const port = resolveReviewServerPort(env);
  const server = createReviewServer({ ...deps, env, logger });

  server.listen(port, REVIEW_SERVER_HOST, () => {
    const health = getHealthResponse(env);
    logger.info?.({
      event: 'review_server_started',
      host: REVIEW_SERVER_HOST,
      port,
      providerConfigured: health.provider.configured,
      model: health.provider.model,
    });
  });
  server.on('error', () => {
    logger.error?.({
      event: 'review_server_error',
      errorCode: 'listen_error',
    });
  });
  return server;
}

const isMainModule = process.argv[1] !== undefined
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  try {
    startReviewServer();
  } catch (error) {
    process.stderr.write(`${JSON.stringify({
      level: 'error',
      event: 'review_server_error',
      errorCode: error instanceof Error && error.message.includes('REVIEW_SERVER_PORT')
        ? 'invalid_port'
        : 'startup_error',
    })}\n`);
    process.exitCode = 1;
  }
}
