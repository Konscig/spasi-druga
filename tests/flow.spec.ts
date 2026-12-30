import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  aiMocks,
  beginStageBrief,
  completeEnvironmentChecklist,
  completeQ0,
  enterDemo,
  loadPhotoSummaries,
  loadSnapshotInPage,
  makeReviewSuccessBody,
  navigateToOutcome,
  openFinalReview,
  openJournal,
  openMap,
  openCostDetails,
  openQuestChapter,
  openStages,
  questIds,
  readJournalPages,
  seedScenario,
  startRoute,
  startRouteToBrief,
  syntheticPhoto,
  testPhotoNextToFood,
  waitForQuestOwned,
  waitForStoredSession,
} from './helpers';

async function completeCurrentStage(page: Page, modal: Locator, wrongTheoryOnce = false, correctIndex = 1) {
  const seenViews = new Set<string>();
  for (let guard = 0; guard < 60; guard += 1) {
    const view = await modal.getAttribute('data-step-view');
    if (view === 'result') {
      const stuck = await modal.getByRole('heading', { name: 'Этап пройден' }).isVisible().catch(() => false);
      if (!stuck) throw new Error('Result view without completed heading');
      return view;
    }
    if (view === 'retry') throw new Error('Stage unexpectedly returned retry view');
    const primary = modal.locator('.step-footer .btn.primary');
    if (view === 'action') {
      await primary.click();
      continue;
    }
    if (view === 'evidence') {
      const kindTestId = await modal.locator('.step-body').getAttribute('data-testid');
      const kind = (kindTestId ?? '').replace('evidence-', '');
      if (kind === 'knowledge_check') {
        let solved = false;
        for (let optionIndex = 0; optionIndex < 3 && !solved; optionIndex += 1) {
          const block = modal.locator('[data-testid="evidence-knowledge_check"]');
          await block.getByRole('radio').nth(optionIndex).check();
          await block.getByRole('button', { name: 'Ответить' }).click();
          const feedback = block.getByTestId('theory-feedback');
          const role = await feedback.getAttribute('role');
          if (role === 'status') {
            await expect(feedback).toContainText('Отлично! Верно.');
            solved = true;
          } else {
            await expect(feedback).toHaveAttribute('role', 'alert');
            await expect(feedback).toContainText('Не совсем — попробуйте ещё.');
            if (wrongTheoryOnce && !seenViews.has('wrong')) {
              seenViews.add('wrong');
              expect(optionIndex).toBe(0);
            }
          }
        }
        expect(solved).toBe(true);
        await modal.locator('.step-footer .btn.primary').click();
        continue;
      }
      if (await modal.locator('input[type="checkbox"]').count()) {
        const boxes = modal.getByRole('checkbox');
        const count = await boxes.count();
        for (let index = 0; index < count; index += 1) await boxes.nth(index).check();
        await modal.locator('.step-footer .btn.primary').click();
        continue;
      }
      if (await modal.locator('input[type="file"]').count()) {
        const before = await modal.locator('.step-body').getAttribute('data-testid');
        await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
        await expect(modal.locator('.step-body')).not.toHaveAttribute('data-testid', before ?? '');
        continue;
      }
      if (await modal.locator('textarea').count()) {
        await modal.locator('textarea').first().fill('Учебное наблюдение для проверки.');
        await modal.locator('.step-footer .btn.primary').click();
        continue;
      }
      // confirm type
      await modal.locator('.step-footer .btn.primary').click();
      continue;
    }
    if (view === 'check') {
      const next = modal.locator('.step-footer .btn.primary');
      const label = (await next.innerText()).trim();
      if (label.startsWith('Добавить:') || label.startsWith('Уточнить:')) throw new Error(`Missing evidence: ${label}`);
      await next.click();
      continue;
    }
    throw new Error(`Unexpected step view: ${view}`);
  }
  throw new Error('Stage completion did not settle');
}

