/**
 * Photo preprocessing policy, calibrated image-token estimator and cost model
 * inspected by the cost-analyst agent and shared by UI/server.
 *
 * Live measurements on 2026-12-15 against Cloud.ru GigaChat-4-708B-A41
 * (text-only baseline 14–16 prompt tokens; one image delta):
 *   256x192..384x288 -> ~370 tokens
 *   480x320..512x384 -> ~880 tokens
 *   512x512 / 512x640 / 512x768 / 640x480 / 640x768 / 768x576 /
 *     768x768 / 1024x1024 -> ~1 380–1 390 tokens
 *   768x1024 / 1024x768 / 1024x1280 / 1280x960 / 1280x1024 /
 *     1600x1200 / 2048x1536 -> ~1 890–1 910 tokens (plateau)
 * JPEG quality/byte size did not change token usage at equal dimensions.
 * Values below are conservative ceilings (upper bound of each observed bucket).
 * Calibration and methodology are documented in docs/cost-analysis.md.
 */

export const PHOTO_PREPROCESSING = {
  maxSide: 768,
  targetBytes: 200 * 1024,
  qualityStart: 0.82,
  qualityMin: 0.5,
  /** Ordered qualities tried by the canvas JPEG encoder before accepting the minimum. */
  qualities: [0.82, 0.76, 0.7, 0.64, 0.58, 0.52, 0.5] as const,
} as const;

/** Conservative measured token ceilings by buckets (see module comment). */
export const IMAGE_TOKEN_BUCKETS = {
  small: 380,
  mediumLow: 890,
  medium: 1400,
  large: 1920,
} as const;

export function fitDimensionsWithinMaxSide(
  width: number,
  height: number,
  maxSide: number = PHOTO_PREPROCESSING.maxSide,
): { width: number; height: number } {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const longest = Math.max(safeWidth, safeHeight);
  if (longest <= maxSide) return { width: safeWidth, height: safeHeight };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale)),
  };
}

/**
 * Estimates image prompt tokens for GigaChat-4-708B-A41 from pixel dimensions.
 * Conservative for arbitrary source images; for the preprocessing preset
 * (max side 768) it returns the medium bucket (~1 400 tokens).
 */
export function estimateImageTokens(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return IMAGE_TOKEN_BUCKETS.large;
  }
  const long = Math.max(Math.round(width), Math.round(height));
  const short = Math.min(Math.round(width), Math.round(height));
  const area = long * short;
  if (long <= 384) return IMAGE_TOKEN_BUCKETS.small;
  if (long <= 512) {
    return short <= 384 || area <= 200_000
      ? IMAGE_TOKEN_BUCKETS.mediumLow
      : IMAGE_TOKEN_BUCKETS.medium;
  }
  if (long <= 768) return IMAGE_TOKEN_BUCKETS.medium;
  return IMAGE_TOKEN_BUCKETS.large;
}

export const PREPROCESSED_IMAGE_TOKENS_ESTIMATE = IMAGE_TOKEN_BUCKETS.medium;

/**
 * Calibrated text-only prompt baseline for the fixed reviewer prompt, 8 review
 * criteria and a typical 2-photo review context: measured 2 243 prompt tokens
 * for 8 670 text chars on 2026-12-15. Conservatively rounded up for estimates.
 */
export const REVIEW_TEXT_TOKENS_ESTIMATE = 2_400;
export const REVIEW_TYPICAL_COMPLETION_TOKENS = 800;
export const REVIEW_MAX_COMPLETION_TOKENS = 1_800;

export type ModelPricing = {
  currency: 'RUB';
  /** Cloud.ru tariff: RUB per 1 million input/prompt tokens. */
  inputPerMillionRub: number;
  /** Cloud.ru tariff: RUB per 1 million generated/output tokens. */
  outputPerMillionRub: number;
  source: 'env' | 'model_catalog';
};

/**
 * Known public Cloud.ru catalog price verified on 2026-12-15 via GET /v1/models
 * metadata (prompt_tokens_cost/generated_tokens_cost) and the Cloud.ru model
 * catalog page. Free models are 0/0; paid models without env override are
 * intentionally "pricing unknown" instead of silently treated as free.
 */
export const KNOWN_MODEL_PRICING: Readonly<Record<string, Omit<ModelPricing, 'source'>>> = {
  'GigaChat/GigaChat-4-708B-A41': {
    currency: 'RUB',
    inputPerMillionRub: 0,
    outputPerMillionRub: 0,
  },
};

