import { describe, expect, it } from 'vitest';
import {
  IMAGE_TOKEN_BUCKETS,
  PREPROCESSED_IMAGE_TOKENS_ESTIMATE,
  computeReviewCost,
  estimateImageTokens,
  estimateReviewCost,
  fitDimensionsWithinMaxSide,
  resolveModelPricing,
  tokensCostRub,
  type ModelPricing,
} from './image-cost';

const FREE_MODEL = 'GigaChat/GigaChat-4-708B-A41';

describe('image token estimator and preprocessing', () => {
  it('estimates conservative token buckets from measured dimensions', () => {
    expect(estimateImageTokens(384, 288)).toBe(IMAGE_TOKEN_BUCKETS.small);
    expect(estimateImageTokens(384, 288)).toBe(380);
    expect(estimateImageTokens(512, 384)).toBe(IMAGE_TOKEN_BUCKETS.mediumLow);
    expect(estimateImageTokens(512, 384)).toBe(890);
    expect(estimateImageTokens(480, 320)).toBe(890);
    expect(estimateImageTokens(512, 512)).toBe(IMAGE_TOKEN_BUCKETS.medium);
    expect(estimateImageTokens(512, 512)).toBe(1400);
    expect(estimateImageTokens(768, 576)).toBe(1400);
    expect(estimateImageTokens(1024, 768)).toBe(IMAGE_TOKEN_BUCKETS.large);
    expect(estimateImageTokens(1024, 768)).toBe(1920);
    expect(PREPROCESSED_IMAGE_TOKENS_ESTIMATE).toBe(1400);
  });

  it('falls back to the conservative large bucket for invalid dimensions', () => {
    for (const [width, height] of [
      [0, 0],
      [-1, 100],
      [100, -5],
      [Number.NaN, 100],
      [100, Number.POSITIVE_INFINITY],
    ] as const) {
      expect(estimateImageTokens(width, height)).toBe(1920);
    }
  });

  it('fits dimensions within max side while preserving aspect ratio', () => {
    expect(fitDimensionsWithinMaxSide(2048, 1536)).toEqual({ width: 768, height: 576 });
    expect(fitDimensionsWithinMaxSide(1536, 2048)).toEqual({ width: 576, height: 768 });
    expect(fitDimensionsWithinMaxSide(480, 320)).toEqual({ width: 480, height: 320 });
    expect(fitDimensionsWithinMaxSide(1000, 1000)).toEqual({ width: 768, height: 768 });
  });
});

describe('model pricing resolution', () => {
  it('uses the verified 0/0 catalog price for the free review model', () => {
    expect(resolveModelPricing({}, FREE_MODEL)).toEqual({
      currency: 'RUB',
      inputPerMillionRub: 0,
      outputPerMillionRub: 0,
      source: 'model_catalog',
    });
  });

  it('prefers valid env overrides over the model catalog', () => {
    expect(resolveModelPricing({
      GIGACHAT_INPUT_COST_RUB_PER_MILLION: '12.5',
      GIGACHAT_OUTPUT_COST_RUB_PER_MILLION: '40',
    }, FREE_MODEL)).toEqual({
      currency: 'RUB',
      inputPerMillionRub: 12.5,
      outputPerMillionRub: 40,
      source: 'env',
    });

    expect(resolveModelPricing({
      GIGACHAT_INPUT_COST_RUB_PER_MILLION: '12,5',
      GIGACHAT_OUTPUT_COST_RUB_PER_MILLION: '40',
    }, 'unknown/model')).toEqual({
      currency: 'RUB',
      inputPerMillionRub: 12.5,
      outputPerMillionRub: 40,
      source: 'env',
    });
  });

  it('returns null for partial/invalid env overrides and unknown models without env', () => {
    expect(resolveModelPricing({
      GIGACHAT_INPUT_COST_RUB_PER_MILLION: '10',
    }, FREE_MODEL)).toBeNull();
    expect(resolveModelPricing({
      GIGACHAT_OUTPUT_COST_RUB_PER_MILLION: '20',
    }, FREE_MODEL)).toBeNull();
    expect(resolveModelPricing({
      GIGACHAT_INPUT_COST_RUB_PER_MILLION: 'abc',
      GIGACHAT_OUTPUT_COST_RUB_PER_MILLION: '20',
    }, FREE_MODEL)).toBeNull();
    expect(resolveModelPricing({
      GIGACHAT_INPUT_COST_RUB_PER_MILLION: '-1',
      GIGACHAT_OUTPUT_COST_RUB_PER_MILLION: '20',
    }, FREE_MODEL)).toBeNull();
    expect(resolveModelPricing({}, 'unknown/paid-model')).toBeNull();
    expect(resolveModelPricing({}, null)).toBeNull();
  });
});

