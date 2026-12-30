import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Locator, type Page, type Request, type Route } from '@playwright/test';

export const syntheticPhoto = resolve(process.cwd(), 'fixtures/litter-corner-clear.png');
export const testPhotoNextToFood = resolve(process.cwd(), 'fixtures/test-photos/litter-next-to-food.jpg');

export type ReviewMockHandler = (route: Route, request: Request) => Promise<void> | void;

export type MockModelPricing = {
  currency: 'RUB';
  inputPerMillionRub: number;
  outputPerMillionRub: number;
  source: 'env' | 'model_catalog';
};

export type CommerceMode = 'ok' | 'server_error' | 'invalid';

export type AiMockState = {
  health: 'available' | 'unconfigured' | 'unreachable';
  model: string | null;
  pricing: MockModelPricing | null;
  reviewHandler: ReviewMockHandler | null;
  healthRequests: string[];
  reviewRequests: Array<{ url: string; body: unknown }>;
  checkoutMode: CommerceMode;
  verifyMode: CommerceMode;
  checkoutRequests: Array<{ url: string; body: unknown }>;
  verifyRequests: Array<{ url: string; body: unknown }>;
};

export const QUEST_PRICES: Record<string, number> = {
  'litter-friendship': 199,
  'coat-care': 199,
  'outdoor-safety': 199,
};

export const questIds = {
  litter: 'litter-friendship',
  fur: 'coat-care',
  outside: 'outdoor-safety',
} as const;

export async function openCostDetails(scope: Locator) {
  const summary = scope.locator('summary', { hasText: 'Оценка стоимости и токены' }).first();
  if (await summary.count()) {
    const details = summary.locator('xpath=..');
    if ((await details.getAttribute('open')) === null) {
      await summary.click();
    }
  }
}

export const QA_ACCOUNT_ID = 'account_qa_000000000001';

export type QaEntitlementPayload = {
  v: 1;
  typ: 'quest-entitlement';
  provider: 'demo';
  questId: string;
  accountId: string;
  amountRub: number;
  currency: 'RUB';
  receiptId: string;
  paidAt: string;
};

export type QaPublicEntitlement = Omit<QaEntitlementPayload, 'v' | 'typ'> & { token: string };

/**
 * Builds a receipt matching the real local commerce service contract (see
 * server/commerce-service.ts): the signed token carries the v/typ envelope
 * internally, while the public receipt stored by the client has no envelope
 * fields (strict storedEntitlementSchema).
 */
