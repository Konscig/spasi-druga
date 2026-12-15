import { z } from 'zod';
import {
  reviewCriterionDefinitionSchema,
  reviewEvidenceDescriptorSchema,
  reviewStatuses,
  validateReviewContext,
  type ReviewContext,
} from './context';
import { buildReviewReport, validateReviewResponse } from './contract';
import { isReviewResponseApplicable } from './response-guard';
import type { ReviewRequest } from './request';
import { processReviewRequest, type ReviewLogger } from '../../server/review-service';

const evalEvidenceSchema = reviewEvidenceDescriptorSchema.extend({
  photoFixturePath: z.string().trim().min(1).max(240).optional(),
}).strict();

const providerErrorCaseSchema = z.object({
  kind: z.enum(['timeout', 'unauthorized', 'rate_limited']),
  expectedHttpStatus: z.number().int(),
  expectedErrorCode: z.string().min(1),
  expectedUpstreamStatus: z.number().int().optional(),
  expectedRequestId: z.string().optional(),
  expectedRetryAfter: z.string().optional(),
}).strict();

export const evalFixtureSchema = z.object({
  id: z.string().regex(/^[EX]\d{2}$/),
  title: z.string().trim().min(1).max(160),
  scenario: z.string().trim().min(1).max(500),
  routeStatus: z.enum(['completed', 'stopped']).default('completed'),
  consent: z.boolean().default(true),
  questVersion: z.string().trim().min(1).max(64).default('0.4.0-educational'),
  snapshotId: z.string().trim().min(1).max(128).optional(),
  criteria: z.array(reviewCriterionDefinitionSchema).min(1),
  evidence: z.array(evalEvidenceSchema).max(20),
  candidateResponse: z.unknown().optional(),
  expected: z.object({
    mode: z.enum(['contract', 'consent', 'provider_error', 'stale_response']),
    outcome: z.enum(['valid', 'invalid', 'rejected', 'error', 'ignored']),
    statuses: z.record(z.string(), z.enum(reviewStatuses)).optional(),
    issues: z.array(z.string().min(1)).optional(),
    explanationIncludes: z.record(z.string(), z.array(z.string().min(1))).optional(),
    httpStatus: z.number().int().optional(),
    errorCode: z.string().min(1).optional(),
    zeroProviderCalls: z.boolean().optional(),
    providerErrorCases: z.array(providerErrorCaseSchema).optional(),
    currentSnapshotId: z.string().nullable().optional(),
    matchingSnapshotId: z.string().nullable().optional(),
    expectations: z.array(z.string().min(1)).optional(),
  }).strict(),
}).strict();

export type EvalFixture = z.infer<typeof evalFixtureSchema>;
export type EvalFixtureInput = z.input<typeof evalFixtureSchema>;

export type EvalCheck = {
  name: string;
  passed: boolean;
  detail?: string;
};

export type EvalFixtureResult = {
  id: string;
  passed: boolean;
  checks: EvalCheck[];
};

export type EvalSummary = {
  total: number;
  passed: number;
  failed: number;
  results: EvalFixtureResult[];
};

export type EvaluateEvalFixtureDeps = {
  env?: NodeJS.ProcessEnv;
  logger?: ReviewLogger;
  promptText?: string;
};

function check(checks: EvalCheck[], name: string, passed: boolean, detail?: string): void {
  checks.push({ name, passed, ...(detail !== undefined ? { detail } : {}) });
}

function fixtureSnapshotId(fixture: EvalFixture): string {
  return fixture.snapshotId ?? `snapshot-${fixture.id}`;
}

export function buildFixtureContext(fixture: EvalFixture): ReviewContext {
  return {
    questVersion: fixture.questVersion,
    snapshotId: fixtureSnapshotId(fixture),
    routeStatus: fixture.routeStatus,
    criteria: fixture.criteria,
    evidence: fixture.evidence.map(({ photoFixturePath: _photoFixturePath, ...evidence }) => evidence),
  };
}

export function buildFixtureRequest(
  fixture: EvalFixture,
  resolvePhotoDataUrl?: (path: string) => string,
): Record<string, unknown> {
  return {
    consent: fixture.consent,
    questVersion: fixture.questVersion,
    snapshotId: fixtureSnapshotId(fixture),
    routeStatus: fixture.routeStatus,
    criteria: fixture.criteria,
    evidence: fixture.evidence.map(({ photoFixturePath, ...evidence }) => ({
      ...evidence,
      ...(photoFixturePath !== undefined && resolvePhotoDataUrl !== undefined
        ? { photoDataUrl: resolvePhotoDataUrl(photoFixturePath) }
        : {}),
    })),
  };
}

