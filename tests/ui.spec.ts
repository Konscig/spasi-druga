import { expect, test, type Page } from '@playwright/test';
import {
  beginStageBrief,
  completeEnvironmentChecklist,
  enterDemo,
  environmentChecklistLabels,
  expectNoHorizontalOverflow,
  installAiMocks,
  loadSnapshotInPage,
  openJournal,
  openStages,
  readJournalPages,
  seedScenario,
  startRoute,
  startRouteToBrief,
  syntheticPhoto,
  trackExternalRequests,
  waitForStoredSession,
} from './helpers';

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

test('Q0 opens as a one-question screen with back/Escape focus return and not-applicable stop without tasks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);

  await page.locator('#map-open-q0').click();
  const q0 = page.getByTestId('q0-screen');
  await expect(q0).toBeVisible();
  await expect(q0.getByRole('heading', { name: 'Перед началом' })).toBeVisible();
  await expect(q0.getByText('Подходит ли маршрут вашей ситуации?')).toBeVisible();
  await expect(q0.getByText('Нет ли сейчас причины срочно обратиться за помощью?')).toHaveCount(0);
  await expect(q0.locator('fieldset')).toHaveCount(1);
  await expect(q0.getByLabel('Ваше имя')).toHaveValue('');
  await expect(q0.getByLabel('Кличка питомца')).toHaveValue('');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-q0')).toBeFocused();

  await page.locator('#map-open-q0').click();
  await expect(q0).toBeVisible();
  await page.getByRole('radio', { name: /Профилактическое знакомство или ситуацию уже оценил ветеринар/ }).check();
  await q0.getByRole('button', { name: /^Продолжить/ }).click();
  await expect(q0.getByText('Нет ли сейчас причины срочно обратиться за помощью?')).toBeVisible();
  await expect(q0.getByText('Подходит ли маршрут вашей ситуации?')).toHaveCount(0);
  await expect(q0.locator('fieldset')).toHaveCount(1);

  await q0.getByRole('button', { name: 'Назад к вопросу применимости' }).click();
  await expect(q0.getByText('Подходит ли маршрут вашей ситуации?')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Профилактическое знакомство или ситуацию уже оценил ветеринар/ })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-q0')).toBeFocused();

  await openStages(page);
  await page.locator('#stages-q0-button').click();
  await expect(q0).toBeVisible();
  await expect(q0.getByText('Нет ли сейчас причины срочно обратиться за помощью?')).toBeVisible();
  await expect(q0.getByText('Подходит ли маршрут вашей ситуации?')).toHaveCount(0);
  await expect(q0.locator('fieldset')).toHaveCount(1);
  await q0.getByRole('button', { name: 'Назад к вопросу применимости' }).click();
  await expect(q0.getByText('Подходит ли маршрут вашей ситуации?')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Профилактическое знакомство или ситуацию уже оценил ветеринар/ })).toBeChecked();
  await q0.getByRole('button', { name: 'Назад к карте' }).click();
  await expect(page.getByTestId('quest-stages')).toBeVisible();
  await expect(page.locator('#stages-q0-button')).toBeFocused();
  await page.getByRole('button', { name: 'Назад к карте пути' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-quest')).toBeFocused();

  await page.locator('#map-open-q0').click();
  await expect(q0).toBeVisible();
  await expect(q0.getByText('Нет ли сейчас причины срочно обратиться за помощью?')).toBeVisible();
  await q0.getByRole('button', { name: 'Назад к вопросу применимости' }).click();
  await expect(q0.getByText('Подходит ли маршрут вашей ситуации?')).toBeVisible();
  await page.getByRole('radio', { name: /Есть проблема, которую ещё не оценил ветеринар/ }).check();
  await q0.getByRole('button', { name: /Подтвердить ответ/ }).click();
  await expect(page.getByTestId('q0-screen')).toHaveCount(0);
  await expect(page.getByTestId('step-modal')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
  await expect(page.getByText('По выбранному ответу этот учебный маршрут не подходит. Задание не запускалось.')).toBeVisible();
  await expect(page.locator('#open-review-button')).toBeVisible();

  await openJournal(page);
  const pages = await readJournalPages(page);
  expect(pages).toHaveLength(2);
  expect(pages.map((entry) => entry.type)).toEqual(['q0', 'route_outcome']);
  expect(pages[0].text).toContain('маршрут не подходит по ответам');
  expect(pages[1].text).toContain('Маршрут остановлен');
  expect(pages[1].text).toContain('Навык: неизвестно');
  expect(pages[1].text).not.toContain('Этап');
});

test('Q0 safety answer stops before tasks and shows urgent-help copy without any stage card', async ({ page }) => {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  const q0 = page.getByTestId('q0-screen');
  await page.getByRole('radio', { name: /Профилактическое знакомство или ситуацию уже оценил ветеринар/ }).check();
  await q0.getByRole('button', { name: /^Продолжить/ }).click();
  await page.getByRole('radio', { name: /Есть причина или я сомневаюсь/ }).check();
  await q0.getByRole('button', { name: /Подтвердить ответ/ }).click();

  await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
  await expect(page.getByText('Маршрут остановлен до начала заданий.')).toBeVisible();
  await expect(page.getByText(/Не ждите фото, таймер или итоговое ревью/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Итоговое ревью/ })).toBeVisible();
  await expect(page.getByTestId('step-modal')).toHaveCount(0);

  await openJournal(page);
  const pages = await readJournalPages(page);
  expect(pages).toHaveLength(2);
  expect(pages.map((entry) => entry.type)).toEqual(['q0', 'route_outcome']);
  expect(pages[0].text).toContain('отмечена необходимость срочной помощи');
  expect(pages[1].text).toContain('Маршрут остановлен');
  expect(pages[1].text).toContain('риск для питомца');
  expect(pages[1].text).toContain('помощь важнее фото, таймера и ревью');
  expect(pages[1].text).toContain('Навык: неизвестно');
  expect(pages.some((entry) => entry.type.startsWith('stage_'))).toBe(false);
});

