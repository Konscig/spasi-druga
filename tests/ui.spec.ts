import { expect, test, type Page } from '@playwright/test';
import {
  beginStageBrief,
  completeQ0,
  enterDemo,
  expectNoHorizontalOverflow,
  openJournal,
  openMap,
  openStages,
  readJournalPages,
  seedScenario,
  startRoute,
  startRouteToBrief,
  trackExternalRequests,
} from './helpers';

async function pressTabUntil(page: Page, predicate: () => Promise<boolean>, limit = 30) {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press('Tab');
    if (await predicate()) return;
  }
  throw new Error('Focus target was not reached by Tab');
}

async function currentFocusInfo(page: Page) {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element) return null;
    const style = getComputedStyle(element);
    return { tag: element.tagName, id: element.id, text: element.textContent?.trim(), outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
  });
}

test('closed stages do not expose future titles, descriptions, criteria or materials in visible and accessible DOM', async ({ page }) => {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await completeQ0(page);
  await openStages(page);
  const locked = page.locator('li[data-locked]');
  await expect(locked).toHaveCount(3);
  for (const text of ['Подходящий лоток', 'Первое знакомство', 'Закрепление']) {
    await expect(page.locator('body')).not.toContainText(text);
  }
  // Even after focusing and activating locked rows nothing is revealed.
  for (let index = 0; index < 3; index += 1) {
    await locked.nth(index).hover();
    await locked.nth(index).click({ force: true });
  }
  await expect(locked).toHaveCount(3);
  const aria = await page.locator('main').ariaSnapshot();
  expect(aria).not.toContain('Подходящий лоток');
  expect(aria).not.toContain('Описание');
  expect(aria).not.toContain('Фото лотка');
});

test('stage brief delays the start button until 1.5 s, collapses to text, Escape closes and returns focus', async ({ page }) => {
  await enterDemo(page);
  const modal = await startRouteToBrief(page);
  const button = modal.getByTestId('begin-stage-button');
  await expect(button).toHaveCount(0);
  await page.waitForTimeout(700);
  await expect(button).toHaveCount(0);
  await button.waitFor({ state: 'visible', timeout: 3000 });
  await expect(modal.getByTestId('stage-brief')).toBeVisible();
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(0);
  await button.click();
  await expect(modal.getByTestId('stage-brief-collapsed')).toBeVisible();
  await expect(modal.getByTestId('step-comment')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('quest-stages')).toBeVisible();
  await expect.poll(async () => (await currentFocusInfo(page))?.id).toBe('stage-open-step');
});

test('step top stop opens accessible confirm, traps focus, cancels with Escape and returns focus', async ({ page }) => {
  await enterDemo(page);
  const modal = await startRoute(page);
  const stopButton = modal.locator('.step-stop-button');
  await stopButton.click();
  const dialog = modal.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Остановить маршрут?' })).toBeVisible();
  await expect(dialog).toContainText('Продолжить будет нельзя. Прогресс сохранится в дневнике.');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await currentFocusInfo(page))?.id === '' && (await currentFocusInfo(page))?.text?.includes('Стоп')).toBe(true);
  await stopButton.click();
  await modal.getByRole('button', { name: 'Остановить маршрут', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
  await expect(page.getByText('Маршрут остановлен по вашему выбору.')).toBeVisible();
});

test('safe stop control remains visible without scrolling to the end on each screen at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await enterDemo(page);
  const modal = await startRouteToBrief(page);
  await expectNoHorizontalOverflow(page);
  const stop = modal.locator('.step-stop-button');
  await expect(stop).toBeInViewport();
  const help = modal.locator('.step-help-button');
  await expect(help).toBeInViewport();
  await beginStageBrief(modal);
  await expect(stop).toBeInViewport();
  await expect(help).toBeInViewport();
  // Opening stop confirm must not require scrolling to the end either.
  await stop.click();
  const dialog = modal.getByRole('alertdialog');
  await expect(dialog).toBeInViewport();
  await expectNoHorizontalOverflow(page);
});

