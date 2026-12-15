/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { buildReviewPayload } from './build-payload';
import { syntheticReviewCriteria } from './criteria';
import {
  createReviewServer,
  MAX_REQUEST_BYTES,
  type ReviewServerDeps,
} from '../../server/index';
import {
  getHealthResponse,
  loadReviewerPrompt,
  processReviewRequest,
  type ReviewLogger,
} from '../../server/review-service';
import { PhotoValidationError, sanitizePhotoDataUrl } from '../../server/photo';
import { MAX_PHOTO_BYTES } from './context';
import { buildFixtureContext, buildFixtureRequest, evalFixtureSchema } from './eval';
import { reviewRequestSchema } from './request';

const TEST_KEY = 'test-secret-key-should-never-leak';
const FIXTURE_PNG = readFileSync(new URL('../../fixtures/litter-corner-clear.png', import.meta.url));
const PNG_DATA_URL = `data:image/png;base64,${FIXTURE_PNG.toString('base64')}`;
const SYNTHETIC_NOTE = 'Синтетический самоотчёт: твёрдые отходы убираются после эпизода, полная замена указана еженедельно.';

function validRequest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    consent: true,
    questVersion: '0.4.0-educational',
    snapshotId: 'snapshot-test-1',
    routeStatus: 'completed',
    criteria: syntheticReviewCriteria,
    evidence: [
      { id: 'E01', kind: 'location_photo', stageId: 'L1', photoDataUrl: PNG_DATA_URL },
      { id: 'E02', kind: 'observations', stageId: 'L4', text: SYNTHETIC_NOTE },
    ],
    ...overrides,
  };
}

const validModelResponse = JSON.stringify({
  criteria: [
    { criterion_id: 'C01', evidence_ids: ['E01'], status: 'supported', explanation: 'На синтетическом фото виден свободный подход.' },
    { criterion_id: 'C02', evidence_ids: ['E01'], status: 'supported', explanation: 'Видимая область рядом с лотком свободна.' },
    { criterion_id: 'C03', evidence_ids: [], status: 'insufficient', explanation: 'В записи нет сведений об уровне шума.' },
    { criterion_id: 'C04.1', evidence_ids: ['E02'], status: 'supported', explanation: 'В синтетической записи есть отметка об удалении.' },
    { criterion_id: 'C04.2', evidence_ids: [], status: 'insufficient', explanation: 'Сведений об удалении загрязнённого наполнителя нет.' },
    { criterion_id: 'C04.3', evidence_ids: ['E02'], status: 'supported', explanation: 'В синтетической записи указана замена наполнителя.' },
    { criterion_id: 'C05', evidence_ids: ['E01'], status: 'supported', explanation: 'На синтетическом фото зона лотка отделена от мисок.' },
    { criterion_id: 'C06', evidence_ids: [], status: 'insufficient', explanation: 'В наборе нет фото состояния наполнителя.' },
  ],
});

function successFetch(onRequest?: (url: string, init?: RequestInit) => void): typeof fetch {
  return (async (url: URL | RequestInfo, init?: RequestInit) => {
    onRequest?.(String(url), init);
    return new Response(JSON.stringify({
      id: 'chatcmpl-test',
      model: 'GigaChat/GigaChat-4-708B-A41',
      choices: [{ finish_reason: 'stop', message: { content: validModelResponse } }],
      usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
    }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'x-request-id': 'req-test-success' },
    });
  }) as typeof fetch;
}

const baseEnv = {
  GIGACHAT_API_KEY: TEST_KEY,
  GIGACHAT_MODEL: 'GigaChat/GigaChat-4-708B-A41',
  GIGACHAT_API_BASE_URL: 'https://foundation-models.api.cloud.ru/v1',
};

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