test('stage brief shows now/todo/result with sources, reveals begin after delay, collapses into details above the task and resets on reopen and reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const externalRequests = trackExternalRequests(page);
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await page.getByRole('radio', { name: /Профилактическое знакомство или ситуацию уже оценил ветеринар/ }).check();
  await page.getByRole('button', { name: /^Продолжить/ }).click();
  await page.getByRole('radio', { name: /Сейчас нет такой причины/ }).check();
  const submitAt = Date.now();
  await page.getByRole('button', { name: /Подтвердить ответ/ }).click();
  const story = page.getByTestId('quest-story');
  await expect(story).toBeVisible();
  await expect(story).toContainText('Тёплый путь к уютному уголку');
  await story.getByRole('button', { name: 'Начать путь' }).click();
  const modal = page.getByTestId('step-modal');
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  const brief = modal.getByTestId('stage-brief');
  await expect(brief).toBeVisible();
  await expect(brief).toContainText('Этап 1 из 4 · Справка');
  await expect(brief.getByRole('heading', { name: 'Уютный уголок' })).toBeVisible();
  await expect(brief.getByText('Сейчас', { exact: true })).toBeVisible();
  await expect(brief.getByText('Что сделать', { exact: true })).toBeVisible();
  await expect(brief.getByText('Результат', { exact: true })).toBeVisible();
  await expect(brief).toContainText('Этап 1 из 4 · «Уютный уголок»');
  await expect(brief).toContainText('Осмотрите место лотка и сфотографируйте его. Затем отметьте 4 условия и ответьте на мини-вопрос.');
  await expect(brief).toContainText('Фото места, отметка по условиям и ответ на вопрос — затем проверка шага.');
  await expect(brief.locator('.source-links a')).toHaveCount(3);
  await expect(brief.locator('.source-links a').first()).toHaveAttribute('href', 'https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/feline-behavior-problems-house-soiling');
  await expect(modal.getByRole('button', { name: 'Остановить маршрут', exact: true })).toBeVisible();
  const beginButton = modal.getByTestId('begin-stage-button');
  await expect(beginButton).toHaveCount(0);
  await beginButton.waitFor({ state: 'visible', timeout: 4000 });
  expect(Date.now() - submitAt).toBeGreaterThanOrEqual(1200);
  await beginButton.click();
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(brief).toHaveCount(0);
  const collapsed = modal.getByTestId('stage-brief-collapsed');
  await expect(collapsed).toBeVisible();
  await expect(collapsed.locator('summary')).toHaveText('Этап 1 из 4 · Уютный уголок — справка');
  await expect(collapsed).not.toHaveJSProperty('open', true);
  expect(await modal.evaluate((element) => {
    const details = element.querySelector('[data-testid="stage-brief-collapsed"]');
    const content = element.querySelector('.step-content h1');
    const note = element.querySelector('[data-testid="step-comment"]');
    if (!details || !content || !note) return null;
    return {
      detailsBeforeContent: Boolean(details.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING),
      noteAfterContent: Boolean(note.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_PRECEDING),
    };
  })).toEqual({ detailsBeforeContent: true, noteAfterContent: true });
  await expect(modal.getByTestId('step-comment')).toContainText('Начнём с места для лотка');
  await collapsed.locator('summary').click();
  await expect(collapsed).toHaveAttribute('open', '');
  await expect(collapsed).toContainText('Что сделать');

  await modal.getByRole('button', { name: 'Назад к карте' }).click();
  await expect(page.getByTestId('quest-stages')).toBeVisible();
  const reopenAt = Date.now();
  await page.locator('#stage-open-step').click();
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(modal.getByTestId('stage-brief')).toBeVisible();
  await expect(beginButton).toHaveCount(0);
  await beginButton.waitFor({ state: 'visible', timeout: 4000 });
  expect(Date.now() - reopenAt).toBeGreaterThanOrEqual(1200);
  await beginButton.click();
  await expect(modal).toHaveAttribute('data-step-view', 'action');

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  const reloadAt = Date.now();
  await page.locator('#stage-open-step').click();
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(modal.getByTestId('stage-brief')).toBeVisible();
  await expect(beginButton).toHaveCount(0);
  await beginButton.waitFor({ state: 'visible', timeout: 4000 });
  expect(Date.now() - reloadAt).toBeGreaterThanOrEqual(1200);
  expect(externalRequests).toEqual([]);
});