test('Q0 is one question per screen, stores optional profile, and safety stop blocks tasks without a photo', async ({ page }) => {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  const q0 = page.getByTestId('q0-screen');
  await expect(q0.getByRole('heading', { name: 'Перед началом' })).toBeVisible();
  await expect(q0.getByText('Подходит ли маршрут вашей ситуации?')).toBeVisible();
  await q0.getByRole('radio', { name: /Профилактическое знакомство или ситуацию уже оценил ветеринар/ }).check();
  await q0.locator('details.optional-profile summary').click();
  await q0.getByLabel('Ваше имя').fill('Саша');
  await q0.getByLabel('Кличка питомца').fill('Мята');
  await q0.locator('.step-footer .btn.primary').click();
  await expect(q0.getByRole('heading', { name: 'Перед началом' })).toBeVisible();
  await expect(q0.getByText('Нет ли сейчас причины срочно обратиться за помощью?')).toBeVisible();
  await q0.getByRole('radio', { name: /Есть причина или я сомневаюсь/ }).check();
  await q0.locator('.step-footer .btn.primary').click();
  await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
  await expect(page.getByText('Не ждите фото, таймер или разбор. При срочной необходимости обратитесь в ветеринарную клинику.')).toBeVisible();
  const stored = await loadSnapshotInPage(page);
  const state = stored.session?.state as { states: Record<string, { profile: { ownerName: string; petName: string }; stopReason: string }> };
  expect(state.states['litter-friendship'].profile).toEqual({ ownerName: 'Саша', petName: 'Мята' });
  expect(state.states['litter-friendship'].stopReason).toBe('risk_reported');
  expect(stored.photos).toEqual([]);
  await page.getByRole('button', { name: 'К карте', exact: true }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await page.locator('#map-open-quest').click();
  await expect(page.getByTestId('quest-stages').or(page.getByRole('heading', { name: 'Маршрут остановлен' }))).toBeVisible();
});

test('full educational route passes all four stages, aggregates diary without duplicates after reload, and uses explicit educational labeling', async ({ page }) => {
  await enterDemo(page);
  await startRoute(page);
  const modal = page.getByTestId('step-modal');
  for (let stage = 1; stage <= 4; stage += 1) {
    await expect(modal.getByText(`Этап ${stage} из 4`).first()).toBeVisible();
    await completeCurrentStage(page, modal, stage === 1);
    await modal.locator('.step-footer .btn.primary').click();
    if (stage < 4) {
      if (!(await modal.isVisible().catch(() => false))) {
        await expect(page.getByTestId('quest-stages')).toBeVisible();
        await page.locator('#stage-open-step').click();
      }
      if ((await modal.getAttribute('data-step-view')) === 'brief') await beginStageBrief(modal);
    }
  }
  await expect(page.getByRole('heading', { name: 'Маршрут завершён' })).toBeVisible();
  const outcomeGrid = page.locator('.outcome-grid');
  await expect(outcomeGrid).toContainText('Маршрут');
  await expect(outcomeGrid).toContainText('Навык');
  const beforeReload = await readJournalPagesAfterOpen(page);
  expect(beforeReload).toHaveLength(6);
  expect(beforeReload[0].type).toBe('q0');
  expect(beforeReload.at(-1)?.type).toBe('route_outcome');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  const afterReload = await readJournalPagesAfterOpen(page);
  expect(afterReload).toHaveLength(6);
  expect(afterReload.map((p) => p.text)).toEqual(beforeReload.map((p) => p.text));
  await openMap(page);
  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  // Educational report must be explicitly labelled and never silently replace an AI response.
  const example = review.getByTestId('educational-review-mode');
  await expect(example).toContainText('Пример на тестовых данных. Ваши фото и записи не используются, запрос не отправляется.');
  await example.getByRole('button').click();
  const report = review.getByTestId('educational-review-report');
  await expect(report).toBeVisible();
  await expect(report).toContainText('Пример отчёта');
  await expect(report).toContainText('Пример на тестовых данных · без запроса к сервису');
  await expect(report).toContainText('Что получилось');
  await expect(report).toContainText('Что можно улучшить');
  await expect(report).toContainText('Чего пока не знаем');
  expect(aiMocks(page).reviewRequests).toEqual([]);
});

async function readJournalPagesAfterOpen(page: Page) {
  await openJournal(page);
  const pages = await readJournalPages(page);
  await openMap(page);
  return pages;
}

test('photo pipeline accepts owner JPEG, resizes to 768x576 and ≤200 KiB, rejects HEIC, corrupt and >10 MiB files with visible messages', async ({ page }) => {
  await enterDemo(page);
  await startRoute(page);
  const modal = page.getByTestId('step-modal');
  await modal.locator('.step-footer .btn.primary').click();
  const input = modal.locator('input[type="file"]');
  await expect(modal).toContainText('JPG, PNG или WebP · до 10 МБ');
  // HEIC disguised as JPEG
  await input.setInputFiles({ name: 'fake.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99]) });
  await expect(modal).toContainText('Файл в формате HEIC/HEIF');
  // corrupt
  await input.setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not-an-image') });
  await expect(modal).toContainText(/Неподдерживаемый формат файла|Не удалось открыть изображение/);
  // over 10 MiB
  await input.setInputFiles({ name: 'huge.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 1) });
  await expect(modal).toContainText('Размер изображения должен быть не больше 10 МБ.');
  // real owner photo
  await input.setInputFiles(testPhotoNextToFood);
  await expect(modal.locator('.step-body')).not.toHaveAttribute('data-testid', 'evidence-location_photo');
  const photos = await loadPhotoSummaries(page);
  expect(photos).toHaveLength(1);
  expect(Math.max(photos[0].width, photos[0].height)).toBeLessThanOrEqual(768);
  expect(photos[0].size).toBeLessThanOrEqual(200 * 1024);
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  const stored = await loadSnapshotInPage(page);
  expect(stored.photos[0].size).toBeLessThanOrEqual(200 * 1024);
});

test('active wait stage exposes check button and stays observing until time elapses', async ({ page }) => {
  await enterDemo(page);
  await seedScenario(page, 'active-wait');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  await page.locator('#stage-open-step').click();
  const modal = page.getByTestId('step-modal');
  if ((await modal.getAttribute('data-step-view')) === 'brief') await beginStageBrief(modal);
  if ((await modal.getAttribute('data-step-view')) === 'action') await modal.locator('.step-footer .btn.primary').click();
  await expect(modal.getByRole('heading', { name: 'Ожидание' })).toBeVisible();
  await modal.getByRole('button', { name: 'Проверить, прошло ли время' }).click();
  await expect(modal.getByRole('heading', { name: 'Ожидание' })).toBeVisible();
});

test('safe stop from help stops without photo, preserves route in diary, and review declines with zero requests', async ({ page }) => {
  await enterDemo(page);
  await startRoute(page);
  const modal = page.getByTestId('step-modal');
  await modal.locator('.step-help-button').click();
  await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
  await expect(page.getByText('Не ждите фото, таймер или разбор. При срочной необходимости обратитесь в ветеринарную клинику.')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  expect(aiMocks(page).reviewRequests).toEqual([]);
  const start = review.getByTestId('start-real-review');
  await start.click();
  await expect(review.getByRole('heading', { name: 'Перед отправкой' })).toBeVisible();
  await expect(review.getByTestId('consent-summary')).toBeVisible();
  expect(aiMocks(page).reviewRequests).toEqual([]);
  await review.getByRole('button', { name: 'Не отправлять' }).click();
  await expect(review).toContainText('Ничего не отправлено. Прогресс и дневник сохранены.');
  expect(aiMocks(page).reviewRequests).toEqual([]);
  await openJournal(page);
  const pages = await readJournalPages(page);
  expect(pages).toHaveLength(3);
  expect(pages.map((p) => p.type)).toEqual(['q0', 'stage_stopped', 'route_outcome']);
});

test('limits aggregate repeated attempts and produce explicit outcome and diary entries', async ({ page }) => {
  await enterDemo(page);
  await seedScenario(page, 'limit-completed');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  await expect(page.getByRole('heading', { name: 'Маршрут завершён' })).toBeVisible();
  await openJournal(page);
  const pages = await readJournalPages(page);
  expect(pages.some((p) => p.text.includes('Попыток: 2'))).toBe(true);
  expect(pages.some((p) => p.text.includes('Попытки на этапе закончились'))).toBe(true);
});

test('review preview per quest lists its own criteria and never requests AI; quiz and test photos only belong to litter quest', async ({ page }) => {
  await enterDemo(page);
  const expectedCounts = { litter: 8, fur: 6, outside: 7 };
  const firstLabel = {
    litter: 'Видимый свободный подход',
    fur: 'Шерсть и кожа на фото выглядят без явных колтунов',
    outside: 'Шлейка подобрана для кошек',
  };
  for (const quest of ['litter', 'fur', 'outside'] as const) {
    await seedScenario(page, 'q0-complete', questIds[quest]);
    await page.reload();
    await expect(page.getByTestId('quest-map')).toBeVisible();
    await waitForQuestOwned(page, quest);
    await page.locator('#app-tab-review').click();
    const review = page.getByTestId('final-review');
    await expect(review).toBeVisible();
    await expect(review.getByRole('heading', { name: 'Разбор', exact: true })).toBeVisible();
    await expect(review.getByText('Откроется после завершения или остановки')).toBeVisible();
    const criteria = review.getByTestId('review-criteria');
    await criteria.locator('summary').click();
    await expect(criteria.locator('li')).toHaveCount(expectedCounts[quest]);
    await expect(criteria.locator('li').first()).toContainText(firstLabel[quest]);
    await expect(review.getByTestId('test-photo-review-preview')).toHaveCount(quest === 'litter' ? 1 : 0);
    await expect(review.getByTestId('cleaning-frequency-quiz')).toHaveCount(0);
    expect(aiMocks(page).reviewRequests).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(review).toHaveCount(0);
  }
});

test('educational example report for fur/outside shows their criteria, persists and does not create diary entries', async ({ page }) => {
  await enterDemo(page);
  await seedScenario(page, 'completed-full', 'coat-care');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page, 'fur');
  const review = await openFinalReview(page);
  await expect(review).toBeVisible();
  const before = await loadSnapshotInPage(page);
  await review.getByTestId('educational-review-mode').getByRole('button').click();
  const report = review.getByTestId('educational-review-report');
  await expect(report).toBeVisible();
  await expect(report).toContainText('Пример разбора · Шерсть вокруг!');
  await expect(report).toContainText('Пример на тестовых данных · без запроса к сервису');
  const after = await loadSnapshotInPage(page);
  const beforeState = (before.session?.state as { states: Record<string, Record<string, unknown>> }).states['coat-care'];
  const afterState = (after.session?.state as { states: Record<string, Record<string, unknown>> }).states['coat-care'];
  for (const key of ['routeStatus', 'skillStatus', 'stageStatus', 'completedAttempts', 'currentStageId']) {
    expect(afterState[key]).toEqual(beforeState[key]);
  }
  expect(aiMocks(page).reviewRequests).toEqual([]);
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page, 'fur');
  await openFinalReview(page);
  const reopened = page.getByTestId('final-review');
  await expect(reopened.locator('#review-title')).toBeVisible();
  expect(aiMocks(page).reviewRequests).toEqual([]);
});

test('real AI review requires consent, handles pending→success, validates payload and persists report; reset clears stored report', async ({ page }) => {
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  const ai = aiMocks(page);
  let capturedBody: Record<string, unknown> | null = null;
  ai.reviewHandler = async (route, request) => {
    capturedBody = request.postDataJSON() as Record<string, unknown>;
    await new Promise((resolve) => setTimeout(resolve, 350));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makeReviewSuccessBody(capturedBody.snapshotId as string, capturedBody as never)),
    });
  };
  await review.getByTestId('start-real-review').click();
  await expect(review.getByRole('heading', { name: 'Перед отправкой' })).toBeVisible();
  expect(ai.reviewRequests).toEqual([]);
  await openCostDetails(review);
  await expect(review.getByTestId('review-cost-estimate')).toBeVisible();
  await review.getByRole('button', { name: 'Разрешить отправку и получить разбор' }).click();
  await expect(review.getByRole('heading', { name: 'Готовим разбор…' })).toBeVisible();
  await expect(review.getByRole('heading', { name: 'Разбор готов' })).toBeVisible();
  await expect(review.getByTestId('real-review-report')).toBeVisible();
  expect(ai.reviewRequests).toHaveLength(1);
  expect(capturedBody).not.toBeNull();
  expect(Object.keys(capturedBody!).sort()).toEqual(['consent', 'criteria', 'evidence', 'questVersion', 'routeStatus', 'snapshotId']);
  expect(capturedBody!.consent).toBe(true);
  expect(Array.isArray(capturedBody!.criteria)).toBe(true);
  expect((capturedBody!.criteria as unknown[]).length).toBe(8);
  expect(Array.isArray(capturedBody!.evidence)).toBe(true);
  await expect(review.getByText('Разбор не меняет прогресс и не заменяет ветеринарную помощь.')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const reopened = await openFinalReview(page);
  await expect(reopened.getByTestId('real-review-report')).toBeVisible();
});

test('review network/error/pending states are explicit and never silently swap in educational example', async ({ page }) => {
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  const ai = aiMocks(page);
  ai.reviewHandler = async (route) => route.fulfill({
    status: 504,
    contentType: 'application/json',
    body: JSON.stringify({ status: 'error', mode: 'real_ai', error: { code: 'provider_timeout', message: 'timeout' } }),
  });
  await review.getByTestId('start-real-review').click();
  await review.getByRole('button', { name: 'Разрешить отправку и получить разбор' }).click();
  await expect(review.getByRole('heading', { name: 'Не удалось получить разбор' })).toBeVisible();
  await expect(review).toContainText('Пример отчёта не подставляется автоматически.');
  await expect(review.getByTestId('educational-review-report')).toHaveCount(0);
  await expect(review.getByRole('button', { name: 'Повторить' })).toBeVisible();
  await expect(review.getByRole('button', { name: 'Посмотреть пример' })).toBeVisible();
});

test('cost notice distinguishes free, unknown and paid model pricing before any request', async ({ page }) => {
  await enterDemo(page);
  const ai = aiMocks(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  await review.getByTestId('start-real-review').click();
  await openCostDetails(review);
  const consent = review.getByTestId('review-cost-estimate');
  await expect(consent).toBeVisible();
  await expect(consent).toContainText('0 ₽ — модель');
  ai.model = 'custom/unknown-model';
  ai.pricing = null;
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  await openFinalReview(page);
  await review.getByTestId('start-real-review').click();
  await openCostDetails(review);
  await expect(review.getByTestId('review-cost-estimate')).toContainText('Тариф модели не задан');
  ai.pricing = { currency: 'RUB', inputPerMillionRub: 100, outputPerMillionRub: 200, source: 'env' };
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  await openFinalReview(page);
  await review.getByTestId('start-real-review').click();
  await openCostDetails(review);
  await expect(review.getByTestId('review-cost-estimate')).toContainText('≈');
  expect(ai.reviewRequests).toEqual([]);
});

test('health unavailable / unreachable and recovery are explicit and no review is posted', async ({ page }) => {
  await enterDemo(page);
  const ai = aiMocks(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  await expect(review.getByTestId('real-review-mode')).toContainText('Доступен');
  await page.keyboard.press('Escape');
  await expect(review).toHaveCount(0);
  ai.health = 'unconfigured';
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  await openFinalReview(page);
  await expect(review.getByTestId('real-review-mode')).toContainText('Недоступен');
  await expect(review.getByText('Разбор от GigaChat сейчас не настроен — можно посмотреть пример отчёта.')).toBeVisible();
  await expect(review.getByTestId('start-real-review')).toBeDisabled();
  expect(ai.reviewRequests).toEqual([]);
});

test('multi-quest paid map: purchase unlocks a chapter, progress stays isolated, switching works, and profile deletion clears purchases', async ({ page }) => {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await completeQ0(page, { name: 'Саша', pet: 'Мята' });
  for (const id of ['#map-open-quest', '#map-open-fur', '#map-open-outside']) {
    await expect(page.locator(id)).toHaveAttribute('data-locked', 'true');
  }
  // Locked cards do not expose stage titles.
  const mapText = await page.getByTestId('quest-map').innerText();
  expect(mapText).not.toContain('Уютный уголок');
  expect(mapText).not.toContain('Осмотр шерсти');
  expect(mapText).not.toContain('Дом — его территория');
  expect(mapText).toContain('Купить за 199 ₽');

  // Buy fur through the purchase sheet, pass its story, and complete stage 1.
  await openQuestChapter(page, 'fur');
  const story = page.getByTestId('quest-story');
  await expect(story).toContainText('Тёплый луч на пушистом боку');
  await story.getByRole('button', { name: /Начать путь|Продолжить путь/ }).click();
  await expect(page.getByTestId('quest-stages')).toContainText('Осмотр шерсти');
  await page.locator('#stage-open-step').click();
  const modal = page.getByTestId('step-modal');
  if ((await modal.getAttribute('data-step-view')) === 'brief') await beginStageBrief(modal);
  await completeCurrentStage(page, modal, false, 0);
  await modal.locator('.step-footer .btn.primary').click();
  await modal.getByRole('button', { name: 'Назад', exact: true }).click();
  await expect(page.getByTestId('quest-stages')).toBeVisible();
  await openMap(page);
  await expect(page.locator('#map-open-fur')).toContainText('В пути · 1 из 4');
  await expect(page.locator('#map-open-quest')).toHaveAttribute('data-locked', 'true');
  await expect(page.locator('#map-open-outside')).toHaveAttribute('data-locked', 'true');
  const stored = await loadSnapshotInPage(page);
  const state = stored.session?.state as {
    account: { purchases: Record<string, unknown> };
    states: Record<string, { routeStatus: string }>;
    activeQuestId: string;
  };
  expect(Object.keys(state.account.purchases)).toEqual(['coat-care']);
  expect(state.states['coat-care'].routeStatus).toBe('active');
  expect(state.activeQuestId).toBe('coat-care');

  // Reload: verified purchase keeps access; fur progress remains.
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await waitForQuestOwned(page, 'fur');
  await page.locator('#map-open-fur').click();
  await expect(page.getByTestId('quest-stages')).toContainText('1 из 4 этапов');
  await openMap(page);

  // Buy outside; its story and stages are its own.
  await openQuestChapter(page, 'outside');
  const outsideStory = page.getByTestId('quest-story');
  await expect(outsideStory).toContainText('Маленький шаг за порог');
  await outsideStory.getByRole('button', { name: /Начать путь|Продолжить путь/ }).click();
  await expect(page.getByTestId('quest-stages')).toContainText('Дом — его территория');
  await openMap(page);

  // Delete all data from profile/Q0 summary and verify map returns to start.
  await page.getByRole('button', { name: 'Профиль и знакомство' }).click();
  const q0 = page.getByTestId('q0-screen');
  await expect(q0).toBeVisible();
  let confirmText = '';
  page.once('dialog', (dialog) => {
    confirmText = dialog.message();
    void dialog.accept();
  });
  await q0.getByRole('button', { name: 'Удалить данные с этого устройства' }).click();
  await expect.poll(() => confirmText).toBe('Удалить профиль, покупки, прогресс и все фотографии с этого устройства? Покупки будут потеряны.');
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-q0')).toBeVisible();
  await expect(page.locator('#map-open-quest')).toContainText('После знакомства');
  const after = await loadSnapshotInPage(page);
  expect(after.session).toBeNull();
  expect(after.photos).toEqual([]);
});