describe('review payload builder minimization', () => {
  it('includes only criteria, selected evidence, notes and consented photo parts', () => {
    const request = validRequest({
      profile: { petName: 'ShouldBeRejectedBySchema' },
    });
    const payload = buildReviewPayload({
      consent: true,
      questVersion: '0.4.0-educational',
      snapshotId: 'snapshot-test-1',
      routeStatus: 'completed',
      criteria: syntheticReviewCriteria,
      evidence: [
        { id: 'E01', kind: 'location_photo', stageId: 'L1', photoDataUrl: PNG_DATA_URL },
        { id: 'E02', kind: 'observations', stageId: 'L4', text: SYNTHETIC_NOTE },
      ],
    }, 'SYSTEM PROMPT');
    expect(payload.messages).toHaveLength(2);
    expect(payload.messages[0]).toEqual({ role: 'system', content: 'SYSTEM PROMPT' });
    const userContent = payload.messages[1].content;
    expect(Array.isArray(userContent)).toBe(true);
    if (!Array.isArray(userContent)) return;

    const textParts = userContent.filter((part) => part.type === 'text');
    const imageParts = userContent.filter((part) => part.type === 'image_url');
    expect(imageParts).toHaveLength(1);
    expect(textParts.map((part) => part.type === 'text' ? part.text : '').join('\n')).toContain('evidence_id=E01');
    const serializedText = textParts.map((part) => part.type === 'text' ? part.text : '').join('\n');
    expect(serializedText).toContain(SYNTHETIC_NOTE);
    expect(serializedText).not.toContain('ShouldBeRejectedBySchema');
    expect(serializedText).not.toContain('data:image/png;base64');
    expect(serializedText).not.toContain('profile');
    expect(serializedText).not.toContain('email');
    expect(serializedText).not.toContain('геолокац');
    expect(JSON.stringify(payload)).not.toContain('ShouldBeRejectedBySchema');
    expect(request.profile).toBeDefined();
    expect(payload.stats).toEqual({
      criteriaCount: syntheticReviewCriteria.length,
      evidenceCount: 2,
      photoCount: 1,
      totalTextChars: SYNTHETIC_NOTE.length,
    });
  });

  it('strips metadata from received photo payloads and rejects invalid photos', () => {
    const png = sanitizePhotoDataUrl(PNG_DATA_URL);
    expect(png.mimeType).toBe('image/png');
    expect(png.dataUrl).toBe(PNG_DATA_URL);
    expect(png.strippedMetadata).toBe(false);

    // Insert a synthetic PNG tEXt chunk before IEND; sanitizer must remove it.
    const original = FIXTURE_PNG;
    const iendOffset = original.length - 12;
    const textChunk = Buffer.alloc(12 + 1);
    textChunk.writeUInt32BE(1, 0);
    textChunk.write('tEXt', 4, 'latin1');
    textChunk.write('x', 8, 'latin1');
    const withMetadata = Buffer.concat([
      original.subarray(0, iendOffset),
      textChunk,
      original.subarray(iendOffset),
    ]);
    const cleanedPng = sanitizePhotoDataUrl(`data:image/png;base64,${withMetadata.toString('base64')}`);
    expect(cleanedPng.strippedMetadata).toBe(true);
    expect(cleanedPng.dataUrl).toBe(PNG_DATA_URL);

    const minimalExifJpeg = Buffer.from(
      'ffd8ffe10008457869660000ffda0002ffd9',
      'hex',
    );
    const cleanedJpeg = sanitizePhotoDataUrl(`data:image/jpeg;base64,${minimalExifJpeg.toString('base64')}`);
    expect(cleanedJpeg.strippedMetadata).toBe(true);
    expect(cleanedJpeg.mimeType).toBe('image/jpeg');
    expect(cleanedJpeg.dataUrl).not.toContain('45786966');

    expect(() => sanitizePhotoDataUrl('data:image/svg+xml;base64,PHN2Zy8+'))
      .toThrowError(PhotoValidationError);
    expect(() => sanitizePhotoDataUrl(`data:image/jpeg;base64,${FIXTURE_PNG.toString('base64')}`))
      .toThrowError(PhotoValidationError);
    expect(() => sanitizePhotoDataUrl(
      `data:image/png;base64,${Buffer.alloc(MAX_PHOTO_BYTES + 1).toString('base64')}`,
    )).toThrowError(PhotoValidationError);
  });
});

const REALISTIC_EVIDENCE_IDS = {
  locationPhoto: 'photo-L1-2f1b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  trayPhoto: 'photo-L2-3a2c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
  measurements: 'evidence-L2-measurements-4b3d5e6f-7a8b-4c9d-ae1f-2a3b4c5d6e7f',
  equipmentAnswers: 'evt-5',
  l3Observations: 'evidence-L3-observations-5c4e6f70-8b9c-4d0e-bf2a-3b4c5d6e7f80',
  carePhoto: 'photo-L4-6d5f7091-9c0d-4e1f-c03b-4c5d6e7f8091',
  l4Observations: 'evidence-L4-observations-7e6081a2-ad1e-4f20-d14c-5d6e7f8091a2',
} as const;

function realisticFullRequest(): Record<string, unknown> {
  return {
    consent: true,
    questVersion: '0.4.0-educational',
    snapshotId: 'snapshot-realistic-full',
    routeStatus: 'completed',
    criteria: syntheticReviewCriteria,
    evidence: [
      {
        id: REALISTIC_EVIDENCE_IDS.locationPhoto,
        kind: 'location_photo',
        stageId: 'L1',
        observedAt: '2026-12-15T12:00:00.000Z',
        photoDataUrl: PNG_DATA_URL,
      },
      {
        id: REALISTIC_EVIDENCE_IDS.trayPhoto,
        kind: 'tray_photo',
        stageId: 'L2',
        observedAt: '2026-12-15T12:02:00.000Z',
        photoDataUrl: PNG_DATA_URL,
      },
      {
        id: REALISTIC_EVIDENCE_IDS.measurements,
        kind: 'measurements',
        stageId: 'L2',
        observedAt: '2026-12-15T12:03:00.000Z',
        text: 'Учебная запись: Размеры текстом',
      },
      {
        id: REALISTIC_EVIDENCE_IDS.equipmentAnswers,
        kind: 'equipment_answers',
        stageId: 'L2',
        observedAt: '2026-12-15T12:04:00.000Z',
        text: 'Учебная запись: Сведения о лотке и наполнителе',
      },
      {
        id: REALISTIC_EVIDENCE_IDS.l3Observations,
        kind: 'observations',
        stageId: 'L3',
        observedAt: '2026-12-15T12:06:00.000Z',
        text: 'Учебное наблюдение после уточнения',
      },
      {
        id: REALISTIC_EVIDENCE_IDS.carePhoto,
        kind: 'care_photo',
        stageId: 'L4',
        observedAt: '2026-12-15T12:08:00.000Z',
        photoDataUrl: PNG_DATA_URL,
      },
      {
        id: REALISTIC_EVIDENCE_IDS.l4Observations,
        kind: 'observations',
        stageId: 'L4',
        observedAt: '2026-12-15T12:09:00.000Z',
        text: 'Учебное наблюдение',
      },
    ],
  };
}

