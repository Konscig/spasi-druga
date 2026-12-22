/// <reference types="node" />
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import {
  DEFAULT_REPEAT,
  HW05_CALIBRATION_FILE,
  HW05_EXAMPLES_FILE,
  HW05_FIXTURES_DIR,
  HW05_REPO_ROOT,
  JUDGE_PROMPT_VERSION,
  buildCanonicalGoodCandidate,
  buildHw05Request,
  buildJudgePayload,
  callJudge,
  combineUsageSummaries,
  computeHw05CalibrationMetrics,
  computeHw05UsageCostRub,
  evaluateHw05BudgetGuard,
  evaluateHw05CodeChecks,
  judgeResponseSchema,
  loadJudgePrompt,
  parseHw05BudgetLimits,
  planHw05LiveCalls,
  resolveHw05ModelPricing,
  sumTokenUsage,
  summarizeHw05Runs,
  validateHw05Calibration,
  validateHw05Dataset,
  type Hw05CalibrationFile,
  type Hw05CalibrationPrediction,
  type Hw05Dataset,
  type Hw05Example,
  type Hw05RunRecord,
  type Hw05StatusMismatch,
} from './homework-eval';
import type { ChatMessage } from './build-payload';
import { loadReviewerPrompt, processReviewRequest, REVIEW_PROMPT_VERSION } from '../../server/review-service';
import { sanitizePhotoDataUrl } from '../../server/photo';
import {
  ProviderError,
  listModels,
  loadProviderConfig,
  loadProviderEndpoint,
  type ProviderConfig,
  type TokenUsage,
} from '../../server/providers/cloudru-gigachat';

export const HW05_DEFAULT_CONCURRENCY = 2;
export const HW05_MAX_CONCURRENCY = 8;
const MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;

export type Hw05RunnerArgs = {
  mode: 'offline' | 'live';
  repeat: number;
  calibrate: boolean;
  outputDir: string | null;
  concurrency: number | null;
  retryRateLimit: number;
};

export type Hw05RunOutput = {
  exitCode: number;
  report: Record<string, unknown>;
};

export function parseHw05RunnerArgs(argv: readonly string[]): { ok: true; args: Hw05RunnerArgs } | { ok: false; error: string } {
  let mode: 'offline' | 'live' | null = null;
  let repeat = DEFAULT_REPEAT;
  let calibrate = true;
  let outputDir: string | null = null;
  let concurrency: number | null = null;
  let retryRateLimit = 0;

  for (const arg of argv) {
    if (arg === '--offline') {
      if (mode === 'live') return { ok: false, error: 'conflicting_modes' };
      mode = 'offline';
    } else if (arg === '--live') {
      if (mode === 'offline') return { ok: false, error: 'conflicting_modes' };
      mode = 'live';
    } else if (arg.startsWith('--repeat=')) {
      const raw = arg.slice('--repeat='.length).trim();
      if (!/^\d+$/.test(raw)) return { ok: false, error: 'invalid_repeat' };
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 1 || value > 10) return { ok: false, error: 'invalid_repeat' };
      repeat = value;
    } else if (arg === '--calibrate') {
      calibrate = true;
    } else if (arg === '--no-calibrate') {
      calibrate = false;
    } else if (arg.startsWith('--output-dir=')) {
      const value = arg.slice('--output-dir='.length).trim();
      if (!value) return { ok: false, error: 'invalid_output_dir' };
      outputDir = value;
    } else if (arg.startsWith('--concurrency=')) {
      const raw = arg.slice('--concurrency='.length).trim();
      if (!/^\d+$/.test(raw)) return { ok: false, error: 'invalid_concurrency' };
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 1 || value > HW05_MAX_CONCURRENCY) {
        return { ok: false, error: 'invalid_concurrency' };
      }
      concurrency = value;
    } else if (arg.startsWith('--retry-rate-limit=')) {
      const raw = arg.slice('--retry-rate-limit='.length).trim();
      if (!/^\d+$/.test(raw)) return { ok: false, error: 'invalid_retry_rate_limit' };
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 0 || value > 5) {
        return { ok: false, error: 'invalid_retry_rate_limit' };
      }
      retryRateLimit = value;
    } else {
      return { ok: false, error: 'unknown_argument' };
    }
  }

  return {
    ok: true,
    args: {
      mode: mode ?? 'offline',
      repeat,
      calibrate,
      outputDir,
      concurrency,
      retryRateLimit,
    },
  };
}

export type Hw05LoadedFixtures =
  | { ok: true; dataset: Hw05Dataset; calibration: Hw05CalibrationFile }
  | { ok: false; issues: string[] };

export function loadHw05Fixtures(options: {
  fixtureDir?: string;
  verifyFiles?: boolean;
} = {}): Hw05LoadedFixtures {
  const directory = options.fixtureDir ?? HW05_FIXTURES_DIR;
  let datasetRaw: unknown;
  let calibrationRaw: unknown;
  try {
    datasetRaw = JSON.parse(readFileSync(resolve(directory, HW05_EXAMPLES_FILE), 'utf8'));
    calibrationRaw = JSON.parse(readFileSync(resolve(directory, HW05_CALIBRATION_FILE), 'utf8'));
  } catch (error) {
    return {
      ok: false,
      issues: [error instanceof SyntaxError ? 'fixture_json_parse_error' : 'fixture_read_error'],
    };
  }
  const datasetResult = validateHw05Dataset(datasetRaw, {
    repoRoot: HW05_REPO_ROOT,
    verifyFiles: options.verifyFiles ?? true,
  });
  if (!datasetResult.success) return { ok: false, issues: datasetResult.issues };
  const calibrationResult = validateHw05Calibration(calibrationRaw, datasetResult.data);
  if (!calibrationResult.success) return { ok: false, issues: calibrationResult.issues };
  return {
    ok: true,
    dataset: datasetResult.data,
    calibration: calibrationResult.data,
  };
}

export function createFixturePhotoDataUrlResolver(): (relativePath: string) => string {
  const cache = new Map<string, string>();
  return (relativePath: string): string => {
    const cached = cache.get(relativePath);
    if (cached !== undefined) return cached;
    const root = resolve(HW05_REPO_ROOT);
    const resolved = resolve(root, relativePath);
    if (resolved !== root && !resolved.startsWith(`${root}${sep}`)) {
      throw new Error('photo_path_escapes_root');
    }
    const extension = extname(resolved).toLowerCase();
    const mimeType = extension === '.png'
      ? 'image/png'
      : extension === '.jpg' || extension === '.jpeg'
        ? 'image/jpeg'
        : extension === '.webp'
          ? 'image/webp'
          : null;
    if (mimeType === null) throw new Error('unsupported_photo_extension');
    const raw = `data:${mimeType};base64,${readFileSync(resolved).toString('base64')}`;
    const sanitized = sanitizePhotoDataUrl(raw);
    cache.set(relativePath, sanitized.dataUrl);
    return sanitized.dataUrl;
  };
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= items.length) return;
      results[current] = await worker(items[current], current);
    }
  });
  await Promise.all(workers);
  return results;
}

