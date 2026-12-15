/// <reference types="node" />
import { readdir, readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProviderConfig } from '../server/providers/cloudru-gigachat';
import { readPhotoDimensions, type PhotoMimeType } from '../server/photo';
import {
  PHOTO_PREPROCESSING,
  PREPROCESSED_IMAGE_TOKENS_ESTIMATE,
  REVIEW_MAX_COMPLETION_TOKENS,
  REVIEW_TEXT_TOKENS_ESTIMATE,
  REVIEW_TYPICAL_COMPLETION_TOKENS,
  estimateImageTokens,
  estimateReviewCost,
  fitDimensionsWithinMaxSide,
  resolveModelPricing,
  type ModelPricing,
} from '../src/review/image-cost';

type PhotoRow = {
  file: string;
  originalBytes: number;
  originalWidth: number;
  originalHeight: number;
  processedWidth: number;
  processedHeight: number;
  originalImageTokens: number;
  processedImageTokens: number;
  savedImageTokens: number;
  savedImageTokensPercent: number;
};

const defaultPhotoDirectory = fileURLToPath(new URL('../fixtures/test-photos', import.meta.url));

function extensionMime(file: string): PhotoMimeType | null {
  const extension = extname(file).toLowerCase();
  if (extension === '.jpg' || extension === '.jpeg') return 'image/jpeg';
  if (extension === '.png') return 'image/png';
  if (extension === '.webp') return 'image/webp';
  return null;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('ru-RU').format(value);
}

function formatRub(value: number | null): string {
  if (value === null) return 'тариф не задан';
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(value);
}

function printPricing(pricing: ModelPricing | null): void {
  if (!pricing) {
    console.log('Тариф модели не задан (GIGACHAT_INPUT_COST_RUB_PER_MILLION / GIGACHAT_OUTPUT_COST_RUB_PER_MILLION не установлены, модели нет в проверенном каталоге) — токены считаются, рубли: null.');
    return;
  }
  console.log(`Тариф (${pricing.source}): вход ${formatRub(pricing.inputPerMillionRub)} / 1 млн токенов, выход ${formatRub(pricing.outputPerMillionRub)} / 1 млн токенов.`);
}

