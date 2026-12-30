import type { ModelPricing } from '../review/image-cost';
import {
  PREPROCESSED_IMAGE_TOKENS_ESTIMATE,
  REVIEW_MAX_COMPLETION_TOKENS,
  REVIEW_TYPICAL_COMPLETION_TOKENS,
  computeReviewCost,
  estimateReviewCost,
  resolveModelPricing,
} from '../review/image-cost';
import type { RealReviewProvenance } from './review-client';

function formatTokens(value: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.max(0, Math.round(value)));
}

function formatRub(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0 ₽';
  const abs = Math.abs(value);
  const options = abs >= 0.01
    ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
    : abs >= 0.0001
      ? { minimumFractionDigits: 0, maximumFractionDigits: 4 }
      : { minimumFractionDigits: 0, maximumFractionDigits: 6 };
  return `${new Intl.NumberFormat('ru-RU', options).format(value)} ₽`;
}

function formatNullableTokens(value: number | null): string {
  return value === null ? '—' : formatTokens(value);
}

function isFreePricing(pricing: ModelPricing | null | undefined): boolean {
  return Boolean(
    pricing
    && pricing.inputPerMillionRub === 0
    && pricing.outputPerMillionRub === 0,
  );
}

export function ReviewCostNotice({
  photoCount,
  pricing,
  model,
}: {
  photoCount: number;
  pricing: ModelPricing | null;
  model: string | null;
}) {
  const estimate = estimateReviewCost({ photoCount, pricing });
  const photoLine = estimate.photoCount === 0
    ? 'Фото не отправляются'
    : `Фото: ${estimate.photoCount} × ≈${formatTokens(estimate.imageTokensPerPhoto)} = ≈${formatTokens(estimate.imageTokens)} токенов`;
  const requestLine = `Весь запрос: ≈${formatTokens(estimate.promptTokens)} токенов + ответ до ${formatTokens(REVIEW_MAX_COMPLETION_TOKENS)} токенов`;

  let costLine: string;
  if (!estimate.pricing) {
    costLine = 'Тариф модели не задан: токены учтены, стоимость уточнит сервер после ответа.';
  } else if (isFreePricing(estimate.pricing)) {
    costLine = `По тарифу Cloud.ru: 0 ₽ — ${model ? `модель ${model}` : 'модель'} сейчас бесплатна (вход и выход 0 ₽/1 млн токенов).`;
  } else {
    const inputCost = estimate.inputCostRub ?? 0;
    const typicalOutputCost = estimate.typicalOutputCostRub ?? 0;
    const maxOutputCost = estimate.maxOutputCostRub ?? 0;
    const typicalTotalCost = estimate.typicalTotalCostRub ?? 0;
    const maxTotalCost = estimate.maxTotalCostRub ?? 0;
    costLine = `По тарифу Cloud.ru: вход ≈${formatRub(inputCost)} · ответ ≈${formatRub(typicalOutputCost)} (≈${formatTokens(REVIEW_TYPICAL_COMPLETION_TOKENS)} токенов), максимум ≈${formatRub(maxOutputCost)} (${formatTokens(REVIEW_MAX_COMPLETION_TOKENS)} токенов) · итог ≈${formatRub(typicalTotalCost)}, максимум ≈${formatRub(maxTotalCost)}.`;
  }

  return (
    <section
      className="panel stack review-cost-notice"
      data-testid="review-cost-estimate"
      aria-labelledby="review-cost-estimate-title"
    >
      <p className="section-label" id="review-cost-estimate-title">Оценка стоимости</p>
      <ul className="review-cost-lines">
        <li>{photoLine}</li>
        <li>{requestLine}</li>
      </ul>
      <p className="review-cost-total">{costLine}</p>
      <p className="review-cost-note">Оценка до отправки; точные токены и стоимость появятся в отчёте после ответа сервиса.</p>
    </section>
  );
}

export function ReviewActualCost({
  provenance,
  healthPricing,
}: {
  provenance: RealReviewProvenance;
  healthPricing: ModelPricing | null;
}) {
  const storedCost = provenance.cost;
  const hasUsage = Boolean(provenance.usage && Object.keys(provenance.usage).length > 0);
  const fallbackPricing = healthPricing ?? resolveModelPricing({}, provenance.requestedModel ?? null);
  const estimatedImageTokens = PREPROCESSED_IMAGE_TOKENS_ESTIMATE * (provenance.photosSent ?? 0);
  const computed = storedCost ?? computeReviewCost({
    usage: provenance.usage ?? {},
    estimatedImageTokens,
    pricing: fallbackPricing,
  });
  const hasAnyTokenData = computed.promptTokens !== null
    || computed.completionTokens !== null
    || computed.totalTokens !== null;

  if (!storedCost && !hasUsage && !hasAnyTokenData) {
    return (
      <p className="review-actual-cost" data-testid="review-actual-cost">Токены: нет данных</p>
    );
  }

  const tokensText = hasAnyTokenData
    ? `Токены: ${formatNullableTokens(computed.promptTokens)} вход / ${formatNullableTokens(computed.completionTokens)} выход / ${formatNullableTokens(computed.totalTokens)} всего · фото ≈${formatTokens(computed.estimatedImageTokens)} токенов входа`
    : storedCost
      ? `Токены: нет данных · фото ≈${formatTokens(computed.estimatedImageTokens)} токенов входа`
      : 'Токены: нет данных';

  let costText: string;
  if (computed.totalCostRub === null || computed.pricing === null) {
    costText = 'стоимость: тариф не задан';
  } else if (isFreePricing(computed.pricing)) {
    costText = `стоимость: ${formatRub(computed.totalCostRub)} (тариф модели 0 ₽/1 млн)`;
  } else {
    costText = `стоимость: ${formatRub(computed.totalCostRub)}`;
  }

  return (
    <p className="review-actual-cost" data-testid="review-actual-cost">
      {tokensText} · {costText}
    </p>
  );
}