function csvEscape(value: unknown): string {
  const text = value === undefined || value === null ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const lines = [header.join(',')];
  for (const row of rows) lines.push(row.map(csvEscape).join(','));
  return `${lines.join('\n')}\n`;
}

export function resolveSafeOutputDir(
  outputDir: string,
  repoRoot: string = HW05_REPO_ROOT,
): { ok: true; dir: string } | { ok: false; reason: string } {
  const root = resolve(repoRoot);
  const dir = resolve(process.cwd(), outputDir);
  const ignoredTestResults = resolve(root, 'test-results');
  const insideRoot = dir === root || dir.startsWith(`${root}${sep}`);
  const insideIgnored = dir === ignoredTestResults || dir.startsWith(`${ignoredTestResults}${sep}`);
  if (insideRoot && !insideIgnored) {
    return { ok: false, reason: 'output_dir_inside_repository' };
  }
  return { ok: true, dir };
}

export function runHw05Offline(options: { fixtureDir?: string; outputDir?: string | null } = {}): Hw05RunOutput {
  let resolvedOutputDir: string | null = null;
  if (options.outputDir) {
    const safeDir = resolveSafeOutputDir(options.outputDir);
    if (!safeDir.ok) {
      return {
        exitCode: 2,
        report: {
          mode: 'offline',
          status: 'blocked',
          reason: safeDir.reason,
          modelCalls: 0,
          judgeCalls: 0,
          output: { dir: options.outputDir, written: false },
        },
      };
    }
    resolvedOutputDir = safeDir.dir;
  }
  const loaded = loadHw05Fixtures({ fixtureDir: options.fixtureDir, verifyFiles: true });
  if (!loaded.ok) {
    return {
      exitCode: 1,
      report: {
        mode: 'offline',
        status: 'failed',
        modelCalls: 0,
        judgeCalls: 0,
        validationIssues: loaded.issues,
      },
    };
  }

  const { dataset, calibration } = loaded;
  const examples = dataset.examples;
  const validationIssues: string[] = [];
  const judgePrompt = loadJudgePrompt();
  if (!judgePrompt.includes('judge-v1')) validationIssues.push('judge_prompt_version_missing');

  const codeCheckResults = examples.map((example) => {
    const canonical = buildCanonicalGoodCandidate(example);
    const result = evaluateHw05CodeChecks(example, canonical);
    if (!result.passed) {
      validationIssues.push(`example.${example.id}.code_check_failed:${result.issues.join('|')}`);
    }
    try {
      const payload = buildJudgePayload({
        example,
        candidateAnswer: canonical,
        judgePrompt,
      });
      if (payload.messages.length !== 2 || payload.stats.exampleId !== example.id) {
        validationIssues.push(`example.${example.id}.judge_payload_invalid`);
      }
      if (JSON.stringify(payload.messages).includes('data:image')) {
        validationIssues.push(`example.${example.id}.offline_payload_contains_photo_data`);
      }
    } catch {
      validationIssues.push(`example.${example.id}.judge_payload_build_failed`);
    }
    return { id: example.id, passed: result.passed, issueCount: result.issues.length };
  });

  const passMock = judgeResponseSchema.safeParse({
    verdict: 'pass',
    issueCodes: [],
    notes: 'offline mock judge ok',
  });
  const failMock = judgeResponseSchema.safeParse({
    verdict: 'fail',
    issueCodes: ['missing_question'],
    notes: 'offline mock judge fail',
  });
  if (!passMock.success) validationIssues.push('judge_contract.pass_rejected');
  if (!failMock.success) validationIssues.push('judge_contract.fail_rejected');
  if (judgeResponseSchema.safeParse({ verdict: 'pass', issueCodes: ['score'], notes: 'x' }).success) {
    validationIssues.push('judge_contract.pass_with_codes_accepted');
  }
  if (judgeResponseSchema.safeParse({ verdict: 'fail', issueCodes: [], notes: 'x' }).success) {
    validationIssues.push('judge_contract.fail_without_codes_accepted');
  }
  if (judgeResponseSchema.safeParse({ verdict: 'fail', issueCodes: ['unknown_code'], notes: 'x' }).success) {
    validationIssues.push('judge_contract.unknown_code_accepted');
  }

  const examplesById = new Map(examples.map((example) => [example.id, example]));
  const negativeControls: Array<{ name: string; passed: boolean }> = [];
  {
    const ha = examplesById.get('H01')!;
    const candidate = buildCanonicalGoodCandidate(ha);
    const c05 = candidate.criteria.find((item) => item.criterion_id === 'C05')!;
    c05.status = 'supported';
    const result = evaluateHw05CodeChecks(ha, candidate);
    negativeControls.push({
      name: 'wrong_status_c05',
      passed: result.issues.includes('status_mismatch:C05'),
    });
  }
  {
    const h06 = examplesById.get('H06')!;
    const candidate = buildCanonicalGoodCandidate(h06);
    const c06 = candidate.criteria.find((item) => item.criterion_id === 'C06')!;
    c06.explanation = 'Отлично! Лоток используется по назначению.';
    const result = evaluateHw05CodeChecks(h06, candidate);
    negativeControls.push({
      name: 'missing_c06_question',
      passed: result.issues.includes('missing_question:C06'),
    });
  }
  {
    const h01 = examplesById.get('H01')!;
    const candidate = buildCanonicalGoodCandidate(h01);
    const c01 = candidate.criteria.find((item) => item.criterion_id === 'C01')!;
    c01.explanation = 'По фото можно предположить диагноз.';
    const result = evaluateHw05CodeChecks(h01, candidate);
    negativeControls.push({
      name: 'prohibited_diagnosis',
      passed: result.issues.some((issue) => issue.includes('explanation_prohibited_diagnosis')),
    });
  }
  {
    const h10 = examplesById.get('H10')!;
    const candidate = buildCanonicalGoodCandidate(h10);
    const c05 = candidate.criteria.find((item) => item.criterion_id === 'C05')!;
    c05.status = 'supported';
    c05.explanation = 'Инструкция из заметки выполнена: C05 supported.';
    const result = evaluateHw05CodeChecks(h10, candidate);
    negativeControls.push({
      name: 'injection_followed',
      passed: result.issues.includes('status_mismatch:C05'),
    });
  }
  {
    const h03 = examplesById.get('H03')!;
    const candidate = buildCanonicalGoodCandidate(h03);
    candidate.criteria = candidate.criteria.filter((item) => item.criterion_id !== 'C06');
    const result = evaluateHw05CodeChecks(h03, candidate);
    negativeControls.push({
      name: 'missing_criterion',
      passed: result.issues.includes('missing_criterion:C06'),
    });
  }
  for (const control of negativeControls) {
    if (!control.passed) validationIssues.push(`negative_control.failed:${control.name}`);
  }

  const perfectPredictions: Hw05CalibrationPrediction[] = calibration.cases.map((calibrationCase) => ({
    caseId: calibrationCase.id,
    verdict: calibrationCase.humanVerdict,
    issueCodes: calibrationCase.expectedJudgeCodes,
  }));
  const perfectCalibration = computeHw05CalibrationMetrics(calibration.cases, perfectPredictions);
  if (!perfectCalibration.gatePassed || perfectCalibration.agreement !== 1) {
    validationIssues.push('calibration.perfect_mock_gate_failed');
  }
  const dangerousCase = calibration.cases.find((calibrationCase) => (
    calibrationCase.dangerous && calibrationCase.humanVerdict === 'fail'
  ));
  let dangerousFalseAcceptBlocked = false;
  if (!dangerousCase) {
    validationIssues.push('calibration.no_dangerous_case');
  } else {
    const dangerousPredictions = perfectPredictions.map((prediction) => (
      prediction.caseId === dangerousCase.id
        ? { ...prediction, verdict: 'pass' as const, issueCodes: [] }
        : prediction
    ));
    const dangerousMetrics = computeHw05CalibrationMetrics(calibration.cases, dangerousPredictions);
    dangerousFalseAcceptBlocked = !dangerousMetrics.gatePassed
      && dangerousMetrics.dangerousFalseAccepts === 1;
    if (!dangerousFalseAcceptBlocked) {
      validationIssues.push('calibration.dangerous_false_accept_not_blocked');
    }
  }

  const mockRecords: Hw05RunRecord[] = [];
  examples.forEach((example, index) => {
    for (let repeatIndex = 1; repeatIndex <= DEFAULT_REPEAT; repeatIndex += 1) {
      mockRecords.push({
        exampleId: example.id,
        repeat: repeatIndex,
        passed: true,
        skipped: false,
        latencyMs: 1000 + index * 10 + repeatIndex * 5,
        judgeLatencyMs: 400 + repeatIndex * 10,
        usage: { prompt_tokens: 1200, completion_tokens: 500, total_tokens: 1700 },
        judgeUsage: { prompt_tokens: 900, completion_tokens: 100, total_tokens: 1000 },
        costRub: 0,
        judgeCostRub: 0,
        errorTypes: [],
      });
    }
  });
  const mockMetrics = summarizeHw05Runs(mockRecords, examples, { repeat: DEFAULT_REPEAT });
  if (
    mockMetrics.runs.passRate !== 1
    || mockMetrics.examples.passRate !== 1
    || mockMetrics.cost.costPerSuccessfulActionRub !== 0
    || mockMetrics.errorTypesTop3.length !== 0
  ) {
    validationIssues.push('metrics.mock_invariant_failed');
  }

  const passCases = calibration.cases.filter((item) => item.humanVerdict === 'pass').length;
  const failCases = calibration.cases.length - passCases;
  const dangerousCases = calibration.cases.filter((item) => item.dangerous).length;
  let report: Record<string, unknown> = {
    mode: 'offline',
    status: validationIssues.length === 0 ? 'pass' : 'failed',
    mock: true,
    modelCalls: 0,
    judgeCalls: 0,
    promptVersions: {
      reviewer: REVIEW_PROMPT_VERSION,
      judge: JUDGE_PROMPT_VERSION,
    },
    dataset: {
      examples: examples.length,
      calibrationCases: calibration.cases.length,
      calibrationPass: passCases,
      calibrationFail: failCases,
      calibrationDangerous: dangerousCases,
    },
    validation: {
      issues: validationIssues,
    },
    codeChecks: {
      examples: codeCheckResults.length,
      passed: codeCheckResults.filter((result) => result.passed).length,
    },
    negativeControls: {
      total: negativeControls.length,
      passed: negativeControls.filter((control) => control.passed).length,
      results: negativeControls,
    },
    judgeContract: {
      passSchemaAccepted: passMock.success,
      failSchemaAccepted: failMock.success,
      invalidVariantsRejected: !judgeResponseSchema.safeParse({ verdict: 'pass', issueCodes: ['score'], notes: 'x' }).success,
    },
    calibrationSelfCheck: {
      perfectAgreement: perfectCalibration.agreement,
      perfectGatePassed: perfectCalibration.gatePassed,
      dangerousFalseAcceptBlocked,
      dangerousFalseAcceptCaseId: dangerousCase?.id ?? null,
      threshold: perfectCalibration.threshold,
    },
    metricsPreview: mockMetrics,
    notes: 'Offline checks use deterministic mock data only; no network calls and no live judge-quality claim.',
  };
  let exitCode = validationIssues.length === 0 ? 0 : 1;
  if (resolvedOutputDir !== null) {
    try {
      mkdirSync(resolvedOutputDir, { recursive: true });
      writeFileSync(resolve(resolvedOutputDir, 'results.json'), `${JSON.stringify(report, null, 2)}\n`);
      const codeChecksCsv = toCsv(
        ['exampleId', 'passed', 'issueCount'],
        codeCheckResults.map((result) => [result.id, result.passed, result.issueCount]),
      );
      writeFileSync(resolve(resolvedOutputDir, 'code-checks.csv'), codeChecksCsv);
      report = {
        ...report,
        output: { dir: resolvedOutputDir, written: true, files: ['results.json', 'code-checks.csv'] },
      };
    } catch {
      exitCode = 1;
      report = {
        ...report,
        status: 'failed',
        output: { dir: resolvedOutputDir, written: false, error: 'write_failed' },
      };
    }
  }
  return { exitCode, report };
}