function parseRate(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim().replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Resolves per-million-token RUB prices. Explicit env overrides
 * (GIGACHAT_INPUT_COST_RUB_PER_MILLION / GIGACHAT_OUTPUT_COST_RUB_PER_MILLION)
 * take precedence and must both be valid; otherwise the verified catalog entry
 * for the selected model is used. Unknown paid models return null.
 */
export function resolveModelPricing(
  env: Record<string, string | undefined>,
  model: string | null | undefined,
): ModelPricing | null {
  const inputRaw = env.GIGACHAT_INPUT_COST_RUB_PER_MILLION;
  const outputRaw = env.GIGACHAT_OUTPUT_COST_RUB_PER_MILLION;
  const hasInput = inputRaw !== undefined && inputRaw.trim() !== '';
  const hasOutput = outputRaw !== undefined && outputRaw.trim() !== '';
  if (hasInput || hasOutput) {
    if (!hasInput || !hasOutput) return null;
    const input = parseRate(inputRaw);
    const output = parseRate(outputRaw);
    if (input === null || output === null) return null;
    return {
      currency: 'RUB',
      inputPerMillionRub: input,
      outputPerMillionRub: output,
      source: 'env',
    };
  }
  const trimmedModel = (model ?? '').trim();
  const catalog = KNOWN_MODEL_PRICING[trimmedModel];
  if (!catalog) return null;
  return { ...catalog, source: 'model_catalog' };
}

export function tokensCostRub(tokens: number, ratePerMillionRub: number): number {
  if (!Number.isFinite(tokens) || tokens <= 0 || !Number.isFinite(ratePerMillionRub)) return 0;
  return (tokens * ratePerMillionRub) / 1_000_000;
}

export type ReviewCostEstimate = {
  photoCount: number;
  imageTokensPerPhoto: number;
  imageTokens: number;
  textTokens: number;
  promptTokens: number;
  typicalCompletionTokens: number;
  maxCompletionTokens: number;
  pricing: ModelPricing | null;
  inputCostRub: number | null;
  typicalOutputCostRub: number | null;
  typicalTotalCostRub: number | null;
  maxOutputCostRub: number | null;
  maxTotalCostRub: number | null;
};

export function estimateReviewCost(args: {
  photoCount: number;
  pricing: ModelPricing | null;
  imageTokensPerPhoto?: number;
  textTokens?: number;
  typicalCompletionTokens?: number;
  maxCompletionTokens?: number;
}): ReviewCostEstimate {
  const photoCount = Math.max(0, Math.trunc(args.photoCount));
  const imageTokensPerPhoto = args.imageTokensPerPhoto ?? PREPROCESSED_IMAGE_TOKENS_ESTIMATE;
  const imageTokens = photoCount * imageTokensPerPhoto;
  const textTokens = args.textTokens ?? REVIEW_TEXT_TOKENS_ESTIMATE;
  const promptTokens = imageTokens + textTokens;
  const typicalCompletionTokens = args.typicalCompletionTokens ?? REVIEW_TYPICAL_COMPLETION_TOKENS;
  const maxCompletionTokens = args.maxCompletionTokens ?? REVIEW_MAX_COMPLETION_TOKENS;
  const pricing = args.pricing;
  const inputCostRub = pricing ? tokensCostRub(promptTokens, pricing.inputPerMillionRub) : null;
  const typicalOutputCostRub = pricing ? tokensCostRub(typicalCompletionTokens, pricing.outputPerMillionRub) : null;
  const maxOutputCostRub = pricing ? tokensCostRub(maxCompletionTokens, pricing.outputPerMillionRub) : null;
  return {
    photoCount,
    imageTokensPerPhoto,
    imageTokens,
    textTokens,
    promptTokens,
    typicalCompletionTokens,
    maxCompletionTokens,
    pricing,
    inputCostRub,
    typicalOutputCostRub,
    typicalTotalCostRub: inputCostRub !== null && typicalOutputCostRub !== null ? inputCostRub + typicalOutputCostRub : null,
    maxOutputCostRub,
    maxTotalCostRub: inputCostRub !== null && maxOutputCostRub !== null ? inputCostRub + maxOutputCostRub : null,
  };
}

export type ReviewCostBreakdown = {
  currency: 'RUB';
  pricing: ModelPricing | null;
  /** Estimated image prompt tokens from actual photo dimensions (conservative). */
  estimatedImageTokens: number;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  inputCostRub: number | null;
  outputCostRub: number | null;
  estimatedImageInputCostRub: number | null;
  estimatedTextInputCostRub: number | null;
  totalCostRub: number | null;
};

export function computeReviewCost(args: {
  usage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  estimatedImageTokens: number;
  pricing: ModelPricing | null;
}): ReviewCostBreakdown {
  const promptTokens = typeof args.usage.prompt_tokens === 'number' && Number.isFinite(args.usage.prompt_tokens)
    ? Math.max(0, Math.trunc(args.usage.prompt_tokens))
    : null;
  const completionTokens = typeof args.usage.completion_tokens === 'number' && Number.isFinite(args.usage.completion_tokens)
    ? Math.max(0, Math.trunc(args.usage.completion_tokens))
    : null;
  const totalTokens = typeof args.usage.total_tokens === 'number' && Number.isFinite(args.usage.total_tokens)
    ? Math.max(0, Math.trunc(args.usage.total_tokens))
    : promptTokens !== null && completionTokens !== null
      ? promptTokens + completionTokens
      : null;
  const pricing = args.pricing;
  const estimatedImageTokens = Math.max(0, Math.trunc(args.estimatedImageTokens));
  const inputCostRub = pricing && promptTokens !== null
    ? tokensCostRub(promptTokens, pricing.inputPerMillionRub)
    : null;
  const outputCostRub = pricing && completionTokens !== null
    ? tokensCostRub(completionTokens, pricing.outputPerMillionRub)
    : null;
  const estimatedImageInputCostRub = pricing
    ? tokensCostRub(estimatedImageTokens, pricing.inputPerMillionRub)
    : null;
  const estimatedTextInputCostRub = pricing && promptTokens !== null
    ? tokensCostRub(Math.max(0, promptTokens - estimatedImageTokens), pricing.inputPerMillionRub)
    : null;
  return {
    currency: 'RUB',
    pricing,
    estimatedImageTokens,
    promptTokens,
    completionTokens,
    totalTokens,
    inputCostRub,
    outputCostRub,
    estimatedImageInputCostRub,
    estimatedTextInputCostRub,
    totalCostRub: inputCostRub !== null && outputCostRub !== null ? inputCostRub + outputCostRub : null,
  };
}