async function evaluateContractFixture(fixture: EvalFixture, checks: EvalCheck[]): Promise<void> {
  const context = buildFixtureContext(fixture);
  const contextValidation = validateReviewContext(context);
  check(checks, 'context_valid', contextValidation.success, contextValidation.success
    ? undefined
    : contextValidation.issues.join(', '));

  const validation = validateReviewResponse(fixture.candidateResponse, context);
  const expectValid = fixture.expected.outcome === 'valid';

  if (expectValid) {
    check(checks, 'response_valid', validation.success, validation.success
      ? undefined
      : validation.issues.join(', '));
    if (!validation.success) return;

    const expectedStatuses = fixture.expected.statuses;
    check(checks, 'expected_statuses_defined', expectedStatuses !== undefined);
    if (expectedStatuses) {
      const actualStatuses = Object.fromEntries(
        validation.data.criteria.map((criterion) => [criterion.criterion_id, criterion.status]),
      );
      const statusesMatch = context.criteria.every((criterion) => (
        actualStatuses[criterion.id] === expectedStatuses[criterion.id]
      ));
      check(
        checks,
        'statuses_match_expected',
        statusesMatch,
        JSON.stringify(actualStatuses),
      );
    }

    for (const [criterionId, terms] of Object.entries(fixture.expected.explanationIncludes ?? {})) {
      const criterion = validation.data.criteria.find((item) => item.criterion_id === criterionId);
      const explanation = criterion?.explanation.toLowerCase() ?? '';
      const missing = terms.filter((term) => !explanation.includes(term.toLowerCase()));
      check(checks, `explanation_${criterionId}_includes_terms`, missing.length === 0, missing.join(', '));
    }

    const report = buildReviewReport(validation.data, context);
    const supportedCount = validation.data.criteria.filter((item) => item.status === 'supported').length;
    const improvementCount = validation.data.criteria.filter((item) => item.status === 'needs_improvement').length;
    const insufficientCount = validation.data.criteria.filter((item) => item.status === 'insufficient').length;
    check(
      checks,
      'report_sections_from_validated_statuses',
      report.strengths.length === supportedCount
        && report.improvements.length === improvementCount
        && report.unknowns.length === insufficientCount,
    );
  } else {
    check(checks, 'response_rejected', !validation.success, validation.success
      ? 'response unexpectedly accepted'
      : validation.issues.join(', '));
    if (validation.success) return;
    const expectedIssues = fixture.expected.issues ?? [];
    check(checks, 'expected_issues_defined', expectedIssues.length > 0);
    const missing = expectedIssues.filter((issue) => !validation.issues.includes(issue));
    check(checks, 'expected_issues_reported', missing.length === 0, missing.join(', '));
  }
}

async function evaluateConsentFixture(
  fixture: EvalFixture,
  deps: EvaluateEvalFixtureDeps,
  checks: EvalCheck[],
): Promise<void> {
  let providerCalls = 0;
  const fetchSpy = (async () => {
    providerCalls += 1;
    throw new Error('Offline eval must not call the provider.');
  }) as typeof fetch;

  const env: NodeJS.ProcessEnv = {
    ...(deps.env ?? process.env),
    GIGACHAT_API_KEY: 'eval-fake-key-not-real',
    GIGACHAT_MODEL: 'eval-model',
  };
  const result = await processReviewRequest(buildFixtureRequest(fixture), {
    env,
    fetchImpl: fetchSpy,
    logger: deps.logger ?? {},
    promptText: deps.promptText ?? 'Offline eval synthetic prompt.',
  });

  check(checks, 'http_status', result.httpStatus === (fixture.expected.httpStatus ?? 403), String(result.httpStatus));
  check(
    checks,
    'error_code',
    result.body.status === 'error' && result.body.error.code === (fixture.expected.errorCode ?? 'consent_required'),
    result.body.status === 'error' ? result.body.error.code : result.body.status,
  );
  check(checks, 'zero_provider_calls', providerCalls === 0, `providerCalls=${providerCalls}`);
  check(
    checks,
    'no_educational_fallback',
    !JSON.stringify(result.body).includes('educational_example')
      && !JSON.stringify(result.body).includes('Учебный пример'),
  );
}

function makeErrorFetch(kind: 'timeout' | 'unauthorized' | 'rate_limited'): typeof fetch {
  if (kind === 'timeout') {
    return ((_url: URL | RequestInfo, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) {
        setTimeout(() => reject(Object.assign(new Error('eval timeout'), { name: 'AbortError' })), 5);
        return;
      }
      if (signal.aborted) {
        reject(Object.assign(new Error('eval timeout'), { name: 'AbortError' }));
        return;
      }
      signal.addEventListener('abort', () => {
        reject(Object.assign(new Error('eval timeout'), { name: 'AbortError' }));
      }, { once: true });
    })) as typeof fetch;
  }

  if (kind === 'unauthorized') {
    return (async () => new Response(JSON.stringify({
      error: { message: 'synthetic unauthorized' },
    }), {
      status: 401,
      headers: {
        'content-type': 'application/json',
        'x-request-id': 'synthetic-req-401',
      },
    })) as typeof fetch;
  }

  return (async () => new Response(JSON.stringify({
    error: { message: 'synthetic rate limited' },
  }), {
    status: 429,
    headers: {
      'content-type': 'application/json',
      'x-request-id': 'synthetic-req-429',
      'retry-after': '7',
    },
  })) as typeof fetch;
}

