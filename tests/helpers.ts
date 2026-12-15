import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, type Page, type Request, type Route } from '@playwright/test';

export const syntheticPhoto = resolve(process.cwd(), 'fixtures/litter-corner-clear.png');

export type ReviewMockHandler = (route: Route, request: Request) => Promise<void> | void;

export type AiMockState = {
  health: 'available' | 'unconfigured' | 'unreachable';
  comment: 'ok' | 'error';
  story: 'ok' | 'error';
  reviewHandler: ReviewMockHandler | null;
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
    comment: 'ok',
    story: 'ok',
    reviewHandler: null,
    reviewRequests: [],
  };
  aiMockStates.set(page, state);

  await page.route('**/api/comment', async (route) => {
    if (state.comment === 'ok') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'ok',
          mode: 'real_ai',
          text: 'Короткая учебная подсказка.',
        }),
      });
    } else {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'error',
          mode: 'real_ai',
          error: { code: 'provider_not_configured', message: 'Серверный ИИ не настроен.' },
        }),
      });
    }
  });

  await page.route('**/api/story', async (route) => {
    if (state.story === 'ok') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'ok',
          mode: 'real_ai',
          title: 'Учебная история',
          text: 'Короткая история для проверки интерфейса.',
        }),
      });
    } else {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'error',
          mode: 'real_ai',
          error: { code: 'provider_not_configured', message: 'Серверный ИИ не настроен.' },
        }),
      });
    }
  });

  await page.route('**/api/health', async (route) => {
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
            model: 'GigaChat/GigaChat-4-708B-A41',
            responseFormat: 'json_schema',
            issues: [],
          }
          : {
            configured: false,
            apiKeyConfigured: false,
            baseUrlValid: true,
            modelConfigured: false,
            model: null,
            responseFormat: null,
            issues: ['missing_api_key'],
          },
        comment: { available: configured },
        story: { available: configured },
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
      ],
      strengths: ['Видимый свободный подход — В синтетическом фото виден свободный подход к лотку.'],
      improvements: ['Видимая область рядом с лотком — Стоит проверить видимую область вокруг лотка целиком.'],
      unknowns: ['Уровень шума — В наборе нет сведений об уровне шума.'],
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
      usage: { prompt_tokens: 123, completion_tokens: 45, total_tokens: 168 },
      finishReason: 'stop',
      photosSent: 3,
      evidenceCount: 4,
      criteriaCount: 6,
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

export async function openCurrentStepFromStages(page: Page) {
  await page.locator('#stage-open-step').click();
  await expect(page.getByTestId('step-modal')).toBeVisible();
}

export async function openMapTab(page: Page) {
  await page.getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
}

export async function startRoute(page: Page) {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await expect(page.getByTestId('q0-screen')).toBeVisible();
  await expect(page.getByText('Подходит ли маршрут вашей ситуации?')).toBeVisible();
  await page.getByRole('radio', { name: /Профилактическое знакомство или ситуацию уже оценил ветеринар/ }).check();
  await page.getByRole('button', { name: /^Продолжить/ }).click();
  await expect(page.getByText('Нет ли сейчас причины срочно обратиться за помощью?')).toBeVisible();
  await page.getByRole('radio', { name: /Сейчас нет такой причины/ }).check();
  await page.getByRole('button', { name: /Подтвердить ответ/ }).click();
  const modal = page.getByTestId('step-modal');
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Уютный уголок' })).toBeVisible();
  return modal;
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
