import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const syntheticPhoto = resolve(process.cwd(), 'fixtures/litter-corner-clear.png');

async function enterDemo(page: Page) {
  await page.goto('/');
  const screenshotDirectory = process.env.S8_SCREENSHOT_DIR;
  if (screenshotDirectory) {
    await page.waitForTimeout(300);
    const width = await page.evaluate(() => window.innerWidth);
    await page.screenshot({ path: resolve(screenshotDirectory, `s8-login-${width}.png`), fullPage: true });
  }
  await page.getByLabel('Электронная почта').fill('album@example.test');
  await page.getByLabel('Пароль для демонстрации').fill('do-not-save-this-password');
  await page.getByRole('button', { name: /Открыть карту/ }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
}

async function seedThreeDiaryEvents(page: Page) {
  const photoBytes = [...await readFile(syntheticPhoto)];
  await page.evaluate(async ({ photoBytes }) => {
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
    const profile = { ownerName: 'Костя', petName: 'Бьянка' };
    let now = Date.now();
    let state = createInitialQuestState(quest);
    state = reduceQuest(state, { type: 'Q0_DRAFT_UPDATED', applicability: 'applicable', profile }, quest, now++, parameters).state;
    state = reduceQuest(state, { type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'clear', profile }, quest, now++, parameters).state;
    const photoId = 'photo-journal-demo';
    state = reduceQuest(state, {
      type: 'EVIDENCE_RECORDED', stageId: 'L1', evidenceId: photoId, kind: 'location_photo',
    }, quest, now++, parameters).state;
    const photoBlob = new Blob([Uint8Array.from(photoBytes)], { type: 'image/png' });
    await saveSnapshot({
      id: 'current',
      questVersion: quest.version,
      updatedAt: new Date(now).toISOString(),
      state,
    }, [{
      id: photoId,
      blob: photoBlob,
      fileName: 'litter-corner-clear.png',
      mimeType: 'image/png',
      createdAt: new Date(now).toISOString(),
      stageId: 'L1',
      evidenceKind: 'location_photo',
    }]);
  }, { photoBytes });
}

async function showJournal(page: Page) {
  const closeStep = page.getByRole('button', { name: 'Закрыть задание' });
  if (await closeStep.count()) await closeStep.click();
  await expect(page.getByTestId('step-modal')).toHaveCount(0);
  await page.getByRole('button', { name: 'Дневник' }).click();
  await expect(page.getByTestId('journal')).toBeVisible();
  const screenshotDirectory = process.env.S8_SCREENSHOT_DIR;
  if (screenshotDirectory) {
    await page.waitForTimeout(250);
    const width = await page.evaluate(() => window.innerWidth);
    await page.screenshot({ path: resolve(screenshotDirectory, `s8-journal-${width}.png`), fullPage: true });
  }
}

async function swipeAlbum(page: Page, startX: number, startY: number, endX: number, endY: number) {
  await page.evaluate(({ startX, startY, endX, endY }) => {
    const album = document.querySelector('[data-testid="journal-album"]');
    if (!album) throw new Error('Journal album is not mounted');
    const start = new Touch({ identifier: 1, target: album, clientX: startX, clientY: startY });
    const end = new Touch({ identifier: 1, target: album, clientX: endX, clientY: endY });
    album.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, changedTouches: [start], touches: [start] }));
    album.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [end], touches: [] }));
  }, { startX, startY, endX, endY });
}

test('diary uses one page per entry on mobile with keyboard and bounded horizontal swipes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);
  await seedThreeDiaryEvents(page);
  await page.reload();
  await showJournal(page);

  const album = page.getByTestId('journal-album');
  const currentPage = page.getByTestId('journal-page-current');
  const previous = page.getByTestId('journal-page-prev');
  const next = page.getByTestId('journal-page-next');
  await expect(currentPage.getByTestId(/^journal-entry-/)).toHaveCount(1);
  await expect(previous).toBeDisabled();
  await expect(page.getByText('Разворот 1 из 3')).toBeVisible();

  await album.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('Разворот 2 из 3')).toBeVisible();
  await expect(currentPage).toContainText('Знакомство Q0');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Разворот 1 из 3')).toBeVisible();
  await page.keyboard.press('Home');
  await expect(page.getByText('Разворот 1 из 3')).toBeVisible();

  await swipeAlbum(page, 180, 400, 180, 340);
  await expect(page.getByText('Разворот 1 из 3')).toBeVisible();
  await swipeAlbum(page, 180, 400, 141, 402);
  await expect(page.getByText('Разворот 1 из 3')).toBeVisible();
  await swipeAlbum(page, 180, 400, 135, 402);
  await expect(page.getByText('Разворот 2 из 3')).toBeVisible();

  await page.keyboard.press('End');
  await expect(page.getByText('Разворот 3 из 3')).toBeVisible();
  await expect(page.getByTestId('journal-photo-sticker')).toBeVisible();
  await expect(next).toBeDisabled();
  await swipeAlbum(page, 180, 400, 120, 402);
  await expect(page.getByText('Разворот 3 из 3')).toBeVisible();
  if (process.env.S8_SCREENSHOT_DIR) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(process.env.S8_SCREENSHOT_DIR, 's8-journal-mobile-sticker.png'), fullPage: true });
  }
});

test('diary shows two entries per desktop spread', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await enterDemo(page);
  await seedThreeDiaryEvents(page);
  await page.reload();
  await showJournal(page);

  const currentPage = page.getByTestId('journal-page-current');
  await expect(currentPage.getByTestId(/^journal-entry-/)).toHaveCount(2);
  await expect(page.getByText('Разворот 1 из 2')).toBeVisible();
  await page.getByTestId('journal-page-next').click();
  await expect(page.getByText('Разворот 2 из 2')).toBeVisible();
  await expect(currentPage.getByTestId(/^journal-entry-/)).toHaveCount(1);
  await expect(currentPage).toContainText('Свидетельство записано');
  await expect(page.getByTestId('journal-page-prev')).toBeEnabled();
  if (process.env.S8_SCREENSHOT_DIR) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(process.env.S8_SCREENSHOT_DIR, 's8-journal-desktop-sticker.png'), fullPage: true });
  }
});

test('demo login forgets its password and reduced motion keeps the cat and step dialog still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterDemo(page);
  await seedThreeDiaryEvents(page);
  await page.reload();
  await page.getByRole('button', { name: 'Открыть текущее задание' }).click();

  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  const storedText = await page.evaluate(() => `${localStorage.getItem('spasi-demo-session') ?? ''} ${sessionStorage.getItem('spasi-demo-session') ?? ''}`);
  expect(storedText).not.toContain('do-not-save-this-password');
  await expect(page.locator('#top')).toHaveAttribute('data-reduced-motion', 'true');

  const reducedStyles = await page.evaluate(() => {
    const cat = document.querySelector('.hero-art .cat');
    const modal = document.querySelector('.step-dialog');
    return {
      catAnimation: cat ? getComputedStyle(cat).animationName : 'missing',
      modalTransition: modal ? getComputedStyle(modal).transitionDuration : 'missing',
      runningModalAnimations: modal ? modal.getAnimations().filter((animation) => animation.playState === 'running').length : -1,
    };
  });
  expect(reducedStyles.catAnimation).toBe('none');
  expect(reducedStyles.modalTransition).toBe('0s');
  expect(reducedStyles.runningModalAnimations).toBe(0);
});
