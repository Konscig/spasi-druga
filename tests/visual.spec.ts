import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  enterDemo,
  expectNoHorizontalOverflow,
  openCurrentStepFromStages,
  openJournal,
  openStages,
  seedScenario,
  startRoute,
  syntheticPhoto,
} from './helpers';

const screenshotDirectory = process.env.S9_SCREENSHOT_DIR;

async function capture(page: Page, name: string) {
  if (!screenshotDirectory) return;
  await page.waitForTimeout(250);
  await page.screenshot({ path: resolve(screenshotDirectory, name), fullPage: true });
}

test('keeps map, stages, Q0, step, outcome and review within one viewport on desktop, mobile, 320 px and 200% zoom', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await enterDemo(page);
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const desktopFrame = await page.locator('.phone-frame').boundingBox();
  expect(desktopFrame).not.toBeNull();
  expect(Math.round(desktopFrame!.width)).toBe(390);
  expect(Math.round(desktopFrame!.height)).toBe(844);
  await capture(page, 's9-map-desktop.png');

  await openStages(page);
  await expect(page.getByText('Сначала пройдите Знакомство.')).toBeVisible();
  await expect(page.locator('.map-node-locked button, .map-node-locked [tabindex], .map-node-locked a')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Назад к карте пути' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-quest')).toBeFocused();

  await seedScenario(page, 'active-l2');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  const lockedStages = page.getByTestId('quest-stages').locator('.map-node-locked');
  await expect(lockedStages).toHaveCount(2);
  await expect(lockedStages.locator('button')).toHaveCount(0);
  const beforeHover = await lockedStages.first().innerText();
  await lockedStages.first().hover();
  expect(await lockedStages.first().innerText()).toBe(beforeHover);
  await expect(lockedStages.first()).not.toContainText('Первое знакомство');
  await expect(lockedStages.first()).not.toContainText('Закрепление');
  const modal = await openCurrentStepFromStages(page);
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();

  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 195, height: 422 },
  ]) {
    await page.setViewportSize(viewport);
    await expectNoHorizontalOverflow(page);
    await expect(modal).toBeVisible();
    const stop = modal.getByRole('button', { name: 'Нужна помощь — остановить маршрут', exact: true });
    await expect(stop).toBeVisible();
    const stopBox = await stop.boundingBox();
    expect(stopBox).not.toBeNull();
    expect(stopBox!.x).toBeGreaterThanOrEqual(0);
    expect(stopBox!.x + stopBox!.width).toBeLessThanOrEqual(viewport.width);
    expect(stopBox!.y).toBeGreaterThanOrEqual(0);
    expect(stopBox!.y + stopBox!.height).toBeLessThanOrEqual(viewport.height);
    const phoneFrame = await page.locator('.phone-frame').boundingBox();
    expect(phoneFrame).not.toBeNull();
    expect(phoneFrame!.width).toBeLessThanOrEqual(viewport.width);
    expect(phoneFrame!.height).toBeLessThanOrEqual(viewport.height);
    if (viewport.width === 1440) await capture(page, 's9-step-desktop.png');
    if (viewport.width === 390) await capture(page, 's9-step-mobile.png');
    if (viewport.width === 320) await capture(page, 's9-step-320.png');
    if (viewport.width === 195) await capture(page, 's9-step-195.png');
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(page.locator('#stage-open-step')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-quest')).toBeFocused();

  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  const outcomeButton = page.getByRole('button', { name: /Итог маршрута/ });
  await outcomeButton.focus();
  await expect(outcomeButton).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  await expect(page.locator('#open-review-button')).toBeFocused();
  await page.keyboard.press('Enter');
  const review = page.getByTestId('final-review');
  await expect(review).toBeVisible();
  await expect(review).toBeFocused();
  const sampleButton = review.getByRole('button', { name: 'Посмотреть учебный пример' });
  await sampleButton.focus();
  await expect(sampleButton).toBeFocused();
  await page.keyboard.press('Enter');
  const report = review.getByTestId('educational-review-report');
  await expect(report).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Сильные стороны' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Зоны для внимания' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Неизвестные данные' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, 's9-review-desktop.png');

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 195, height: 422 },
  ]) {
    await page.setViewportSize(viewport);
    await expectNoHorizontalOverflow(page);
    await expect(review).toBeVisible();
    await expect(report).toBeVisible();
    if (viewport.width === 390) await capture(page, 's9-review-mobile.png');
    if (viewport.width === 320) await capture(page, 's9-review-320.png');
    if (viewport.width === 195) await capture(page, 's9-review-195.png');
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.keyboard.press('Escape');
  await expect(review).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  await expect(page.locator('#open-review-button')).toBeFocused();
  await openJournal(page);
  const currentPage = page.getByTestId('journal-page-current');
  await expect(currentPage.locator('[data-testid^="journal-entry-"]')).toHaveCount(1);
  await expect(page.locator('.album-page-counter')).toContainText('из 6');
  await expectNoHorizontalOverflow(page);
  await capture(page, 's9-journal-desktop.png');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(currentPage.locator('[data-testid^="journal-entry-"]')).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await capture(page, 's9-journal-mobile.png');
});

