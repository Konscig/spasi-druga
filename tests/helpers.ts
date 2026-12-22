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

export type AiMockState = {
  health: 'available' | 'unconfigured' | 'unreachable';
  model: string | null;
  pricing: MockModelPricing | null;
  reviewHandler: ReviewMockHandler | null;
  healthRequests: string[];
  reviewRequests: Array<{ url: string; body: unknown }>;
};

const aiMockStates = new WeakMap<Page, AiMockState>();

/**
 * Intercepts every AI-related endpoint used by the UI so e2e runs never reach
 * a live provider. Tests can mutate the returned object before opening the
 * corresponding screen; routes read the current values at request time.
 */
export async function installAiMocks(page: Page): Promise<AiMockState> {
  const existing = aiMockStates.get(page);
  if (existing) return existing;

  const state: AiMockState = {
    health: 'available',
    model: 'GigaChat/GigaChat-4-708B-A41',
    pricing: {
      currency: 'RUB',
      inputPerMillionRub: 0,
      outputPerMillionRub: 0,
      source: 'model_catalog',
    },
    reviewHandler: null,
    healthRequests: [],
    reviewRequests: [],
  };
  aiMockStates.set(page, state);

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
        // The request may already be aborted/reset by the test scenario.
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

export function makeReviewSuccessBody(snapshotId: string) {
  return {
    status: 'ok',
    mode: 'real_ai',
    report: {
      criteria: [
        {
          criterion_id: 'C01',
          evidence_ids: ['evt-4'],
          status: 'supported',
          explanation: 'В синтетическом фото виден свободный подход к лотку.',
        },
        {
          criterion_id: 'C02',
          evidence_ids: ['evt-4'],
          status: 'needs_improvement',
          explanation: 'Стоит проверить видимую область вокруг лотка целиком.',
        },
        {
          criterion_id: 'C03',
          evidence_ids: [],
          status: 'insufficient',
          explanation: 'В наборе нет сведений об уровне шума.',
        },
        {
          criterion_id: 'C04.1',
          evidence_ids: ['evt-2'],
          status: 'supported',
          explanation: 'В самоотчёте есть отметка об удалении твёрдых отходов.',
        },
        {
          criterion_id: 'C04.2',
          evidence_ids: [],
          status: 'insufficient',
          explanation: 'В наборе нет сведений об удалении загрязнённого наполнителя.',
        },
        {
          criterion_id: 'C04.3',
          evidence_ids: ['evt-2'],
          status: 'supported',
          explanation: 'В самоотчёте есть запись о замене наполнителя.',
        },
        {
          criterion_id: 'C05',
          evidence_ids: ['evt-4'],
          status: 'supported',
          explanation: 'На фото зона лотка отделена от мисок еды и воды.',
        },
        {
          criterion_id: 'C06',
          evidence_ids: ['evt-4'],
          status: 'supported',
          explanation: 'Отлично! Лоток стоит как надо, но не забывай убирать! Как часто будешь это делать?',
        },
      ],
      strengths: [
        'Видимый свободный подход — В синтетическом фото виден свободный подход к лотку.',
        'Удаление твёрдых отходов — В самоотчёте есть отметка об удалении твёрдых отходов.',
        'Запись о замене наполнителя — В самоотчёте есть запись о замене наполнителя.',
        'Лоток отдельно от еды и воды — На фото зона лотка отделена от мисок еды и воды.',
        'Лоток используется по назначению — Отлично! Лоток стоит как надо, но не забывай убирать! Как часто будешь это делать?',
      ],
      improvements: ['Видимая область рядом с лотком — Стоит проверить видимую область вокруг лотка целиком.'],
      unknowns: [
        'Уровень шума — В наборе нет сведений об уровне шума.',
        'Удаление загрязнённого наполнителя — В наборе нет сведений об удалении загрязнённого наполнителя.',
      ],
      summary: 'По критериям собраны разделы: сильные стороны, зоны для внимания, неизвестные данные. Отчёт не устанавливает освоение навыка.',
    },
    provenance: {
      provider: 'cloudru_gigachat',
      endpointHost: 'foundation-models.api.cloud.ru',
      model: 'GigaChat-4-708B-A41B:1.2.17.11',
      requestedModel: 'GigaChat/GigaChat-4-708B-A41',
      promptVersion: 'reviewer-v1',
      questVersion: '0.4.0-educational',
      snapshotId,
      timestamp: '2026-12-15T11:00:00.000Z',
      requestId: 'req-qa-1',
      responseFormat: 'json_schema',
      latencyMs: 1234,
      usage: { prompt_tokens: 5070, completion_tokens: 543, total_tokens: 5613 },
      finishReason: 'stop',
      photosSent: 3,
      evidenceCount: 4,
      criteriaCount: 8,
      cost: {
        currency: 'RUB',
        pricing: {
          currency: 'RUB',
          inputPerMillionRub: 0,
          outputPerMillionRub: 0,
          source: 'model_catalog',
        },
        estimatedImageTokens: 2670,
        promptTokens: 5070,
        completionTokens: 543,
        totalTokens: 5613,
        inputCostRub: 0,
        outputCostRub: 0,
        estimatedImageInputCostRub: 0,
        estimatedTextInputCostRub: 0,
        totalCostRub: 0,
      },
    },
  };
}

export async function enterDemo(
  page: Page,
  credentials: { email?: string; password?: string } = {},
) {
  const email = credentials.email ?? 'qa@example.test';
  const password = credentials.password ?? 'ephemeral-demo-password';
  await installAiMocks(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Войти в демо' })).toBeVisible();
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль для демонстрации').fill(password);
  await page.getByRole('button', { name: /Открыть карту/ }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
}

export async function openJournal(page: Page) {
  await page.getByRole('button', { name: 'Дневник' }).click();
  await expect(page.getByTestId('journal')).toBeVisible();
}

export async function openStages(page: Page) {
  await page.locator('#map-open-quest').click();
  const stages = page.getByTestId('quest-stages');
  const story = page.getByTestId('quest-story');
  await expect(stages.or(story)).toBeVisible();
  if (await story.count()) {
    await story.getByRole('button', { name: /Начать путь|Продолжить путь/ }).click();
  }
  await expect(stages).toBeVisible();
}

export async function beginStageBrief(modal: Locator) {
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(modal.getByTestId('stage-brief')).toBeVisible();
  const beginButton = modal.getByTestId('begin-stage-button');
  await beginButton.waitFor({ state: 'visible', timeout: 4000 });
  await beginButton.click();
  await expect(modal).not.toHaveAttribute('data-step-view', 'brief');
}

export async function openCurrentStepFromStages(page: Page, options: { startBrief?: boolean } = {}) {
  await page.locator('#stage-open-step').click();
  const modal = page.getByTestId('step-modal');
  await expect(modal).toBeVisible();
  if (options.startBrief !== false) {
    await beginStageBrief(modal);
  }
  return modal;
}

export async function openMapTab(page: Page) {
  await page.getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
}

export async function startRouteToBrief(page: Page) {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await expect(page.getByTestId('q0-screen')).toBeVisible();
  await expect(page.getByText('Подходит ли маршрут вашей ситуации?')).toBeVisible();
  await page.getByRole('radio', { name: /Профилактическое знакомство или ситуацию уже оценил ветеринар/ }).check();
  await page.getByRole('button', { name: /^Продолжить/ }).click();
  await expect(page.getByText('Нет ли сейчас причины срочно обратиться за помощью?')).toBeVisible();
  await page.getByRole('radio', { name: /Сейчас нет такой причины/ }).check();
  await page.getByRole('button', { name: /Подтвердить ответ/ }).click();
  const story = page.getByTestId('quest-story');
  if (await story.count()) {
    await expect(story).toBeVisible();
    await story.getByRole('button', { name: /Начать путь|Продолжить путь/ }).click();
  }
  const modal = page.getByTestId('step-modal');
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(modal.getByTestId('stage-brief')).toBeVisible();
  return modal;
}

export async function startRoute(page: Page) {
  const modal = await startRouteToBrief(page);
  await beginStageBrief(modal);
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Уютный уголок' })).toBeVisible();
  return modal;
}

export const environmentChecklistLabels = [
  'Тихое место, доступное 24 часа',
  'Свободный подход к лотку',
  'Отдельно от еды и воды',
  'Для одной кошки — два лотка в разных местах (ориентир)',
] as const;

export async function completeEnvironmentChecklist(modal: Locator) {
  await expect(modal.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  const checkboxes = modal.getByRole('checkbox');
  await expect(checkboxes).toHaveCount(4);
  for (const label of environmentChecklistLabels) {
    await expect(modal.getByRole('checkbox', { name: label, exact: true })).toBeVisible();
  }
  const markButton = modal.getByRole('button', { name: 'Отметить', exact: true });
  await expect(markButton).toBeDisabled();
  for (let index = 0; index < environmentChecklistLabels.length; index += 1) {
    await modal.getByRole('checkbox', { name: environmentChecklistLabels[index], exact: true }).check();
    if (index < environmentChecklistLabels.length - 1) {
      await expect(markButton).toBeDisabled();
    }
  }
  await expect(markButton).toBeEnabled();
  await markButton.click();
}

export async function answerTheoryCorrectly(modal: Locator, correctOptionText: string) {
  await expect(modal.locator('[data-testid="evidence-knowledge_check"]')).toBeVisible();
  const options = modal.getByTestId('theory-options');
  await expect(options).toBeVisible();
  await expect(options.getByRole('radio')).toHaveCount(3);
  await expect(modal.getByRole('button', { name: 'Пока неизвестно' })).toHaveCount(0);
  const answerButton = modal.getByRole('button', { name: 'Ответить' });
  await expect(answerButton).toBeDisabled();
  await options.getByRole('radio', { name: correctOptionText }).check();
  await expect(answerButton).toBeEnabled();
  await answerButton.click();
  const feedback = modal.getByTestId('theory-feedback');
  await expect(feedback).toHaveAttribute('role', 'status');
  await expect(feedback).toContainText('Отлично! Верно.');
  const continueButton = modal.getByRole('button', { name: 'Продолжить' });
  await expect(continueButton).toBeVisible();
  await continueButton.click();
}

export async function navigateToOutcome(page: Page) {
  await openStages(page);
  await page.getByRole('button', { name: /Итог маршрута/ }).click();
  await expect(page.locator('#open-review-button')).toBeVisible();
}

export async function openFinalReview(page: Page) {
  await page.locator('#open-review-button').click();
  const review = page.getByTestId('final-review');
  await expect(review).toBeVisible();
  return review;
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
  | 'limit-stopped';

export async function seedScenario(page: Page, scenario: SeededScenario) {
  const photoBytes = [...await readFile(syntheticPhoto)];
  return page.evaluate(async ({ scenario, photoBytes }) => {
    const { quest } = await import('/src/domain/quest.ts');
    const { createInitialQuestState, reduceQuest } = await import('/src/domain/engine.ts');
    const { saveSnapshot } = await import('/src/storage/indexed-db.ts');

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
    let currentParameters = makeParameters();
    const send = (event: Record<string, unknown>, parameters = currentParameters) => {
      state = reduceQuest(state, event as never, quest, now++, parameters as never).state;
    };

    const startQ0 = () => {
      send({ type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'clear' });
    };

    const completeStageWithEvidence = (
      stageId: 'L1' | 'L2' | 'L3' | 'L4',
      evidenceId: string,
      kind: string,
    ) => {
      send({ type: 'ACTION_RECORDED', stageId });
      send({
        type: 'EVIDENCE_RECORDED',
        stageId,
        evidenceId,
        kind,
        value: 'Учебная запись для проверки интерфейса',
      });
      send({ type: 'CHECK_PREPARED', stageId });
      send({ type: 'ASSESSMENT_RECORDED', stageId, result: 'passed' });
    };

    let waitUntil: number | null = null;
    const photos: Array<Record<string, unknown>> = [];
    const makePhoto = (id: string, fileName: string, stageId: string, evidenceKind: string) => ({
      id,
      blob: new Blob([Uint8Array.from(photoBytes)], { type: 'image/png' }),
      fileName,
      mimeType: 'image/png',
      createdAt: new Date(now).toISOString(),
      stageId,
      evidenceKind,
    });

    if (scenario === 'completed-full') {
      currentParameters = makeParameters({
        L1: { requiredEvidenceKinds: ['location_photo'] },
        L2: { requiredEvidenceKinds: ['tray_photo'] },
        L3: { requiredEvidenceKinds: ['use_mark'] },
        L4: { requiredEvidenceKinds: ['care_photo'] },
      });
      startQ0();
      completeStageWithEvidence('L1', 'photo-l1', 'location_photo');
      photos.push(makePhoto('photo-l1', 'photo-l1.png', 'L1', 'location_photo'));
      completeStageWithEvidence('L2', 'photo-l2', 'tray_photo');
      photos.push(makePhoto('photo-l2', 'photo-l2.png', 'L2', 'tray_photo'));
      completeStageWithEvidence('L3', 'mark-l3', 'use_mark');
      completeStageWithEvidence('L4', 'photo-l4', 'care_photo');
      photos.push(makePhoto('photo-l4', 'photo-l4.png', 'L4', 'care_photo'));
    } else if (scenario === 'active-l2') {
      startQ0();
      send({ type: 'ACTION_RECORDED', stageId: 'L1' });
      send({ type: 'CHECK_PREPARED', stageId: 'L1' });
      send({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'passed' });
    } else if (scenario === 'active-wait') {
      currentParameters = makeParameters({
        L1: { observation: { mode: 'wait', durationMs: 60_000 } },
      });
      startQ0();
      send({ type: 'ACTION_RECORDED', stageId: 'L1' });
      send({ type: 'CHECK_PREPARED', stageId: 'L1' });
      waitUntil = state.waitUntil;
    } else if (scenario === 'limit-completed' || scenario === 'limit-stopped') {
      currentParameters = makeParameters({
        L1: {
          requiredEvidenceKinds: ['environment_checklist'],
          maxAttempts: 2,
          onLimit: scenario === 'limit-stopped' ? 'stop' : 'complete_without_achievement',
        },
      });
      startQ0();
      for (let attempt = 0; attempt < 2; attempt += 1) {
        send({ type: 'ACTION_RECORDED', stageId: 'L1' });
        send({
          type: 'EVIDENCE_RECORDED',
          stageId: 'L1',
          evidenceId: `checklist-${attempt}`,
          kind: 'environment_checklist',
          value: 'Учебная отметка',
        });
        send({ type: 'CHECK_PREPARED', stageId: 'L1' });
        send({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'not_met' });
      }
    } else {
      throw new Error(`Unknown seed scenario: ${scenario}`);
    }

    await saveSnapshot({
      id: 'current',
      questVersion: quest.version,
      updatedAt: new Date(now).toISOString(),
      state,
    }, photos as never);

    return {
      waitUntil,
      routeStatus: state.routeStatus,
      stageStatus: state.stageStatus,
      skillStatus: state.skillStatus,
      stopReason: state.stopReason,
    };
  }, { scenario, photoBytes });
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
    if (index < total - 1) {
      await next.click();
    }
  }
  return pages;
}

export async function readNormalizedText(locator: Locator): Promise<string> {
  return (await locator.innerText()).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function expectNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => {
    const documentRoot = document.documentElement;
    const containers = Array.from(document.querySelectorAll<HTMLElement>(
      '.phone-frame, .screen-scroll, .step-scroll, .step-footer, .step-toolbar, .app-tabs',
    )).filter((element) => element.offsetParent !== null || element === document.querySelector('.phone-frame'));
    return {
      innerWidth: window.innerWidth,
      documentClientWidth: documentRoot.clientWidth,
      documentScrollWidth: documentRoot.scrollWidth,
      overflowing: containers
        .map((element) => ({
          className: element.className,
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
        }))
        .filter((entry) => entry.scrollWidth > entry.clientWidth + 1),
    };
  });
  expect(metrics.documentScrollWidth).toBeLessThanOrEqual(metrics.documentClientWidth);
  expect(metrics.overflowing).toEqual([]);
}

export function trackExternalRequests(page: Page): string[] {
  const external: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (/^https?:/i.test(url) && !url.startsWith('http://127.0.0.1:')) {
      external.push(url);
    }
  });
  return external;
}