describe('review cost estimates and breakdown', () => {
  it('calculates zero rub costs for the free 0/0 model', () => {
    const pricing = resolveModelPricing({}, FREE_MODEL);
    expect(pricing).not.toBeNull();
    const estimate = estimateReviewCost({ photoCount: 2, pricing });
    expect(estimate).toEqual({
      photoCount: 2,
      imageTokensPerPhoto: 1400,
      imageTokens: 2800,
      textTokens: 2400,
      promptTokens: 5200,
      typicalCompletionTokens: 800,
      maxCompletionTokens: 1800,
      pricing,
      inputCostRub: 0,
      typicalOutputCostRub: 0,
      typicalTotalCostRub: 0,
      maxOutputCostRub: 0,
      maxTotalCostRub: 0,
    });
  });

  it('calculates ruble costs for non-zero rates and keeps tokens for null pricing', () => {
    const paidPricing: ModelPricing = {
      currency: 'RUB',
      inputPerMillionRub: 1000,
      outputPerMillionRub: 2000,
      source: 'env',
    };
    const paid = estimateReviewCost({ photoCount: 2, pricing: paidPricing });
    expect(paid.promptTokens).toBe(5200);
    expect(paid.inputCostRub).toBeCloseTo(5.2, 10);
    expect(paid.typicalOutputCostRub).toBeCloseTo(1.6, 10);
    expect(paid.typicalTotalCostRub).toBeCloseTo(6.8, 10);
    expect(paid.maxOutputCostRub).toBeCloseTo(3.6, 10);
    expect(paid.maxTotalCostRub).toBeCloseTo(8.8, 10);

    const unknown = estimateReviewCost({ photoCount: 2, pricing: null });
    expect(unknown.promptTokens).toBe(5200);
    expect(unknown.imageTokens).toBe(2800);
    expect(unknown.inputCostRub).toBeNull();
    expect(unknown.typicalOutputCostRub).toBeNull();
    expect(unknown.typicalTotalCostRub).toBeNull();
    expect(unknown.maxOutputCostRub).toBeNull();
    expect(unknown.maxTotalCostRub).toBeNull();
  });

  it('computes actual usage breakdown with image/text split and zero for free pricing', () => {
    const paidPricing: ModelPricing = {
      currency: 'RUB',
      inputPerMillionRub: 1000,
      outputPerMillionRub: 2000,
      source: 'env',
    };
    const paid = computeReviewCost({
      usage: { prompt_tokens: 2000, completion_tokens: 500, total_tokens: 2500 },
      estimatedImageTokens: 890,
      pricing: paidPricing,
    });
    expect(paid.currency).toBe('RUB');
    expect(paid.pricing).toEqual(paidPricing);
    expect(paid.estimatedImageTokens).toBe(890);
    expect(paid.promptTokens).toBe(2000);
    expect(paid.completionTokens).toBe(500);
    expect(paid.totalTokens).toBe(2500);
    expect(paid.inputCostRub).toBeCloseTo(2, 10);
    expect(paid.outputCostRub).toBeCloseTo(1, 10);
    expect(paid.estimatedImageInputCostRub).toBeCloseTo(0.89, 10);
    expect(paid.estimatedTextInputCostRub).toBeCloseTo(1.11, 10);
    expect(paid.totalCostRub).toBeCloseTo(3, 10);

    const free = computeReviewCost({
      usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
      estimatedImageTokens: 890,
      pricing: resolveModelPricing({}, FREE_MODEL),
    });
    expect(free.estimatedImageTokens).toBe(890);
    expect(free.promptTokens).toBe(100);
    expect(free.completionTokens).toBe(50);
    expect(free.totalTokens).toBe(150);
    expect(free.inputCostRub).toBe(0);
    expect(free.outputCostRub).toBe(0);
    expect(free.estimatedImageInputCostRub).toBe(0);
    expect(free.estimatedTextInputCostRub).toBe(0);
    expect(free.totalCostRub).toBe(0);
  });

  it('returns null cost fields when pricing is unknown and handles missing usage', () => {
    const unknownPricing = computeReviewCost({
      usage: { prompt_tokens: 2000, completion_tokens: 500, total_tokens: 2500 },
      estimatedImageTokens: 890,
      pricing: null,
    });
    expect(unknownPricing.pricing).toBeNull();
    expect(unknownPricing.estimatedImageTokens).toBe(890);
    expect(unknownPricing.promptTokens).toBe(2000);
    expect(unknownPricing.completionTokens).toBe(500);
    expect(unknownPricing.totalTokens).toBe(2500);
    expect(unknownPricing.inputCostRub).toBeNull();
    expect(unknownPricing.outputCostRub).toBeNull();
    expect(unknownPricing.estimatedImageInputCostRub).toBeNull();
    expect(unknownPricing.estimatedTextInputCostRub).toBeNull();
    expect(unknownPricing.totalCostRub).toBeNull();

    const missingUsage = computeReviewCost({
      usage: {},
      estimatedImageTokens: 890,
      pricing: {
        currency: 'RUB',
        inputPerMillionRub: 1000,
        outputPerMillionRub: 2000,
        source: 'env',
      },
    });
    expect(missingUsage.promptTokens).toBeNull();
    expect(missingUsage.completionTokens).toBeNull();
    expect(missingUsage.totalTokens).toBeNull();
    expect(missingUsage.inputCostRub).toBeNull();
    expect(missingUsage.outputCostRub).toBeNull();
    expect(missingUsage.estimatedTextInputCostRub).toBeNull();
    expect(missingUsage.totalCostRub).toBeNull();

    const fallbackTotal = computeReviewCost({
      usage: { prompt_tokens: 10, completion_tokens: 5 },
      estimatedImageTokens: 0,
      pricing: null,
    });
    expect(fallbackTotal.totalTokens).toBe(15);
    expect(tokensCostRub(1000, 0)).toBe(0);
  });
});