async function main() {
  const args = process.argv.slice(2);
  const jsonMode = args.includes('--json');
  const directoryArgIndex = args.findIndex((arg) => !arg.startsWith('--'));
  const photoDirectory = directoryArgIndex >= 0 ? resolve(args[directoryArgIndex] as string) : defaultPhotoDirectory;
  const env = process.env;
  let model = (env.GIGACHAT_MODEL ?? '').trim();
  if (!model) {
    try {
      model = loadProviderConfig({ ...env, GIGACHAT_MODEL: 'GigaChat/GigaChat-4-708B-A41' }).model;
    } catch {
      model = 'GigaChat/GigaChat-4-708B-A41';
    }
  }
  const pricing = resolveModelPricing(env, model);

  const entries = (await readdir(photoDirectory)).sort();
  const rows: PhotoRow[] = [];
  for (const entry of entries) {
    const mime = extensionMime(entry);
    if (!mime) continue;
    const bytes = await readFile(resolve(photoDirectory, entry));
    const dimensions = readPhotoDimensions(bytes, mime);
    if (!dimensions) continue;
    const processed = fitDimensionsWithinMaxSide(dimensions.width, dimensions.height, PHOTO_PREPROCESSING.maxSide);
    const originalImageTokens = estimateImageTokens(dimensions.width, dimensions.height);
    const processedImageTokens = estimateImageTokens(processed.width, processed.height);
    const savedImageTokens = Math.max(0, originalImageTokens - processedImageTokens);
    rows.push({
      file: entry,
      originalBytes: bytes.length,
      originalWidth: dimensions.width,
      originalHeight: dimensions.height,
      processedWidth: processed.width,
      processedHeight: processed.height,
      originalImageTokens,
      processedImageTokens,
      savedImageTokens,
      savedImageTokensPercent: originalImageTokens > 0 ? Math.round((savedImageTokens / originalImageTokens) * 100) : 0,
    });
  }

  const scenarios = [1, 2, 3, 4].map((photoCount) => {
    const estimate = estimateReviewCost({ photoCount, pricing });
    const originalImageTokens = photoCount * estimateImageTokens(2048, 1536);
    const originalPromptTokens = originalImageTokens + REVIEW_TEXT_TOKENS_ESTIMATE;
    const originalInputCost = pricing ? (originalPromptTokens * pricing.inputPerMillionRub) / 1_000_000 : null;
    const originalTypicalTotalCost = pricing
      ? originalInputCost! + (REVIEW_TYPICAL_COMPLETION_TOKENS * pricing.outputPerMillionRub) / 1_000_000
      : null;
    return {
      photoCount,
      imageTokens: estimate.imageTokens,
      promptTokens: estimate.promptTokens,
      typicalCompletionTokens: estimate.typicalCompletionTokens,
      maxCompletionTokens: estimate.maxCompletionTokens,
      inputCostRub: estimate.inputCostRub,
      typicalTotalCostRub: estimate.typicalTotalCostRub,
      maxTotalCostRub: estimate.maxTotalCostRub,
      original2048PromptTokens: originalPromptTokens,
      original2048TypicalTotalCostRub: originalTypicalTotalCost,
      promptTokensSaved: originalPromptTokens - estimate.promptTokens,
    };
  });

  const output = {
    date: new Date().toISOString().slice(0, 10),
    model,
    pricing,
    preprocessing: PHOTO_PREPROCESSING,
    calibration: {
      textTokensEstimate: REVIEW_TEXT_TOKENS_ESTIMATE,
      imageTokensPerPreprocessedPhoto: PREPROCESSED_IMAGE_TOKENS_ESTIMATE,
      typicalCompletionTokens: REVIEW_TYPICAL_COMPLETION_TOKENS,
      maxCompletionTokens: REVIEW_MAX_COMPLETION_TOKENS,
    },
    photoDirectory,
    photos: rows,
    reviewScenarios: scenarios,
    notes: [
      'Image token values are conservative ceilings calibrated on 2026-12-15 against Cloud.ru GigaChat-4-708B-A41; actual provider usage is authoritative.',
      'JPEG quality and byte size did not change image token usage in calibration; bytes are reduced for upload/storage/latency and the ≤200 KiB client target is verified in browser tests.',
      'Preprocessed dimensions are projected by fitDimensionsWithinMaxSide; actual client re-encoding uses canvas JPEG qualities 0.82→0.5 until ≤200 KiB.',
    ],
  };

  if (jsonMode) {
    console.log(JSON.stringify(output, null, 2));
    return;
  }

  console.log(`Оценка стоимости обработки фото — ${output.date}`);
  console.log(`Модель: ${model}`);
  printPricing(pricing);
  console.log(`Пресет: maxSide ${PHOTO_PREPROCESSING.maxSide}px, targetBytes ${PHOTO_PREPROCESSING.targetBytes} (${Math.round(PHOTO_PREPROCESSING.targetBytes / 1024)} КиБ), JPEG качества ${PHOTO_PREPROCESSING.qualityStart}→${PHOTO_PREPROCESSING.qualityMin}.`);
  console.log('');
  console.log('Фото: исходник → пресет (оценка токенов по разрешению)');
  for (const row of rows) {
    console.log(`- ${row.file}: ${row.originalWidth}x${row.originalHeight} (${formatNumber(row.originalBytes)} Б, ~${formatNumber(row.originalImageTokens)} ток.) → ${row.processedWidth}x${row.processedHeight} (~${formatNumber(row.processedImageTokens)} ток., экономия ~${formatNumber(row.savedImageTokens)} / ${row.savedImageTokensPercent}%)`);
  }
  console.log('');
  console.log('Сценарий ревью (8 критериев; текстовая часть ~' + formatNumber(REVIEW_TEXT_TOKENS_ESTIMATE) + ' токенов):');
  for (const scenario of scenarios) {
    console.log(`- ${scenario.photoCount} фото: ~${formatNumber(scenario.imageTokens)} токенов фото + ~${formatNumber(REVIEW_TEXT_TOKENS_ESTIMATE)} текста = ~${formatNumber(scenario.promptTokens)} prompt-токенов; ответ ~${formatNumber(scenario.typicalCompletionTokens)} (до ${formatNumber(scenario.maxCompletionTokens)}). Стоимость: вход ${formatRub(scenario.inputCostRub)}, итого ~${formatRub(scenario.typicalTotalCostRub)} (максимум ${formatRub(scenario.maxTotalCostRub)}). Для исходных 2048px было бы ~${formatNumber(scenario.original2048PromptTokens)} prompt-токенов.`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'cost_estimate_failed');
  process.exitCode = 1;
});
