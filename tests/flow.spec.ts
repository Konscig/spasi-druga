import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  aiMocks,
  answerTheoryCorrectly,
  beginStageBrief,
  completeEnvironmentChecklist,
  enterDemo,
  environmentChecklistLabels,
  loadPhotoSummaries,
  loadSnapshotInPage,
  makeReviewSuccessBody,
  navigateToOutcome,
  openCurrentStepFromStages,
  openFinalReview,
  openJournal,
  openMapTab,
  openStages,
  readJournalPages,
  readNormalizedText,
  seedScenario,
  startRoute,
  syntheticPhoto,
  testPhotoNextToFood,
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

  const resumed = await openCurrentStepFromStages(page, { startBrief: false });
  await expect(resumed).toHaveAttribute('data-step-view', 'evidence');
  await expect(resumed.getByTestId('stage-brief')).toHaveCount(0);
  await expect(resumed.locator('[data-testid^="evidence-"]')).toHaveCount(1);
  await expect(resumed.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  await expect(resumed.getByRole('heading', { name: 'Отметка по условиям места' })).toBeVisible();
  await expect(resumed.getByTestId('photo-saved-card')).toBeVisible();

  const expectedBytes = [...await readFile(syntheticPhoto)];
  const restoredPhoto = await loadSnapshotInPage(page);
  expect(restoredPhoto.photos).toHaveLength(1);
  expect(restoredPhoto.photos[0]).toMatchObject({
    fileName: 'litter-corner-clear.png',
    mimeType: 'image/png',
    bytes: expectedBytes,
  });

  await completeEnvironmentChecklist(resumed);
  await answerTheoryCorrectly(resumed, 'В тихом доступном месте отдельно от еды и воды');
  await expect(resumed).toHaveAttribute('data-step-view', 'check');
  await resumed.getByRole('button', { name: 'Проверить этап' }).click();
  await expect(resumed).toHaveAttribute('data-step-view', 'result');
  await expect(resumed.getByRole('heading', { name: 'Этап пройден' })).toBeVisible();
  await expect(resumed).toContainText('Уютный уголок');
  const nextStageAt = Date.now();
  await resumed.getByRole('button', { name: /Следующий этап/ }).click();
  await expect(resumed).toHaveAttribute('data-step-view', 'brief');
  await expect(resumed.getByTestId('stage-brief')).toBeVisible();
  await expect(resumed.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();
  const nextStageBegin = resumed.getByTestId('begin-stage-button');
  await expect(nextStageBegin).toHaveCount(0);
  await nextStageBegin.waitFor({ state: 'visible', timeout: 4000 });
  expect(Date.now() - nextStageAt).toBeGreaterThanOrEqual(1200);
  await nextStageBegin.click();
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
  await expect(page.getByText(/Остановлено на этапе 1 «Уютный уголок»/)).toBeVisible();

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
  await openCurrentStepFromStages(page, { startBrief: false });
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
  await openCurrentStepFromStages(page, { startBrief: false });
  await expect(page.getByTestId('step-modal')).toHaveAttribute('data-step-view', 'observing');
  await expect(page.getByTestId('step-modal').getByRole('heading', { name: 'Ожидание' })).toBeVisible();
});

