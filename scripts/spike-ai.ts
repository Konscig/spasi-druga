import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import {
  buildReviewJsonSchema,
  validateReviewResponse,
} from '../src/review/contract';
import { validateReviewContext } from '../src/review/context';
import { syntheticReviewCriteria } from '../src/review/criteria';
import { buildReviewPayload } from '../src/review/build-payload';
import { reviewRequestSchema, toReviewContext, type ReviewRequest } from '../src/review/request';
import {
  chatCompletion,
  listModels,
  loadProviderConfig,
  loadProviderEndpoint,
  parseStrictJsonContent,
  ProviderError,
  resolveResponseFormat,
  type ProviderConfig,
  type ResponseFormatMode,
} from '../server/providers/cloudru-gigachat';
import { loadReviewerPrompt, REVIEW_PROMPT_VERSION } from '../server/review-service';

class SpikeFailure extends Error {
  constructor(
    readonly stage: string,
    readonly code: string,
    readonly meta: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = 'SpikeFailure';
  }
}

function jsonSafeMeta(error: ProviderError): Record<string, unknown> {
  return {
    errorCode: error.code,
    ...(error.meta.httpStatus !== undefined ? { httpStatus: error.meta.httpStatus } : {}),
    ...(error.meta.requestId !== undefined ? { requestId: error.meta.requestId } : {}),
    ...(error.meta.retryAfter !== undefined ? { retryAfter: error.meta.retryAfter } : {}),
    ...(error.meta.model !== undefined ? { model: error.meta.model } : {}),
    ...(error.meta.latencyMs !== undefined ? { latencyMs: error.meta.latencyMs } : {}),
    ...(error.meta.reason !== undefined ? { reason: error.meta.reason } : {}),
  };
}