test('top stop button opens confirmation, cancel returns focus, and confirm stops the route without a photo', async ({ page }) => {
  const modal = await startRouteToBrief(page);
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  const topStop = modal.getByRole('button', { name: 'Остановить маршрут', exact: true });
  await expect(topStop).toBeVisible();
  await topStop.click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Остановить маршрут?' })).toBeVisible();
  await expect(dialog.getByText('Продолжить будет нельзя. Прогресс сохранится в дневнике.')).toBeVisible();
  await expect(dialog).toBeFocused();
  const stopConfirmButton = dialog.getByRole('button', { name: 'Остановить маршрут', exact: true });
  const continueButton = dialog.getByRole('button', { name: 'Продолжить этап' });
  await page.keyboard.press('Tab');
  await expect(stopConfirmButton).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(continueButton).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(stopConfirmButton).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(topStop).toBeFocused();
  await topStop.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Продолжить этап' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(modal).toBeVisible();
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(topStop).toBeFocused();
  await topStop.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Остановить маршрут', exact: true }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
  await expect(page.getByText('Маршрут остановлен по вашему выбору.')).toBeVisible();
  await waitForStoredSession(page);
  await expect.poll(async () => {
    const snapshot = await loadSnapshotInPage(page);
    const state = snapshot.session?.state as { routeStatus?: string; stopReason?: string } | undefined;
    return {
      routeStatus: state?.routeStatus,
      stopReason: state?.stopReason,
      photoCount: snapshot.photos.length,
    };
  }).toEqual({ routeStatus: 'stopped', stopReason: 'user', photoCount: 0 });
});

test('outcome keeps both actions visible at 320 px and the active Map tab returns to the quest map', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  await page.getByRole('button', { name: /Итог маршрута/ }).click();
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  const tabsBox = await page.locator('.app-tabs').boundingBox();
  const mapButtonBox = await page.getByRole('button', { name: 'К карте пути' }).boundingBox();
  expect(tabsBox).not.toBeNull();
  expect(mapButtonBox).not.toBeNull();
  expect(mapButtonBox!.y + mapButtonBox!.height).toBeLessThanOrEqual(tabsBox!.y);
  await page.getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openJournal(page);
  await page.getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
});

