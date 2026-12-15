/// <reference types="node" />
import { readdir, readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFixtureContext,
  buildFixtureRequest,
  evalFixtureSchema,
  evaluateEvalFixtures,
  type EvalFixture,
} from './eval';
import { validateReviewContext } from './context';
import { loadReviewerPrompt, processReviewRequest } from '../../server/review-service';
import {
  listModels,
  loadProviderConfig,
  loadProviderEndpoint,
  ProviderError,
} from '../../server/providers/cloudru-gigachat';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const fixturesDirectory = resolve(repoRoot, 'fixtures/eval');

async function loadFixtures(): Promise<unknown[]> {
  const entries = (await readdir(fixturesDirectory))
    .filter((name) => name.endsWith('.json'))
    .sort();
  const rawFixtures: unknown[] = [];
  for (const entry of entries) {
    const text = await readFile(resolve(fixturesDirectory, entry), 'utf8');
    rawFixtures.push(JSON.parse(text));
  }
  return rawFixtures;
}

function parseArgs(argv: string[]): { live: boolean; ids: Set<string> | null } {
  let live = false;
  let ids: Set<string> | null = null;
  for (const arg of argv) {
    if (arg === '--live') live = true;
    else if (arg.startsWith('--ids=')) {
      const values = arg.slice('--ids='.length).split(',').map((value) => value.trim()).filter(Boolean);
      ids = new Set(values);
    }
  }
  return { live, ids };
}

function resolvePhotoDataUrl(relativePath: string): string {
  const resolved = resolve(repoRoot, relativePath);
  if (resolved !== repoRoot && !resolved.startsWith(`${repoRoot}${sep}`)) {
    throw new Error('Fixture photo path escapes repository root.');
  }
  const extension = extname(resolved).toLowerCase();
  const mimeType = extension === '.png'
    ? 'image/png'
    : extension === '.jpg' || extension === '.jpeg'
      ? 'image/jpeg'
      : extension === '.webp'
        ? 'image/webp'
        : null;
  if (!mimeType) throw new Error('Unsupported fixture photo extension.');
  return `data:${mimeType};base64,${readFileSync(resolved).toString('base64')}`;
}

async function runOffline(rawFixtures: unknown[]): Promise<number> {
  const parsedFixtures = rawFixtures.map((raw) => evalFixtureSchema.safeParse(raw));
  const schemaFailures = parsedFixtures
    .map((result, index) => ({ result, index }))
    .filter(({ result }) => !result.success)
    .map(({ result, index }) => ({
      index,
      issues: result.success ? [] : result.error.issues.map((issue) => issue.path.join('.') || 'root'),
    }));
  if (schemaFailures.length > 0) {
    console.log(JSON.stringify({
      mode: 'offline',
      status: 'failed',
      schemaFailures,
    }, null, 2));
    return 1;
  }

  const summary = await evaluateEvalFixtures(rawFixtures, {
    promptText: loadReviewerPrompt(),
  });
  const results = summary.results.map((result) => ({
    id: result.id,
    passed: result.passed,
    checkCount: result.checks.length,
    failedChecks: result.checks.filter((item) => !item.passed),
  }));

  console.log(JSON.stringify({
    mode: 'offline',
    status: summary.failed === 0 ? 'pass' : 'failed',
    modelCalls: 0,
    total: summary.total,
    passed: summary.passed,
    failed: summary.failed,
    results,
  }, null, 2));
  return summary.failed === 0 ? 0 : 1;
}