async function loadPngDataUrl(relativePath: string): Promise<string> {
  const bytes = await readFile(new URL(relativePath, import.meta.url));
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

async function buildSyntheticRequest(): Promise<ReviewRequest> {
  const [clearPhoto, bowlPhoto] = await Promise.all([
    loadPngDataUrl('../fixtures/litter-corner-clear.png'),
    loadPngDataUrl('../fixtures/litter-corner-bowl.png'),
  ]);

  return reviewRequestSchema.parse({
    consent: true,
    questVersion: '0.4.0-educational',
    snapshotId: 'synthetic-spike',
    routeStatus: 'completed',
    criteria: syntheticReviewCriteria,
    evidence: [
      { id: 'E01', kind: 'location_photo', stageId: 'L1', photoDataUrl: clearPhoto },
      { id: 'E04', kind: 'location_photo', stageId: 'L1', photoDataUrl: bowlPhoto },
      {
        id: 'E02',
        kind: 'observations',
        stageId: 'L4',
        text: 'Синтетический самоотчёт: твёрдые отходы убираются после эпизода, полная замена указана еженедельно. Данных об уровне шума и удалении загрязнённого наполнителя нет.',
      },
    ],
  });
}

async function main() {
  const startedAt = performance.now();
  const env = process.env;

  let endpoint;
  try {
    endpoint = loadProviderEndpoint(env);
  } catch (error) {
    if (error instanceof ProviderError) {
      console.log(JSON.stringify({
        status: 'blocked',
        stage: 'configuration',
        ...jsonSafeMeta(error),
        apiCalls: 0,
      }));
      process.exitCode = 2;
      return;
    }
    throw error;
  }

  let models;
  try {
    models = await listModels(endpoint);
  } catch (error) {
    if (error instanceof ProviderError) {
      console.error(JSON.stringify({
        status: 'failed',
        stage: 'model_list',
        ...jsonSafeMeta(error),
        durationMs: Math.round(performance.now() - startedAt),
      }));
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  const modelSummary = models.map((model) => ({
    id: model.id,
    ...(model.promptTokensCost !== null ? { prompt_tokens_cost: model.promptTokensCost } : {}),
    ...(model.generatedTokensCost !== null ? { generated_tokens_cost: model.generatedTokensCost } : {}),
  }));

  const modelId = (env.GIGACHAT_MODEL ?? '').trim();
  if (!modelId) {
    console.log(JSON.stringify({
      status: 'blocked',
      stage: 'model_selection',
      availableModels: modelSummary,
      reason: 'Set GIGACHAT_MODEL after reviewing the accessible models; no generation was sent.',
      durationMs: Math.round(performance.now() - startedAt),
    }));
    process.exitCode = 2;
    return;
  }

  const modelInfo = models.find((model) => model.id === modelId);
  if (!modelInfo) {
    console.error(JSON.stringify({
      status: 'failed',
      stage: 'model_selection',
      errorCode: 'selected_model_unavailable',
      model: modelId,
      availableModels: modelSummary,
      durationMs: Math.round(performance.now() - startedAt),
    }));
    process.exitCode = 1;
    return;
  }

  const modelCosts = {
    prompt_tokens_cost: modelInfo.promptTokensCost,
    generated_tokens_cost: modelInfo.generatedTokensCost,
  };
  const zeroCost = modelInfo.promptTokensCost === 0 && modelInfo.generatedTokensCost === 0;

  if (env.GIGACHAT_ALLOW_BILLABLE_REQUESTS !== 'true') {
    console.log(JSON.stringify({
      status: 'blocked',
      stage: 'generation',
      model: modelId,
      modelCosts,
      reason: 'Set GIGACHAT_ALLOW_BILLABLE_REQUESTS=true only after an API budget is authorized.',
      durationMs: Math.round(performance.now() - startedAt),
    }));
    process.exitCode = 2;
    return;
  }

  if (!zeroCost && env.GIGACHAT_ALLOW_NONZERO_COST_MODEL !== 'true') {
    console.log(JSON.stringify({
      status: 'blocked',
      stage: 'generation',
      model: modelId,
      modelCosts,
      reason: 'Model metadata does not prove zero cost; set GIGACHAT_ALLOW_NONZERO_COST_MODEL=true only for an authorized paid check.',
      durationMs: Math.round(performance.now() - startedAt),
    }));
    process.exitCode = 2;
    return;
  }

  let config: ProviderConfig;
  let responseFormat: ResponseFormatMode;
  let rawRequest: ReviewRequest;
  try {
    config = loadProviderConfig(env);
    responseFormat = resolveResponseFormat(env);
    rawRequest = await buildSyntheticRequest();
  } catch (error) {
    if (error instanceof ProviderError) {
      console.log(JSON.stringify({
        status: 'blocked',
        stage: 'configuration',
        ...jsonSafeMeta(error),
        apiCalls: 1,
        durationMs: Math.round(performance.now() - startedAt),
      }));
      process.exitCode = 2;
      return;
    }
    throw error;
  }

  const context = toReviewContext(rawRequest);
  const contextValidation = validateReviewContext(context);
  if (!contextValidation.success) {
    throw new SpikeFailure('context_validation', 'synthetic_request_invalid', { issues: contextValidation.issues });
  }

  const payload = buildReviewPayload(rawRequest, loadReviewerPrompt());
  const jsonSchema = buildReviewJsonSchema(context);

  let completion;
  try {
    completion = await chatCompletion({
      config,
      messages: payload.messages,
      responseFormat,
      jsonSchema,
      maxTokens: 1800,
    });
  } catch (error) {
    if (error instanceof ProviderError) {
      console.error(JSON.stringify({
        status: 'failed',
        stage: 'generation',
        model: modelId,
        responseFormat,
        modelCosts,
        ...jsonSafeMeta(error),
        durationMs: Math.round(performance.now() - startedAt),
      }));
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  let parsedContent: unknown;
  try {
    parsedContent = parseStrictJsonContent(completion.content);
  } catch (error) {
    if (error instanceof ProviderError) {
      console.error(JSON.stringify({
        status: 'failed',
        stage: 'response_parse',
        errorCode: error.code,
        model: completion.model,
        requestId: completion.requestId,
        usage: completion.usage,
        latencyMs: completion.latencyMs,
        responseFormat,
        modelCosts,
        durationMs: Math.round(performance.now() - startedAt),
      }));
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  const validation = validateReviewResponse(parsedContent, context);
  if (!validation.success) {
    console.error(JSON.stringify({
      status: 'failed',
      stage: 'response_validation',
      errorCode: 'review_schema_rejected',
      model: completion.model,
      requestId: completion.requestId,
      finishReason: completion.finishReason,
      usage: completion.usage,
      latencyMs: completion.latencyMs,
      responseFormat,
      modelCosts,
      issues: validation.issues,
      durationMs: Math.round(performance.now() - startedAt),
    }));
    process.exitCode = 1;
    return;
  }

  console.log(JSON.stringify({
    status: 'pass',
    stage: 'multimodal_contract_validation',
    provider: 'cloudru_gigachat',
    model: completion.model,
    requestedModel: config.model,
    promptVersion: REVIEW_PROMPT_VERSION,
    responseFormat,
    finishReason: completion.finishReason,
    usage: completion.usage,
    latencyMs: completion.latencyMs,
    requestId: completion.requestId,
    modelCosts,
    images: payload.stats.photoCount,
    evidenceCount: payload.stats.evidenceCount,
    criteriaCount: payload.stats.criteriaCount,
    criterionStatuses: validation.data.criteria.map(({ criterion_id, status, evidence_ids }) => ({
      criterionId: criterion_id,
      status,
      evidenceIds: evidence_ids,
    })),
    durationMs: Math.round(performance.now() - startedAt),
  }));
}

main().catch((error: unknown) => {
  const failure = error instanceof SpikeFailure
    ? { stage: error.stage, errorCode: error.code, ...error.meta }
    : error instanceof ProviderError
      ? { stage: 'unknown', ...jsonSafeMeta(error) }
      : { stage: 'unknown', errorCode: 'unexpected_error' };
  console.error(JSON.stringify({ status: 'failed', ...failure }));
  process.exitCode = 1;
});