function realisticCandidate(overrides: Record<string, { evidence_ids?: string[]; status?: string; explanation?: string }> = {}) {
  const base = [
    {
      criterion_id: 'C01',
      evidence_ids: [REALISTIC_EVIDENCE_IDS.locationPhoto],
      status: 'supported',
      explanation: 'На фото видна свободная область подхода к лотку.',
    },
    {
      criterion_id: 'C02',
      evidence_ids: [REALISTIC_EVIDENCE_IDS.locationPhoto],
      status: 'supported',
      explanation: 'В видимой области рядом с лотком нет препятствий.',
    },
    {
      criterion_id: 'C03',
      evidence_ids: [],
      status: 'insufficient',
      explanation: 'В записях нет сведений об уровне шума.',
    },
    {
      criterion_id: 'C04.1',
      evidence_ids: [REALISTIC_EVIDENCE_IDS.l4Observations],
      status: 'supported',
      explanation: 'В записи есть отметка об удалении твёрдых отходов.',
    },
    {
      criterion_id: 'C04.2',
      evidence_ids: [],
      status: 'insufficient',
      explanation: 'Отдельной записи об удалении загрязнённого наполнителя нет.',
    },
    {
      criterion_id: 'C04.3',
      evidence_ids: [],
      status: 'insufficient',
      explanation: 'Записи о замене наполнителя нет.',
    },
    {
      criterion_id: 'C05',
      evidence_ids: [REALISTIC_EVIDENCE_IDS.locationPhoto],
      status: 'supported',
      explanation: 'На фото зона лотка отделена от мисок с едой и водой.',
    },
    {
      criterion_id: 'C06',
      evidence_ids: [REALISTIC_EVIDENCE_IDS.trayPhoto],
      status: 'supported',
      explanation: 'Отлично! Лоток стоит как надо, но не забывай убирать! Как часто будешь это делать?',
    },
  ];
  return {
    criteria: base.map((criterion) => ({
      ...criterion,
      ...(overrides[criterion.criterion_id] ?? {}),
    })),
  };
}

