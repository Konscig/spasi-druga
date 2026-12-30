import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  completeQ0,
  enterDemo,
  expectNoHorizontalOverflow,
  navigateToOutcome,
  openCostDetails,
  openFinalReview,
  openJournal,
  openMap,
  openStages,
  seedScenario,
  startRoute,
} from './helpers';

const screenshotDirectory = process.env.S9_SCREENSHOT_DIR;
const viewports = [
  { width: 1440, height: 1000 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 195, height: 422 },
];

async function capture(page: Page, name: string) {
  if (!screenshotDirectory) return;
  await page.waitForTimeout(200);
  await page.screenshot({ path: resolve(screenshotDirectory, name), fullPage: true });
}

async function expectFrameFits(page: Page, viewport: { width: number; height: number }) {
  await expectNoHorizontalOverflow(page);
  const frame = await page.locator('.phone-frame').boundingBox();
  expect(frame).not.toBeNull();
  expect(frame!.width).toBeLessThanOrEqual(viewport.width);
  expect(frame!.height).toBeLessThanOrEqual(viewport.height);
}

test('desktop renders the same mobile interface in a 390x844 phone frame; map, stages and outcome fit all viewports', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await enterDemo(page);
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const frame = await page.locator('.phone-frame').boundingBox();
  expect(frame).not.toBeNull();
  expect(Math.round(frame!.width)).toBe(390);
  expect(Math.round(frame!.height)).toBe(844);
  await capture(page, 'v2-map-desktop.png');

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expectFrameFits(page, viewport);
    await page.getByRole('button', { name: 'Дневник', exact: true }).click();
    await expect(page.getByTestId('journal-locked')).toBeVisible();
    await expectFrameFits(page, viewport);
    await openMap(page);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('#map-open-q0').click();
  await completeQ0(page);
  await openStages(page, 'litter');
  await expect(page.getByTestId('quest-stages')).toBeVisible();
  await expectFrameFits(page, { width: 1440, height: 1000 });
});

test('step screen and safe stop stay within viewport on desktop, mobile, 320 px and 195 px widths', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);
  const modal = await startRoute(page);
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expect(modal).toBeVisible();
    await expectFrameFits(page, viewport);
    const stop = modal.locator('.step-stop-button');
    const help = modal.locator('.step-help-button');
    await expect(stop).toBeVisible();
    await expect(help).toBeVisible();
    for (const locator of [stop, help]) {
      const box = await locator.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(-0.5);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    if (viewport.width === 390) await capture(page, 'v2-step-mobile.png');
    if (viewport.width === 320) await capture(page, 'v2-step-320.png');
    if (viewport.width === 195) await capture(page, 'v2-step-195.png');
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await modal.locator('.step-stop-button').click();
  const dialog = modal.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toBeInViewport();
  await expectNoHorizontalOverflow(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('quest-stages')).toBeVisible();
});

test('Q0 and journal fit mobile, 320 px and 195 px viewports without overflow and preserve focus return', async ({ page }) => {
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
    await expect(q0.getByRole('heading', { name: 'Перед началом' })).toBeVisible();
    await expectFrameFits(page, viewport);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('quest-map')).toBeVisible();
    await expect(page.locator('#map-open-q0')).toBeFocused();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openJournal(page);
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 195, height: 422 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(page.getByTestId('journal-page-current')).toBeVisible();
    await expectFrameFits(page, viewport);
  }
});

test('review preview, educational report and consent fit all mobile/zoom viewports without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);
  // Locked review paywall (before any purchase) still fits narrow viewports.
  await page.locator('#app-tab-review').click();
  const lockedReview = page.getByTestId('final-review');
  await expect(lockedReview).toBeVisible();
  await expect(lockedReview).toContainText('Доступен после покупки');
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expectFrameFits(page, viewport);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await openMap(page);

  // Owned quest preview with criteria.
  await seedScenario(page, 'q0-complete');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await page.locator('#app-tab-review').click();
  const review = page.getByTestId('final-review');
  await expect(review).toBeVisible();
  await expect(review.getByRole('heading', { name: 'Разбор', exact: true })).toBeVisible();
  await expect(review.getByTestId('review-criteria')).toBeVisible();
  await review.getByTestId('review-criteria').locator('summary').click();
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expect(review).toBeVisible();
    await expectFrameFits(page, viewport);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('Escape');
  await expect(review).toHaveCount(0);
  await expect(page.locator('#app-tab-review')).toBeFocused();

  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const finalReview = await openFinalReview(page);
  await finalReview.getByTestId('educational-review-mode').getByRole('button').click();
  const report = finalReview.getByTestId('educational-review-report');
  await expect(report).toBeVisible();
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 195, height: 422 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(report).toBeVisible();
    await expectFrameFits(page, viewport);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  // Reopen final review and proceed to consent screen.
  await navigateToOutcome(page);
  const reviewAgain = await openFinalReview(page);
  if (await reviewAgain.getByRole('button', { name: 'Другой вариант' }).count()) {
    await reviewAgain.getByRole('button', { name: 'Другой вариант' }).click();
    if (await reviewAgain.getByTestId('educational-review-mode').count()) {
      const button = reviewAgain.getByTestId('educational-review-mode').getByRole('button');
      if (await button.isEnabled()) await button.click();
    }
  }
  // Use start-real-review when available (example mode has a separate flow).
  if (await reviewAgain.getByTestId('start-real-review').count()) {
    const start = reviewAgain.getByTestId('start-real-review');
    if (await start.isEnabled()) await start.click();
    if (await reviewAgain.getByRole('heading', { name: 'Перед отправкой' }).isVisible().catch(() => false)) {
      await openCostDetails(reviewAgain);
      await expect(reviewAgain.getByTestId('review-cost-estimate')).toBeVisible();
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 320, height: 568 },
        { width: 195, height: 422 },
      ]) {
        await page.setViewportSize(viewport);
        await expect(reviewAgain.getByTestId('review-cost-estimate')).toBeVisible();
        await expectFrameFits(page, viewport);
      }
    }
  }
});