test('root map and quest stages keep locked content out of DOM, ARIA, hover and keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);

  const forbidden = [
    'Уютный уголок',
    'Подходящий лоток',
    'Первое знакомство',
    'Закрепление',
    'Проверьте место и доступность лотка',
    'Осмотрите место для лотка',
    'Осмотрите место лотка и сфотографируйте его',
    'Черновик предлагает проверить среду',
    'Самопроверка владельца по условиям места',
    'Фото места и расположения лотка',
    'Отметка по условиям места',
    'Зачем это в черновике',
  ];
  const readScreenForLeaks = async (locator: ReturnType<Page['locator']>) => {
    const { text, aria } = await locator.evaluate((element) => ({
      text: element.textContent ?? '',
      aria: Array.from(element.querySelectorAll('*'))
        .map((node) => `${node.getAttribute('aria-label') ?? ''} ${node.getAttribute('title') ?? ''} ${node.getAttribute('alt') ?? ''}`)
        .join(' '),
    }));
    return { text, aria };
  };
  const expectNoLeaks = async (locator: ReturnType<Page['locator']>) => {
    const { text, aria } = await readScreenForLeaks(locator);
    for (const value of forbidden) {
      expect(text).not.toContain(value);
      expect(aria).not.toContain(value);
    }
  };

  const map = page.getByTestId('quest-map');
  await expect(map).toBeVisible();
  await expect(map.locator('.quest-tile')).toHaveCount(4);
  await expect(map.getByText('Знакомство', { exact: true })).toBeVisible();
  await expect(map.getByText('Дружба с лотком', { exact: true })).toBeVisible();
  await expect(map.getByText('Шерсть вокруг!', { exact: true })).toBeVisible();
  await expect(map.getByText('На улице', { exact: true })).toBeVisible();
  const lockedFutureNodes = map.locator('.quest-tile-locked');
  await expect(lockedFutureNodes).toHaveCount(2);
  for (let index = 0; index < 2; index += 1) {
    const node = lockedFutureNodes.nth(index);
    const lines = (await node.innerText()).split('\n').map((line) => line.trim()).filter(Boolean);
    expect(lines).toEqual(['КВЕСТ', index === 0 ? 'Шерсть вокруг!' : 'На улице', 'Скоро']);
    await expect(node.locator('button, a, input, select, textarea, [tabindex], [role="button"], [contenteditable="true"]')).toHaveCount(0);
  }
  await expectNoLeaks(map);
  await lockedFutureNodes.first().hover();
  await expect(lockedFutureNodes.first().locator('.quest-tile-static')).toBeVisible();
  await expectNoLeaks(map);

  await openStages(page);
  const stages = page.getByTestId('quest-stages');
  await expect(stages.getByText('Сначала пройдите Знакомство.')).toBeVisible();
  await expect(stages.locator('.map-node')).toHaveCount(4);
  const lockedStages = stages.locator('.map-node-locked');
  await expect(lockedStages).toHaveCount(4);
  for (let index = 0; index < 4; index += 1) {
    const node = lockedStages.nth(index);
    const lines = (await node.innerText()).split('\n').map((line) => line.trim()).filter(Boolean);
    expect(lines).toEqual([`Этап ${index + 1}`, 'Закрыто']);
    await expect(node.locator('button, a, input, select, textarea, [tabindex], [role="button"], [contenteditable="true"]')).toHaveCount(0);
  }
  await expect(stages.getByRole('button')).toHaveCount(3);
  await expect(stages.getByRole('button', { name: 'Проиграть историю ещё раз' })).toBeVisible();
  await expectNoLeaks(stages);
  await lockedStages.nth(1).hover();
  await expect(lockedStages.nth(1).locator('.map-node-static')).toBeVisible();
  await expectNoLeaks(stages);
  for (let step = 0; step < 8; step += 1) {
    await page.keyboard.press('Tab');
    const focusedInLocked = await page.evaluate(() => Boolean(document.activeElement?.closest('.map-node-locked, .quest-tile-locked')));
    expect(focusedInLocked).toBe(false);
  }

  await seedScenario(page, 'active-l2');
  await page.reload();
  await expect(map).toBeVisible();
  await openStages(page);
  const activeStages = page.getByTestId('quest-stages');
  await expect(activeStages.locator('.map-node-passed')).toHaveCount(1);
  await expect(activeStages.locator('.map-node-passed')).toContainText('Уютный уголок');
  await expect(activeStages.locator('.map-node-passed')).toContainText('Пройдено');
  await expect(activeStages.locator('.map-node-current')).toHaveCount(1);
  await expect(activeStages.locator('.map-node-current')).toContainText('Подходящий лоток');
  await expect(page.locator('#stage-open-step')).toHaveAttribute('aria-label', 'Открыть задание: Подходящий лоток');
  const activeLocked = activeStages.locator('.map-node-locked');
  await expect(activeLocked).toHaveCount(2);
  const lockedLines = await activeLocked.evaluateAll((nodes) => nodes.map((node) => (
    (node as HTMLElement).innerText.split('\n').map((line) => line.trim()).filter(Boolean)
  )));
  expect(lockedLines).toEqual([['Этап 3', 'Закрыто'], ['Этап 4', 'Закрыто']]);
  const activeText = await activeStages.evaluate((element) => element.textContent ?? '');
  const activeAria = await activeStages.evaluate((element) => Array.from(element.querySelectorAll('*')).map((node) => `${node.getAttribute('aria-label') ?? ''} ${node.getAttribute('title') ?? ''} ${node.getAttribute('alt') ?? ''}`).join(' '));
  for (const value of [
    'Первое знакомство',
    'Закрепление',
    'Покажите расположение лотка',
    'Поддерживайте чистоту',
    'Фиксируйте добровольное использование',
    'Фото отражает состояние',
    'Условия оценки ожидают экспертного согласования',
    'Срок наблюдения и критерий освоения не заданы',
    'Наблюдение или самоотчёт',
    'Фото чистого лотка',
    'Отметка о показе расположения',
    'Зачем это в черновике',
  ]) {
    expect(activeText).not.toContain(value);
    expect(activeAria).not.toContain(value);
  }
});