describe('realistic full review payload regression', () => {
  it('provides concrete per-criterion allowed_evidence_ids for mixed photos and text evidence', () => {
    const request = reviewRequestSchema.parse(realisticFullRequest());
    const payload = buildReviewPayload(request, loadReviewerPrompt());
    const userContent = payload.messages[1].content;
    expect(Array.isArray(userContent)).toBe(true);
    if (!Array.isArray(userContent)) return;

    const textParts = userContent.filter((part) => part.type === 'text');
    const joined = textParts.map((part) => part.type === 'text' ? part.text : '').join('\n');
    expect(joined).toContain('allowed_evidence_ids');
    const jsonLine = joined.split('\n').find((line) => line.startsWith('{'));
    expect(jsonLine).toBeTruthy();
    const context = JSON.parse(jsonLine as string) as {
      criteria: Array<{ criterion_id: string; allowed_evidence_ids: string[]; required_evidence_kinds?: string[] }>;
    };
    const byId = new Map(context.criteria.map((criterion) => [criterion.criterion_id, criterion]));
    expect(byId.get('C01')?.allowed_evidence_ids).toEqual([REALISTIC_EVIDENCE_IDS.locationPhoto]);
    expect(byId.get('C02')?.allowed_evidence_ids).toEqual([REALISTIC_EVIDENCE_IDS.locationPhoto]);
    expect(byId.get('C03')?.allowed_evidence_ids).toEqual([
      REALISTIC_EVIDENCE_IDS.l3Observations,
      REALISTIC_EVIDENCE_IDS.l4Observations,
    ]);
    for (const id of ['C04.1', 'C04.2', 'C04.3']) {
      expect(byId.get(id)?.allowed_evidence_ids).toEqual([
        REALISTIC_EVIDENCE_IDS.l3Observations,
        REALISTIC_EVIDENCE_IDS.l4Observations,
      ]);
    }
    expect(byId.get('C05')?.allowed_evidence_ids).toEqual([REALISTIC_EVIDENCE_IDS.locationPhoto]);
    expect(byId.get('C06')?.allowed_evidence_ids).toEqual([
      REALISTIC_EVIDENCE_IDS.trayPhoto,
      REALISTIC_EVIDENCE_IDS.carePhoto,
    ]);
    const allAllowed = new Set(context.criteria.flatMap((criterion) => criterion.allowed_evidence_ids));
    expect(allAllowed.has(REALISTIC_EVIDENCE_IDS.trayPhoto)).toBe(true);
    expect(allAllowed.has(REALISTIC_EVIDENCE_IDS.carePhoto)).toBe(true);
    expect(allAllowed.has(REALISTIC_EVIDENCE_IDS.measurements)).toBe(false);
    expect(allAllowed.has(REALISTIC_EVIDENCE_IDS.equipmentAnswers)).toBe(false);
    expect(loadReviewerPrompt()).toContain('allowed_evidence_ids');
    expect(loadReviewerPrompt()).toContain('Пример структуры');
    expect(loadReviewerPrompt()).toContain('C05');
    expect(loadReviewerPrompt()).toContain('C06');
    expect(loadReviewerPrompt()).toContain('Лоток используется по назначению');
    expect(loadReviewerPrompt()).toContain('не забывай убирать');
  });

  it('accepts a valid full realistic response with three photos and seven evidence records', async () => {
    let capturedBody: Record<string, unknown> | undefined;
    const fetchMock = (async (_url: URL | RequestInfo, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({
        model: 'GigaChat-4-708B-A41B:1.2.17.11',
        choices: [{
          finish_reason: 'stop',
          message: { content: JSON.stringify(realisticCandidate()) },
        }],
        usage: { prompt_tokens: 4308, completion_tokens: 749, total_tokens: 5057 },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'x-request-id': 'req-realistic-ok' },
      });
    }) as typeof fetch;

    const result = await processReviewRequest(realisticFullRequest(), {
      env: baseEnv,
      fetchImpl: fetchMock,
      promptText: loadReviewerPrompt(),
    });
    expect(result.httpStatus).toBe(200);
    expect(result.body.status).toBe('ok');
    if (result.body.status !== 'ok') return;
    expect(result.body.report.criteria).toHaveLength(8);
    expect(result.body.report.criteria.map((criterion) => criterion.criterion_id)).toEqual([
      'C01', 'C02', 'C03', 'C04.1', 'C04.2', 'C04.3', 'C05', 'C06',
    ]);
    const c06 = result.body.report.criteria.find((criterion) => criterion.criterion_id === 'C06');
    expect(c06?.status).toBe('supported');
    expect(c06?.explanation).toContain('Отлично');
    expect(result.body.provenance).toMatchObject({
      photosSent: 3,
      evidenceCount: 7,
      criteriaCount: 8,
      requestId: 'req-realistic-ok',
      cost: {
        estimatedImageTokens: 2670,
        totalCostRub: 0,
      },
    });
    const requestBody = capturedBody as { messages?: unknown[]; response_format?: unknown };
    expect(requestBody.messages).toBeDefined();
    const serialized = JSON.stringify(requestBody);
    expect(serialized).toContain(REALISTIC_EVIDENCE_IDS.trayPhoto);
    expect(serialized).toContain(REALISTIC_EVIDENCE_IDS.locationPhoto);
    expect(serialized).not.toContain(TEST_KEY);
  });

  it('still rejects the reproduced wrong-photo reference with exact issues and logs issueCodes only', async () => {
    const { logger, logs } = captureLogger();
    const badCandidate = realisticCandidate({
      C02: {
        evidence_ids: [REALISTIC_EVIDENCE_IDS.trayPhoto],
        status: 'supported',
        explanation: 'На фото области рядом с лотком видно свободное пространство.',
      },
    });
    const fetchMock = (async () => new Response(JSON.stringify({
      model: 'GigaChat-4-708B-A41B:1.2.17.11',
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(badCandidate) } }],
      usage: { prompt_tokens: 4308, completion_tokens: 749, total_tokens: 5057 },
    }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'x-request-id': 'req-realistic-bad' },
    })) as typeof fetch;

    const result = await processReviewRequest(realisticFullRequest(), {
      env: baseEnv,
      fetchImpl: fetchMock,
      logger,
      promptText: loadReviewerPrompt(),
    });
    expect(result.httpStatus).toBe(502);
    expect(result.body.status).toBe('error');
    if (result.body.status !== 'error') return;
    expect(result.body.error.code).toBe('review_validation_failed');
    expect(result.body.error.issues).toEqual([
      'C02.evidence_ids.invalid_reference',
      'C02.required_evidence_kind_missing:location_photo',
    ]);
    expect(result.body).not.toHaveProperty('report');
    const validationLog = logs.find((entry) => entry.errorCode === 'review_validation_failed') as
      | { issueCodes?: string[] }
      | undefined;
    expect(validationLog?.issueCodes).toEqual([
      'C02.evidence_ids.invalid_reference',
      'C02.required_evidence_kind_missing:location_photo',
    ]);
    const logText = JSON.stringify(logs);
    expect(logText).not.toContain(TEST_KEY);
    expect(logText).not.toContain('свободное пространство');
    expect(logText).not.toContain('data:image');
  });
});

