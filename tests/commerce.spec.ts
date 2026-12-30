import { expect, test } from '@playwright/test';
import {
  aiMocks,
  beginStageBrief,
  completeQ0,
  enterDemo,
  loadSnapshotInPage,
  navigateToOutcome,
  openCostDetails,
  openFinalReview,
  openMap,
  openQuestChapter,
  seedScenario,
  waitForQuestOwned,
} from './helpers';

const LOCKED_STAGE_TITLES = ['Уютный уголок', 'Подходящий лоток', 'Осмотр шерсти', 'Своя расчёска', 'Дом — его территория', 'Шлейка по фигуре'];
const LOCKED_CRITERIA_TITLES = ['Видимый свободный подход', 'Шерсть и кожа на фото', 'Шлейка подобрана для кошек'];

test('locked chapters are blurred, hide paid content, and review/journal stay closed until purchase', async ({ page }) => {
  await enterDemo(page);
  // Before Q0 chapters are not for sale yet and lead to the free introduction.
  await page.locator('#map-open-fur').click();
  await expect(page.getByTestId('q0-screen')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#map-open-q0').click();
  await completeQ0(page);
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.getByTestId('quest-story')).toHaveCount(0);

  for (const id of ['#map-open-quest', '#map-open-fur', '#map-open-outside']) {
    await expect(page.locator(id)).toHaveAttribute('data-locked', 'true');
    await expect(page.locator(id)).toContainText('Купить за 199 ₽');
  }
  const mapText = await page.getByTestId('quest-map').innerText();
  for (const text of [...LOCKED_STAGE_TITLES, ...LOCKED_CRITERIA_TITLES, 'Осмотр шерсти и кожи', 'Первые штрихи']) {
    expect(mapText).not.toContain(text);
  }
  const filter = await page.locator('.chapter.is-locked .chapter-art').first().evaluate((element) => getComputedStyle(element).filter);
  expect(filter).toContain('blur');

  await page.locator('#app-tab-review').click();
  const review = page.getByTestId('final-review');
  await expect(review).toBeVisible();
  await expect(review).toContainText('Доступен после покупки');
  await expect(review.getByTestId('review-criteria')).toHaveCount(0);
  await expect(review.getByTestId('test-photo-review-preview')).toHaveCount(0);
  for (const text of LOCKED_CRITERIA_TITLES) {
    expect(await review.innerText()).not.toContain(text);
  }

  await page.getByRole('button', { name: 'Дневник', exact: true }).click();
  await expect(page.getByTestId('journal-locked')).toBeVisible();
  await expect(page.getByTestId('journal')).toHaveCount(0);
});