test('Q0 screen respects single viewport and focus return on mobile, 320 px and 200% zoom', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 195, height: 422 },
  ]) {
    await page.setViewportSize(viewport);
    await page.locator('#map-open-q0').click();
    const q0 = page.getByTestId('q0-screen');
    await expect(q0).toBeVisible();
    await expect(q0.getByRole('heading', { name: 'Перед началом' })).toBeVisible();
    await expect(q0.locator('fieldset')).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    if (viewport.width === 320) await capture(page, 's9-q0-320.png');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('quest-map')).toBeVisible();
    await expect(page.locator('#map-open-q0')).toBeFocused();
  }
});

test('review preview stays within one viewport without horizontal overflow on desktop, mobile, 320 px and 200% zoom', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await enterDemo(page);
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await page.locator('#app-tab-review').click();
  const review = page.getByTestId('final-review');
  await expect(review).toBeVisible();
  await expect(review.getByRole('heading', { name: 'Итоговое ревью' })).toBeVisible();
  await expect(review.getByTestId('review-criteria')).toBeVisible();
  await expect(review.getByTestId('test-photo-review-preview')).toBeVisible();
  await expect(review.getByTestId('cleaning-frequency-quiz')).toHaveCount(1);
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 195, height: 422 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(review).toBeVisible();
    await expect(review.getByTestId('test-photo-review-preview')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const phoneFrame = await page.locator('.phone-frame').boundingBox();
    expect(phoneFrame).not.toBeNull();
    expect(phoneFrame!.width).toBeLessThanOrEqual(viewport.width);
    expect(phoneFrame!.height).toBeLessThanOrEqual(viewport.height);
    if (viewport.width === 390) await capture(page, 's9-review-preview-mobile.png');
    if (viewport.width === 320) await capture(page, 's9-review-preview-320.png');
    if (viewport.width === 195) await capture(page, 's9-review-preview-195.png');
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.keyboard.press('Escape');
  await expect(review).toHaveCount(0);
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#app-tab-review')).toBeFocused();
});

test('real review consent cost estimate stays within mobile and zoom viewports without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  await page.getByRole('button', { name: /Итог маршрута/ }).click();
  await expect(page.locator('#open-review-button')).toBeVisible();
  await page.locator('#open-review-button').click();
  const review = page.getByTestId('final-review');
  await expect(review).toBeVisible();
  await expect(review.getByText('GigaChat готов', { exact: true })).toBeVisible();
  await review.getByTestId('start-real-review').click();
  await expect(review.getByRole('heading', { name: 'Перед отправкой' })).toBeVisible();
  await expect(review.getByTestId('review-cost-estimate')).toBeVisible();
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 195, height: 422 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(review).toBeVisible();
    await expect(review.getByTestId('review-cost-estimate')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const phoneFrame = await page.locator('.phone-frame').boundingBox();
    expect(phoneFrame).not.toBeNull();
    expect(phoneFrame!.width).toBeLessThanOrEqual(viewport.width);
    expect(phoneFrame!.height).toBeLessThanOrEqual(viewport.height);
  }
});

test('active step and photo upload remain within mobile viewport without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const modal = await startRoute(page);
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal.locator('[data-testid="evidence-location_photo"]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  await expect(modal.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expect(modal.getByRole('button', { name: 'Нужна помощь — остановить маршрут', exact: true })).toBeVisible();
});