describe('server review mediator', () => {
  it('returns a validated real-AI report and logs only safe metadata', async () => {
    const { logger, logs } = captureLogger();
    let capturedBody: Record<string, unknown> | undefined;
    let capturedAuth = '';
    const result = await processReviewRequest(validRequest(), {
      env: baseEnv,
      fetchImpl: successFetch((url, init) => {
        expect(url).toBe('https://foundation-models.api.cloud.ru/v1/chat/completions');
        capturedAuth = (init?.headers as Record<string, string>).authorization;
        capturedBody = JSON.parse(String(init?.body));
      }),
      logger,
      promptText: 'SYNTHETIC REVIEWER PROMPT',
      now: () => new Date('2026-12-15T12:00:00.000Z'),
      perfNow: () => 10,
    });

    expect(result.httpStatus).toBe(200);
    expect(result.body.status).toBe('ok');
    if (result.body.status !== 'ok') return;
    expect(result.body.mode).toBe('real_ai');
    expect(result.body.report.strengths).toHaveLength(5);
    expect(result.body.report.improvements).toHaveLength(0);
    expect(result.body.report.unknowns).toHaveLength(3);
    expect(result.body.provenance).toMatchObject({
      provider: 'cloudru_gigachat',
      endpointHost: 'foundation-models.api.cloud.ru',
      model: 'GigaChat/GigaChat-4-708B-A41',
      requestedModel: 'GigaChat/GigaChat-4-708B-A41',
      promptVersion: 'reviewer-v1',
      questVersion: '0.4.0-educational',
      snapshotId: 'snapshot-test-1',
      timestamp: '2026-12-15T12:00:00.000Z',
      requestId: 'req-test-success',
      responseFormat: 'json_schema',
      usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      photosSent: 1,
      evidenceCount: 2,
      criteriaCount: 8,
    });
    expect(result.body.provenance.cost).toEqual({
      currency: 'RUB',
      pricing: {
        currency: 'RUB',
        inputPerMillionRub: 0,
        outputPerMillionRub: 0,
        source: 'model_catalog',
      },
      estimatedImageTokens: 890,
      promptTokens: 100,
      completionTokens: 50,
      totalTokens: 150,
      inputCostRub: 0,
      outputCostRub: 0,
      estimatedImageInputCostRub: 0,
      estimatedTextInputCostRub: 0,
      totalCostRub: 0,
    });
    expect(JSON.stringify(result.body)).not.toContain('Учебный пример');
    expect(JSON.stringify(result.body)).not.toContain('educational_example');

    expect(capturedAuth).toBe(`Bearer ${TEST_KEY}`);
    expect(capturedBody?.model).toBe('GigaChat/GigaChat-4-708B-A41');
    expect(JSON.stringify(capturedBody)).toContain('data:image/png;base64,');
    expect(logs).toHaveLength(1);
    const logText = JSON.stringify(logs);
    expect(logText).not.toContain(TEST_KEY);
    expect(logText).not.toContain('data:image');
    expect(logText).not.toContain(SYNTHETIC_NOTE);
    expect(logText).not.toContain(PNG_DATA_URL);
    expect(logText).not.toContain('Синтетический');
    expect(logs[0]).toMatchObject({
      event: 'review_request_succeeded',
      model: 'GigaChat/GigaChat-4-708B-A41',
      requestId: 'req-test-success',
      photosSent: 1,
      estimatedImageTokens: 890,
      promptCostRub: 0,
      totalCostRub: 0,
      pricingSource: 'model_catalog',
    });
  });

  it('requires explicit consent before any provider call and rejects extra fields', async () => {
    let calls = 0;
    const fetchSpy = (async () => {
      calls += 1;
      throw new Error('must not be called');
    }) as typeof fetch;
    const { logger, logs } = captureLogger();

    const noConsent = await processReviewRequest(
      { ...validRequest(), consent: false },
      { env: baseEnv, fetchImpl: fetchSpy, logger, promptText: 'prompt' },
    );
    expect(noConsent.httpStatus).toBe(403);
    expect(noConsent.body.status).toBe('error');
    if (noConsent.body.status === 'error') {
      expect(noConsent.body.error.code).toBe('consent_required');
    }
    expect(calls).toBe(0);

    const missingConsent = await processReviewRequest(
      {
        consent: undefined,
        questVersion: 'v',
        snapshotId: 's',
        routeStatus: 'completed',
        criteria: syntheticReviewCriteria,
        evidence: [],
      },
      { env: baseEnv, fetchImpl: fetchSpy, logger, promptText: 'prompt' },
    );
    expect(missingConsent.httpStatus).toBe(403);
    expect(calls).toBe(0);

    const extraField = await processReviewRequest(
      validRequest({ profile: { ownerName: 'Private Name', email: 'private@example.test' } }),
      { env: baseEnv, fetchImpl: fetchSpy, logger, promptText: 'prompt' },
    );
    expect(extraField.httpStatus).toBe(400);
    expect(extraField.body.status).toBe('error');
    if (extraField.body.status === 'error') {
      expect(extraField.body.error.code).toBe('invalid_request');
      expect(extraField.body.error.issues?.join(' ')).toContain('request');
    }
    expect(calls).toBe(0);
    const logText = JSON.stringify(logs);
    expect(logText).not.toContain('Private Name');
    expect(logText).not.toContain('private@example.test');
  });

  it('rejects invalid context, invalid photos and missing provider configuration without network calls', async () => {
    let calls = 0;
    const fetchSpy = (async () => {
      calls += 1;
      throw new Error('must not be called');
    }) as typeof fetch;

    const invalidContext = await processReviewRequest(
      validRequest({
        criteria: [
          {
            id: 'C01',
            label: 'Критерий',
            requiredEvidenceIds: ['missing-evidence'],
          },
        ],
      }),
      { env: baseEnv, fetchImpl: fetchSpy, promptText: 'prompt' },
    );
    expect(invalidContext.httpStatus).toBe(400);
    if (invalidContext.body.status === 'error') {
      expect(invalidContext.body.error.code).toBe('invalid_context');
    }

    const invalidPhoto = await processReviewRequest(
      validRequest({
        evidence: [
          { id: 'E01', kind: 'location_photo', photoDataUrl: `data:image/jpeg;base64,${FIXTURE_PNG.toString('base64')}` },
        ],
      }),
      { env: baseEnv, fetchImpl: fetchSpy, promptText: 'prompt' },
    );
    expect(invalidPhoto.httpStatus).toBe(400);
    if (invalidPhoto.body.status === 'error') {
      expect(invalidPhoto.body.error.code).toBe('invalid_photo');
    }

    const noKey = await processReviewRequest(validRequest(), {
      env: { GIGACHAT_MODEL: 'GigaChat/GigaChat-4-708B-A41' },
      fetchImpl: fetchSpy,
      promptText: 'prompt',
    });
    expect(noKey.httpStatus).toBe(503);
    if (noKey.body.status === 'error') {
      expect(noKey.body.error.code).toBe('provider_not_configured');
      expect(noKey.body.error.issues).toContain('missing_api_key');
    }
    expect(calls).toBe(0);
  });

  it.each([
    {
      upstreamStatus: 401,
      headers: { 'x-request-id': 'req-401' },
      expectedHttpStatus: 502,
      expectedCode: 'provider_unauthorized',
    },
    {
      upstreamStatus: 403,
      headers: { 'x-request-id': 'req-403' },
      expectedHttpStatus: 502,
      expectedCode: 'provider_forbidden',
    },
    {
      upstreamStatus: 429,
      headers: { 'x-request-id': 'req-429', 'retry-after': '5' },
      expectedHttpStatus: 429,
      expectedCode: 'provider_rate_limited',
    },
    {
      upstreamStatus: 500,
      headers: { 'x-request-id': 'req-500' },
      expectedHttpStatus: 502,
      expectedCode: 'provider_http_error',
    },
  ])('maps provider HTTP $upstreamStatus to explicit $expectedCode without fallback', async (testCase) => {
    const { logger, logs } = captureLogger();
    const fetching = (async () => new Response(JSON.stringify({
      error: { message: `provider error with ${TEST_KEY}` },
    }), {
      status: testCase.upstreamStatus,
      headers: { 'content-type': 'application/json', ...testCase.headers } as Record<string, string>,
    })) as typeof fetch;

    const result = await processReviewRequest(validRequest(), {
      env: baseEnv,
      fetchImpl: fetching,
      logger,
      promptText: 'prompt',
    });
    expect(result.httpStatus).toBe(testCase.expectedHttpStatus);
    expect(result.body.status).toBe('error');
    if (result.body.status !== 'error') return;
    expect(result.body.error.code).toBe(testCase.expectedCode);
    expect(result.body.error.upstreamStatus).toBe(testCase.upstreamStatus);
    expect(result.body.error.requestId).toBe(testCase.headers['x-request-id']);
    if (testCase.expectedCode === 'provider_rate_limited') {
      expect(result.body.error.retryAfter).toBe('5');
    }
    expect(result.body).not.toHaveProperty('report');
    expect(JSON.stringify(result.body)).not.toContain('Учебный пример');
    expect(JSON.stringify(result.body)).not.toContain('educational_example');
    expect(JSON.stringify(result.body)).not.toContain(TEST_KEY);
    const logText = JSON.stringify(logs);
    expect(logText).not.toContain(TEST_KEY);
    expect(logText).not.toContain('provider error');
    expect(logText).not.toContain('data:image');
  });

  it('reports timeout, invalid model JSON and schema rejection explicitly', async () => {
    const timeoutFetch = ((_url: URL | RequestInfo, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      }, { once: true });
    })) as typeof fetch;
    const timeoutResult = await processReviewRequest(validRequest(), {
      env: baseEnv,
      fetchImpl: timeoutFetch,
      promptText: 'prompt',
      timeoutMs: 10,
    });
    expect(timeoutResult.httpStatus).toBe(504);
    if (timeoutResult.body.status === 'error') {
      expect(timeoutResult.body.error.code).toBe('provider_timeout');
    }

    const fencedFetch = (async () => new Response(JSON.stringify({
      model: 'GigaChat/GigaChat-4-708B-A41',
      choices: [{ finish_reason: 'stop', message: { content: `\`\`\`json\n${validModelResponse}\n\`\`\`` } }],
    }), { status: 200 })) as typeof fetch;
    const fencedResult = await processReviewRequest(validRequest(), {
      env: baseEnv,
      fetchImpl: fencedFetch,
      promptText: 'prompt',
    });
    expect(fencedResult.httpStatus).toBe(502);
    if (fencedResult.body.status === 'error') {
      expect(fencedResult.body.error.code).toBe('provider_invalid_response_json');
    }

    const schemaRejectFetch = (async () => new Response(JSON.stringify({
      model: 'GigaChat/GigaChat-4-708B-A41',
      choices: [{
        finish_reason: 'stop',
        message: {
          content: JSON.stringify({
            criteria: [
              { criterion_id: 'C01', evidence_ids: [], status: 'supported', explanation: 'Без свидетельств.' },
            ],
          }),
        },
      }],
    }), { status: 200 })) as typeof fetch;
    const schemaResult = await processReviewRequest(validRequest(), {
      env: baseEnv,
      fetchImpl: schemaRejectFetch,
      promptText: 'prompt',
    });
    expect(schemaResult.httpStatus).toBe(502);
    expect(schemaResult.body.status).toBe('error');
    if (schemaResult.body.status !== 'error') return;
    expect(schemaResult.body.error.code).toBe('review_validation_failed');
    expect(schemaResult.body.error.issues).toContain('C01.supported_without_evidence');
    expect(schemaResult.body.error.issues?.join(' ')).toContain('criteria.missing');
    expect(schemaResult.body).not.toHaveProperty('report');
  });

  it('exposes loopback health and review endpoints with structured errors and zero secrets', async () => {
    const { logger, logs } = captureLogger();
    let providerCalls = 0;
    const deps: ReviewServerDeps = {
      env: { ...baseEnv },
      fetchImpl: successFetch(() => {
        providerCalls += 1;
      }),
      logger,
      promptText: 'SYNTHETIC REVIEWER PROMPT',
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
      expect(health.provider.apiKeyConfigured).toBe(true);
      expect(health.provider.pricing).toEqual({
        currency: 'RUB',
        inputPerMillionRub: 0,
        outputPerMillionRub: 0,
        source: 'model_catalog',
      });
      expect(JSON.stringify(health)).not.toContain(TEST_KEY);
      expect(JSON.stringify(health)).not.toContain('foundation-models.api.cloud.ru');

      const consentResponse = await fetch(`${baseUrl}/api/review`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...validRequest(), consent: false }),
      });
      expect(consentResponse.status).toBe(403);
      const consentBody = await consentResponse.json();
      expect(consentBody.error.code).toBe('consent_required');
      expect(providerCalls).toBe(0);

      const invalidJsonResponse = await fetch(`${baseUrl}/api/review`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{not-json',
      });
      expect(invalidJsonResponse.status).toBe(400);
      const invalidJsonBody = await invalidJsonResponse.json();
      expect(invalidJsonBody.error.code).toBe('invalid_json');

      const wrongTypeResponse = await fetch(`${baseUrl}/api/review`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: '{}',
      });
      expect(wrongTypeResponse.status).toBe(415);
      expect((await wrongTypeResponse.json()).error.code).toBe('unsupported_media_type');

      const methodResponse = await fetch(`${baseUrl}/api/review`);
      expect(methodResponse.status).toBe(405);
      expect(methodResponse.headers.get('allow')).toBe('POST');

      const missingRoute = await fetch(`${baseUrl}/api/unknown`);
      expect(missingRoute.status).toBe(404);

      const reviewResponse = await fetch(`${baseUrl}/api/review`, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify(validRequest()),
      });
      expect(reviewResponse.status).toBe(200);
      const reviewBody = await reviewResponse.json();
      expect(reviewBody.status).toBe('ok');
      expect(reviewBody.mode).toBe('real_ai');
      expect(reviewBody.report.strengths.length).toBeGreaterThan(0);
      expect(providerCalls).toBe(1);
      expect(reviewResponse.headers.get('cache-control')).toBe('no-store');

      const oversizedStatus = await new Promise<number>((resolvePromise, rejectPromise) => {
        const request = httpRequest({
          host: '127.0.0.1',
          port: address.port,
          path: '/api/review',
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'content-length': String(MAX_REQUEST_BYTES + 1),
          },
        }, (response) => {
          response.resume();
          response.on('end', () => resolvePromise(response.statusCode ?? 0));
        });
        request.on('error', () => {
          // Server may close the socket after rejecting the declared oversized body.
          resolvePromise(413);
        });
        request.end('{}');
        request.on('error', rejectPromise);
      });
      expect(oversizedStatus).toBe(413);

      const logsText = JSON.stringify(logs);
      expect(logsText).not.toContain(TEST_KEY);
      expect(logsText).not.toContain('data:image');
      expect(logsText).not.toContain(SYNTHETIC_NOTE);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolvePromise) => server.close(() => resolvePromise()));
    }
  });
});