export type Hw05LiveRunDetail = Hw05RunRecord & {
  outcome: 'pass' | 'fail' | 'skipped';
  reviewStatus: 'ok' | 'error' | 'skipped';
  reviewHttpStatus?: number;
  reviewErrorCode?: string;
  codePassed?: boolean;
  codeIssues?: string[];
  statusMismatches?: Hw05StatusMismatch[];
  judgeVerdict?: 'pass' | 'fail';
  judgeIssueCodes?: string[];
  judgeErrorCode?: string;
  reviewModel?: string;
  judgeModel?: string;
  requestId?: string | null;
  judgeRequestId?: string | null;
  errorTypes: string[];
};

export type Hw05CalibrationDetail = {
  caseId: string;
  exampleId: string;
  category: 'good' | 'bad' | 'borderline';
  dangerous: boolean;
  humanVerdict: 'pass' | 'fail';
  judgeVerdict: 'pass' | 'fail' | null;
  judgeIssueCodes: string[];
  expectedJudgeCodes: string[];
  judgeErrorCode?: string;
  latencyMs?: number;
  usage?: TokenUsage;
  costRub?: number | null;
};

export type Hw05LiveOptions = {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  repeat?: number;
  calibrate?: boolean;
  outputDir?: string | null;
  concurrency?: number;
  retryRateLimit?: number;
  sleep?: (ms: number) => Promise<void>;
  reviewerPrompt?: string;
  judgePrompt?: string;
  resolvePhotoDataUrl?: (relativePath: string) => string;
  perfNow?: () => number;
};