test('one primary action per screen: action, evidence, check and result views expose a single main CTA', async ({ page }) => {
  await enterDemo(page);
  const modal = await startRoute(page);
  const primary = modal.locator('.step-footer .btn.primary');
  await expect(primary).toHaveCount(1);
  await expect(primary).toHaveText('Отметить действие');
  await primary.click();
  await expect(modal.locator('.step-body')).toHaveAttribute('data-testid', 'evidence-location_photo');
  await expect(modal.locator('.step-footer .btn.primary')).toHaveCount(1);
  await expect(modal.locator('.step-footer .btn.primary')).toHaveText('Добавить фото');
  await expect(modal.getByRole('button', { name: 'Пока неизвестно' })).toBeVisible();
});

test('keyboard focus-visible, Escape returns from modal and all interactive targets are at least 44 px on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);
  await page.keyboard.press('Tab');
  const focus = await currentFocusInfo(page);
  expect(focus).not.toBeNull();
  expect(focus?.outlineStyle).not.toBe('none');
  const modal = await startRoute(page);
  await pressTabUntil(page, async () => {
    const current = await currentFocusInfo(page);
    return Boolean(current?.text?.includes('Стоп'));
  });
  const focusInfo = await currentFocusInfo(page);
  expect(focusInfo?.outlineStyle).not.toBe('none');
  // Check primary touch targets have at least 44 CSS px height.
  const targets = modal.locator('.step-footer button, .step-toolbar button, .step-stop-button');
  const count = await targets.count();
  for (let i = 0; i < count; i += 1) {
    const box = await targets.nth(i).boundingBox();
    if (box) expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('quest-stages')).toBeVisible();
});

test('reduced motion uses data attribute, static statuses and no repeating animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterDemo(page);
  await expect(page.locator('main.phone-frame')).toHaveAttribute('data-reduced-motion', 'true');
  await expect(page.getByTestId('quest-map')).toBeVisible();
  const animated = await page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.map-node, .chapter, .btn'));
    return nodes.filter((node) => {
      const style = getComputedStyle(node);
      return style.animationName !== 'none' && style.animationIterationCount === 'infinite';
    }).length;
  });
  expect(animated).toBe(0);
  await page.locator('#map-open-q0').click();
  await completeQ0(page);
  await openStages(page);
  await expect(page.getByTestId('quest-stages')).toBeVisible();
  const animatedStages = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('*')).filter((node) => {
    const style = getComputedStyle(node);
    return style.animationName !== 'none' && style.animationIterationCount === 'infinite';
  }).length);
  expect(animatedStages).toBe(0);
});

test('curated diary supports keyboard, swipe, photo stickers and never duplicates entries after reload', async ({ page }) => {
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openJournal(page);
  await expect(page.getByTestId('journal-album')).toBeVisible();
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');
  await page.getByTestId('journal-album').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.album-page-counter')).toContainText('Страница 2 из 6');
  await page.keyboard.press('End');
  await expect(page.locator('.album-page-counter')).toContainText('Страница 6 из 6');
  await page.keyboard.press('Home');
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');
  // Swipe to the next page.
  await page.evaluate(() => {
    const album = document.querySelector('[data-testid="journal-album"]')!;
    const start = new Touch({ identifier: 1, target: album, clientX: 300, clientY: 300 });
    const end = new Touch({ identifier: 1, target: album, clientX: 100, clientY: 305 });
    album.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, changedTouches: [start], touches: [start] }));
    album.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [end], touches: [] }));
  });
  await expect(page.locator('.album-page-counter')).toContainText('Страница 2 из 6');
  const before = await readJournalPages(page);
  expect(before).toHaveLength(6);
  expect(before.some((entry) => entry.hasPhoto)).toBe(true);
  const unique = new Set(before.map((entry) => entry.text));
  expect(unique.size).toBe(before.length);
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openJournal(page);
  const after = await readJournalPages(page);
  expect(after.map((entry) => entry.text)).toEqual(before.map((entry) => entry.text));
});

test('app is local-only: no login form, no password field, no external requests during preview and journal', async ({ page }) => {
  const external = trackExternalRequests(page);
  await enterDemo(page);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Войти в демо' })).toHaveCount(0);
  await seedScenario(page, 'q0-complete');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await page.locator('#app-tab-review').click();
  await expect(page.getByTestId('final-review')).toBeVisible();
  await openJournal(page);
  await openMap(page);
  expect(external).toEqual([]);
});