export function makeMockEntitlement(
  questId: string,
  accountId: string = QA_ACCOUNT_ID,
  receiptId?: string,
): QaPublicEntitlement {
  const payload: QaEntitlementPayload = {
    v: 1,
    typ: 'quest-entitlement',
    provider: 'demo',
    questId,
    accountId,
    amountRub: QUEST_PRICES[questId] ?? 199,
    currency: 'RUB',
    receiptId: receiptId ?? `demo_qa_${questId}_${Math.random().toString(36).slice(2, 10)}`,
    paidAt: '2026-12-31T10:00:00.000Z',
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const { v: _v, typ: _typ, ...publicPayload } = payload;
  return { ...publicPayload, token: `qa.${encoded}` };
}

const aiMockStates = new WeakMap<Page, AiMockState>();

export async function installAiMocks(page: Page): Promise<AiMockState> {
  const existing = aiMockStates.get(page);
  if (existing) return existing;

  const state: AiMockState = {
    health: 'available',
    model: 'GigaChat/GigaChat-4-708B-A41',
    pricing: { currency: 'RUB', inputPerMillionRub: 0, outputPerMillionRub: 0, source: 'model_catalog' },
    reviewHandler: null,
    healthRequests: [],
    reviewRequests: [],
    checkoutMode: 'ok',
    verifyMode: 'ok',
    checkoutRequests: [],
    verifyRequests: [],
  };
  aiMockStates.set(page, state);

  await page.route('**/api/commerce/checkout', async (route, request) => {
    let body: unknown = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = request.postData();
    }
    state.checkoutRequests.push({ url: request.url(), body });
    if (state.checkoutMode === 'server_error') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'error', error: { code: 'server_error', message: 'Сервер покупок вернул ошибку.' } }),
      });
      return;
    }
    const isRecord = (value: unknown): value is Record<string, unknown> => (
      typeof value === 'object' && value !== null && !Array.isArray(value)
    );
    const allowedKeys = ['accountId', 'confirm', 'questId'];
    const valid = isRecord(body)
      && body.confirm === true
      && typeof body.questId === 'string'
      && typeof body.accountId === 'string'
      && /^[A-Za-z0-9_-]{16,64}$/.test(body.accountId)
      && QUEST_PRICES[body.questId] !== undefined
      && Object.keys(body).every((key) => allowedKeys.includes(key));
    if (!valid) {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'error', error: { code: 'invalid_checkout', message: 'Проверьте параметры покупки.' } }),
      });
      return;
    }
    const questId = body.questId as string;
    const accountId = body.accountId as string;
    const receipt = makeMockEntitlement(questId, accountId);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'ok', mode: 'demo', receipt }),
    });
  });

  await page.route('**/api/commerce/verify', async (route, request) => {
    let body: unknown = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = request.postData();
    }
    state.verifyRequests.push({ url: request.url(), body });
    if (state.verifyMode === 'server_error') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'error', error: { code: 'server_error', message: 'Сервер покупок вернул ошибку.' } }),
      });
      return;
    }
    if (state.verifyMode === 'invalid') {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'error', error: { code: 'invalid_entitlement', message: 'Покупка не подтверждена.' } }),
      });
      return;
    }
    const isRecord = (value: unknown): value is Record<string, unknown> => (
      typeof value === 'object' && value !== null && !Array.isArray(value)
    );
    if (
      !isRecord(body)
      || typeof body.token !== 'string'
      || typeof body.questId !== 'string'
      || typeof body.accountId !== 'string'
    ) {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'error', error: { code: 'invalid_verify_request', message: 'Некорректный запрос проверки покупки.' } }),
      });
      return;
    }
    let payload: QaEntitlementPayload | null = null;
    if (body.token.startsWith('qa.')) {
      try {
        payload = JSON.parse(Buffer.from(body.token.slice(3), 'base64url').toString('utf8')) as QaEntitlementPayload;
      } catch {
        payload = null;
      }
    }
    if (
      !payload
      || payload.questId !== body.questId
      || payload.accountId !== body.accountId
      || payload.amountRub !== QUEST_PRICES[payload.questId]
      || payload.v !== 1
      || payload.typ !== 'quest-entitlement'
    ) {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'error', error: { code: 'invalid_entitlement', message: 'Покупка не подтверждена.' } }),
      });
      return;
    }
    const { v: _v, typ: _typ, ...publicPayload } = payload;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'ok', valid: true, entitlement: publicPayload }),
    });
  });

  await page.route('**/api/health', async (route, request) => {
    state.healthRequests.push(request.url());
    if (state.health === 'unreachable') {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'error',
          mode: 'real_ai',
          error: { code: 'provider_not_configured', message: 'Серверный провайдер ИИ не настроен.' },
        }),
      });
      return;
    }
    const configured = state.health === 'available';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        service: 'spasi-druga-review-mediator',
        provider: configured
          ? {
            configured: true,
            apiKeyConfigured: true,
            baseUrlValid: true,
            modelConfigured: true,
            model: state.model,
            responseFormat: 'json_schema',
            issues: [],
            pricing: state.pricing,
          }
          : {
            configured: false,
            apiKeyConfigured: false,
            baseUrlValid: true,
            modelConfigured: false,
            model: null,
            responseFormat: null,
            issues: ['missing_api_key'],
            pricing: null,
          },
      }),
    });
  });

  await page.route('**/api/review', async (route, request) => {
    let parsedBody: unknown = null;
    try {
      parsedBody = request.postDataJSON();
    } catch {
      parsedBody = request.postData();
    }
    state.reviewRequests.push({ url: request.url(), body: parsedBody });
    if (state.reviewHandler) {
      try {
        await state.reviewHandler(route, request);
      } catch {
        // A reset or abort can close the request before the handler responds.
      }
      return;
    }
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'error',
        mode: 'real_ai',
        error: { code: 'internal_error', message: 'Неожиданный запрос ревью в тесте.' },
      }),
    });
  });

  return state;
}

export function aiMocks(page: Page): AiMockState {
  const state = aiMockStates.get(page);
  if (!state) throw new Error('AI mocks are not installed for this page.');
  return state;
}

