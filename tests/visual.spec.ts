import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

async function seedRoute(page: Page, complete: boolean) {
  await page.goto('/');
  if (await page.getByRole('heading', { name: 'Войти в демо' }).count()) {
    await page.getByLabel('Электронная почта').fill('visual@example.test');
    await page.getByLabel('Пароль для демонстрации').fill('visual-password-only');
    await page.getByRole('button', { name: /Открыть карту/ }).click();
  }
  await page.evaluate(async () => {
    const { clearSnapshot } = await import('/src/storage/indexed-db.ts');
    await clearSnapshot();
  });
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await page.evaluate(async (finishRoute) => {
    const { quest } = await import('/src/domain/quest.ts');
    const { createInitialQuestState, reduceQuest } = await import('/src/domain/engine.ts');
    const { saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const parameters = {
      source: 'test_only' as const,
      label: 'TEST ONLY — not a product or veterinary rule' as const,
      stageRules: {
        L1: { requiredEvidenceKinds: [], observation: { mode: 'none' as const } },
        L2: { requiredEvidenceKinds: [], observation: { mode: 'none' as const } },
        L3: { requiredEvidenceKinds: [], observation: { mode: 'none' as const } },
        L4: { requiredEvidenceKinds: [], observation: { mode: 'none' as const } },
      },
    };
    let now = Date.now();
    let state = createInitialQuestState(quest);
    state = reduceQuest(state, {
      type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'clear',
    }, quest, now++, parameters).state;
    const stageCount = finishRoute ? quest.stages.length : 1;
    for (const stage of quest.stages.slice(0, stageCount)) {
      state = reduceQuest(state, { type: 'ACTION_RECORDED', stageId: stage.id }, quest, now++, parameters).state;
      state = reduceQuest(state, { type: 'CHECK_PREPARED', stageId: stage.id }, quest, now++, parameters).state;
      state = reduceQuest(state, {
        type: 'ASSESSMENT_RECORDED', stageId: stage.id, result: 'passed',
      }, quest, now++, parameters).state;
    }
    await saveSnapshot({
      id: 'current',
      questVersion: quest.version,
      updatedAt: new Date(now).toISOString(),
      state,
    }, []);
  }, complete);
  await page.reload();
}

async function expectNoHorizontalOverflow(page: Page) {
  const { width, scrollWidth } = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(width);
}

test('keeps the route map, final review, and keyboard path usable on desktop and mobile', async ({ page }) => {
  const screenshotDirectory = process.env.S6_SCREENSHOT_DIR;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await seedRoute(page, false);
  await page.getByRole('button', { name: 'Открыть текущее задание' }).click();
  await expect(page.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Открыть текущее задание' })).toBeVisible();
  await expect(page.getByTestId('step-modal')).toBeVisible();
  await page.getByRole('button', { name: 'Закрыть задание' }).click();
  const passedNode = page.locator('.map-node-passed').first();
  await passedNode.hover();
  await expect(passedNode.locator('.map-node-detail')).toContainText('Пройдено');
  const lockedNode = page.locator('.map-node-locked').first();
  await expect(lockedNode.locator('button')).toHaveCount(0);
  await lockedNode.hover();
  await expect(lockedNode.locator('.map-node-detail')).toBeVisible();
  const lockedDescription = lockedNode.locator('.map-node-static');
  await lockedDescription.focus();
  await expect(lockedDescription).toBeFocused();
  await expect(lockedNode.locator('.map-node-detail')).toBeVisible();
  await page.getByRole('button', { name: 'Открыть задание: Подходящий лоток' }).click();
  await expect(page.getByTestId('step-modal')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  if (screenshotDirectory) {
    await page.screenshot({ path: resolve(screenshotDirectory, 's6-active-desktop.png'), fullPage: true });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
  if (screenshotDirectory) {
    await page.screenshot({ path: resolve(screenshotDirectory, 's6-active-mobile.png'), fullPage: true });
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  await seedRoute(page, true);
  await expect(page.getByTestId('final-review')).toBeVisible();
  const reviewButton = page.getByRole('button', { name: 'К итоговому ревью' });
  await reviewButton.focus();
  await expect(reviewButton).toBeFocused();
  await page.keyboard.press('Enter');
  const sampleButton = page.getByTestId('final-review').getByRole('button', { name: 'Посмотреть учебный пример' });
  await sampleButton.focus();
  await expect(sampleButton).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('educational-review-report')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  if (screenshotDirectory) {
    await page.screenshot({ path: resolve(screenshotDirectory, 's6-final-desktop.png'), fullPage: true });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
  if (screenshotDirectory) {
    await page.screenshot({ path: resolve(screenshotDirectory, 's6-final-mobile.png'), fullPage: true });
  }
});