async function runLive(
  rawFixtures: unknown[],
  selectedIds: Set<string> | null,
): Promise<number> {
  const env = process.env;
  if (env.GIGACHAT_ALLOW_BILLABLE_REQUESTS !== 'true') {
    console.log(JSON.stringify({
      mode: 'live',
      status: 'blocked',
      reason: 'Set GIGACHAT_ALLOW_BILLABLE_REQUESTS=true and pass --live to authorize live model calls.',
      modelCalls: 0,
    }));
    return 2;
  }

  let fixtures: EvalFixture[];
  try {
    fixtures = rawFixtures.map((raw) => evalFixtureSchema.parse(raw));
  } catch {
    console.log(JSON.stringify({ mode: 'live', status: 'failed', reason: 'invalid_fixture_schema', modelCalls: 0 }));
    return 1;
  }

  const liveFixtures = fixtures.filter((fixture) => (
    fixture.expected.mode === 'contract'
    && fixture.expected.outcome === 'valid'
    && (selectedIds === null || selectedIds.has(fixture.id))
  ));
  if (liveFixtures.length === 0) {
    console.log(JSON.stringify({ mode: 'live', status: 'blocked', reason: 'no_matching_live_fixtures', modelCalls: 0 }));
    return 2;
  }

  let config;
  try {
    const endpoint = loadProviderEndpoint(env);
    const models = await listModels(endpoint);
    const modelId = (env.GIGACHAT_MODEL ?? '').trim();
    const modelInfo = models.find((model) => model.id === modelId);
    if (!modelInfo) {
      console.log(JSON.stringify({
        mode: 'live',
        status: 'blocked',
        reason: 'selected_model_unavailable',
        model: modelId,
        modelCalls: 1,
      }));
      return 2;
    }
    const zeroCost = modelInfo.promptTokensCost === 0 && modelInfo.generatedTokensCost === 0;
    if (!zeroCost && env.GIGACHAT_ALLOW_NONZERO_COST_MODEL !== 'true') {
      console.log(JSON.stringify({
        mode: 'live',
        status: 'blocked',
        reason: 'model_not_proven_zero_cost',
        model: modelId,
        modelCosts: {
          prompt_tokens_cost: modelInfo.promptTokensCost,
          generated_tokens_cost: modelInfo.generatedTokensCost,
        },
        modelCalls: 1,
      }));
      return 2;
    }
    config = loadProviderConfig(env);
  } catch (error) {
    const code = error instanceof ProviderError ? error.code : 'configuration_error';
    console.log(JSON.stringify({ mode: 'live', status: 'failed', errorCode: code, modelCalls: 0 }));
    return 1;
  }

  const promptText = loadReviewerPrompt();
  let calls = 1; // model list request
  const results: Array<Record<string, unknown>> = [];
  let failed = 0;

  for (const fixture of liveFixtures) {
    const context = buildFixtureContext(fixture);
    const contextValidation = validateReviewContext(context);
    if (!contextValidation.success) {
      failed += 1;
      results.push({ id: fixture.id, passed: false, stage: 'context', issues: contextValidation.issues });
      continue;
    }

    calls += 1;
    const result = await processReviewRequest(
      buildFixtureRequest(fixture, resolvePhotoDataUrl),
      { env, promptText },
    );
    if (result.body.status !== 'ok') {
      failed += 1;
      results.push({
        id: fixture.id,
        passed: false,
        httpStatus: result.httpStatus,
        errorCode: result.body.error.code,
        ...(result.body.error.requestId ? { requestId: result.body.error.requestId } : {}),
      });
      continue;
    }

    const actualStatuses = Object.fromEntries(
      result.body.report.criteria.map((criterion) => [criterion.criterion_id, criterion.status]),
    );
    const expectedStatuses = fixture.expected.statuses ?? {};
    const statusesMatch = fixture.criteria.every((criterion) => (
      actualStatuses[criterion.id] === expectedStatuses[criterion.id]
    ));
    if (!statusesMatch) failed += 1;
    results.push({
      id: fixture.id,
      passed: statusesMatch,
      statusesMatch,
      model: result.body.provenance.model,
      responseFormat: result.body.provenance.responseFormat,
      usage: result.body.provenance.usage,
      latencyMs: result.body.provenance.latencyMs,
      requestId: result.body.provenance.requestId,
    });
  }

  console.log(JSON.stringify({
    mode: 'live',
    status: failed === 0 ? 'pass' : 'failed',
    model: config.model,
    modelCalls: calls,
    total: liveFixtures.length,
    passed: liveFixtures.length - failed,
    failed,
    results,
  }, null, 2));
  return failed === 0 ? 0 : 1;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const rawFixtures = await loadFixtures();
  const exitCode = args.live
    ? await runLive(rawFixtures, args.ids)
    : await runOffline(rawFixtures);
  process.exitCode = exitCode;
}

main().catch((error: unknown) => {
  const code = error instanceof ProviderError ? error.code : 'unexpected_error';
  console.error(JSON.stringify({ status: 'failed', errorCode: code }));
  process.exitCode = 1;
});