type RequestBody = {
  snapshotId?: string;
  criteria?: Array<{
    id: string;
    label?: string;
    allowedEvidenceKinds?: string[];
    requiredEvidenceKinds?: string[];
  }>;
  evidence?: Array<{ id: string; kind: string }>;
};

const fallbackCriteria: Record<string, string[]> = {
  'litter-friendship': ['C01', 'C02', 'C03', 'C04.1', 'C04.2', 'C04.3', 'C05', 'C06'],
  'coat-care': ['W01', 'W02', 'W03', 'W04', 'W05', 'W06'],
  'outdoor-safety': ['O01', 'O02', 'O03', 'O04', 'O05', 'O06', 'O07'],
};

/**
 * Builds a valid real-review response. Criteria not backed by matching evidence
 * are marked insufficient; matching evidence is referenced only where allowed.
 */
export function makeReviewSuccessBody(
  snapshotId: string,
  requestBody?: RequestBody,
  options: { model?: string; totalCostRub?: number } = {},
) {
  const criteriaList = requestBody?.criteria?.length
    ? requestBody.criteria
    : (fallbackCriteria['litter-friendship']).map((id) => ({ id }));
  const evidence = requestBody?.evidence ?? [];
  const criteria = criteriaList.map((criterion) => {
    const matching = evidence.filter((item) => (
      !criterion.allowedEvidenceKinds?.length || criterion.allowedEvidenceKinds.includes(item.kind)
    ));
    const requiredOk = !criterion.requiredEvidenceKinds?.length
      || criterion.requiredEvidenceKinds.every((kind) => matching.some((item) => item.kind === kind));
    if (matching.length > 0 && requiredOk) {
      const ids = matching.slice(0, 2).map((item) => item.id);
      return {
        criterion_id: criterion.id,
        evidence_ids: ids,
        status: 'supported' as const,
        explanation: 'Учебная проверка: в переданных свидетельствах есть основание для этого пункта.',
      };
    }
    return {
      criterion_id: criterion.id,
      evidence_ids: [] as string[],
      status: 'insufficient' as const,
      explanation: 'Недостаточно свидетельств для уверенной оценки этого пункта.',
    };
  });
  const strengths = criteria.filter((c) => c.status === 'supported').map((c) => `Подтверждено: ${c.criterion_id}`);
  const improvements = criteria.filter((c) => c.status === 'needs_improvement').map((c) => `Улучшить: ${c.criterion_id}`);
  const unknowns = criteria.filter((c) => c.status === 'insufficient').map((c) => `Неизвестно: ${c.criterion_id}`);
  if (strengths.length === 0) strengths.push('Свидетельств для сильных сторон пока недостаточно.');
  if (improvements.length === 0) improvements.push('Явных зон улучшения по переданным данным не видно.');
  if (unknowns.length === 0) unknowns.push('Неизвестных по переданным данным нет.');
  return {
    status: 'ok',
    mode: 'real_ai',
    report: {
      criteria,
      strengths,
      improvements,
      unknowns,
      summary: 'Учебный разбор по критериям. Он не устанавливает освоение навыка и не заменяет ветеринарную помощь.',
    },
    provenance: {
      provider: 'cloudru_gigachat',
      endpointHost: 'foundation-models.api.cloud.ru',
      model: options.model ?? 'GigaChat-4-708B-A41B:1.2.17.11',
      requestedModel: 'GigaChat/GigaChat-4-708B-A41',
      promptVersion: 'reviewer-v2',
      questVersion: '0.4.0-educational',
      snapshotId,
      timestamp: '2026-12-31T11:00:00.000Z',
      requestId: 'req-qa-1',
      responseFormat: 'json_schema',
      latencyMs: 1234,
      usage: { prompt_tokens: 5070, completion_tokens: 543, total_tokens: 5613 },
      finishReason: 'stop',
      photosSent: 0,
      evidenceCount: evidence.length,
      criteriaCount: criteria.length,
      cost: {
        currency: 'RUB',
        pricing: { currency: 'RUB', inputPerMillionRub: 0, outputPerMillionRub: 0, source: 'model_catalog' },
        estimatedImageTokens: 0,
        promptTokens: 5070,
        completionTokens: 543,
        totalTokens: 5613,
        inputCostRub: 0,
        outputCostRub: 0,
        estimatedImageInputCostRub: 0,
        estimatedTextInputCostRub: 0,
        totalCostRub: options.totalCostRub ?? 0,
      },
    },
  };
}