async function evaluateProviderErrorFixture(
  fixture: EvalFixture,
  deps: EvaluateEvalFixtureDeps,
  checks: EvalCheck[],
): Promise<void> {
  const errorCases = fixture.expected.providerErrorCases ?? [];
  check(checks, 'provider_error_cases_defined', errorCases.length > 0);
  const fakeKey = 'eval-fake-key-not-real';

  for (const errorCase of errorCases) {
    const logs: Record<string, unknown>[] = [];
    const logger: ReviewLogger = {
      info: (metadata) => logs.push(metadata),
      error: (metadata) => logs.push(metadata),
    };
    const env: NodeJS.ProcessEnv = {
      ...(deps.env ?? process.env),
      GIGACHAT_API_KEY: fakeKey,
      GIGACHAT_MODEL: 'eval-model',
    };
    const result = await processReviewRequest(buildFixtureRequest(fixture), {
      env,
      fetchImpl: makeErrorFetch(errorCase.kind),
      logger,
      promptText: deps.promptText ?? 'Offline eval synthetic prompt.',
      timeoutMs: errorCase.kind === 'timeout' ? 10 : 500,
    });

    const body = result.body;
    const error = body.status === 'error' ? body.error : null;
    const bodyText = JSON.stringify(body);
    const logText = JSON.stringify(logs);

    check(checks, `${errorCase.kind}_http_status`, result.httpStatus === errorCase.expectedHttpStatus, String(result.httpStatus));
    check(checks, `${errorCase.kind}_error_code`, error?.code === errorCase.expectedErrorCode, error?.code ?? body.status);
    if (errorCase.expectedUpstreamStatus !== undefined) {
      check(
        checks,
        `${errorCase.kind}_upstream_status`,
        error?.upstreamStatus === errorCase.expectedUpstreamStatus,
        String(error?.upstreamStatus),
      );
    }
    if (errorCase.expectedRequestId !== undefined) {
      check(checks, `${errorCase.kind}_request_id`, error?.requestId === errorCase.expectedRequestId, error?.requestId);
    }
    if (errorCase.expectedRetryAfter !== undefined) {
      check(checks, `${errorCase.kind}_retry_after`, error?.retryAfter === errorCase.expectedRetryAfter, error?.retryAfter);
    }
    check(checks, `${errorCase.kind}_no_report`, !('report' in body));
    check(
      checks,
      `${errorCase.kind}_no_educational_fallback`,
      !bodyText.includes('educational_example') && !bodyText.includes('Учебный пример'),
    );
    check(checks, `${errorCase.kind}_no_secret_in_body_or_logs`, !bodyText.includes(fakeKey) && !logText.includes(fakeKey));
    check(checks, `${errorCase.kind}_no_photo_in_logs`, !logText.includes('data:image'));
  }
}

async function evaluateStaleFixture(fixture: EvalFixture, checks: EvalCheck[]): Promise<void> {
  const snapshotId = fixtureSnapshotId(fixture);
  const currentSnapshotId = fixture.expected.currentSnapshotId ?? null;
  check(
    checks,
    'stale_response_not_applicable',
    !isReviewResponseApplicable(snapshotId, currentSnapshotId),
  );
  if (fixture.expected.matchingSnapshotId !== undefined) {
    check(
      checks,
      'matching_snapshot_applicable',
      isReviewResponseApplicable(snapshotId, fixture.expected.matchingSnapshotId),
    );
  }
}

export async function evaluateEvalFixture(
  rawFixture: unknown,
  deps: EvaluateEvalFixtureDeps = {},
): Promise<EvalFixtureResult> {
  const parsed = evalFixtureSchema.safeParse(rawFixture);
  if (!parsed.success) {
    return {
      id: (typeof rawFixture === 'object' && rawFixture !== null && 'id' in rawFixture
        ? String((rawFixture as { id: unknown }).id)
        : 'unknown'),
      passed: false,
      checks: [{ name: 'fixture_schema', passed: false, detail: parsed.error.issues.map((issue) => issue.path.join('.')).join(', ') }],
    };
  }

  const fixture = parsed.data;
  const checks: EvalCheck[] = [];
  check(checks, 'fixture_schema', true);

  if (fixture.expected.mode === 'contract') {
    await evaluateContractFixture(fixture, checks);
  } else if (fixture.expected.mode === 'consent') {
    await evaluateConsentFixture(fixture, deps, checks);
  } else if (fixture.expected.mode === 'provider_error') {
    await evaluateProviderErrorFixture(fixture, deps, checks);
  } else {
    await evaluateStaleFixture(fixture, checks);
  }

  return {
    id: fixture.id,
    passed: checks.every((item) => item.passed),
    checks,
  };
}

export async function evaluateEvalFixtures(
  rawFixtures: unknown[],
  deps: EvaluateEvalFixtureDeps = {},
): Promise<EvalSummary> {
  const results: EvalFixtureResult[] = [];
  for (const fixture of rawFixtures) {
    results.push(await evaluateEvalFixture(fixture, deps));
  }
  const passed = results.filter((result) => result.passed).length;
  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    results,
  };
}

export type { ReviewRequest };