test('completes the full educational route through single step screens, handles unknown evidence, and keeps a curated diary and reset', async ({ page }) => {
  const modal = await startRoute(page);

  // L1: photo evidence, checklist mark, theory question, then check
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'evidence');
  await expect(modal.locator('[data-testid="evidence-location_photo"]')).toBeVisible();
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(1);
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  await expect(modal.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(1);
  await completeEnvironmentChecklist(modal);
  await answerTheoryCorrectly(modal, 'В тихом доступном месте отдельно от еды и воды');
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await expect(modal.getByRole('heading', { name: 'Проверка этапа' })).toBeVisible();
  await modal.getByRole('button', { name: 'Проверить этап' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'result');
  await expect(modal.getByRole('heading', { name: 'Этап пройден' })).toBeVisible();
  await expect(modal).toContainText('Уютный уголок');
  await modal.getByRole('button', { name: /Следующий этап/ }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(modal.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();
  await beginStageBrief(modal);
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();

  // L2: photo evidence, two text evidence screens, theory question
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal.locator('[data-testid="evidence-tray_photo"]')).toBeVisible();
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  for (const heading of ['Размеры текстом', 'Сведения о лотке и наполнителе']) {
    await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(1);
    await expect(modal.getByRole('heading', { name: heading })).toBeVisible();
    await modal.locator('textarea').fill(`Учебная запись: ${heading}`);
    await modal.getByRole('button', { name: 'Сохранить и далее' }).click();
  }
  await answerTheoryCorrectly(modal, 'Оставить привычный или подмешивать новый постепенно');
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await modal.getByRole('button', { name: 'Проверить этап' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'result');
  await expect(modal).toContainText('Подходящий лоток');
  await modal.getByRole('button', { name: /Следующий этап/ }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(modal.getByRole('heading', { name: 'Первое знакомство' })).toBeVisible();
  await beginStageBrief(modal);
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Первое знакомство' })).toBeVisible();

  // L3: mark, record unknown observation, theory, then clarify unknown because unknown is not complete
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal.locator('[data-testid="evidence-use_mark"]')).toBeVisible();
  await modal.getByRole('button', { name: 'Отметить', exact: true }).click();
  await expect(modal.locator('[data-testid="evidence-observations"]')).toBeVisible();
  await modal.getByRole('button', { name: 'Пока неизвестно' }).click();
  await answerTheoryCorrectly(modal, 'Оставить лоток в тихом месте и дать время, без принуждения');
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await expect(modal.getByRole('heading', { name: 'Проверка этапа' })).toBeVisible();
  await expect(modal.getByRole('heading', { name: 'Этап пройден' })).toHaveCount(0);
  await expect(modal.getByText('Есть неизвестные свидетельства.')).toBeVisible();
  await expect(modal.locator('.step-footer .primary-button')).toHaveText('Уточнить: Наблюдение или самоотчёт');
  await modal.getByRole('button', { name: 'Уточнить: Наблюдение или самоотчёт' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'evidence');
  await expect(modal.locator('[data-testid="evidence-observations"]')).toBeVisible();
  await expect(modal.getByTestId('step-comment')).toContainText('Уточните это свидетельство текстом');
  await expect(modal.getByRole('button', { name: 'Пока неизвестно' })).toHaveCount(0);
  await modal.locator('textarea').fill('Учебное наблюдение после уточнения');
  await modal.getByRole('button', { name: 'Сохранить и далее' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await expect(modal.getByRole('heading', { name: 'Проверка этапа' })).toBeVisible();
  await expect(modal.getByRole('heading', { name: 'Этап пройден' })).toHaveCount(0);
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(0);
  await modal.getByRole('button', { name: 'Проверить этап' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'result');
  await expect(modal).toContainText('Первое знакомство');
  await modal.getByRole('button', { name: /Следующий этап/ }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(modal.getByRole('heading', { name: 'Закрепление' })).toBeVisible();
  await beginStageBrief(modal);
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Закрепление' })).toBeVisible();

  // L4: photo + observation + theory, then outcome
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal.locator('[data-testid="evidence-care_photo"]')).toBeVisible();
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  await expect(modal.locator('[data-testid="evidence-observations"]')).toBeVisible();
  await modal.locator('textarea').fill('Учебное наблюдение');
  await modal.getByRole('button', { name: 'Сохранить и далее' }).click();
  await answerTheoryCorrectly(modal, 'Убирать твёрдые отходы и загрязнённые комки минимум раз в день, регулярно мыть лоток');
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await modal.getByRole('button', { name: 'Проверить этап' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'result');
  await expect(modal.getByRole('heading', { name: 'Этап пройден' })).toBeVisible();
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

test('checklist requires all four items and stores the summarized value; theory shows alert feedback and only records knowledge_check after a correct answer', async ({ page }) => {
  const modal = await startRoute(page);
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  await expect(modal.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  const markButton = modal.getByRole('button', { name: 'Отметить', exact: true });
  await expect(modal.getByRole('checkbox')).toHaveCount(4);
  await expect(markButton).toBeDisabled();
  for (const label of environmentChecklistLabels.slice(0, 3)) {
    await modal.getByRole('checkbox', { name: label, exact: true }).check();
    await expect(markButton).toBeDisabled();
  }
  await modal.getByRole('checkbox', { name: environmentChecklistLabels[3], exact: true }).check();
  await expect(markButton).toBeEnabled();
  await markButton.click();
  await expect(modal.locator('[data-testid="evidence-knowledge_check"]')).toBeVisible();
  await expect.poll(async () => {
    const snapshot = await loadSnapshotInPage(page);
    const state = snapshot.session?.state as {
      evidenceKinds?: string[];
      events?: Array<{ type: string; data: { kind?: string; value?: string | null } }>;
    } | undefined;
    return {
      evidenceKinds: state?.evidenceKinds,
      checklistValue: state?.events
        ?.filter((event) => event.type === 'evidence_recorded' && event.data.kind === 'environment_checklist')
        .map((event) => event.data.value),
    };
  }).toEqual({
    evidenceKinds: ['location_photo', 'environment_checklist'],
    checklistValue: [`Проверено: ${environmentChecklistLabels.join('; ')}`],
  });

  const options = modal.getByTestId('theory-options');
  await expect(options.locator('legend')).toHaveText('Где лучше поставить лоток?');
  await expect(options.getByRole('radio')).toHaveCount(3);
  await expect(modal.getByRole('button', { name: 'Пока неизвестно' })).toHaveCount(0);
  const answerButton = modal.getByRole('button', { name: 'Ответить' });
  await expect(answerButton).toBeDisabled();
  await options.getByRole('radio', { name: 'Вплотную к мискам с едой и водой' }).check();
  await expect(answerButton).toBeEnabled();
  await answerButton.click();
  const feedback = modal.getByTestId('theory-feedback');
  await expect(feedback).toHaveAttribute('role', 'alert');
  await expect(feedback).toContainText('Не совсем — попробуй ещё.');
  await expect(feedback).toContainText('Большинство кошек предпочитают тихое, приватное место отдельно от зоны кормления, с доступом 24 часа.');
  await expect(feedback.locator('.source-links a')).toHaveCount(3);
  expect(
    await loadSnapshotInPage(page).then((snapshot) => (snapshot.session?.state as { evidenceKinds?: string[] }).evidenceKinds),
  ).toEqual(['location_photo', 'environment_checklist']);

  await options.getByRole('radio', { name: 'В тихом доступном месте отдельно от еды и воды' }).check();
  await expect(feedback).toHaveCount(0);
  await expect(answerButton).toBeEnabled();
  await answerButton.click();
  await expect(feedback).toHaveAttribute('role', 'status');
  await expect(feedback).toContainText('Отлично! Верно.');
  await expect(feedback).toContainText('Большинство кошек предпочитают');
  await expect(feedback.locator('.source-links a')).toHaveCount(3);
  expect(
    await loadSnapshotInPage(page).then((snapshot) => (snapshot.session?.state as { evidenceKinds?: string[] }).evidenceKinds),
  ).toEqual(['location_photo', 'environment_checklist']);

  await modal.getByRole('button', { name: 'Продолжить' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await expect.poll(async () => {
    const snapshot = await loadSnapshotInPage(page);
    const state = snapshot.session?.state as {
      evidenceKinds?: string[];
      events?: Array<{ type: string; data: { kind?: string; value?: string | null } }>;
    } | undefined;
    const record = state?.events?.find((event) => (
      event.type === 'evidence_recorded' && event.data.kind === 'knowledge_check'
    ));
    return {
      evidenceKinds: state?.evidenceKinds,
      knowledgeValue: record?.data.value ?? null,
    };
  }).toEqual({
    evidenceKinds: ['location_photo', 'environment_checklist', 'knowledge_check'],
    knowledgeValue: 'Ответ: «В тихом доступном месте отдельно от еды и воды» — верно. Большинство кошек предпочитают тихое, приватное место отдельно от зоны кормления, с доступом 24 часа. Лоток рядом с едой и водой может им мешать. Источники: Cornell Feline Health Center; AAFP/ISFM 2014.',
  });
});

test('photo upload accepts a real owner test JPEG preprocessed to 768x576 and ≤200 KiB, rejects HEIC disguised as JPG and a corrupt file without saving evidence', async ({ page }) => {
  const modal = await startRoute(page);
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal.locator('[data-testid="evidence-location_photo"]')).toBeVisible();
  await expect(modal).toContainText('Большие фото уменьшим до 768 px по длинной стороне и сожмём для ревью — детали сохранятся.');
  const fileInput = modal.locator('input[type="file"]');

  await fileInput.setInputFiles({
    name: 'broken.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00]),
  });
  await expect(modal.getByText('Не удалось открыть изображение. Файл повреждён или не поддерживается. Выберите другое фото.')).toBeVisible();
  await expect(modal.locator('[data-testid="evidence-location_photo"]')).toBeVisible();

  await fileInput.setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('000000186674797068656963000000006d6966316865696300000000', 'hex'),
  });
  await expect(modal.getByText('Файл в формате HEIC/HEIF, хотя расширение .jpg. Выберите JPEG, PNG или WebP или сохраните фото как JPEG.')).toBeVisible();
  await expect(modal.locator('[data-testid="evidence-location_photo"]')).toBeVisible();
  await expect.poll(async () => (await loadPhotoSummaries(page)).length).toBe(0);
  expect(
    await loadSnapshotInPage(page).then((snapshot) => (snapshot.session?.state as { evidenceKinds?: string[] }).evidenceKinds),
  ).toEqual([]);

  const sourceBytes = await readFile(testPhotoNextToFood);
  const sourceHash = [...createHash('sha256').update(sourceBytes).digest()];
  await fileInput.setInputFiles(testPhotoNextToFood);
  await expect(modal.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  await expect.poll(async () => (await loadPhotoSummaries(page)).length).toBe(1);
  const [stored] = await loadPhotoSummaries(page);
  expect(stored).toMatchObject({
    fileName: 'litter-next-to-food.jpg',
    mimeType: 'image/jpeg',
    width: 768,
    height: 576,
  });
  expect(stored.size).toBeGreaterThan(0);
  expect(stored.size).toBeLessThanOrEqual(200 * 1024);
  expect(stored.size).toBeLessThan(sourceBytes.length);
  expect(stored.sha256).not.toEqual(sourceHash);
});

test('oversized JPEG upload is compressed to 768x576 and at most 200 KiB', async ({ page }) => {
  const modal = await startRoute(page);
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal.locator('[data-testid="evidence-location_photo"]')).toBeVisible();
  const sourceBytes = await readFile(testPhotoNextToFood);
  const oversized = Buffer.concat([sourceBytes, Buffer.alloc(1_200_000)]);
  expect(oversized.length).toBeGreaterThan(2 * 1024 * 1024);
  await modal.locator('input[type="file"]').setInputFiles({
    name: 'large-location.jpg',
    mimeType: 'image/jpeg',
    buffer: oversized,
  });
  await expect(modal.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  await expect.poll(async () => (await loadPhotoSummaries(page)).length).toBe(1);
  const [stored] = await loadPhotoSummaries(page);
  expect(stored.fileName).toBe('large-location.jpg');
  expect(stored.mimeType).toBe('image/jpeg');
  expect(stored.width).toBe(768);
  expect(stored.height).toBe(576);
  expect(stored.size).toBeGreaterThan(0);
  expect(stored.size).toBeLessThanOrEqual(200 * 1024);
  expect(stored.size).toBeLessThan(oversized.length);
});

test('EXIF-oriented JPEG upload is re-encoded with upright dimensions', async ({ page }) => {
  await enterDemo(page);
  const seeded = await seedScenario(page, 'active-l2');
  expect(seeded.routeStatus).toBe('active');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  const modal = await openCurrentStepFromStages(page);
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal.locator('[data-testid="evidence-tray_photo"]')).toBeVisible();
  const sourceBytes = await readFile(testPhotoNextToFood);
  const app1Payload = Buffer.concat([
    Buffer.from('Exif\0\0', 'binary'),
    Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]),
    Buffer.from([0x01, 0x00]),
    Buffer.from([0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00]),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
  ]);
  const segment = Buffer.concat([
    Buffer.from([0xff, 0xe1, (app1Payload.length + 2) >> 8, (app1Payload.length + 2) & 0xff]),
    app1Payload,
  ]);
  const oriented = Buffer.concat([sourceBytes.subarray(0, 2), segment, sourceBytes.subarray(2)]);
  await modal.locator('input[type="file"]').setInputFiles({
    name: 'rotated-photo.jpg',
    mimeType: 'image/jpeg',
    buffer: oriented,
  });
  await expect(modal.locator('[data-testid="evidence-measurements"]')).toBeVisible();
  await expect.poll(async () => (await loadPhotoSummaries(page)).length).toBe(1);
  const [stored] = await loadPhotoSummaries(page);
  expect(stored.fileName).toBe('rotated-photo.jpg');
  expect(stored.mimeType).toBe('image/jpeg');
  expect(stored.size).toBeLessThanOrEqual(200 * 1024);
  expect(stored.size).not.toBe(oriented.length);
  expect(stored.width).toBeLessThan(stored.height);
  expect(stored.width).toBe(576);
  expect(stored.height).toBe(768);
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
  const testPhotoDetails = review.getByTestId('review-test-photos');
  await expect(testPhotoDetails).toBeVisible();
  await expect(testPhotoDetails.locator('summary')).toHaveText('Пример разбора тестовых фото');
  await testPhotoDetails.locator('summary').click();
  await expect(testPhotoDetails.getByTestId('test-photo-review-preview')).toBeVisible();
  await expect(review.getByTestId('cleaning-frequency-quiz')).toHaveCount(1);
  await expect(review.getByTestId('review-sources')).toBeVisible();
  await expect(review.getByTestId('review-sources').locator('.source-links a')).toHaveCount(3);

  const saveRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/review') saveRequests.push(request.url());
  });

  await review.getByRole('button', { name: 'Посмотреть учебный пример' }).click();
  const report = review.getByTestId('educational-review-report');
  await expect(report).toBeVisible();
  await expect(report).toBeFocused();
  await expect.poll(async () => report.evaluate((element) => {
    const scroller = element.closest('.step-scroll');
    if (!scroller) return 999;
    return Math.round(element.getBoundingClientRect().top - scroller.getBoundingClientRect().top);
  })).toBeLessThan(80);
  await expect(report).toContainText('Учебный пример, ИИ не вызывался');
  await expect(report).toContainText('не относится к вашему маршруту, профилю или фотографиям');
  await expect(report.getByRole('heading', { name: 'Сильные стороны' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Зоны для внимания' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Неизвестные данные' })).toBeVisible();
  await expect(review.getByTestId('cleaning-frequency-quiz')).toHaveCount(1);
  await expect(review.getByTestId('cleaning-frequency-quiz')).toBeVisible();
  await expect(review.getByTestId('review-test-photos')).toHaveCount(0);
  await expect(review.getByTestId('review-sources')).toHaveCount(1);
  await expect(report.getByTestId('review-sources')).toBeVisible();
  expect(await review.evaluate((element) => {
    const reportElement = element.querySelector('[data-testid="educational-review-report"]');
    const quizElement = element.querySelector('[data-testid="cleaning-frequency-quiz"]');
    if (!reportElement || !quizElement) return false;
    return Boolean(reportElement.compareDocumentPosition(quizElement) & Node.DOCUMENT_POSITION_FOLLOWING);
  })).toBe(true);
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
  await expect(reopened.getByTestId('cleaning-frequency-quiz')).toHaveCount(1);
  expect(externalRequests).toEqual([]);
  expect(saveRequests).toEqual([]);
});

test('review tab preview opens before route completion with 8 criteria, test photos and quiz, makes no API or storage writes, and closes with focus return', async ({ page }) => {
  const externalRequests = trackExternalRequests(page);
  await enterDemo(page);
  const ai = aiMocks(page);
  const seeded = await seedScenario(page, 'active-l2');
  expect(seeded.routeStatus).toBe('active');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  const snapshotBefore = await loadSnapshotInPage(page);
  expect((await page.locator('.app-tabs button').allInnerTexts()).map((text) => text.trim())).toEqual(['Карта', 'Ревью', 'Дневник']);
  await expect(page.locator('#app-tab-review')).toBeVisible();
  await openJournal(page);
  await expect(page.locator('#app-tab-review')).toBeVisible();
  await openMapTab(page);
  expect(await page.evaluate(() => localStorage.getItem('spasi-druga-real-review-v1'))).toBeNull();

  await page.locator('#app-tab-review').click();
  const review = page.getByTestId('final-review');
  await expect(review).toBeVisible();
  await expect(review.getByRole('heading', { name: 'Итоговое ревью' })).toBeVisible();
  await expect(review.getByText('Ревью откроется после завершения или остановки маршрута. Сейчас можно посмотреть, как оно устроено, и примеры разбора тестовых фото.')).toBeVisible();

  const criteria = review.getByTestId('review-criteria');
  await expect(criteria.locator('li')).toHaveCount(8);
  await expect(criteria).toContainText('Лоток отдельно от еды и воды');
  await expect(criteria).toContainText('Лоток используется по назначению');

  const preview = review.getByTestId('test-photo-review-preview');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('Демо · ИИ не вызывался');
  const bad = preview.getByTestId('test-photo-litter-next-to-food');
  await expect(bad).toHaveAttribute('data-severity', 'bad');
  await expect(bad).toContainText('Плохо');
  await expect(bad.locator('.source-links a')).toHaveCount(3);
  const badHighlight = bad.getByTestId('photo-highlight-litter-next-to-food');
  await expect(badHighlight).toHaveAttribute('data-severity', 'bad');
  expect(await badHighlight.evaluate((element) => getComputedStyle(element).borderTopColor)).toBe('rgb(161, 40, 64)');

  const positive = preview.getByTestId('test-photo-litter-used-urine');
  await expect(positive).toHaveAttribute('data-severity', 'positive');
  await expect(positive).toContainText('Отлично!');
  const bubble = positive.getByTestId('gigachat-example-reply');
  await expect(bubble).toBeVisible();
  await expect(bubble).toContainText('Отлично! Лоток стоит как надо, но не забывай убирать! Как часто будешь это делать?');
  const positiveHighlight = positive.getByTestId('photo-highlight-litter-used-urine');
  await expect(positiveHighlight).toHaveAttribute('data-severity', 'positive');
  await expect(positiveHighlight).toHaveClass(/test-photo-highlight-positive/);
  expect(await positiveHighlight.evaluate((element) => getComputedStyle(element).borderTopColor)).toBe('rgb(35, 107, 72)');
  await expect(positive.locator('.source-links a')).toHaveCount(2);

  const attention = preview.getByTestId('test-photo-litter-cramped-bathroom');
  await expect(attention).toHaveAttribute('data-severity', 'attention');
  await expect(attention).toContainText('Внимание');
  await expect(attention.locator('.source-links a')).toHaveCount(2);
  for (const card of [bad, positive, attention]) {
    await card.scrollIntoViewIfNeeded();
    const image = card.locator('img');
    await expect(image).toBeVisible();
    await expect.poll(async () => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
  }

  await expect(review.getByTestId('review-sources')).toBeVisible();
  await expect(review.getByTestId('review-sources').locator('.source-links a')).toHaveCount(3);
  await expect(preview.locator('.source-links a').first()).toBeVisible();

  const quizzes = review.getByTestId('cleaning-frequency-quiz');
  await expect(quizzes).toHaveCount(1);
  const quiz = quizzes.first();
  await expect(quiz.getByRole('heading', { name: 'Как часто будешь убирать наполнитель?' })).toBeVisible();
  await expect(quiz.getByRole('radio')).toHaveCount(3);
  const quizCheck = quiz.getByTestId('cleaning-quiz-check');
  await expect(quizCheck).toHaveText('Проверить');
  await expect(quizCheck).toBeDisabled();
  await quiz.getByRole('radio', { name: /Раз в неделю, если появится запах/ }).check();
  await expect(quizCheck).toBeEnabled();
  await quizCheck.click();
  const quizFeedback = quiz.getByTestId('cleaning-quiz-feedback');
  await expect(quizFeedback).toHaveAttribute('role', 'alert');
  await expect(quizFeedback).toContainText('Не совсем — попробуй ещё.');
  await quiz.getByRole('radio', { name: /Минимум раз в день — убирать комки и отходы/ }).check();
  await expect(quizFeedback).toHaveCount(0);
  await expect(quizCheck).toBeEnabled();
  await quizCheck.click();
  await expect(quizFeedback).toHaveAttribute('role', 'status');
  await expect(quizFeedback).toContainText('Отлично! Так лоток останется чистым и приятным для котика.');
  await expect(quizFeedback).toContainText('1–4 недели');
  await expect(quizFeedback.locator('.source-links a')).toHaveCount(2);

  expect(ai.healthRequests).toEqual([]);
  expect(ai.reviewRequests).toEqual([]);
  expect(externalRequests).toEqual([]);
  expect(await loadSnapshotInPage(page)).toEqual(snapshotBefore);
  expect(await page.evaluate(() => localStorage.getItem('spasi-druga-real-review-v1'))).toBeNull();

  await review.getByRole('button', { name: 'К карте' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#app-tab-review')).toBeFocused();

  await page.locator('#app-tab-review').click();
  await expect(review).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#app-tab-review')).toBeFocused();

  await openJournal(page);
  await page.locator('#app-tab-review').click();
  await expect(review).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('journal')).toBeVisible();
  await expect(page.locator('#app-tab-review')).toBeFocused();
  expect(ai.healthRequests).toEqual([]);
  expect(ai.reviewRequests).toEqual([]);
  expect(externalRequests).toEqual([]);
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
  const costEstimate = review.getByTestId('review-cost-estimate');
  await expect(costEstimate).toBeVisible();
  const costEstimateText = await readNormalizedText(costEstimate);
  expect(costEstimateText).toContain('Фото: 3 × ≈1 400 = ≈4 200 токенов');
  expect(costEstimateText).toContain('Весь запрос: ≈6 600 токенов + ответ до 1 800 токенов');
  expect(costEstimateText).toContain('По тарифу Cloud.ru: 0 ₽ — модель GigaChat/GigaChat-4-708B-A41 сейчас бесплатна (вход и выход 0 ₽/1 млн токенов).');
  expect(costEstimateText).toContain('Оценка до отправки; точные токены и стоимость появятся в отчёте после ответа GigaChat.');
  expect(await readNormalizedText(review)).toContain('Фото — до 4; на устройстве сжимаем до 768 px по длинной стороне (≈200 КБ), EXIF вырезается; сервер принимает JPEG/PNG/WebP до 2 МБ.');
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
  expect(body.criteria).toHaveLength(8);
  expect((body.criteria as Array<{ id: string }>).map((criterion) => criterion.id)).toEqual([
    'C01', 'C02', 'C03', 'C04.1', 'C04.2', 'C04.3', 'C05', 'C06',
  ]);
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
  await expect(report).toContainText('На фото зона лотка отделена от мисок еды и воды.');
  await expect(report).toContainText('Отлично! Лоток стоит как надо, но не забывай убирать! Как часто будешь это делать?');
  await expect(report).toContainText('Модель: GigaChat-4-708B-A41B:1.2.17.11 · 1,2 с');
  await expect(report).toContainText('Отчёт не меняет маршрут и навык и не является диагнозом или лечением.');
  const actualCost = report.getByTestId('review-actual-cost');
  await expect(actualCost).toBeVisible();
  expect(await readNormalizedText(actualCost)).toBe('Токены: 5 070 вход / 543 выход / 5 613 всего · фото ≈2 670 токенов входа · стоимость: 0 ₽ (тариф модели 0 ₽/1 млн)');
  await expect(report.getByTestId('review-sources')).toBeVisible();
  await expect(review.getByTestId('cleaning-frequency-quiz')).toHaveCount(1);
  expect(await review.evaluate((element) => {
    const reportElement = element.querySelector('[data-testid="real-review-report"]');
    const quizElement = element.querySelector('[data-testid="cleaning-frequency-quiz"]');
    if (!reportElement || !quizElement) return false;
    return Boolean(reportElement.compareDocumentPosition(quizElement) & Node.DOCUMENT_POSITION_FOLLOWING);
  })).toBe(true);

  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem('spasi-druga-real-review-v1');
    return raw ? JSON.parse(raw) : null;
  });
  expect(stored).not.toBeNull();
  expect(stored.snapshotId).toBe(body.snapshotId);
  expect(stored.provenance.cost).toMatchObject({
    currency: 'RUB',
    estimatedImageTokens: 2670,
    promptTokens: 5070,
    completionTokens: 543,
    totalTokens: 5613,
    totalCostRub: 0,
  });
  expect(ai.reviewRequests).toHaveLength(1);

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const reopened = await openFinalReview(page);
  await expect(reopened.getByRole('heading', { name: 'Разбор готов' })).toBeVisible();
  const reopenedReport = reopened.getByTestId('real-review-report');
  await expect(reopenedReport).toBeVisible();
  expect(await readNormalizedText(reopenedReport.getByTestId('review-actual-cost'))).toBe('Токены: 5 070 вход / 543 выход / 5 613 всего · фото ≈2 670 токенов входа · стоимость: 0 ₽ (тариф модели 0 ₽/1 млн)');
  await expect(reopened.getByTestId('cleaning-frequency-quiz')).toHaveCount(1);
  expect(ai.reviewRequests).toHaveLength(1);

  await reopened.getByRole('button', { name: 'К карте' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#app-tab-review')).toBeFocused();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Удалить локальные данные' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-q0')).toContainText('Сейчас');
  expect(await page.evaluate(() => localStorage.getItem('spasi-druga-real-review-v1'))).toBeNull();
  expect(await loadSnapshotInPage(page)).toEqual({ session: null, photos: [] });
});

test('real review consent shows unknown-model pricing without 0 ₽, and paid rate estimates rubles', async ({ page }) => {
  const externalRequests = trackExternalRequests(page);
  await enterDemo(page);
  const ai = aiMocks(page);
  ai.model = 'GigaChat/Unknown-Paid-Model';
  ai.pricing = null;
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  const review = await openFinalReview(page);
  await expect(review.getByText('GigaChat готов', { exact: true })).toBeVisible();
  await review.getByTestId('start-real-review').click();
  await expect(review.getByRole('heading', { name: 'Перед отправкой' })).toBeVisible();
  const estimate = review.getByTestId('review-cost-estimate');
  await expect(estimate).toBeVisible();
  const unknownText = await readNormalizedText(estimate);
  expect(unknownText).toContain('Фото: 3 × ≈1 400 = ≈4 200 токенов');
  expect(unknownText).toContain('Весь запрос: ≈6 600 токенов + ответ до 1 800 токенов');
  expect(unknownText).toContain('Тариф модели не задан: токены учтены, стоимость уточнит сервер после ответа.');
  expect(unknownText).not.toContain('0 ₽');
  expect(unknownText).not.toContain('бесплатна');
  expect(ai.reviewRequests).toEqual([]);
  expect(externalRequests).toEqual([]);

  await review.getByRole('button', { name: 'Не передавать данные' }).click();
  await expect(review.getByText(/Вы отказались от внешней передачи/)).toBeVisible();
  await review.getByRole('button', { name: 'Назад к итогу' }).click();
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();

  ai.model = 'GigaChat/GigaChat-4-708B-A41';
  ai.pricing = {
    currency: 'RUB',
    inputPerMillionRub: 1000,
    outputPerMillionRub: 2000,
    source: 'env',
  };
  const reopened = await openFinalReview(page);
  await expect(reopened.getByText('GigaChat готов', { exact: true })).toBeVisible();
  await reopened.getByTestId('start-real-review').click();
  await expect(reopened.getByRole('heading', { name: 'Перед отправкой' })).toBeVisible();
  const paidText = await readNormalizedText(reopened.getByTestId('review-cost-estimate'));
  expect(paidText).toContain('Фото: 3 × ≈1 400 = ≈4 200 токенов');
  expect(paidText).toContain('По тарифу Cloud.ru: вход ≈6,60 ₽ · ответ ≈1,60 ₽ (≈800 токенов), максимум ≈3,60 ₽ (1 800 токенов) · итог ≈8,20 ₽, максимум ≈10,20 ₽.');
  expect(paidText).not.toMatch(/(^|\s)0 ₽/);
  expect(paidText).not.toContain('бесплатна');
  expect(ai.reviewRequests).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('real review report falls back to usage and pricing when provenance.cost is absent', async ({ page }) => {
  await enterDemo(page);
  const ai = aiMocks(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await navigateToOutcome(page);
  ai.reviewHandler = async (route, request) => {
    const requestBody = request.postDataJSON();
    const responseBody = makeReviewSuccessBody(requestBody.snapshotId);
    delete (responseBody.provenance as { cost?: unknown }).cost;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(responseBody),
    });
  };
  const review = await openFinalReview(page);
  await expect(review.getByText('GigaChat готов', { exact: true })).toBeVisible();
  await review.getByTestId('start-real-review').click();
  await expect(review.getByRole('heading', { name: 'Перед отправкой' })).toBeVisible();
  await review.getByRole('button', { name: 'Отправить и получить разбор' }).click();
  await expect(review.getByRole('heading', { name: 'Разбор готов' })).toBeVisible();
  const report = review.getByTestId('real-review-report');
  await expect(report).toBeVisible();
  expect(await readNormalizedText(report.getByTestId('review-actual-cost'))).toBe('Токены: 5 070 вход / 543 выход / 5 613 всего · фото ≈4 200 токенов входа · стоимость: 0 ₽ (тариф модели 0 ₽/1 млн)');
  expect(ai.reviewRequests).toHaveLength(1);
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