test('purchase sends only questId/accountId/confirm, unlocks the chapter, survives reload, and is shown in the profile', async ({ page }) => {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await completeQ0(page, { name: 'Саша', pet: 'Мята' });
  const ai = aiMocks(page);
  await page.locator('#map-open-fur').click();
  const sheet = page.getByTestId('purchase-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('purchase-price')).toHaveText('199 ₽');
  await expect(sheet).toContainText('Демо-оплата: реальные деньги не списываются, данные карты не запрашиваются.');
  await expect(sheet.locator('input')).toHaveCount(0);

  // Two synchronous clicks must still create a single checkout request.
  await sheet.getByTestId('purchase-confirm').evaluate((button) => {
    const element = button as HTMLButtonElement;
    element.click();
    element.click();
  });
  await expect(sheet.getByTestId('purchase-start')).toBeVisible();
  expect(ai.checkoutRequests).toHaveLength(1);
  const body = ai.checkoutRequests[0].body as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(['accountId', 'confirm', 'questId']);
  expect(body).toMatchObject({ questId: 'coat-care', confirm: true });
  expect(String(body.accountId)).toMatch(/^[A-Za-z0-9_-]{16,64}$/);

  await sheet.getByTestId('purchase-start').click();
  const story = page.getByTestId('quest-story');
  await expect(story).toContainText('Тёплый луч на пушистом боку');
  await story.getByRole('button', { name: /Начать путь/ }).click();
  await expect(page.getByTestId('quest-stages')).toContainText('Осмотр шерсти');
  await page.locator('.back-button').click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-fur')).not.toHaveAttribute('data-locked', 'true');
  await expect(page.locator('#map-open-quest')).toHaveAttribute('data-locked', 'true');

  const snapshot = await loadSnapshotInPage(page);
  const state = snapshot.session?.state as {
    account: { id: string; purchases: Record<string, { amountRub: number; token: string; questId: string }> };
  };
  expect(Object.keys(state.account.purchases)).toEqual(['coat-care']);
  expect(state.account.purchases['coat-care'].amountRub).toBe(199);
  expect(state.account.purchases['coat-care'].token.length).toBeGreaterThan(20);

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await waitForQuestOwned(page, 'fur');
  await expect(page.locator('#map-open-fur')).toContainText('Куплен');
  await page.getByRole('button', { name: 'Профиль и знакомство' }).click();
  const profile = page.getByTestId('q0-screen');
  await expect(profile).toContainText('Покупки');
  await expect(profile).toContainText('Шерсть вокруг! — 199 ₽');
  await expect(profile).not.toContainText('Дружба с лотком — 199 ₽');
});

test('tampered or unverifiable purchases stay locked and never expose the quest or start a review', async ({ page }) => {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await completeQ0(page);
  await openQuestChapter(page, 'fur');
  await openMap(page);

  // Forge the stored token: local schema passes, server verification fails.
  await page.evaluate(async () => {
    const { loadSnapshot, saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const snapshot = await loadSnapshot();
    const state = snapshot.session!.state as {
      account: { purchases: Record<string, { token: string }> };
    };
    state.account.purchases['coat-care'].token = 'forged.token';
    await saveSnapshot(snapshot.session!, snapshot.photos);
  });
  const ai = aiMocks(page);
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-fur')).toHaveAttribute('data-locked', 'true');
  await expect(page.locator('#map-open-fur')).toContainText('Покупка не подтверждена');
  await expect.poll(() => ai.verifyRequests.length).toBeGreaterThan(0);
  // Stored tampering must not leak review criteria or journal content.
  await page.locator('#map-open-fur').click();
  const sheet = page.getByTestId('purchase-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('purchase-error')).toContainText('Покупка не подтверждена');
  await expect(sheet.getByTestId('purchase-start')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  // Verification server unavailable: safe failure and explicit retry.
  await seedScenario(page, 'q0-complete', 'coat-care');
  ai.verifyMode = 'server_error';
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-fur')).toHaveAttribute('data-locked', 'true');
  await expect(page.locator('#map-open-fur')).toHaveAttribute('data-locked', 'true');
  await page.locator('#map-open-fur').click();
  await expect(page.getByTestId('purchase-sheet').getByTestId('purchase-error')).toContainText('Не удалось проверить покупку');
  await expect(page.getByTestId('purchase-start')).toHaveCount(0);
  ai.verifyMode = 'ok';
  await page.getByTestId('purchase-sheet').getByTestId('purchase-confirm').click();
  await expect(page.getByTestId('purchase-start')).toBeVisible();
  await expect(page.getByTestId('purchase-sheet')).toContainText('Квест открыт');
});

test('checkout failure leaves the quest locked, shows an explicit error, and retry succeeds', async ({ page }) => {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await completeQ0(page);
  const ai = aiMocks(page);
  ai.checkoutMode = 'server_error';
  await page.locator('#map-open-outside').click();
  const sheet = page.getByTestId('purchase-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByTestId('purchase-confirm').click();
  await expect(sheet.getByTestId('purchase-error')).toBeVisible();
  await expect(sheet.getByTestId('purchase-start')).toHaveCount(0);
  expect(ai.checkoutRequests).toHaveLength(1);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#map-open-outside')).toHaveAttribute('data-locked', 'true');
  const snapshot = await loadSnapshotInPage(page);
  const state = snapshot.session?.state as { account: { purchases: Record<string, unknown> } };
  expect(state.account.purchases).toEqual({});

  ai.checkoutMode = 'ok';
  await page.locator('#map-open-outside').click();
  await page.getByTestId('purchase-sheet').getByTestId('purchase-confirm').click();
  await expect(page.getByTestId('purchase-sheet').getByTestId('purchase-start')).toBeVisible();
});

test('outside quest honest decline: "did not go" saves a known answer, completes the route without forcing a walk, and saves evidence', async ({ page }) => {
  await enterDemo(page);
  await seedScenario(page, 'active-l4', 'outdoor-safety');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await waitForQuestOwned(page, 'outside');
  await openQuestChapter(page, 'outside');
  const story = page.getByTestId('quest-story');
  if (await story.isVisible().catch(() => false)) {
    await story.getByRole('button', { name: /Начать путь|Продолжить путь/ }).click();
  }
  await expect(page.getByTestId('quest-stages')).toContainText('Первый выход');
  await page.locator('#stage-open-step').click();
  const modal = page.getByTestId('step-modal');
  if ((await modal.getAttribute('data-step-view')) === 'brief') await beginStageBrief(modal);
  await modal.locator('.step-footer .btn.primary').click();

  await expect(modal.getByRole('radio', { name: 'Выходили на улицу' })).toBeVisible();
  await modal.getByRole('radio', { name: 'Не выходили — решили не ходить' }).check();
  await modal.getByRole('button', { name: 'Сохранить', exact: true }).click();

  const observation = modal.getByRole('textbox');
  await expect(observation).toBeVisible();
  await observation.fill('Решили пока не выходить: котик пугается шума улицы.');
  await modal.getByRole('button', { name: 'Сохранить и далее' }).click();

  await modal.getByRole('radio', { name: /Спокойно взять на руки или посадить в переноску/ }).check();
  await modal.getByRole('button', { name: 'Ответить' }).click();
  await expect(modal.getByTestId('theory-feedback')).toContainText('Отлично! Верно.');
  await modal.getByRole('button', { name: 'Продолжить' }).click();

  await modal.getByRole('button', { name: 'Проверить этап' }).click();
  await expect(modal.getByRole('heading', { name: 'Этап пройден' })).toBeVisible();
  await modal.getByRole('button', { name: /К итогу/ }).click();
  await expect(page.getByRole('heading', { name: 'Маршрут завершён' })).toBeVisible();

  const snapshot = await loadSnapshotInPage(page);
  const state = snapshot.session?.state as {
    states: Record<string, { routeStatus: string; events: Array<{ type: string; data: Record<string, unknown> }> }>;
  };
  const outsideState = state.states['outdoor-safety'];
  expect(outsideState.routeStatus).toBe('completed');
  const outsideMark = outsideState.events.find((event) => event.type === 'evidence_recorded' && event.data.kind === 'outside_mark');
  expect(outsideMark?.data.value).toBe('Не выходили — решили не ходить');

  await page.locator('#open-review-button').click();
  const review = page.getByTestId('final-review');
  await review.getByTestId('educational-review-mode').getByRole('button').click();
  const report = review.getByTestId('educational-review-report');
  await expect(report).toBeVisible();
  await expect(report).toContainText('Пример разбора · На улице');
  await expect(report).toContainText('Шлейка подобрана для кошек');
});

test('risk reported in one quest stops other unfinished quests and outcome prioritises safety over review', async ({ page }) => {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await completeQ0(page);
  // Buy fur and leave it active.
  await openQuestChapter(page, 'fur');
  await expect(page.getByTestId('quest-story')).toBeVisible();
  await page.locator('.back-button').click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  // Buy litter and report risk from the step help action.
  await openQuestChapter(page, 'litter');
  await page.getByTestId('quest-story').getByRole('button', { name: /Начать путь/ }).click();
  await page.locator('#stage-open-step').click();
  const modal = page.getByTestId('step-modal');
  await expect(modal.getByTestId('stage-brief')).toBeVisible();
  await modal.locator('.step-help-button').click();
  await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
  await expect(page.locator('.safety-copy')).toContainText('Не ждите фото, таймер или разбор');
  const mapButton = page.locator('#outcome-map-button');
  const reviewButton = page.locator('#open-review-button');
  await expect(mapButton).toHaveClass(/primary/);
  await expect(reviewButton).not.toHaveClass(/primary/);
  await expect(reviewButton).toContainText('Разбор — по желанию');

  const snapshot = await loadSessionState(page);
  expect(snapshot.states['litter-friendship'].stopReason).toBe('risk_reported');
  expect(snapshot.states['coat-care'].stopReason).toBe('risk_reported');
  expect(snapshot.states['coat-care'].routeStatus).toBe('stopped');

  await mapButton.click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  const furCard = page.locator('#map-open-fur');
  await expect(furCard).toContainText('Остановлен');
  await expect(furCard).toContainText('Сначала позаботьтесь о питомце');
  await expect(furCard).not.toHaveAttribute('data-locked', 'true');
  await page.locator('#map-open-fur').click();
  await expect(page.getByTestId('quest-stages')).toBeVisible();
  await expect(page.locator('#stage-open-step')).toHaveCount(0);
  await page.getByRole('button', { name: /Итог маршрута/ }).click();
  await expect(page.locator('.safety-copy')).toContainText('Не ждите фото, таймер или разбор');
});

test('consent shows the exact outgoing records, has no phantom selection, and keeps technical details collapsed', async ({ page }) => {
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  const ai = aiMocks(page);
  await review.getByTestId('start-real-review').click();
  const summary = review.getByTestId('consent-summary');
  await expect(summary).toBeVisible();
  const summaryText = await summary.innerText();
  expect(summaryText).toContain('Будут отправлены');
  expect(summaryText).toContain('ev-photo-1.png');
  expect(summaryText).toContain('Записи');
  expect(summaryText).toContain('Фото');
  expect(summaryText).toContain('Учебная запись для проверки интерфейса');
  expect(await review.innerText()).not.toContain('Всё, что вы не отмечали');
  await expect(review.getByTestId('review-cost-estimate')).toBeHidden();
  await openCostDetails(review);
  await expect(review.getByTestId('review-cost-estimate')).toBeVisible();
  expect(ai.reviewRequests).toEqual([]);
});

test('switching quests while a review request is pending keeps the result for the original quest', async ({ page }) => {
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  const ai = aiMocks(page);
  ai.reviewHandler = async (route, request) => {
    const body = request.postDataJSON() as { snapshotId: string };
    await new Promise((resolve) => setTimeout(resolve, 700));
    const { makeReviewSuccessBody } = await import('./helpers');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makeReviewSuccessBody(body.snapshotId, body as never)),
    });
  };
  await review.getByTestId('start-real-review').click();
  await review.getByRole('button', { name: 'Разрешить отправку и получить разбор' }).click();
  await expect(review.getByRole('heading', { name: 'Готовим разбор…' })).toBeVisible();

  // Leave for another chapter while the request is in flight.
  await page.getByRole('button', { name: 'Карта', exact: true }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await waitForQuestOwned(page, 'fur');
  await page.locator('#map-open-fur').click();
  const furStory = page.getByTestId('quest-story');
  if (await furStory.isVisible().catch(() => false)) {
    await furStory.locator('.back-button').click();
  }
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await page.locator('#map-open-quest').click();
  await expect(page.getByTestId('quest-stages')).toBeVisible();
  await page.getByRole('button', { name: /Итог маршрута/ }).click();
  await page.locator('#open-review-button').click();
  const reviewAgain = page.getByTestId('final-review');
  await expect(reviewAgain).toBeVisible();
  await expect(reviewAgain.getByRole('heading', { name: 'Разбор готов' })).toBeVisible();
  await expect(reviewAgain.getByTestId('real-review-report')).toBeVisible();
  await expect(reviewAgain.getByText('Не удалось получить разбор')).toHaveCount(0);
  expect(ai.reviewRequests).toHaveLength(1);

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page, 'litter');
  const reopened = await openFinalReview(page);
  await expect(reopened.getByTestId('real-review-report')).toBeVisible();
  expect(ai.reviewRequests).toHaveLength(1);
});

test('owned quest switcher in review and journal changes the chapter without mixing content', async ({ page }) => {
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  const switcher = review.locator('.chapter-switch');
  await expect(switcher).toBeVisible();
  await expect(switcher.getByRole('button')).toHaveCount(3);
  await switcher.getByRole('button', { name: 'Шерсть вокруг!' }).click();
  await expect(review).toContainText('Шерсть вокруг!');
  await expect(review.getByTestId('review-criteria')).toBeVisible();
  await review.getByTestId('review-criteria').locator('summary').click();
  await expect(review.getByTestId('review-criteria')).toContainText('Шерсть и кожа на фото');
  await expect(review.getByTestId('real-review-mode')).toHaveCount(0);
  await review.locator('.chapter-switch').getByRole('button', { name: 'Дружба с лотком' }).click();
  await expect(review.getByTestId('real-review-mode')).toBeVisible();

  await page.getByRole('button', { name: 'Дневник', exact: true }).click();
  const journal = page.getByTestId('journal');
  await expect(journal).toBeVisible();
  await expect(page.locator('.chapter-switch')).toBeVisible();
  await page.locator('.chapter-switch').getByRole('button', { name: 'Шерсть вокруг!' }).click();
  await expect(page.getByTestId('journal')).toContainText('Шерсть вокруг!');
  await page.locator('.chapter-switch').getByRole('button', { name: 'Дружба с лотком' }).click();
  await expect(page.locator('.album-page-counter')).toContainText('из 6');
});

async function loadSessionState(page: import('@playwright/test').Page) {
  const snapshot = await loadSnapshotInPage(page);
  return snapshot.session?.state as {
    states: Record<string, { routeStatus: string; stopReason: string | null; events: Array<{ type: string; data: Record<string, unknown> }> }>;
  };
}