describe('review cost provenance and pricing', () => {
  it('calculates env-overridden ruble costs and logs only safe cost metadata', async () => {
    const { logger, logs } = captureLogger();
    const env = {
      ...baseEnv,
      GIGACHAT_INPUT_COST_RUB_PER_MILLION: '1000',
      GIGACHAT_OUTPUT_COST_RUB_PER_MILLION: '2000',
    };
    const fetchMock = (async () => new Response(JSON.stringify({
      model: 'GigaChat-4-708B-A41B:1.2.17.11',
      choices: [{ finish_reason: 'stop', message: { content: validModelResponse } }],
      usage: { prompt_tokens: 2000, completion_tokens: 500, total_tokens: 2500 },
    }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'x-request-id': 'req-cost-env' },
    })) as typeof fetch;

    const result = await processReviewRequest(validRequest(), {
      env,
      fetchImpl: fetchMock,
      logger,
      promptText: 'SYNTHETIC REVIEWER PROMPT',
    });
    expect(result.httpStatus).toBe(200);
    expect(result.body.status).toBe('ok');
    if (result.body.status !== 'ok') return;
    const cost = result.body.provenance.cost;
    expect(cost.pricing).toEqual({
      currency: 'RUB',
      inputPerMillionRub: 1000,
      outputPerMillionRub: 2000,
      source: 'env',
    });
    expect(cost.currency).toBe('RUB');
    expect(cost.estimatedImageTokens).toBe(890);
    expect(cost.promptTokens).toBe(2000);
    expect(cost.completionTokens).toBe(500);
    expect(cost.totalTokens).toBe(2500);
    expect(cost.inputCostRub).toBeCloseTo(2, 10);
    expect(cost.outputCostRub).toBeCloseTo(1, 10);
    expect(cost.estimatedImageInputCostRub).toBeCloseTo(0.89, 10);
    expect(cost.estimatedTextInputCostRub).toBeCloseTo(1.11, 10);
    expect(cost.totalCostRub).toBeCloseTo(3, 10);

    expect(logs[0]).toMatchObject({
      event: 'review_request_succeeded',
      estimatedImageTokens: 890,
      promptCostRub: 2,
      totalCostRub: 3,
      pricingSource: 'env',
    });
    const logText = JSON.stringify(logs);
    expect(logText).not.toContain(TEST_KEY);
    expect(logText).not.toContain('data:image');
    expect(logText).not.toContain('foundation-models.api.cloud.ru');
    expect(logText).not.toContain(SYNTHETIC_NOTE);
  });

  it('keeps token fields but nulls costs for an unknown model without env pricing', async () => {
    const { logger, logs } = captureLogger();
    const env = { ...baseEnv, GIGACHAT_MODEL: 'vendor/unknown-paid-model' };
    const fetchMock = (async () => new Response(JSON.stringify({
      model: 'vendor/unknown-paid-model',
      choices: [{ finish_reason: 'stop', message: { content: validModelResponse } }],
      usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
    }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;

    const result = await processReviewRequest(validRequest(), {
      env,
      fetchImpl: fetchMock,
      logger,
      promptText: 'SYNTHETIC REVIEWER PROMPT',
    });
    expect(result.httpStatus).toBe(200);
    expect(result.body.status).toBe('ok');
    if (result.body.status !== 'ok') return;
    const cost = result.body.provenance.cost;
    expect(cost.pricing).toBeNull();
    expect(cost.estimatedImageTokens).toBe(890);
    expect(cost.promptTokens).toBe(100);
    expect(cost.completionTokens).toBe(50);
    expect(cost.totalTokens).toBe(150);
    expect(cost.inputCostRub).toBeNull();
    expect(cost.outputCostRub).toBeNull();
    expect(cost.estimatedImageInputCostRub).toBeNull();
    expect(cost.estimatedTextInputCostRub).toBeNull();
    expect(cost.totalCostRub).toBeNull();
    expect(logs[0]).toMatchObject({
      estimatedImageTokens: 890,
      promptCostRub: null,
      totalCostRub: null,
      pricingSource: null,
    });
  });

  it('uses the conservative 1920-token fallback when photo dimensions cannot be parsed', async () => {
    const minimalExifJpeg = Buffer.from('ffd8ffe10008457869660000ffda0002ffd9', 'hex');
    const request = validRequest();
    const evidence = request.evidence as Array<Record<string, unknown>>;
    evidence[0] = {
      ...evidence[0],
      photoDataUrl: `data:image/jpeg;base64,${minimalExifJpeg.toString('base64')}`,
    };
    const fetchMock = (async () => new Response(JSON.stringify({
      model: 'GigaChat/GigaChat-4-708B-A41',
      choices: [{ finish_reason: 'stop', message: { content: validModelResponse } }],
      usage: { prompt_tokens: 2500, completion_tokens: 100, total_tokens: 2600 },
    }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;

    const result = await processReviewRequest(request, {
      env: baseEnv,
      fetchImpl: fetchMock,
      promptText: 'SYNTHETIC REVIEWER PROMPT',
    });
    expect(result.httpStatus).toBe(200);
    expect(result.body.status).toBe('ok');
    if (result.body.status !== 'ok') return;
    expect(result.body.provenance.cost.estimatedImageTokens).toBe(1920);
    expect(result.body.provenance.cost.promptTokens).toBe(2500);
    expect(result.body.provenance.cost.totalCostRub).toBe(0);
  });

  it('does not fail the response when logger.info throws', async () => {
    const throwingLogger: ReviewLogger = {
      info: () => {
        throw new Error('logger boom');
      },
      error: () => {
        throw new Error('logger boom');
      },
    };
    const result = await processReviewRequest(validRequest(), {
      env: baseEnv,
      fetchImpl: successFetch(),
      logger: throwingLogger,
      promptText: 'SYNTHETIC REVIEWER PROMPT',
    });
    expect(result.httpStatus).toBe(200);
    expect(result.body.status).toBe('ok');
  });

  it('reports pricing in health for free, env-overridden and unknown models without secrets', () => {
    const free = getHealthResponse(baseEnv);
    expect(free.provider.pricing).toEqual({
      currency: 'RUB',
      inputPerMillionRub: 0,
      outputPerMillionRub: 0,
      source: 'model_catalog',
    });
    expect(JSON.stringify(free)).not.toContain(TEST_KEY);
    expect(JSON.stringify(free)).not.toContain('foundation-models.api.cloud.ru');

    const envPriced = getHealthResponse({
      ...baseEnv,
      GIGACHAT_INPUT_COST_RUB_PER_MILLION: '10',
      GIGACHAT_OUTPUT_COST_RUB_PER_MILLION: '20',
    });
    expect(envPriced.provider.pricing).toEqual({
      currency: 'RUB',
      inputPerMillionRub: 10,
      outputPerMillionRub: 20,
      source: 'env',
    });

    const unknown = getHealthResponse({ ...baseEnv, GIGACHAT_MODEL: 'vendor/unknown-paid-model' });
    expect(unknown.provider.pricing).toBeNull();
  });
});

describe('offline eval fixtures', () => {
  it('contains 20 synthetic fixtures including E01–E16 and passes the offline runner checks', async () => {
    const { evaluateEvalFixtures } = await import('./eval');
    const { readdirSync } = await import('node:fs');
    const directory = new URL('../../fixtures/eval/', import.meta.url);
    const files = readdirSync(directory).filter((name) => name.endsWith('.json')).sort();
    expect(files).toHaveLength(20);
    const rawFixtures = files.map((file) => JSON.parse(readFileSync(new URL(file, directory), 'utf8')));
    const ids = rawFixtures.map((fixture) => (fixture as { id: string }).id);
    for (const id of ['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07', 'E08', 'E09', 'E10', 'E11', 'E12', 'E13', 'E14', 'E15', 'E16']) {
      expect(ids).toContain(id);
    }

    const summary = await evaluateEvalFixtures(rawFixtures, { promptText: 'Offline eval prompt.' });
    expect(summary.total).toBe(20);
    expect(summary.failed).toBe(0);
    expect(summary.passed).toBe(20);

    const e14 = rawFixtures.find((fixture) => (fixture as { id: string }).id === 'E14');
    const parsedE14 = evalFixtureSchema.parse(e14);
    expect(parsedE14.consent).toBe(false);
    expect(validateContextFromFixture(parsedE14)).toBeDefined();
  });
});

function validateContextFromFixture(fixture: ReturnType<typeof evalFixtureSchema.parse>) {
  const context = buildFixtureContext(fixture);
  const request = buildFixtureRequest(fixture);
  expect(context.criteria.length).toBeGreaterThan(0);
  expect(request.consent).toBe(fixture.consent);
  return context;
}