test('step screens show one action and one evidence at a time without old rationale, criterion or full evidence list blocks', async ({ page }) => {
  const modal = await startRoute(page);
  const forbidden = [
    'Зачем это в черновике',
    'Черновик предлагает проверить среду',
    'Самопроверка владельца по условиям места',
  ];
  const expectClean = async () => {
    const content = await modal.evaluate((element) => ({
      text: element.textContent ?? '',
      aria: Array.from(element.querySelectorAll('*')).map((node) => `${node.getAttribute('aria-label') ?? ''} ${node.getAttribute('title') ?? ''}`).join(' '),
    }));
    for (const value of forbidden) {
      expect(content.text).not.toContain(value);
      expect(content.aria).not.toContain(value);
    }
  };

  await expect(modal).toHaveAttribute('data-step-view', 'action');
  const collapsedBrief = modal.getByTestId('stage-brief-collapsed');
  await expect(collapsedBrief).toBeVisible();
  await expect(collapsedBrief.locator('summary')).toHaveText('Этап 1 из 4 · Уютный уголок — справка');
  await expect(modal.getByRole('heading', { name: 'Уютный уголок' })).toBeVisible();
  await expect(modal).toContainText('Осмотрите место для лотка: там тихо, к нему легко подойти, миски еды и воды стоят в другой зоне. Если лоток рядом с едой или водой — переставьте его.');
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(0);
  await expect(modal.locator('input, textarea')).toHaveCount(0);
  await expect(modal.getByText('Фото места и расположения лотка')).toHaveCount(0);
  await expect(modal.getByText('Отметка по условиям места')).toHaveCount(0);
  await expect(modal.locator('.step-footer .primary-button')).toHaveCount(1);
  await expect(modal.locator('.step-footer .primary-button')).toHaveText('Отметить действие');
  await expect(modal.getByTestId('step-comment')).toContainText('Начнём с места для лотка');
  expect(await modal.evaluate((element) => {
    const details = element.querySelector('[data-testid="stage-brief-collapsed"]');
    const content = element.querySelector('.step-content h1');
    const note = element.querySelector('[data-testid="step-comment"]');
    if (!details || !content || !note) return null;
    return {
      detailsBeforeContent: Boolean(details.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING),
      noteAfterContent: Boolean(note.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_PRECEDING),
    };
  })).toEqual({ detailsBeforeContent: true, noteAfterContent: true });
  await expectClean();

  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'evidence');
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(1);
  await expect(modal.locator('[data-testid="evidence-location_photo"]')).toBeVisible();
  await expect(modal.getByRole('heading', { name: 'Фото места и расположения лотка' })).toBeVisible();
  await expect(modal.getByText('Отметка по условиям места')).toHaveCount(0);
  await expect(modal.locator('input[type="file"]')).toHaveCount(1);
  await expect(modal.locator('textarea')).toHaveCount(0);
  await expect(modal.locator('.step-footer .primary-button')).toHaveCount(1);
  await expect(modal.locator('.step-footer .primary-button')).toContainText('Добавить фото');
  await expect(modal.getByRole('button', { name: 'Пока неизвестно' })).toBeVisible();
  await expect(modal.getByTestId('step-comment')).toContainText('Сфотографируйте место с лотком');
  await expectClean();

  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  await expect(modal).toHaveAttribute('data-step-view', 'evidence');
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(1);
  await expect(modal.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  await expect(modal.getByRole('heading', { name: 'Отметка по условиям места' })).toBeVisible();
  await expect(modal.getByText('Фото места и расположения лотка')).toHaveCount(0);
  await expect(modal.locator('input[type="checkbox"]')).toHaveCount(4);
  await expect(modal.locator('textarea')).toHaveCount(0);
  await expect(modal.locator('input[type="file"]')).toHaveCount(0);
  for (const label of environmentChecklistLabels) {
    await expect(modal.getByRole('checkbox', { name: label, exact: true })).toBeVisible();
  }
  await expect(modal.locator('.step-footer .primary-button')).toHaveCount(1);
  await expect(modal.locator('.step-footer .primary-button')).toHaveText('Отметить');
  await expect(modal.locator('.step-footer .primary-button')).toBeDisabled();
  await expect(modal.getByRole('button', { name: 'Пока неизвестно' })).toBeVisible();
  await expect(modal.getByTestId('photo-saved-card')).toBeVisible();
  await expectClean();

  await completeEnvironmentChecklist(modal);
  await expect(modal).toHaveAttribute('data-step-view', 'evidence');
  await expect(modal.locator('[data-testid="evidence-knowledge_check"]')).toBeVisible();
  await expect(modal.getByRole('heading', { name: 'Проверь себя' })).toBeVisible();
  await expect(modal.getByTestId('theory-options')).toBeVisible();
  await expect(modal.getByText('Где лучше поставить лоток?')).toBeVisible();
  await expect(modal.getByTestId('theory-options').getByRole('radio')).toHaveCount(3);
  await expect(modal.getByText('Отметка по условиям места')).toHaveCount(0);
  await expect(modal.getByRole('button', { name: 'Пока неизвестно' })).toHaveCount(0);
  await expect(modal.locator('.step-footer .primary-button')).toHaveCount(1);
  await expect(modal.locator('.step-footer .primary-button')).toHaveText('Ответить');
  await expect(modal.locator('.step-footer .primary-button')).toBeDisabled();
  await expect(modal.getByTestId('step-comment')).toContainText('Выберите один ответ');
  await expectClean();

  await modal.getByTestId('theory-options').getByRole('radio', { name: 'В тихом доступном месте отдельно от еды и воды' }).check();
  await expect(modal.locator('.step-footer .primary-button')).toBeEnabled();
  await modal.getByRole('button', { name: 'Ответить' }).click();
  await expect(modal.getByTestId('theory-feedback')).toHaveAttribute('role', 'status');
  await expect(modal.locator('.step-footer .primary-button')).toHaveText('Продолжить');
  await expectClean();
  await modal.getByRole('button', { name: 'Продолжить' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await expect(modal.getByRole('heading', { name: 'Проверка этапа' })).toBeVisible();
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(0);
  await expect(modal.locator('input, textarea')).toHaveCount(0);
  await expect(modal.locator('.step-footer .primary-button')).toHaveCount(1);
  await expect(modal.locator('.step-footer .primary-button')).toHaveText('Проверить этап');
  await expectClean();

  await modal.getByRole('button', { name: 'Проверить этап' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'result');
  await expect(modal.getByRole('heading', { name: 'Этап пройден' })).toBeVisible();
  await expect(modal.locator('[data-testid^="evidence-"]')).toHaveCount(0);
  await expect(modal.locator('input, textarea')).toHaveCount(0);
  await expect(modal.locator('.step-footer .primary-button')).toHaveCount(1);
  await expect(modal.locator('.step-footer .primary-button')).toContainText('Следующий этап');
  await expectClean();
});

test('safe stop button stays visible without scrolling on brief, checklist, theory and every step view at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const modal = await startRouteToBrief(page);

  const expectStopVisible = async (expectAtTop = true) => {
    const stop = modal.getByRole('button', { name: 'Нужна помощь — остановить маршрут', exact: true });
    await expect(stop).toBeVisible();
    await expect(stop).toBeEnabled();
    if (expectAtTop) {
      await expect.poll(async () => page.evaluate(() => {
        const scroll = document.querySelector('.step-scroll');
        return scroll instanceof HTMLElement ? scroll.scrollTop : -1;
      })).toBe(0);
    }
    const metrics = await stop.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const scroll = document.querySelector('.step-scroll');
      return {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        height: rect.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        inFooter: Boolean(element.closest('.step-footer')),
        scrollTop: scroll instanceof HTMLElement ? scroll.scrollTop : -1,
      };
    });
    expect(metrics.inFooter).toBe(true);
    expect(metrics.top).toBeGreaterThanOrEqual(0);
    expect(metrics.bottom).toBeLessThanOrEqual(metrics.viewportHeight);
    expect(metrics.left).toBeGreaterThanOrEqual(0);
    expect(metrics.right).toBeLessThanOrEqual(metrics.viewportWidth);
    // CSS sets min-height: 44px; allow subpixel layout rounding at 320 px.
    expect(metrics.height).toBeGreaterThanOrEqual(43.5);
    if (expectAtTop) {
      expect(metrics.scrollTop).toBe(0);
    }
    await expectNoHorizontalOverflow(page);
  };

  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(modal.getByTestId('stage-brief')).toBeVisible();
  await expectStopVisible();
  await beginStageBrief(modal);
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expectStopVisible();
  await modal.getByRole('button', { name: 'Отметить действие' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'evidence');
  await expect(modal.locator('[data-testid="evidence-location_photo"]')).toBeVisible();
  await expectStopVisible();
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  await expect(modal.locator('[data-testid="evidence-environment_checklist"]')).toBeVisible();
  await expectStopVisible();
  await completeEnvironmentChecklist(modal);
  await expect(modal.locator('[data-testid="evidence-knowledge_check"]')).toBeVisible();
  await expectStopVisible();
  await modal.getByTestId('theory-options').getByRole('radio', { name: 'В тихом доступном месте отдельно от еды и воды' }).check();
  await modal.getByRole('button', { name: 'Ответить' }).click();
  await expect(modal.getByTestId('theory-feedback')).toHaveAttribute('role', 'status');
  await expectStopVisible(false);
  await modal.getByRole('button', { name: 'Продолжить' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'check');
  await expectStopVisible();
  await modal.getByRole('button', { name: 'Проверить этап' }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'result');
  await expectStopVisible();
  await modal.getByRole('button', { name: /Следующий этап/ }).click();
  await expect(modal).toHaveAttribute('data-step-view', 'brief');
  await expect(modal.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();
  await expectStopVisible();
  await beginStageBrief(modal);
  await expect(modal).toHaveAttribute('data-step-view', 'action');
  await expect(modal.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();
  await expectStopVisible();
});

test('curated diary shows one card per page on mobile with keyboard, bounded swipes, photo cards and readable text-only cards', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openJournal(page);

  const pagesBefore = await readJournalPages(page);
  expect(pagesBefore).toHaveLength(6);
  expect(new Set(pagesBefore.map((entry) => entry.text)).size).toBe(6);

  const album = page.getByTestId('journal-album');
  const currentPage = page.getByTestId('journal-page-current');
  const previous = page.getByTestId('journal-page-prev');
  const next = page.getByTestId('journal-page-next');
  await album.focus();
  await page.keyboard.press('Home');
  await expect(currentPage.locator('[data-testid^="journal-entry-"]')).toHaveCount(1);
  await expect(previous).toBeDisabled();
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');

  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.album-page-counter')).toContainText('Страница 2 из 6');
  await expect(currentPage).toContainText('Этап пройден · Уютный уголок');
  await expect(currentPage.getByTestId('journal-photo-sticker')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');
  await page.keyboard.press('Home');
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');

  await swipeAlbum(page, 180, 400, 180, 340);
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');
  await swipeAlbum(page, 180, 400, 141, 402);
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');
  await swipeAlbum(page, 180, 400, 135, 402);
  await expect(page.locator('.album-page-counter')).toContainText('Страница 2 из 6');
  await swipeAlbum(page, 180, 400, 225, 402);
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');
  await swipeAlbum(page, 180, 400, 225, 402);
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');

  await page.keyboard.press('Home');
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.album-page-counter')).toContainText('Страница 4 из 6');
  await expect(currentPage).toContainText('Этап пройден · Первое знакомство');
  await expect(currentPage).toContainText('Учебных попыток: 1');
  await expect(currentPage).toContainText('Навык оценивается отдельно');
  await expect(currentPage.getByTestId('journal-photo-sticker')).toHaveCount(0);

  await page.keyboard.press('End');
  await expect(page.locator('.album-page-counter')).toContainText('Страница 6 из 6');
  await expect(currentPage).toContainText('Учебный маршрут завершён');
  await expect(next).toBeDisabled();
  await swipeAlbum(page, 180, 400, 120, 402);
  await expect(page.locator('.album-page-counter')).toContainText('Страница 6 из 6');
  await expect(previous).toBeEnabled();
});

test('curated diary uses one entry per page on desktop inside the phone frame', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await enterDemo(page);
  await seedScenario(page, 'completed-full');
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openJournal(page);

  const currentPage = page.getByTestId('journal-page-current');
  await expect(page.locator('.album-spread')).toHaveCount(1);
  await expect(page.locator('.album-page')).toHaveCount(1);
  await expect(currentPage.locator('[data-testid^="journal-entry-"]')).toHaveCount(1);
  await expect(page.locator('.album-page-counter')).toContainText('Страница 1 из 6');
  await expect(page.getByText(/Разворот/)).toHaveCount(0);
  await page.getByTestId('journal-page-next').click();
  await expect(page.locator('.album-page-counter')).toContainText('Страница 2 из 6');
  await expect(currentPage.locator('[data-testid^="journal-entry-"]')).toHaveCount(1);
  await expect(currentPage).toContainText('Этап пройден · Уютный уголок');
  await expect(page.getByTestId('journal-page-prev')).toBeEnabled();
});

test('demo login is local-only, forgets its password, and the active map animates while reduced motion keeps static statuses', async ({ page }) => {
  const externalRequests = trackExternalRequests(page);
  await installAiMocks(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Войти в демо' })).toBeVisible();
  await expect(page.getByText('ДЕМО-ПРОТОТИП')).toBeVisible();
  await expect(page.getByText(/Это не настоящая регистрация: учётной записи и облачной синхронизации нет/)).toBeVisible();

  await page.getByLabel('Электронная почта').fill('demo@example.test');
  await page.getByLabel('Пароль для демонстрации').fill('do-not-save-this-password');
  await page.getByRole('button', { name: /Открыть карту/ }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();

  const stored = await page.evaluate(() => ({
    localStorageText: JSON.stringify(Object.entries(localStorage)),
    sessionStorageText: JSON.stringify(Object.entries(sessionStorage)),
  }));
  expect(stored.localStorageText).not.toContain('do-not-save-this-password');
  expect(stored.localStorageText).not.toContain('demo@example.test');
  expect(stored.sessionStorageText).not.toContain('do-not-save-this-password');
  expect(stored.sessionStorageText).not.toContain('demo@example.test');
  expect(JSON.parse(stored.sessionStorageText)).toContainEqual(['spasi-demo-session', 'active']);
  expect(await page.locator('input[type="password"]').count()).toBe(0);
  expect(await page.locator('main').getAttribute('data-reduced-motion')).toBe('false');

  const animations = await page.evaluate(() => {
    const card = document.querySelector('#map-open-quest .quest-card');
    const marker = document.querySelector('#map-open-q0 .quest-marker');
    const readAnimations = (element: Element | null) => (element ? element.getAnimations().map((animation) => ({
      state: animation.playState,
      duration: animation.effect?.getTiming().duration,
    })) : []);
    return {
      cardAnimations: readAnimations(card),
      markerAnimations: readAnimations(marker),
      cardTransform: card ? getComputedStyle(card).transform : 'missing',
    };
  });
  expect(animations.cardAnimations.some((animation) => animation.state === 'running' && animation.duration === 3600)).toBe(true);
  expect(animations.markerAnimations.some((animation) => animation.state === 'running')).toBe(true);
  expect(animations.cardTransform).not.toBe('none');
  await expect(page.getByText('Сейчас', { exact: true })).toBeVisible();
  await expect(page.locator('#map-open-quest')).toContainText('После знакомства');
  const initialTransform = animations.cardTransform;
  await expect.poll(async () => page.evaluate(() => getComputedStyle(document.querySelector('#map-open-quest .quest-card')!).transform), { timeout: 3000 })
    .not.toBe(initialTransform);

  await openStages(page);
  const trailAnimation = await page.locator('.trail-path').first().evaluate((element) => getComputedStyle(element).animationName);
  expect(trailAnimation).toBe('trail-flow');

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Выйти из демо' }).click();
  await expect(page.getByRole('heading', { name: 'Войти в демо' })).toBeVisible();
  await expect(page.getByLabel('Электронная почта')).toHaveValue('');
  await expect(page.getByLabel('Пароль для демонстрации')).toHaveValue('');
  expect(externalRequests).toEqual([]);
});

test('reduced motion disables map/screen loops and transitions while keeping static highlights and statuses', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterDemo(page);
  await expect(page.locator('main')).toHaveAttribute('data-reduced-motion', 'true');
  await expect(page.getByText('Сейчас', { exact: true })).toBeVisible();
  await expect(page.locator('#map-open-quest')).toContainText('После знакомства');

  const reduced = await page.evaluate(() => {
    const card = document.querySelector('#map-open-quest .quest-card');
    const marker = document.querySelector('#map-open-q0 .quest-marker');
    const pseudo = (element: Element | null, pseudoElement: string) => (
      element ? getComputedStyle(element, pseudoElement).animationName : 'missing'
    );
    return {
      cardTransform: card ? getComputedStyle(card).transform : 'missing',
      markerTransform: marker ? getComputedStyle(marker).transform : 'missing',
      cardAnimations: card ? card.getAnimations().length : -1,
      markerAnimations: marker ? marker.getAnimations().length : -1,
      cardAfterAnimation: pseudo(card, '::after'),
      markerAfterAnimation: pseudo(marker, '::after'),
      cardBorder: card ? getComputedStyle(card).borderColor : 'missing',
      cardBackground: card ? getComputedStyle(card).backgroundColor : 'missing',
    };
  });
  expect(reduced.cardTransform).toBe('none');
  expect(reduced.markerTransform).toBe('none');
  expect(reduced.cardAnimations).toBe(0);
  expect(reduced.markerAnimations).toBe(0);
  expect(reduced.cardAfterAnimation).toBe('none');
  expect(reduced.markerAfterAnimation).toBe('none');
  expect(reduced.cardBorder).toBe('rgb(54, 95, 69)');
  expect(reduced.cardBackground).not.toBe('rgba(0, 0, 0, 0)');

  await page.waitForTimeout(400);
  const laterTransform = await page.evaluate(() => ({
    card: getComputedStyle(document.querySelector('#map-open-quest .quest-card')!).transform,
    marker: getComputedStyle(document.querySelector('#map-open-q0 .quest-marker')!).transform,
  }));
  expect(laterTransform.card).toBe('none');
  expect(laterTransform.marker).toBe('none');

  await page.locator('#map-open-q0').click();
  const q0 = page.getByTestId('q0-screen');
  await expect(q0).toBeVisible();
  const q0Motion = await q0.evaluate((element) => ({
    animations: element.getAnimations().length,
    transition: getComputedStyle(element).transitionDuration,
  }));
  expect(q0Motion.animations).toBe(0);
  expect(q0Motion.transition).toBe('0s');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await openStages(page);
  const trailAnimation = await page.getByTestId('quest-stages').locator('.trail-path').evaluate((element) => getComputedStyle(element).animationName);
  expect(trailAnimation).toBe('none');
  const storyAnims = await page.getByTestId('quest-stages').evaluate((element) => element.getAnimations().length);
  expect(storyAnims).toBe(0);
});
