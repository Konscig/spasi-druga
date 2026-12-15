import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  aiMocks,
  enterDemo,
  loadSnapshotInPage,
  makeReviewSuccessBody,
  navigateToOutcome,
  openCurrentStepFromStages,
  openFinalReview,
  openJournal,
  openStages,
  readJournalPages,
  seedScenario,
  startRoute,
  syntheticPhoto,
  trackExternalRequests,
  waitForStoredSession,
} from './helpers';

async function openCompletedReview(page: Page) {
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  return openFinalReview(page);
}

test('runs Q0 with optional fields skipped, restores an evidence step and photo after reload', async ({ page }) => {
  const modal = await startRoute(page);
  await expect(page.getByRole('heading', { name: 'Перед началом' })).toHaveCount(0);

  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'evidence');
  await expect(modal.locator('[data-testid="evidence-location_photo"]')).toBeVisible();
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  await expect(modal.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();

  await waitForStoredSession(page);
  await expect.poll(async () => {
    const snapshot = await loadSnapshotInPage(page);
    const state = snapshot.session?.state as { routeStatus?: string; evidenceKinds?: string[] } | undefined;
    return {
      routeStatus: state?.routeStatus,
      evidenceKinds: state?.evidenceKinds,
      photoCount: snapshot.photos.length,
    };
  }).toEqual({
    routeStatus: 'active',
    evidenceKinds: ['location_photo'],
    photoCount: 1,
  });

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  await expect(page.locator('#stage-open-step')).toHaveAttribute('aria-label', 'Открыть задание: Уютный уголок');
  await openCurrentStepFromStages(page);

  const resumed = page.getByTestId('step-modal');
  await expect(resumed).toHaveAttribute('data-step-view', 'evidence');
  await expect(resumed.locator('[data-testid^="evidence-"]')).toHaveCount(1);
  await expect(resumed.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  await expect(resumed.getByRole('heading', { name: 'Отметка по условиям места' })).toBeVisible();

  const expectedBytes = [...await readFile(syntheticPhoto)];
  const restoredPhoto = await loadSnapshotInPage(page);
  expect(restoredPhoto.photos).toHaveLength(1);
  expect(restoredPhoto.photos[0]).toMatchObject({
    fileName: 'litter-corner-clear.png',
    mimeType: 'image/png',
    bytes: expectedBytes,
  });

  await resumed.getByRole('button', { name: 'Отметить', exact: true }).click();
  await expect(resumed).toHaveAttribute('data-step-view', 'check');
  await resumed.getByRole('button', { name: 'Проверить шаг' }).click();
  await expect(resumed).toHaveAttribute('data-step-view', 'result');
  await expect(resumed.getByRole('heading', { name: 'Шаг пройден' })).toBeVisible();
  await expect(resumed).toContainText('Уютный уголок');
  await resumed.getByRole('button', { name: /Следующий шаг/ }).click();
  await expect(resumed).toHaveAttribute('data-step-view', 'action');
  await expect(resumed.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();
});

test('stops safely without a photo, keeps the declined review across reload, and diary has no false achievement', async ({ page }) => {
  const externalRequests = trackExternalRequests(page);
  const modal = await startRoute(page);
  const stopButton = modal.getByRole('button', { name: 'Нужна помощь — остановить маршрут', exact: true });
  await expect(stopButton).toBeVisible();
  await expect(modal.locator('.step-scroll')).toHaveJSProperty('scrollTop', 0);
  const box = await stopButton.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);

  await stopButton.click();
  await expect(page.getByTestId('step-modal')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
  await expect(page.getByText(/Не ждите фото, таймер или итоговое ревью/)).toBeVisible();
  await expect(page.getByText(/Остановлено на шаге 1 «Уютный уголок»/)).toBeVisible();

  await waitForStoredSession(page);
  await expect.poll(async () => {
    const snapshot = await loadSnapshotInPage(page);
    const state = snapshot.session?.state as { routeStatus?: string; stopReason?: string } | undefined;
    return {
      routeStatus: state?.routeStatus,
      stopReason: state?.stopReason,
      photoCount: snapshot.photos.length,
    };
  }).toEqual({ routeStatus: 'stopped', stopReason: 'risk_reported', photoCount: 0 });

  const review = await openFinalReview(page);
  await expect(review.getByText('GigaChat готов')).toBeVisible();
  await review.getByTestId('start-real-review').click();
  await expect(review.getByRole('heading', { name: 'Перед отправкой' })).toBeVisible();
  await review.getByRole('button', { name: 'Не передавать данные' }).click();
  await expect(review.getByText(/Вы отказались от внешней передачи/)).toBeVisible();
  expect(aiMocks(page).reviewRequests).toEqual([]);
  expect(externalRequests).toEqual([]);

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-quest')).toContainText('Остановлен');

  await openJournal(page);
  const journalPages = await readJournalPages(page);
  expect(journalPages).toHaveLength(3);
  expect(journalPages.map((entry) => entry.type)).toEqual(['q0', 'stage_stopped', 'route_outcome']);
  expect(journalPages[1].text).toContain('Этап остановлен · Уютный уголок');
  expect(journalPages[1].text).not.toContain('Этап пройден');
  expect(journalPages[1].text).toContain('достижение не присвоено');
  expect(journalPages[1].text).toContain('риск для питомца');
  expect(journalPages[2].text).toContain('Маршрут остановлен');
  expect(journalPages[2].text).toContain('Навык: неизвестно');
  expect(journalPages.some((entry) => entry.hasPhoto)).toBe(false);

  await page.getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const reopened = await openFinalReview(page);
  await expect(reopened.getByText(/Вы отказались от внешней передачи/)).toBeVisible();
  expect(aiMocks(page).reviewRequests).toEqual([]);
});

test('restores an observation wait after reload and keeps early checking from becoming failure', async ({ page }) => {
  await enterDemo(page);
  const seeded = await seedScenario(page, 'active-wait');
  expect(seeded.waitUntil).not.toBeNull();
  expect(seeded.routeStatus).toBe('active');

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  await openCurrentStepFromStages(page);
  const modal = page.getByTestId('step-modal');
  await expect(modal).toHaveAttribute('data-step-view', 'observing');
  await expect(modal.getByRole('heading', { name: 'Ожидание' })).toBeVisible();
  await expect(modal.getByText(/Проверьте в \d{1,2}:\d{2}/)).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Нужна помощь — остановить маршрут', exact: true })).toBeVisible();

  await modal.getByRole('button', { name: 'Проверить ожидание' }).click();
  await expect(modal.getByText('Время ожидания ещё не наступило. Это не считается неудачей.')).toBeVisible();
  await expect(modal).toHaveAttribute('data-step-view', 'observing');
  await expect(modal.getByRole('heading', { name: 'Ожидание' })).toBeVisible();

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  await openCurrentStepFromStages(page);
  await expect(page.getByTestId('step-modal')).toHaveAttribute('data-step-view', 'observing');
  await expect(page.getByTestId('step-modal').getByRole('heading', { name: 'Ожидание' })).toBeVisible();
});

test('completes the full educational route through single step screens, handles unknown evidence, and keeps a curated diary and reset', async ({ page }) => {
  const modal = await startRoute(page);

  // L1: photo evidence, then checklist mark
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'evidence');
  await expect(modal.locator('[data-testid="evidence-location_photo"]')).toBeVisible();
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(1);
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  await expect(modal.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(1);
  await modal.getByRole('button', { name: 'Отметить', exact: true }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await expect(modal.getByRole('heading', { name: 'Проверка шага' })).toBeVisible();
  await modal.getByRole('button', { name: 'Проверить шаг' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'result');
  await expect(modal.getByRole('heading', { name: 'Шаг пройден' })).toBeVisible();
  await expect(modal).toContainText('Уютный уголок');
  await modal.getByRole('button', { name: /Следующий шаг/ }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();

  // L2: photo evidence, then two text evidence screens
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal.locator('[data-testid="evidence-tray_photo"]')).toBeVisible();
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  for (const heading of ['Размеры текстом', 'Сведения о лотке и наполнителе']) {
    await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(1);
    await expect(modal.getByRole('heading', { name: heading })).toBeVisible();
    await modal.locator('textarea').fill(`Учебная запись: ${heading}`);
    await modal.getByRole('button', { name: 'Сохранить и далее' }).click();
  }
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await modal.getByRole('button', { name: 'Проверить шаг' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'result');
  await expect(modal).toContainText('Подходящий лоток');
  await modal.getByRole('button', { name: /Следующий шаг/ }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Первое знакомство' })).toBeVisible();

  // L3: mark, record unknown observation, then clarify it because unknown is not complete
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal.locator('[data-testid="evidence-use_mark"]')).toBeVisible();
  await modal.getByRole('button', { name: 'Отметить', exact: true }).click();
  await expect(modal.locator('[data-testid="evidence-observations"]')).toBeVisible();
  await modal.getByRole('button', { name: 'Пока неизвестно' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await expect(modal.getByRole('heading', { name: 'Шаг пройден' })).toHaveCount(0);
  await modal.getByRole('button', { name: 'Проверить шаг' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'awaiting_evidence');
  await expect(modal.getByRole('heading', { name: 'Не хватает свидетельств' })).toBeVisible();
  await expect(modal.getByText('Подтвердите отмеченные «неизвестно».')).toBeVisible();
  await modal.getByRole('button', { name: 'Добавить свидетельства' }).click();
  await expect(modal.locator('[data-testid="evidence-observations"]')).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Пока неизвестно' })).toHaveCount(0);
  await modal.locator('textarea').fill('Учебное наблюдение после уточнения');
  await modal.getByRole('button', { name: 'Сохранить и далее' }).click();
  await expect(modal.getByRole('heading', { name: 'Проверка шага' })).toBeVisible();
  await expect(modal.getByRole('heading', { name: 'Шаг пройден' })).toHaveCount(0);
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(0);
  await modal.getByRole('button', { name: 'Проверить шаг' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'result');
  await expect(modal).toContainText('Первое знакомство');
  await modal.getByRole('button', { name: /Следующий шаг/ }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Закрепление' })).toBeVisible();

  // L4: photo + observation, then outcome
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal.locator('[data-testid="evidence-care_photo"]')).toBeVisible();
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  await expect(modal.locator('[data-testid="evidence-observations"]')).toBeVisible();
  await modal.locator('textarea').fill('Учебное наблюдение');
  await modal.getByRole('button', { name: 'Сохранить и далее' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await modal.getByRole('button', { name: 'Проверить шаг' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'result');
  await expect(modal.getByRole('heading', { name: 'Шаг пройден' })).toBeVisible();
  await expect(modal.getByRole('button', { name: /К итогу/ })).toBeVisible();
  await modal.getByRole('button', { name: /К итогу/ }).click();

  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  await expect(page.locator('.outcome-grid')).toContainText('Завершён');
  await expect(page.locator('.outcome-grid')).toContainText('Неизвестно');
  await expect(page.getByText('Критерий освоения не утверждён — навык не оценён.')).toBeVisible();
  await expect(page.getByText('Ревью не меняет прогресс маршрута и статус навыка.')).toBeVisible();
  await expect(page.locator('#open-review-button')).toBeFocused();

  await openJournal(page);
  const pages = await readJournalPages(page);
  expect(pages).toHaveLength(6);
  expect(pages.map((entry) => entry.type)).toEqual([
    'q0',
    'stage_passed',
    'stage_passed',
    'stage_passed',
    'stage_passed',
    'route_outcome',
  ]);
  expect(pages[0].text).toContain('Знакомство Q0');
  expect(pages[1].text).toContain('Этап пройден · Уютный уголок');
  expect(pages[1].hasPhoto).toBe(true);
  expect(pages[2].text).toContain('Этап пройден · Подходящий лоток');
  expect(pages[2].hasPhoto).toBe(true);
  expect(pages[3].text).toContain('Этап пройден · Первое знакомство');
  expect(pages[3].text).toContain('Учебных попыток: 1');
  expect(pages[3].text).toContain('Навык оценивается отдельно');
  expect(pages[3].hasPhoto).toBe(false);
  expect(pages[4].text).toContain('Этап пройден · Закрепление');
  expect(pages[4].hasPhoto).toBe(true);
  expect(pages[5].text).toContain('Учебный маршрут завершён');
  expect(pages[5].text).toContain('раздельно');
  expect(pages[5].hasPhoto).toBe(false);
  expect(pages.some((entry) => /Свидетельство записано|assessment_recorded|evidence_recorded/.test(entry.text))).toBe(false);

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openJournal(page);
  const afterReload = await readJournalPages(page);
  expect(afterReload).toEqual(pages);

  const album = page.getByTestId('journal-album');
  await album.focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.album-page-counter')).toContainText('Страница 2 из 6');
  const stickerImage = page.getByTestId('journal-photo-sticker').locator('img');
  await expect(stickerImage).toBeVisible();
  await expect.poll(async () => stickerImage.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Удалить локальные данные' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-q0')).toContainText('Сейчас');
  expect(await loadSnapshotInPage(page)).toEqual({ session: null, photos: [] });
  await openJournal(page);
  await expect(page.getByText('Пока пусто')).toBeVisible();
  await expect(page.getByTestId('journal-album')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openJournal(page);
  await expect(page.getByText('Пока пусто')).toBeVisible();
  await expect(page.getByTestId('journal-album')).toHaveCount(0);
});

test('aggregates repeated failed attempts into one honest card at the educational limit without achievement', async ({ page }) => {
  await enterDemo(page);
  const seeded = await seedScenario(page, 'limit-completed');
  expect(seeded).toMatchObject({
    routeStatus: 'completed',
    stageStatus: 'limit_reached',
    skillStatus: 'unknown',
  });

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  await expect(page.getByText('Этап завершён без достижения: достигнут учебный лимит попыток.')).toBeVisible();
  await expect(page.locator('.outcome-grid')).toContainText('Неизвестно');
  await expect(page.getByText('Критерий освоения не утверждён — навык не оценён.')).toBeVisible();

  await openJournal(page);
  const pages = await readJournalPages(page);
  expect(pages).toHaveLength(3);
  expect(pages.map((entry) => entry.type)).toEqual(['q0', 'stage_limit_reached', 'route_outcome']);
  expect(pages[1].text).toContain('Этап завершён без достижения · Уютный уголок');
  expect(pages[1].text).toContain('Учебных попыток: 2');
  expect(pages[1].text).toContain('этап не пройден, достижение не присвоено');
  expect(pages[1].text).not.toContain('Этап пройден');
  expect(pages[1].hasPhoto).toBe(false);
  expect(pages[2].text).toContain('Маршрут завершён, но этап «Уютный уголок» не пройден');
  expect(pages[2].text).toContain('Навык: неизвестно');
  expect(pages[2].text).toContain('раздельно');
  expect(pages.some((entry) => /попытка 1|попытка 2|assessment_recorded/.test(entry.text))).toBe(false);

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openJournal(page);
  expect(await readJournalPages(page)).toEqual(pages);
});

test('shows the educational example without external requests or silent fallbacks and persists it without adding diary cards', async ({ page }) => {
  const externalRequests = trackExternalRequests(page);
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();

  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  await expect(review.getByRole('heading', { name: /Учебный пример/ })).toBeVisible();
  await expect(review.getByRole('heading', { name: /Реальное ИИ-ревью/ })).toBeVisible();

  const saveRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/review') saveRequests.push(request.url());
  });

  await review.getByRole('button', { name: 'Посмотреть учебный пример' }).click();
  const report = review.getByTestId('educational-review-report');
  await expect(report).toBeVisible();
  await expect(report).toContainText('Учебный пример, ИИ не вызывался');
  await expect(report).toContainText('не относится к вашему маршруту, профилю или фотографиям');
  await expect(report.getByRole('heading', { name: 'Сильные стороны' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Зоны для внимания' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Неизвестные данные' })).toBeVisible();
  expect(externalRequests).toEqual([]);
  expect(saveRequests).toEqual([]);

  await review.getByRole('button', { name: 'Назад к итогу' }).click();
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  await openJournal(page);
  const journalPages = await readJournalPages(page);
  expect(journalPages).toHaveLength(6);
  expect(journalPages.some((entry) => entry.text.includes('Учебный пример'))).toBe(false);

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const reopened = await openFinalReview(page);
  await expect(reopened.getByTestId('educational-review-report')).toContainText('Учебный пример, ИИ не вызывался');
  await expect(reopened.getByRole('button', { name: 'Учебный пример открыт' })).toBeDisabled();
  expect(externalRequests).toEqual([]);
  expect(saveRequests).toEqual([]);
});

test('real AI review requires explicit consent and declining makes zero /api/review requests', async ({ page }) => {
  const externalRequests = trackExternalRequests(page);
  const review = await openCompletedReview(page);
  const ai = aiMocks(page);
  await expect(review.getByRole('heading', { name: /Реальное ИИ-ревью \(GigaChat\)/ })).toBeVisible();
  await expect(review.getByText('GigaChat готов', { exact: true })).toBeVisible();
  await expect(review.getByTestId('start-real-review')).toBeEnabled();
  expect(ai.reviewRequests).toEqual([]);

  await review.getByTestId('start-real-review').click();
  await expect(review.getByRole('heading', { name: 'Перед отправкой' })).toBeVisible();
  await expect(review.getByText('Что уйдёт')).toBeVisible();
  await expect(review.getByText('Что не уйдёт')).toBeVisible();
  await expect(review.getByRole('button', { name: 'Отправить и получить разбор' })).toBeVisible();
  expect(ai.reviewRequests).toEqual([]);

  await review.getByRole('button', { name: 'Не передавать данные' }).click();
  await expect(review.getByText(/Вы отказались от внешней передачи/)).toBeVisible();
  expect(ai.reviewRequests).toEqual([]);
  expect(externalRequests).toEqual([]);

  await review.getByRole('button', { name: 'Назад к итогу' }).click();
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  await expect(page.locator('.outcome-grid')).toContainText('Неизвестно');
});

test('real AI review shows explicit unavailability when health is unconfigured or unreachable and can retry', async ({ page }) => {
  await enterDemo(page);
  const ai = aiMocks(page);
  ai.health = 'unconfigured';
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);

  let review = await openFinalReview(page);
  await expect(review.getByText('Недоступно', { exact: true })).toBeVisible();
  await expect(review.getByText('Недоступно: серверный ИИ не настроен.')).toBeVisible();
  await expect(review.getByTestId('start-real-review')).toBeDisabled();
  expect(ai.reviewRequests).toEqual([]);

  await review.getByRole('button', { name: 'Назад к итогу' }).click();
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  ai.health = 'unreachable';
  review = await openFinalReview(page);
  await expect(review.getByText('Сервер недоступен', { exact: true })).toBeVisible();
  await expect(review.getByText('Сервер ревью недоступен. Проверьте, что сервер запущен.')).toBeVisible();
  await expect(review.getByTestId('start-real-review')).toBeDisabled();
  expect(ai.reviewRequests).toEqual([]);

  ai.health = 'available';
  await review.getByRole('button', { name: 'Проверить снова' }).click();
  await expect(review.getByText('GigaChat готов', { exact: true })).toBeVisible();
  await expect(review.getByTestId('start-real-review')).toBeEnabled();
});

test('real AI review sends consent payload, shows pending then three report sections, persists and reset clears stored report', async ({ page }) => {
  await enterDemo(page);
  const ai = aiMocks(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);

  let capturedBody: {
    consent: boolean;
    questVersion: string;
    snapshotId: string;
    routeStatus: string;
    criteria: unknown[];
    evidence: Array<{ photoDataUrl?: string }>;
  } | null = null;
  let releaseReview: (() => void) | null = null;
  ai.reviewHandler = async (route, request) => {
    capturedBody = request.postDataJSON();
    await new Promise<void>((resolve) => { releaseReview = resolve; });
    if (!capturedBody) return;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makeReviewSuccessBody(capturedBody.snapshotId)),
    });
  };

  const review = await openFinalReview(page);
  await expect(review.getByText('GigaChat готов', { exact: true })).toBeVisible();
  await review.getByTestId('start-real-review').click();
  await expect(review.getByRole('heading', { name: 'Перед отправкой' })).toBeVisible();
  expect(ai.reviewRequests).toHaveLength(0);

  await review.getByRole('button', { name: 'Отправить и получить разбор' }).click();
  await expect(review.getByRole('heading', { name: 'GigaChat анализирует свидетельства…' })).toBeVisible();
  await expect(review.getByRole('button', { name: 'GigaChat анализирует…' })).toBeDisabled();
  await expect.poll(() => ai.reviewRequests.length).toBe(1);
  await expect.poll(() => Boolean(capturedBody)).toBe(true);
  await expect.poll(() => Boolean(releaseReview)).toBe(true);

  const body = capturedBody as unknown as {
    consent: boolean;
    questVersion: string;
    snapshotId: string;
    routeStatus: string;
    criteria: unknown[];
    evidence: Array<{ photoDataUrl?: string }>;
  };
  expect(Object.keys(body).sort()).toEqual([
    'consent',
    'criteria',
    'evidence',
    'questVersion',
    'routeStatus',
    'snapshotId',
  ]);
  expect(body.consent).toBe(true);
  expect(body.routeStatus).toBe('completed');
  expect(body.questVersion).toBe('0.4.0-educational');
  expect(body.snapshotId.length).toBeGreaterThan(0);
  expect(body.criteria).toHaveLength(6);
  expect(body.evidence.length).toBeGreaterThan(0);
  expect(body.evidence.filter((item) => typeof item.photoDataUrl === 'string')).toHaveLength(3);
  const serializedBody = JSON.stringify(body);
  expect(serializedBody).not.toContain('qa@example.test');
  expect(serializedBody).not.toContain('ephemeral-demo-password');
  expect(body).not.toHaveProperty('profile');

  releaseReview!();
  await expect(review.getByRole('heading', { name: 'Разбор готов' })).toBeVisible();
  const report = review.getByTestId('real-review-report');
  await expect(report).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Сильные стороны' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Зоны для внимания' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Неизвестные данные' })).toBeVisible();
  await expect(report).toContainText('В синтетическом фото виден свободный подход к лотку.');
  await expect(report).toContainText('Стоит проверить видимую область вокруг лотка целиком.');
  await expect(report).toContainText('В наборе нет сведений об уровне шума.');
  await expect(report).toContainText('Модель: GigaChat-4-708B-A41B:1.2.17.11 · 1.2 с');
  await expect(report).toContainText('Отчёт не меняет маршрут и навык и не является диагнозом или лечением.');

  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem('spasi-druga-real-review-v1');
    return raw ? JSON.parse(raw) : null;
  });
  expect(stored).not.toBeNull();
  expect(stored.snapshotId).toBe(body.snapshotId);
  expect(ai.reviewRequests).toHaveLength(1);

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const reopened = await openFinalReview(page);
  await expect(reopened.getByRole('heading', { name: 'Разбор готов' })).toBeVisible();
  await expect(reopened.getByTestId('real-review-report')).toBeVisible();
  expect(ai.reviewRequests).toHaveLength(1);

  await reopened.getByRole('button', { name: 'К карте' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-quest')).toBeFocused();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Удалить локальные данные' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-q0')).toContainText('Сейчас');
  expect(await page.evaluate(() => localStorage.getItem('spasi-druga-real-review-v1'))).toBeNull();
  expect(await loadSnapshotInPage(page)).toEqual({ session: null, photos: [] });
});

test('real AI review errors are explicit, allow retry, and never silently fall back to the educational example', async ({ page }) => {
  await enterDemo(page);
  const ai = aiMocks(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);

  let mode: 'timeout' | 'network' = 'timeout';
  ai.reviewHandler = async (route) => {
    if (mode === 'timeout') {
      await route.fulfill({
        status: 504,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'error',
          mode: 'real_ai',
          error: { code: 'provider_timeout', message: 'Превышено время ожидания ответа ИИ.' },
        }),
      });
      return;
    }
    await route.abort('failed');
  };

  const review = await openFinalReview(page);
  await expect(review.getByText('GigaChat готов', { exact: true })).toBeVisible();
  await review.getByTestId('start-real-review').click();
  await expect(review.getByRole('heading', { name: 'Перед отправкой' })).toBeVisible();
  await review.getByRole('button', { name: 'Отправить и получить разбор' }).click();
  await expect(review.getByRole('heading', { name: 'Не удалось получить ревью' })).toBeVisible();
  await expect(review).toContainText('Превышено время ожидания ответа GigaChat. Попробуйте ещё раз.');
  await expect(review).toContainText('Прогресс и дневник сохранены. Учебный пример не подставляется автоматически.');
  await expect(review.getByTestId('educational-review-report')).toHaveCount(0);
  await expect(review.getByTestId('real-review-report')).toHaveCount(0);
  expect(ai.reviewRequests).toHaveLength(1);

  mode = 'network';
  await review.getByRole('button', { name: 'Повторить' }).click();
  await expect(review.getByText('Не удалось связаться с сервером ревью. Проверьте, что сервер запущен.')).toBeVisible();
  await expect(review.getByRole('heading', { name: 'Не удалось получить ревью' })).toBeVisible();
  await expect(review.getByTestId('educational-review-report')).toHaveCount(0);
  expect(ai.reviewRequests).toHaveLength(2);

  await review.getByRole('button', { name: 'Назад к режимам ревью' }).click();
  await expect(review.getByRole('heading', { name: 'Итоговое ревью' })).toBeVisible();
  await expect(review.getByRole('button', { name: 'Посмотреть учебный пример' })).toBeVisible();
  await expect(review.getByTestId('educational-review-report')).toHaveCount(0);
  await review.getByRole('button', { name: 'Назад к итогу' }).click();
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  await expect(page.locator('.outcome-grid')).toContainText('Неизвестно');
  expect(await page.evaluate(() => localStorage.getItem('spasi-druga-real-review-v1'))).toBeNull();
});

test('rejects a real review response with a foreign snapshot and stores nothing', async ({ page }) => {
  await enterDemo(page);
  const ai = aiMocks(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);

  let requestedSnapshot = '';
  ai.reviewHandler = async (route, request) => {
    const body = request.postDataJSON();
    requestedSnapshot = body.snapshotId;
    const staleBody = makeReviewSuccessBody('stale-snapshot-other');
    staleBody.provenance.questVersion = body.questVersion;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(staleBody),
    });
  };

  const review = await openFinalReview(page);
  await expect(review.getByText('GigaChat готов', { exact: true })).toBeVisible();
  await review.getByTestId('start-real-review').click();
  await review.getByRole('button', { name: 'Отправить и получить разбор' }).click();
  await expect(review.getByRole('heading', { name: 'Не удалось получить ревью' })).toBeVisible();
  await expect(review).toContainText('Ответ не относится к текущему сохранению. Повторите попытку.');
  await expect(review.getByTestId('educational-review-report')).toHaveCount(0);
  await expect(review.getByTestId('real-review-report')).toHaveCount(0);
  expect(requestedSnapshot.length).toBeGreaterThan(0);
  expect(ai.reviewRequests).toHaveLength(1);
  expect(await page.evaluate(() => localStorage.getItem('spasi-druga-real-review-v1'))).toBeNull();
});

test('ignores an in-flight real review response after local reset', async ({ page }) => {
  await enterDemo(page);
  const ai = aiMocks(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);

  let capturedBody: { snapshotId: string } | null = null;
  let releaseReview: (() => void) | null = null;
  ai.reviewHandler = async (route, request) => {
    capturedBody = request.postDataJSON();
    await new Promise<void>((resolve) => { releaseReview = resolve; });
    if (!capturedBody) return;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makeReviewSuccessBody(capturedBody.snapshotId)),
    });
  };

  const review = await openFinalReview(page);
  await expect(review.getByText('GigaChat готов', { exact: true })).toBeVisible();
  await review.getByTestId('start-real-review').click();
  await review.getByRole('button', { name: 'Отправить и получить разбор' }).click();
  await expect(review.getByRole('heading', { name: 'GigaChat анализирует свидетельства…' })).toBeVisible();
  await expect.poll(() => Boolean(releaseReview)).toBe(true);

  await page.keyboard.press('Escape');
  await expect(review).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Удалить локальные данные' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-q0')).toContainText('Сейчас');

  releaseReview!();
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => localStorage.getItem('spasi-druga-real-review-v1'))).toBeNull();
  expect(await loadSnapshotInPage(page)).toEqual({ session: null, photos: [] });
  await expect(page.getByTestId('final-review')).toHaveCount(0);
  expect(ai.reviewRequests).toHaveLength(1);

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-q0')).toContainText('Сейчас');
});