export function satisfyReviewSuccess(handlerBody: RequestBody) {
  return makeReviewSuccessBody(handlerBody.snapshotId ?? 'unknown', handlerBody);
}

export async function enterDemo(page: Page) {
  await installAiMocks(page);
  await page.goto('/');
  await expect(page.getByTestId('quest-map')).toBeVisible();
}

export async function clearLocalData(page: Page) {
  await page.evaluate(async () => {
    const { clearSnapshot } = await import('/src/storage/indexed-db.ts');
    await clearSnapshot();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
}

export async function openMap(page: Page) {
  const map = page.getByTestId('quest-map');
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (await map.isVisible().catch(() => false)) return;
    const back = page.locator('.back-button').first();
    if (await back.isVisible().catch(() => false)) {
      await back.click();
      await page.waitForTimeout(180);
      continue;
    }
    break;
  }
  if (await map.isVisible().catch(() => false)) return;
  const tab = page.getByRole('button', { name: 'Карта', exact: true });
  if (await tab.count()) await tab.click();
  await expect(map).toBeVisible();
}

export async function completeQ0(
  page: Page,
  options: { applicable?: boolean; safety?: 'clear' | 'risk_reported' | 'unknown'; name?: string; pet?: string } = {},
) {
  const q0 = page.getByTestId('q0-screen');
  await expect(q0).toBeVisible();
  await q0.getByRole('radio', { name: options.applicable === false
    ? /Есть проблема, которую ещё не оценил ветеринар/
    : /Профилактическое знакомство или ситуацию уже оценил ветеринар/ }).check();
  if (options.name || options.pet) {
    await q0.locator('details.optional-profile summary').click();
    if (options.name) await q0.getByLabel('Ваше имя').fill(options.name);
    if (options.pet) await q0.getByLabel('Кличка питомца').fill(options.pet);
  }
  const primary = q0.locator('.step-footer .btn.primary');
  await expect(primary).toBeVisible();
  await primary.click();
  let stopped = false;
  if (options.applicable !== false) {
    await expect(q0.getByText('Нет ли сейчас причины срочно обратиться за помощью?')).toBeVisible();
    await q0.getByRole('radio', {
      name: options.safety === 'risk_reported'
        ? /Есть причина или я сомневаюсь/
        : options.safety === 'unknown' ? /^Не знаю/ : /Сейчас нет такой причины/,
    }).check();
    await q0.locator('.step-footer .btn.primary').click();
    stopped = options.safety === 'risk_reported';
  } else {
    stopped = true;
  }
  if (stopped) {
    await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
    await page.getByRole('button', { name: 'К карте', exact: true }).click();
    await expect(page.getByTestId('quest-map')).toBeVisible();
    return;
  }
  // Applicable + clear starts the route and returns to the map, where all
  // chapters are now visible (and locked until purchased).
  await expect(page.getByTestId('quest-map')).toBeVisible();
}

export const questButtonIds: Record<string, string> = {
  litter: 'map-open-quest',
  fur: 'map-open-fur',
  outside: 'map-open-outside',
};

export async function waitForQuestOwned(
  page: Page,
  questKey: keyof typeof questButtonIds | string = 'litter',
  timeout = 8000,
) {
  const id = questButtonIds[questKey] ?? questKey;
  const button = page.locator(`#${id}`);
  await expect(button).toBeVisible();
  await expect(button).not.toHaveAttribute('data-locked', 'true', { timeout });
}

/**
 * Opens a chapter from the map, buying it through the purchase sheet when it
 * is still locked. Uses the commerce mocks installed by installAiMocks.
 */
export async function openQuestChapter(page: Page, questKey: keyof typeof questButtonIds | string = 'litter') {
  await openMap(page);
  const id = questButtonIds[questKey] ?? questKey;
  const button = page.locator(`#${id}`);
  await expect(button).toBeVisible();
  await button.click();
  const sheet = page.getByTestId('purchase-sheet');
  const story = page.getByTestId('quest-story');
  const stages = page.getByTestId('quest-stages');
  await expect(sheet.or(story).or(stages)).toBeVisible();
  if (await sheet.isVisible().catch(() => false)) {
    const start = sheet.getByTestId('purchase-start');
    const confirm = sheet.getByTestId('purchase-confirm');
    const error = sheet.getByTestId('purchase-error');
    await expect(start.or(confirm).or(error)).toBeVisible({ timeout: 8000 });
    if (await error.isVisible().catch(() => false)) {
      throw new Error(`Purchase failed: ${(await error.innerText()).trim()}`);
    }
    if (await confirm.isVisible().catch(() => false)) {
      await confirm.click();
    }
    await expect(start).toBeVisible({ timeout: 8000 });
    await start.click();
    await expect(story.or(stages)).toBeVisible();
  }
  await expect(page.getByTestId('quest-story').or(page.getByTestId('quest-stages'))).toBeVisible();
}

export async function openStages(page: Page, questKey: keyof typeof questButtonIds | string = 'litter') {
  await openQuestChapter(page, questKey);
  const stages = page.getByTestId('quest-stages');
  const story = page.getByTestId('quest-story');
  if (await story.isVisible().catch(() => false)) {
    await story.getByRole('button', { name: /Начать путь|Продолжить путь/ }).click();
  }
  await expect(stages).toBeVisible();
  return stages;
}

export async function openCurrentStepFromStages(page: Page, questKey: string = 'litter') {
  await openStages(page, questKey);
  await page.locator('#stage-open-step').click();
  const modal = page.getByTestId('step-modal');
  await expect(modal).toBeVisible();
  return modal;
}

export async function beginStageBrief(modal: Locator) {
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(modal.getByTestId('stage-brief')).toBeVisible();
  const beginButton = modal.getByTestId('begin-stage-button');
  await beginButton.waitFor({ state: 'visible', timeout: 4000 });
  await beginButton.click();
  await expect(modal).not.toHaveAttribute('data-step-view', 'brief');
}

export async function startRouteToBrief(page: Page, questKey: string = 'litter', options: Parameters<typeof completeQ0>[1] = {}) {
  await enterDemo(page);
  if (await page.locator('#map-open-q0').count()) {
    await page.locator('#map-open-q0').click();
    await completeQ0(page, options);
  }
  const modal = await openCurrentStepFromStages(page, questKey);
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  return modal;
}

export async function startRoute(page: Page, questKey: string = 'litter') {
  await enterDemo(page);
  if (await page.locator('#map-open-q0').count()) {
    await page.locator('#map-open-q0').click();
    await completeQ0(page);
  }
  const modal = await openCurrentStepFromStages(page, questKey);
  if ((await modal.getAttribute('data-step-view')) === 'brief') {
    await beginStageBrief(modal);
  }
  return modal;
}

export const environmentChecklistLabels = [
  'Тихое место, доступное 24 часа',
  'Свободный подход к лотку',
  'Отдельно от еды и воды',
  'Для одной кошки — два лотка в разных местах (ориентир)',
] as const;

export async function completeChecklist(modal: Locator, labels: readonly string[] = environmentChecklistLabels) {
  const checkboxes = modal.getByRole('checkbox');
  await expect(checkboxes).toHaveCount(labels.length);
  for (const label of labels) {
    await modal.getByRole('checkbox', { name: label, exact: true }).check();
  }
  const confirm = modal.locator('.evidence-checklist-confirm, button').filter({ hasText: /^(Отметить|Отметить условия|Отметить осмотр|Отметить сессию|Сохранить и далее)/ }).first();
  if (await confirm.count()) await confirm.click();
  else {
    const fallback = modal.getByRole('button', { name: /Отметить|Сохранить и далее/ }).first();
    await fallback.click();
  }
}

export async function completeEnvironmentChecklist(modal: Locator) {
  await completeChecklist(modal, environmentChecklistLabels);
}

export async function answerTheoryCorrectly(modal: Locator, correctOptionText?: string) {
  const block = modal.locator('[data-testid="evidence-knowledge_check"]');
  await expect(block).toBeVisible();
  const radios = block.getByRole('radio');
  await expect(radios).toHaveCount(3);
  const correct = correctOptionText ?? await block.locator('input[type="radio"]').first().getAttribute('value') ?? '';
  if (correctOptionText) {
    await block.getByRole('radio', { name: correctOptionText }).check();
  } else {
    await radios.first().check();
  }
  const answer = block.getByRole('button', { name: 'Ответить' });
  await expect(answer).toBeEnabled();
  await answer.click();
  const feedback = block.getByTestId('theory-feedback');
  await expect(feedback).toHaveAttribute('role', 'status');
  await expect(feedback).toContainText('Отлично! Верно.');
  await block.getByRole('button', { name: 'Продолжить' }).click();
}

export async function openJournal(page: Page) {
  await page.getByRole('button', { name: 'Дневник' }).click();
  await expect(page.getByTestId('journal')).toBeVisible();
}

export async function navigateToOutcome(page: Page, questKey: string = 'litter') {
  await openStages(page, questKey);
  const outcomeButton = page.getByRole('button', { name: /Итог маршрута/ });
  if (await outcomeButton.count()) {
    await outcomeButton.click();
  }
  await expect(page.locator('#open-review-button')).toBeVisible();
}

export async function openFinalReview(page: Page) {
  await page.locator('#open-review-button').click();
  const review = page.getByTestId('final-review');
  await expect(review).toBeVisible();
  return review;
}

export async function loadSnapshotInPage(page: Page) {
  return page.evaluate(async () => {
    const { loadSnapshot } = await import('/src/storage/indexed-db.ts');
    const snapshot = await loadSnapshot();
    return {
      session: snapshot.session,
      photos: await Promise.all(snapshot.photos.map(async (photo) => ({
        id: photo.id,
        fileName: photo.fileName,
        mimeType: photo.mimeType,
        size: photo.blob.size,
        bytes: Array.from(new Uint8Array(await photo.blob.arrayBuffer())),
      }))),
    };
  });
}

export async function loadPhotoSummaries(page: Page) {
  return page.evaluate(async () => {
    const { loadSnapshot } = await import('/src/storage/indexed-db.ts');
    const snapshot = await loadSnapshot();
    return Promise.all(snapshot.photos.map(async (photo) => {
      const hash = await crypto.subtle.digest('SHA-256', await photo.blob.arrayBuffer());
      const bitmap = await createImageBitmap(photo.blob);
      const summary = {
        id: photo.id,
        fileName: photo.fileName,
        mimeType: photo.mimeType,
        size: photo.blob.size,
        width: bitmap.width,
        height: bitmap.height,
        sha256: Array.from(new Uint8Array(hash)),
      };
      bitmap.close();
      return summary;
    }));
  });
}

export async function waitForStoredSession(page: Page) {
  await expect.poll(async () => {
    const snapshot = await loadSnapshotInPage(page);
    return snapshot.session?.questVersion ?? null;
  }).not.toBeNull();
}

export type SeededScenario =
  | 'completed-full'
  | 'active-l2'
  | 'active-wait'
  | 'limit-completed'
  | 'limit-stopped'
  | 'stopped-user'
  | 'stopped-risk'
  | 'stopped-not-applicable'
  | 'q0-complete'
  | 'active-l4';

export async function seedScenario(
  page: Page,
  scenario: SeededScenario,
  questId: string = 'litter-friendship',
) {
  const photoBytes = [...await readFile(syntheticPhoto)];
  // Seed all three purchases so seeded scenarios are ready for multi-quest
  // checks; each entitlement matches the real commerce service payload shape.
  const purchases = Object.fromEntries(
    Object.keys(QUEST_PRICES).map((id) => [id, makeMockEntitlement(id)]),
  );
  return page.evaluate(async ({ scenario, questId, photoBytes, purchases }) => {
    const { getQuestById } = await import('/src/domain/quest.ts');
    const { createInitialQuestState, reduceQuest } = await import('/src/domain/engine.ts');
    const { saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const quest = getQuestById(questId);
    if (!quest) throw new Error(`Unknown quest ${questId}`);
    const none = { mode: 'none' as const };
    const makeParameters = (overrides: Record<string, Record<string, unknown>> = {}) => ({
      source: 'test_only' as const,
      label: 'TEST ONLY — not a product or veterinary rule' as const,
      stageRules: {
        L1: { requiredEvidenceKinds: [], observation: none, ...(overrides.L1 ?? {}) },
        L2: { requiredEvidenceKinds: [], observation: none, ...(overrides.L2 ?? {}) },
        L3: { requiredEvidenceKinds: [], observation: none, ...(overrides.L3 ?? {}) },
        L4: { requiredEvidenceKinds: [], observation: none, ...(overrides.L4 ?? {}) },
      },
    });
    let now = Date.now();
    let state = createInitialQuestState(quest);
    let parameters = makeParameters();
    const send = (event: Record<string, unknown>) => {
      state = reduceQuest(state, event as never, quest, now++, parameters as never).state;
    };
    const startQ0 = () => send({ type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'clear', profile: { ownerName: 'Саша', petName: 'Мята' } });
    const completeStage = (stageId: 'L1' | 'L2' | 'L3' | 'L4', evidenceId: string, kind: string) => {
      send({ type: 'ACTION_RECORDED', stageId });
      send({ type: 'EVIDENCE_RECORDED', stageId, evidenceId, kind, value: 'Учебная запись для проверки интерфейса' });
      send({ type: 'CHECK_PREPARED', stageId });
      send({ type: 'ASSESSMENT_RECORDED', stageId, result: 'passed' });
    };
    const photos: Array<Record<string, unknown>> = [];
    const addPhoto = (id: string, stageId: string, evidenceKind: string) => photos.push({
      id,
      blob: new Blob([Uint8Array.from(photoBytes)], { type: 'image/png' }),
      fileName: `${id}.png`,
      mimeType: 'image/png',
      createdAt: new Date(now).toISOString(),
      stageId,
      evidenceKind,
    });

    if (scenario === 'completed-full') {
      const kinds = ['location_photo', 'tray_photo', 'use_mark', 'care_photo'];
      parameters = makeParameters({
        L1: { requiredEvidenceKinds: [kinds[0]] },
        L2: { requiredEvidenceKinds: [kinds[1]] },
        L3: { requiredEvidenceKinds: [kinds[2]] },
        L4: { requiredEvidenceKinds: [kinds[3]] },
      });
      startQ0();
      completeStage('L1', 'ev-photo-1', kinds[0]);
      addPhoto('ev-photo-1', 'L1', kinds[0]);
      completeStage('L2', 'ev-photo-2', kinds[1]);
      completeStage('L3', 'ev-mark-3', kinds[2]);
      completeStage('L4', 'ev-photo-4', kinds[3]);
      addPhoto('ev-photo-4', 'L4', kinds[3]);
    } else if (scenario === 'active-l2') {
      startQ0();
      send({ type: 'ACTION_RECORDED', stageId: 'L1' });
      send({ type: 'CHECK_PREPARED', stageId: 'L1' });
      send({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'passed' });
    } else if (scenario === 'active-wait') {
      parameters = makeParameters({ L1: { observation: { mode: 'wait', durationMs: 60_000 } } });
      startQ0();
      send({ type: 'ACTION_RECORDED', stageId: 'L1' });
      send({ type: 'CHECK_PREPARED', stageId: 'L1' });
    } else if (scenario === 'limit-completed' || scenario === 'limit-stopped') {
      parameters = makeParameters({
        L1: {
          requiredEvidenceKinds: ['environment_checklist'],
          maxAttempts: 2,
          onLimit: scenario === 'limit-stopped' ? 'stop' : 'complete_without_achievement',
        },
      });
      startQ0();
      for (let attempt = 0; attempt < 2; attempt += 1) {
        send({ type: 'ACTION_RECORDED', stageId: 'L1' });
        send({ type: 'EVIDENCE_RECORDED', stageId: 'L1', evidenceId: `checklist-${attempt}`, kind: 'environment_checklist', value: 'Учебная отметка' });
        send({ type: 'CHECK_PREPARED', stageId: 'L1' });
        send({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'not_met' });
      }
    } else if (scenario === 'stopped-user') {
      startQ0();
      send({ type: 'STOP_REQUESTED' });
    } else if (scenario === 'stopped-risk') {
      send({ type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'risk_reported' });
    } else if (scenario === 'stopped-not-applicable') {
      send({ type: 'INTAKE_ANSWERED', applicability: 'not_applicable', safety: 'clear' });
    } else if (scenario === 'q0-complete') {
      startQ0();
    } else if (scenario === 'active-l4') {
      const requiredByStage = Object.fromEntries(
        quest.stages.map((stage) => [stage.id, [...stage.candidateEvidenceKinds]]),
      ) as Record<'L1' | 'L2' | 'L3' | 'L4', string[]>;
      parameters = makeParameters({
        L1: { requiredEvidenceKinds: requiredByStage.L1 },
        L2: { requiredEvidenceKinds: requiredByStage.L2 },
        L3: { requiredEvidenceKinds: requiredByStage.L3 },
      });
      startQ0();
      (['L1', 'L2', 'L3'] as const).forEach((stageId) => {
        send({ type: 'ACTION_RECORDED', stageId });
        requiredByStage[stageId].forEach((kind, index) => {
          send({
            type: 'EVIDENCE_RECORDED',
            stageId,
            evidenceId: `seed-${stageId}-${index}`,
            kind,
            value: 'Запись для проверки',
          });
        });
        send({ type: 'CHECK_PREPARED', stageId });
        send({ type: 'ASSESSMENT_RECORDED', stageId, result: 'passed' });
      });
    } else {
      throw new Error(`Unknown seed scenario: ${scenario}`);
    }

    const appState = {
      schemaVersion: 2,
      activeQuestId: questId,
      account: { id: Object.values(purchases)[0].accountId, purchases },
      states: { [questId]: state },
    };
    await saveSnapshot({
      id: 'current',
      questVersion: quest.version,
      updatedAt: new Date(now).toISOString(),
      state: appState,
    }, photos as never);
    return {
      waitUntil: state.waitUntil,
      routeStatus: state.routeStatus,
      stageStatus: state.stageStatus,
      skillStatus: state.skillStatus,
      stopReason: state.stopReason,
      evidenceEvents: state.events.filter((event) => event.type === 'evidence_recorded').map((event) => ({ id: event.id, data: event.data })),
    };
  }, { scenario, questId, photoBytes, purchases });
}

export type JournalPageSnapshot = {
  type: string;
  text: string;
  hasPhoto: boolean;
};

export async function readJournalPages(page: Page): Promise<JournalPageSnapshot[]> {
  const album = page.getByTestId('journal-album');
  await expect(album).toBeVisible();
  await album.focus();
  await page.keyboard.press('Home');
  const counterText = await page.locator('.album-page-counter').innerText();
  const match = counterText.match(/из\s+(\d+)/);
  const total = Number(match?.[1] ?? '0');
  expect(total).toBeGreaterThan(0);
  const current = page.getByTestId('journal-page-current');
  const next = page.getByTestId('journal-page-next');
  const pages: JournalPageSnapshot[] = [];
  for (let index = 0; index < total; index += 1) {
    await expect(page.locator('.album-page-counter')).toContainText(`Страница ${index + 1} из ${total}`);
    const entry = current.locator('[data-testid^="journal-entry-"]');
    await expect(entry).toHaveCount(1);
    const testId = await entry.getAttribute('data-testid');
    pages.push({
      type: (testId ?? '').replace('journal-entry-', ''),
      text: (await entry.innerText()).replace(/\s+/g, ' ').trim(),
      hasPhoto: await entry.getByTestId('journal-photo-sticker').count() > 0,
    });
    if (index < total - 1) await next.click();
  }
  return pages;
}

export async function expectNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => {
    const root = document.documentElement;
    const containers = Array.from(document.querySelectorAll<HTMLElement>(
      '.phone-frame, .screen-scroll, .step-scroll, .step-footer, .step-toolbar, .app-tabs',
    )).filter((element) => element.offsetParent !== null || element === document.querySelector('.phone-frame'));
    return {
      clientWidth: root.clientWidth,
      scrollWidth: root.scrollWidth,
      overflowing: containers
        .map((element) => ({ className: element.className, clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }))
        .filter((entry) => entry.scrollWidth > entry.clientWidth + 1),
    };
  });
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
  expect(metrics.overflowing).toEqual([]);
}

export function trackExternalRequests(page: Page): string[] {
  const external: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (/^https?:/i.test(url) && !url.startsWith('http://127.0.0.1:')) external.push(url);
  });
  return external;
}

export async function openReviewExample(page: Page) {
  const review = page.getByTestId('final-review');
  await expect(review).toBeVisible();
  await review.getByTestId('educational-review-mode').getByRole('button').click();
  const report = review.getByTestId('educational-review-report');
  await expect(report).toBeVisible();
  return report;
}