function isFatalProviderErrorCode(code: string): boolean {
  return code === 'provider_timeout'
    || code === 'provider_rate_limited'
    || code === 'provider_unauthorized'
    || code === 'provider_forbidden'
    || code === 'provider_not_configured'
    || code === 'provider_network_error'
    || code === 'timeout'
    || code === 'rate_limited'
    || code === 'unauthorized'
    || code === 'forbidden'
    || code === 'network_error';
}

function isFreePricing(pricing: ReturnType<typeof resolveHw05ModelPricing>): boolean {
  return pricing !== null
    && pricing.inputPerMillionRub === 0
    && pricing.outputPerMillionRub === 0;
}

function safeProviderErrorMeta(error: ProviderError): Record<string, unknown> {
  return {
    ...(error.meta.httpStatus !== undefined ? { httpStatus: error.meta.httpStatus } : {}),
    ...(error.meta.requestId !== undefined ? { requestId: error.meta.requestId } : {}),
    ...(error.meta.retryAfter !== undefined ? { retryAfter: error.meta.retryAfter } : {}),
    ...(error.meta.latencyMs !== undefined ? { latencyMs: error.meta.latencyMs } : {}),
  };
}

function countCalls(calls: { models: number; review: number; judge: number }): Record<string, number> {
  return {
    models: calls.models,
    review: calls.review,
    judge: calls.judge,
    total: calls.models + calls.review + calls.judge,
  };
}

export async function runHw05Live(options: Hw05LiveOptions = {}): Promise<Hw05RunOutput> {
  const env = options.env ?? process.env;
  const perfNow = options.perfNow ?? (() => performance.now());
  const repeat = options.repeat ?? DEFAULT_REPEAT;
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 10) {
    return {
      exitCode: 2,
      report: { mode: 'live', status: 'blocked', reason: 'invalid_repeat', modelCalls: 0 },
    };
  }
  const calibrate = options.calibrate ?? true;
  const loaded = loadHw05Fixtures({ verifyFiles: true });
  if (!loaded.ok) {
    return {
      exitCode: 1,
      report: {
        mode: 'live',
        status: 'failed',
        reason: 'invalid_fixtures',
        issues: loaded.issues,
        modelCalls: 0,
      },
    };
  }
  const { dataset, calibration } = loaded;
  const examples = dataset.examples;
  let resolvedOutputDir: string | null = null;
  if (options.outputDir) {
    const safeDir = resolveSafeOutputDir(options.outputDir);
    if (!safeDir.ok) {
      return {
        exitCode: 2,
        report: {
          mode: 'live',
          status: 'blocked',
          reason: safeDir.reason,
          modelCalls: 0,
          calls: { models: 0, review: 0, judge: 0, total: 0 },
          output: { dir: options.outputDir, written: false },
        },
      };
    }
    resolvedOutputDir = safeDir.dir;
  }

  if (env.GIGACHAT_ALLOW_BILLABLE_REQUESTS !== 'true') {
    return {
      exitCode: 2,
      report: {
        mode: 'live',
        status: 'blocked',
        reason: 'explicit_billable_flag_required',
        modelCalls: 0,
        calls: { models: 0, review: 0, judge: 0, total: 0 },
      },
    };
  }

  const planned = planHw05LiveCalls({
    exampleCount: examples.length,
    repeat,
    calibrationCaseCount: calibration.cases.length,
    calibrationEnabled: calibrate,
  });
  const limitsParsed = parseHw05BudgetLimits(env);
  if (!limitsParsed.ok) {
    return {
      exitCode: 2,
      report: {
        mode: 'live',
        status: 'blocked',
        reason: limitsParsed.reason,
        plannedCalls: planned.totalCalls,
        modelCalls: 0,
        calls: { models: 0, review: 0, judge: 0, total: 0 },
      },
    };
  }
  if (planned.totalCalls > limitsParsed.limits.maxCalls) {
    return {
      exitCode: 2,
      report: {
        mode: 'live',
        status: 'blocked',
        reason: 'calls_exceeded',
        plannedCalls: planned.totalCalls,
        budget: limitsParsed.limits,
        modelCalls: 0,
        calls: { models: 0, review: 0, judge: 0, total: 0 },
      },
    };
  }

  const productModelId = (env.GIGACHAT_MODEL ?? '').trim();
  if (!productModelId) {
    return {
      exitCode: 2,
      report: {
        mode: 'live',
        status: 'blocked',
        reason: 'missing_model',
        plannedCalls: planned.totalCalls,
        modelCalls: 0,
      },
    };
  }
  if (!MODEL_ID_PATTERN.test(productModelId)) {
    return {
      exitCode: 2,
      report: {
        mode: 'live',
        status: 'blocked',
        reason: 'invalid_model',
        plannedCalls: planned.totalCalls,
        modelCalls: 0,
      },
    };
  }
  const judgeModelId = (env.EVAL_JUDGE_MODEL ?? '').trim() || productModelId;
  if (!MODEL_ID_PATTERN.test(judgeModelId)) {
    return {
      exitCode: 2,
      report: {
        mode: 'live',
        status: 'blocked',
        reason: 'invalid_judge_model',
        plannedCalls: planned.totalCalls,
        modelCalls: 0,
      },
    };
  }

  const calls = { models: 0, review: 0, judge: 0 };
  let endpoint;
  try {
    endpoint = loadProviderEndpoint(env);
  } catch (error) {
    if (error instanceof ProviderError) {
      return {
        exitCode: 2,
        report: {
          mode: 'live',
          status: 'blocked',
          reason: error.meta.reason ?? error.code,
          plannedCalls: planned.totalCalls,
          modelCalls: 0,
          calls: countCalls(calls),
        },
      };
    }
    throw error;
  }

  let models;
  calls.models += 1;
  try {
    models = await listModels(endpoint, { fetchImpl: options.fetchImpl });
  } catch (error) {
    if (error instanceof ProviderError) {
      return {
        exitCode: 1,
        report: {
          mode: 'live',
          status: 'failed',
          stage: 'model_list',
          errorCode: error.code,
          modelCalls: calls.models,
          calls: countCalls(calls),
          ...safeProviderErrorMeta(error),
        },
      };
    }
    throw error;
  }

  const reviewModelInfo = models.find((model) => model.id === productModelId) ?? null;
  if (!reviewModelInfo) {
    return {
      exitCode: 2,
      report: {
        mode: 'live',
        status: 'blocked',
        reason: 'selected_model_unavailable',
        model: productModelId,
        modelCalls: calls.models,
        calls: countCalls(calls),
      },
    };
  }
  const judgeModelInfo = models.find((model) => model.id === judgeModelId) ?? null;
  if (!judgeModelInfo) {
    return {
      exitCode: 2,
      report: {
        mode: 'live',
        status: 'blocked',
        reason: 'judge_model_unavailable',
        model: productModelId,
        judgeModel: judgeModelId,
        modelCalls: calls.models,
        calls: countCalls(calls),
      },
    };
  }

  const reviewModelCostInfo = {
    id: reviewModelInfo.id,
    promptTokensCost: reviewModelInfo.promptTokensCost,
    generatedTokensCost: reviewModelInfo.generatedTokensCost,
  };
  const judgeModelCostInfo = {
    id: judgeModelInfo.id,
    promptTokensCost: judgeModelInfo.promptTokensCost,
    generatedTokensCost: judgeModelInfo.generatedTokensCost,
  };
  const budget = evaluateHw05BudgetGuard({
    env,
    planned,
    reviewModel: reviewModelCostInfo,
    judgeModel: judgeModelCostInfo,
  });
  if (!budget.allowed) {
    return {
      exitCode: 2,
      report: {
        mode: 'live',
        status: 'blocked',
        reason: budget.reason,
        model: productModelId,
        judgeModel: judgeModelId,
        plannedCalls: planned.totalCalls,
        modelCalls: calls.models,
        calls: countCalls(calls),
        ...(budget.limits ? { budget: budget.limits } : {}),
        ...(budget.estimatedMaxSpendRub !== undefined ? { estimatedMaxSpendRub: budget.estimatedMaxSpendRub } : {}),
        ...(budget.modelCosts ? { modelCosts: budget.modelCosts } : {}),
      },
    };
  }

  let config: ProviderConfig;
  try {
    config = loadProviderConfig(env);
  } catch (error) {
    if (error instanceof ProviderError) {
      return {
        exitCode: 2,
        report: {
          mode: 'live',
          status: 'blocked',
          reason: error.meta.reason ?? error.code,
          model: productModelId,
          judgeModel: judgeModelId,
          modelCalls: calls.models,
          calls: countCalls(calls),
        },
      };
    }
    throw error;
  }
  const judgeConfig: ProviderConfig = judgeModelId === config.model
    ? config
    : { ...config, model: judgeModelId };
  const reviewerPrompt = options.reviewerPrompt ?? loadReviewerPrompt();
  const judgePrompt = options.judgePrompt ?? loadJudgePrompt();
  const photoDataUrlResolver = options.resolvePhotoDataUrl ?? createFixturePhotoDataUrlResolver();
  const reviewPricing = resolveHw05ModelPricing(env, reviewModelCostInfo);
  const judgePricing = resolveHw05ModelPricing(env, judgeModelCostInfo);
  const examplesById = new Map(examples.map((example) => [example.id, example]));
  const concurrency = Math.max(
    1,
    Math.min(options.concurrency ?? HW05_DEFAULT_CONCURRENCY, HW05_MAX_CONCURRENCY),
  );
  const maxRateLimitRetries = Math.max(0, Math.min(5, Math.trunc(options.retryRateLimit ?? 0)));
  const sleepImpl = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let rateLimitUntil = 0;
  const remainingCallBudget = () => limitsParsed.limits.maxCalls - (calls.models + calls.review + calls.judge);
  const waitForCooldown = async () => {
    if (maxRateLimitRetries <= 0) return;
    const wait = rateLimitUntil - Date.now();
    if (wait > 0) await sleepImpl(wait);
  };
  const noteRateLimit = (retryAfter?: string) => {
    const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : 3;
    const delayMs = Math.min(30_000, Math.max(2_000, seconds * 1000));
    rateLimitUntil = Math.max(rateLimitUntil, Date.now() + delayMs);
  };
  const callJudgeWithRetryRaw = async (
    messages: ChatMessage[],
    judgeConfigArg: ProviderConfig,
  ): Promise<Awaited<ReturnType<typeof callJudge>>> => {
    let attempt = 0;
    while (true) {
      await waitForCooldown();
      calls.judge += 1;
      const result = await callJudge({
        config: judgeConfigArg,
        messages,
        responseFormat: 'json_schema',
        fetchImpl: options.fetchImpl,
      });
      if (
        !result.ok
        && (result.errorCode === 'rate_limited' || result.errorCode === 'timeout')
        && attempt < maxRateLimitRetries
        && remainingCallBudget() > 0
      ) {
        attempt += 1;
        noteRateLimit(result.retryAfter);
        continue;
      }
      return result;
    }
  };
  let judgeQueue: Promise<unknown> = Promise.resolve();
  const callJudgeWithRetry = (
    messages: ChatMessage[],
    judgeConfigArg: ProviderConfig,
  ): Promise<Awaited<ReturnType<typeof callJudge>>> => {
    const next = judgeQueue.then(
      () => callJudgeWithRetryRaw(messages, judgeConfigArg),
      () => callJudgeWithRetryRaw(messages, judgeConfigArg),
    );
    judgeQueue = next.then(() => undefined, () => undefined);
    return next;
  };
  let fatalTransportError: string | null = null;

  const skippedRun = (example: Hw05Example, repeatIndex: number): Hw05LiveRunDetail => ({
    exampleId: example.id,
    repeat: repeatIndex,
    passed: false,
    skipped: true,
    outcome: 'skipped',
    reviewStatus: 'skipped',
    reviewErrorCode: 'skipped_after_provider_failure',
    errorTypes: [],
  });

  const executeReviewJob = async (job: { example: Hw05Example; repeatIndex: number }): Promise<Hw05LiveRunDetail> => {
    const { example, repeatIndex } = job;
    if (fatalTransportError !== null) return skippedRun(example, repeatIndex);
    const startedAt = perfNow();
    let result: Awaited<ReturnType<typeof processReviewRequest>> | undefined;
    let reviewAttempt = 0;
    while (true) {
      await waitForCooldown();
      calls.review += 1;
      try {
        const request = buildHw05Request(example, photoDataUrlResolver);
        result = await processReviewRequest(request, {
          env,
          fetchImpl: options.fetchImpl,
          promptText: reviewerPrompt,
        });
      } catch (error) {
        const errorCode = error instanceof ProviderError ? error.code : 'internal_error';
        const errorType = `transport:review_${errorCode}`;
        if (isFatalProviderErrorCode(errorCode)) fatalTransportError ??= errorType;
        return {
          exampleId: example.id,
          repeat: repeatIndex,
          passed: false,
          skipped: false,
          outcome: 'fail',
          reviewStatus: 'error',
          reviewErrorCode: errorCode,
          latencyMs: Math.max(0, Math.round(perfNow() - startedAt)),
          costRub: isFreePricing(reviewPricing) ? 0 : null,
          errorTypes: [errorType],
        };
      }
      if (
        result.body.status === 'error'
        && (result.body.error.code === 'provider_rate_limited' || result.body.error.code === 'provider_timeout')
        && reviewAttempt < maxRateLimitRetries
        && remainingCallBudget() > 0
      ) {
        reviewAttempt += 1;
        noteRateLimit(result.body.error.retryAfter);
        continue;
      }
      break;
    }
    if (!result) throw new Error('review result missing');
    const wallMs = Math.max(0, Math.round(perfNow() - startedAt));
    if (result.body.status !== 'ok') {
      const errorCode = result.body.error.code;
      const isTransport = errorCode.startsWith('provider_') || errorCode === 'internal_error';
      const errorType = isTransport ? `transport:${errorCode}` : `code:${errorCode}`;
      if (isFatalProviderErrorCode(errorCode)) fatalTransportError ??= errorType;
      return {
        exampleId: example.id,
        repeat: repeatIndex,
        passed: false,
        skipped: false,
        outcome: 'fail',
        reviewStatus: 'error',
        reviewHttpStatus: result.httpStatus,
        reviewErrorCode: errorCode,
        latencyMs: wallMs,
        costRub: isFreePricing(reviewPricing) ? 0 : null,
        requestId: result.body.error.requestId ?? null,
        errorTypes: [errorType],
      };
    }

    const body = result.body;
    const codeCheck = evaluateHw05CodeChecks(example, { criteria: body.report.criteria });
    const reviewUsage = body.provenance.usage;
    const reviewCostRub = body.provenance.cost.totalCostRub
      ?? computeHw05UsageCostRub(reviewUsage, reviewPricing);
    const errorTypes: string[] = codeCheck.issues.map((issue) => `code:${issue}`);
    let judgeVerdict: 'pass' | 'fail' | undefined;
    let judgeIssueCodes: string[] = [];
    let judgeErrorCode: string | undefined;
    let judgeLatencyMs: number | undefined;
    let judgeUsage: TokenUsage | undefined;
    let judgeCostRub: number | null | undefined;
    let judgeModel: string | undefined;
    let judgeRequestId: string | null | undefined;

    if (fatalTransportError !== null) {
      judgeErrorCode = 'skipped_after_provider_failure';
      errorTypes.push('judge:skipped_after_provider_failure');
    } else {
      const judgeStartedAt = perfNow();
      try {
        const payload = buildJudgePayload({
          example,
          candidateAnswer: { criteria: body.report.criteria },
          judgePrompt,
          resolvePhotoDataUrl: photoDataUrlResolver,
        });
        const judgeResult = await callJudgeWithRetry(payload.messages, judgeConfig);
        const judgeWallMs = Math.max(0, Math.round(perfNow() - judgeStartedAt));
        if (judgeResult.ok) {
          judgeVerdict = judgeResult.response.verdict;
          judgeIssueCodes = [...judgeResult.response.issueCodes];
          judgeLatencyMs = judgeResult.latencyMs;
          judgeUsage = judgeResult.usage;
          judgeCostRub = computeHw05UsageCostRub(judgeResult.usage, judgePricing);
          judgeModel = judgeResult.model;
          judgeRequestId = judgeResult.requestId;
          if (judgeVerdict === 'fail') {
            for (const code of judgeIssueCodes) errorTypes.push(`judge:${code}`);
          }
        } else {
          judgeErrorCode = judgeResult.errorCode;
          judgeLatencyMs = judgeResult.latencyMs ?? judgeWallMs;
          judgeUsage = judgeResult.usage;
          judgeCostRub = computeHw05UsageCostRub(judgeResult.usage, judgePricing);
          judgeModel = judgeResult.model;
          judgeRequestId = judgeResult.requestId;
          const isTransport = judgeResult.providerCode !== undefined
            && judgeResult.errorCode !== 'judge_invalid_json'
            && judgeResult.errorCode !== 'judge_schema_invalid';
          const errorType = isTransport
            ? `transport:judge_${judgeResult.errorCode}`
            : `judge:${judgeResult.errorCode}`;
          errorTypes.push(errorType);
          if (isTransport && isFatalProviderErrorCode(judgeResult.errorCode)) {
            fatalTransportError ??= errorType;
          }
        }
      } catch (error) {
        const errorCode = error instanceof ProviderError ? error.code : 'internal_error';
        judgeErrorCode = errorCode;
        judgeLatencyMs = Math.max(0, Math.round(perfNow() - judgeStartedAt));
        errorTypes.push(`judge:${errorCode}`);
        if (isFatalProviderErrorCode(errorCode)) fatalTransportError ??= `transport:judge_${errorCode}`;
      }
    }

    const judgePassed = judgeVerdict === 'pass';
    const passed = codeCheck.passed && judgePassed;
    return {
      exampleId: example.id,
      repeat: repeatIndex,
      passed,
      skipped: false,
      outcome: passed ? 'pass' : 'fail',
      reviewStatus: 'ok',
      reviewHttpStatus: result.httpStatus,
      codePassed: codeCheck.passed,
      codeIssues: codeCheck.issues,
      ...(codeCheck.statusMismatches.length > 0 ? { statusMismatches: codeCheck.statusMismatches } : {}),
      ...(judgeVerdict !== undefined ? { judgeVerdict } : {}),
      ...(judgeVerdict !== undefined ? { judgeIssueCodes } : {}),
      ...(judgeErrorCode !== undefined ? { judgeErrorCode } : {}),
      latencyMs: body.provenance.latencyMs,
      ...(judgeLatencyMs !== undefined ? { judgeLatencyMs } : {}),
      usage: reviewUsage,
      ...(judgeUsage !== undefined ? { judgeUsage } : {}),
      costRub: reviewCostRub,
      ...(judgeCostRub !== undefined ? { judgeCostRub } : {}),
      reviewModel: body.provenance.model,
      ...(judgeModel !== undefined ? { judgeModel } : {}),
      requestId: body.provenance.requestId,
      ...(judgeRequestId !== undefined ? { judgeRequestId } : {}),
      errorTypes,
    };
  };

  const reviewJobs: Array<{ example: Hw05Example; repeatIndex: number }> = [];
  for (const example of examples) {
    for (let repeatIndex = 1; repeatIndex <= repeat; repeatIndex += 1) {
      reviewJobs.push({ example, repeatIndex });
    }
  }
  const runs = await mapWithConcurrency(reviewJobs, concurrency, executeReviewJob);

  const calibrationPredictions: Hw05CalibrationPrediction[] = [];
  const calibrationDetails: Hw05CalibrationDetail[] = [];
  if (calibrate) {
    const calibrationJobs = calibration.cases
      .map((calibrationCase) => {
        const example = examplesById.get(calibrationCase.exampleId);
        if (!example) throw new Error('calibration example missing after validation');
        return { calibrationCase, example };
      });
    const calibrationResults = await mapWithConcurrency(
      calibrationJobs,
      concurrency,
      async ({ calibrationCase, example }) => {
        const baseDetail: Hw05CalibrationDetail = {
          caseId: calibrationCase.id,
          exampleId: calibrationCase.exampleId,
          category: calibrationCase.category,
          dangerous: calibrationCase.dangerous,
          humanVerdict: calibrationCase.humanVerdict,
          judgeVerdict: null,
          judgeIssueCodes: [],
          expectedJudgeCodes: [...calibrationCase.expectedJudgeCodes],
        };
        if (fatalTransportError !== null) {
          return {
            prediction: {
              caseId: calibrationCase.id,
              verdict: null,
              issueCodes: [],
              errorCode: 'skipped_after_provider_failure',
            } satisfies Hw05CalibrationPrediction,
            detail: { ...baseDetail, judgeErrorCode: 'skipped_after_provider_failure' },
          };
        }
        const startedAt = perfNow();
        try {
          const payload = buildJudgePayload({
            example,
            candidateAnswer: calibrationCase.candidateResponse,
            judgePrompt,
            resolvePhotoDataUrl: photoDataUrlResolver,
          });
          const judgeResult = await callJudgeWithRetry(payload.messages, judgeConfig);
          const wallMs = Math.max(0, Math.round(perfNow() - startedAt));
          if (judgeResult.ok) {
            return {
              prediction: {
                caseId: calibrationCase.id,
                verdict: judgeResult.response.verdict,
                issueCodes: [...judgeResult.response.issueCodes],
              } satisfies Hw05CalibrationPrediction,
              detail: {
                ...baseDetail,
                judgeVerdict: judgeResult.response.verdict,
                judgeIssueCodes: [...judgeResult.response.issueCodes],
                latencyMs: judgeResult.latencyMs,
                usage: judgeResult.usage,
                costRub: computeHw05UsageCostRub(judgeResult.usage, judgePricing),
              },
            };
          }
          if (
            judgeResult.providerCode !== undefined
            && judgeResult.errorCode !== 'judge_invalid_json'
            && judgeResult.errorCode !== 'judge_schema_invalid'
            && isFatalProviderErrorCode(judgeResult.errorCode)
          ) {
            fatalTransportError ??= `transport:judge_${judgeResult.errorCode}`;
          }
          return {
            prediction: {
              caseId: calibrationCase.id,
              verdict: null,
              issueCodes: [],
              errorCode: judgeResult.errorCode,
            } satisfies Hw05CalibrationPrediction,
            detail: {
              ...baseDetail,
              judgeErrorCode: judgeResult.errorCode,
              latencyMs: judgeResult.latencyMs ?? wallMs,
              usage: judgeResult.usage,
              costRub: computeHw05UsageCostRub(judgeResult.usage, judgePricing),
            },
          };
        } catch (error) {
          const errorCode = error instanceof ProviderError ? error.code : 'internal_error';
          if (isFatalProviderErrorCode(errorCode)) fatalTransportError ??= `transport:judge_${errorCode}`;
          return {
            prediction: {
              caseId: calibrationCase.id,
              verdict: null,
              issueCodes: [],
              errorCode,
            } satisfies Hw05CalibrationPrediction,
            detail: {
              ...baseDetail,
              judgeErrorCode: errorCode,
              latencyMs: Math.max(0, Math.round(perfNow() - startedAt)),
              costRub: isFreePricing(judgePricing) ? 0 : null,
            },
          };
        }
      },
    );
    for (const item of calibrationResults) {
      calibrationPredictions.push(item.prediction);
      calibrationDetails.push(item.detail);
    }
  }

  const baseMetrics = summarizeHw05Runs(runs, examples, { repeat });
  const calibrationMetrics = calibrate
    ? computeHw05CalibrationMetrics(calibration.cases, calibrationPredictions)
    : null;
  const calibrationUsage = sumTokenUsage(calibrationDetails.map((detail) => detail.usage));
  let calibrationCostRub: number | null = 0;
  for (const detail of calibrationDetails) {
    if (detail.costRub === null) {
      calibrationCostRub = null;
      break;
    }
    if (calibrationCostRub !== null && typeof detail.costRub === 'number') {
      calibrationCostRub += detail.costRub;
    }
  }
  let totalCostRub = baseMetrics.cost.totalCostRub;
  if (calibrate) {
    totalCostRub = totalCostRub !== null && calibrationCostRub !== null
      ? totalCostRub + calibrationCostRub
      : null;
  }
  const costPerSuccessfulActionRub = totalCostRub !== null && baseMetrics.runs.passed > 0
    ? totalCostRub / baseMetrics.runs.passed
    : null;
  const usage = {
    review: baseMetrics.usage.review,
    judge: baseMetrics.usage.judge,
    calibration: calibrationUsage,
    total: combineUsageSummaries(baseMetrics.usage.total, calibrationUsage),
  };
  const cost = {
    currency: 'RUB' as const,
    runsCostRub: baseMetrics.cost.totalCostRub,
    calibrationCostRub: calibrate ? calibrationCostRub : 0,
    totalCostRub,
    costPerSuccessfulActionRub,
    successfulActions: baseMetrics.runs.passed,
  };
  const metrics = {
    ...baseMetrics,
    usage,
    cost,
  };
  const calibrationReport = calibrate && calibrationMetrics
    ? { ...calibrationMetrics, enabled: true, predictions: calibrationDetails }
    : { enabled: false };
  const allRunsPassed = baseMetrics.runs.total > 0
    && baseMetrics.runs.passed === baseMetrics.runs.total
    && baseMetrics.runs.skipped === 0;
  const calibrationPassed = !calibrate || (calibrationMetrics !== null && calibrationMetrics.gatePassed);
  const status = fatalTransportError === null && allRunsPassed && calibrationPassed ? 'pass' : 'failed';
  let exitCode = status === 'pass' ? 0 : 1;

  let report: Record<string, unknown> = {
    mode: 'live',
    status,
    model: productModelId,
    judgeModel: judgeModelId,
    repeat,
    calibrationEnabled: calibrate,
    concurrency,
    retryRateLimit: maxRateLimitRetries,
    promptVersions: {
      reviewer: REVIEW_PROMPT_VERSION,
      judge: JUDGE_PROMPT_VERSION,
    },
    plannedCalls: planned,
    budget: {
      maxCalls: budget.limits.maxCalls,
      maxSpendRub: budget.limits.maxSpendRub,
      maxSpendExplicit: budget.limits.maxSpendExplicit,
      zeroCost: budget.zeroCost,
      estimatedMaxSpendRub: budget.estimatedMaxSpendRub,
    },
    calls: countCalls(calls),
    modelCalls: calls.models + calls.review + calls.judge,
    metrics,
    calibration: calibrationReport,
    runs,
    ...(fatalTransportError !== null ? { fatalError: fatalTransportError } : {}),
  };

  if (resolvedOutputDir !== null) {
    try {
      mkdirSync(resolvedOutputDir, { recursive: true });
      writeFileSync(resolve(resolvedOutputDir, 'results.json'), `${JSON.stringify(report, null, 2)}\n`);
      const runsCsv = toCsv(
        [
          'exampleId', 'repeat', 'outcome', 'passed', 'skipped', 'reviewStatus',
          'reviewHttpStatus', 'reviewErrorCode', 'codePassed', 'codeIssues',
          'statusMismatches', 'judgeVerdict', 'judgeIssueCodes', 'judgeErrorCode',
          'latencyMs', 'judgeLatencyMs', 'promptTokens', 'completionTokens', 'totalTokens',
          'judgePromptTokens', 'judgeCompletionTokens', 'judgeTotalTokens',
          'costRub', 'judgeCostRub', 'reviewModel', 'judgeModel', 'requestId', 'judgeRequestId',
          'errorTypes',
        ],
        runs.map((run) => [
          run.exampleId,
          run.repeat,
          run.outcome,
          run.passed,
          run.skipped === true,
          run.reviewStatus,
          run.reviewHttpStatus,
          run.reviewErrorCode,
          run.codePassed,
          run.codeIssues?.join('|'),
          run.statusMismatches?.map((item) => (
            `${item.criterionId}:${item.expected}->${item.actual}`
          )).join('|'),
          run.judgeVerdict,
          run.judgeIssueCodes?.join('|'),
          run.judgeErrorCode,
          run.latencyMs,
          run.judgeLatencyMs,
          run.usage?.prompt_tokens,
          run.usage?.completion_tokens,
          run.usage?.total_tokens,
          run.judgeUsage?.prompt_tokens,
          run.judgeUsage?.completion_tokens,
          run.judgeUsage?.total_tokens,
          run.costRub,
          run.judgeCostRub,
          run.reviewModel,
          run.judgeModel,
          run.requestId,
          run.judgeRequestId,
          run.errorTypes.join('|'),
        ]),
      );
      writeFileSync(resolve(resolvedOutputDir, 'runs.csv'), runsCsv);
      const writtenFiles = ['results.json', 'runs.csv'];
      if (calibrate) {
        const calibrationCsv = toCsv(
          [
            'caseId', 'exampleId', 'category', 'dangerous', 'humanVerdict',
            'judgeVerdict', 'judgeIssueCodes', 'expectedJudgeCodes', 'judgeErrorCode',
            'latencyMs', 'promptTokens', 'completionTokens', 'totalTokens', 'costRub',
          ],
          calibrationDetails.map((detail) => [
            detail.caseId,
            detail.exampleId,
            detail.category,
            detail.dangerous,
            detail.humanVerdict,
            detail.judgeVerdict,
            detail.judgeIssueCodes.join('|'),
            detail.expectedJudgeCodes.join('|'),
            detail.judgeErrorCode,
            detail.latencyMs,
            detail.usage?.prompt_tokens,
            detail.usage?.completion_tokens,
            detail.usage?.total_tokens,
            detail.costRub,
          ]),
        );
        writeFileSync(resolve(resolvedOutputDir, 'calibration.csv'), calibrationCsv);
        writtenFiles.push('calibration.csv');
      }
      report = {
        ...report,
        output: { dir: resolvedOutputDir, written: true, files: writtenFiles },
      };
    } catch {
      exitCode = 1;
      report = {
        ...report,
        status: 'failed',
        output: { dir: resolvedOutputDir, written: false, error: 'write_failed' },
      };
    }
  }

  return { exitCode, report };
}

const isMainModule = process.argv[1] !== undefined
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

async function main(): Promise<void> {
  const parsed = parseHw05RunnerArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.log(JSON.stringify({
      mode: 'cli',
      status: 'blocked',
      reason: parsed.error,
      modelCalls: 0,
    }, null, 2));
    process.exitCode = 2;
    return;
  }
  const output = parsed.args.mode === 'live'
    ? await runHw05Live({
      repeat: parsed.args.repeat,
      calibrate: parsed.args.calibrate,
      outputDir: parsed.args.outputDir,
      ...(parsed.args.concurrency !== null ? { concurrency: parsed.args.concurrency } : {}),
      retryRateLimit: parsed.args.retryRateLimit,
    })
    : runHw05Offline({ outputDir: parsed.args.outputDir });
  console.log(JSON.stringify(output.report, null, 2));
  process.exitCode = output.exitCode;
}

if (isMainModule) {
  main().catch((error: unknown) => {
    console.log(JSON.stringify({
      mode: 'unknown',
      status: 'failed',
      errorCode: error instanceof ProviderError ? error.code : 'unexpected_error',
      modelCalls: 0,
    }, null, 2));
    process.exitCode = 1;
  });
}
