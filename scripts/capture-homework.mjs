import { chromium } from 'playwright';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';

const baseUrl = process.env.APP_URL ?? 'http://127.0.0.1:4173/';
const outDir = path.resolve('docs/homework/06/screens');
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
const shot = async (page, name) => {
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
};

async function buy(page, questKey) {
  const id = questKey === 'litter' ? '#map-open-quest' : `#map-open-${questKey}`;
  await page.locator(id).click();
  const sheet = page.getByTestId('purchase-sheet');
  await sheet.waitFor({ state: 'visible' });
  const confirm = sheet.getByTestId('purchase-confirm');
  const start = sheet.getByTestId('purchase-start');
  await confirm.or(start).waitFor({ state: 'visible', timeout: 8000 });
  if (await confirm.isVisible().catch(() => false)) {
    await confirm.click();
    await start.waitFor({ state: 'visible', timeout: 8000 });
  }
  await start.click();
}

async function loadState(page) {
  return page.evaluate(async () => {
    const { loadSnapshot } = await import('/src/storage/indexed-db.ts');
    const snap = await loadSnapshot();
    return snap.session ? JSON.parse(JSON.stringify(snap.session.state)) : null;
  });
}

const browser = await chromium.launch({ headless: true });

// ---------- Part 1: fresh walkthrough at 390x844 (requires local commerce server) ----------
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await shot(page, '01-map-new');

  await page.locator('#map-open-q0').click();
  await shot(page, '02-q0-applicability');
  await page.getByRole('radio', { name: /Профилактическое знакомство/ }).check();
  await page.locator('details.optional-profile summary').click();
  await page.getByLabel('Ваше имя').fill('Саша');
  await page.getByLabel('Кличка питомца').fill('Мята');
  await page.getByRole('button', { name: /Продолжить/ }).click();
  await shot(page, '03-q0-safety');
  await page.getByRole('radio', { name: /Сейчас нет такой причины/ }).check();
  await page.getByRole('button', { name: /Подтвердить ответ/ }).click();
  await page.waitForTimeout(300);
  await shot(page, '04-map-locked');

  // Purchase sheet + success for fur quest.
  await page.locator('#map-open-fur').click();
  await shot(page, '05-purchase-sheet');
  await page.getByTestId('purchase-confirm').click();
  await page.getByTestId('purchase-start').waitFor({ state: 'visible', timeout: 8000 });
  await shot(page, '06-purchase-success');
  await page.getByTestId('purchase-start').click();
  await shot(page, '07-fur-story');
  await page.getByRole('button', { name: /Начать путь/ }).click();
  await page.locator('#stage-open-step').click();
  await page.getByTestId('begin-stage-button').waitFor({ timeout: 4000 });
  await page.getByTestId('begin-stage-button').click();
  await shot(page, '08-fur-action');
  await page.getByRole('button', { name: 'Назад' }).click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Назад' }).click();
  await shot(page, '09-map-one-owned');

  // Buy outside too and show its own story.
  await buy(page, 'outside');
  await shot(page, '10-outside-story');
  await page.getByRole('button', { name: /Начать путь/ }).click();
  await page.locator('#stage-open-step').click();
  await page.getByTestId('begin-stage-button').waitFor({ timeout: 4000 });
  await page.getByTestId('begin-stage-button').click();
  await shot(page, '11-outside-action');
  await page.getByRole('button', { name: 'Назад' }).click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Назад' }).click();

  // Buy litter and walk through stage 1.
  await buy(page, 'litter');
  await shot(page, '12-litter-story');
  await page.getByRole('button', { name: /Начать путь/ }).click();
  await page.locator('#stage-open-step').click();
  await page.getByTestId('begin-stage-button').waitFor({ timeout: 4000 });
  await shot(page, '13-brief');
  await page.getByTestId('begin-stage-button').click();
  await shot(page, '14-action');
  await page.getByRole('button', { name: 'Отметить действие' }).click();
  await shot(page, '15-photo');
  await page.locator('input[type=file]').setInputFiles(path.resolve('fixtures/litter-corner-clear.png'));
  await page.waitForTimeout(500);
  await shot(page, '16-checklist');
  for (const label of [
    'Тихое место, доступное 24 часа',
    'Свободный подход к лотку',
    'Отдельно от еды и воды',
    'Для одной кошки — два лотка в разных местах (ориентир)',
  ]) {
    await page.getByRole('checkbox', { name: label, exact: true }).check();
  }
  await page.getByRole('button', { name: 'Отметить', exact: true }).click();
  await shot(page, '17-theory');
  await page.getByRole('radio', { name: /В тихом доступном месте/ }).check();
  await page.getByRole('button', { name: 'Ответить' }).click();
  await shot(page, '18-theory-correct');
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await shot(page, '19-check');
  await page.getByRole('button', { name: 'Проверить этап' }).click();
  await shot(page, '20-stage-result');
  await page.getByRole('button', { name: /Следующий этап/ }).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Назад' }).click();
  await shot(page, '21-stages-active');
  await page.getByRole('button', { name: 'Назад' }).click();
  await shot(page, '22-map-three-owned');

  await page.locator('#app-tab-review').click();
  await shot(page, '23-review-preview');
  await page.locator('.review-screen').evaluate((el) => {
    const scroller = el.closest('.screen-scroll');
    if (scroller) scroller.scrollTop = 420;
  });
  await shot(page, '24-review-preview-photos');
  await page.getByRole('button', { name: 'Дневник' }).click();
  await shot(page, '25-journal');

  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole('button', { name: 'Карта' }).click();
  await shot(page, '26-map-320');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await shot(page, '27-map-desktop');
  console.log('part1 errors:', errors);
  await context.close();
}

// ---------- Part 2: seeded completed route + review flow (commerce real, /api/review mocked) ----------
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.route('**/api/review', async (route, request) => {
    const body = request.postDataJSON();
    await new Promise((resolve) => setTimeout(resolve, 450));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        mode: 'real_ai',
        report: {
          criteria: [],
          strengths: [
            'Видимый свободный подход — На фото виден свободный подход к лотку.',
            'Удаление твёрдых отходов — В записи есть отметка об уборке.',
            'Лоток используется по назначению — Отлично! Лоток стоит как надо, но не забывайте убирать. Как часто будете это делать?',
          ],
          improvements: [
            'Лоток отдельно от еды и воды — Миски стоят рядом с лотком; их лучше вынести в отдельную зону.',
          ],
          unknowns: ['Уровень шума — По фото нельзя сказать, тихо ли в этом месте.'],
          summary: 'По критериям собраны разделы: сильные стороны, зоны для внимания, неизвестные данные. Отчёт не устанавливает освоение навыка.',
        },
        provenance: {
          provider: 'cloudru_gigachat',
          endpointHost: 'foundation-models.api.cloud.ru',
          model: 'GigaChat-4-708B-A41B:1.2.17.11',
          requestedModel: 'GigaChat/GigaChat-4-708B-A41',
          promptVersion: 'reviewer-v2',
          questVersion: body.questVersion,
          snapshotId: body.snapshotId,
          timestamp: new Date().toISOString(),
          requestId: 'capture-demo',
          responseFormat: 'json_schema',
          latencyMs: 11842,
          usage: { prompt_tokens: 5070, completion_tokens: 543, total_tokens: 5613 },
          finishReason: 'stop',
          photosSent: 2,
          evidenceCount: 4,
          criteriaCount: 8,
          cost: {
            currency: 'RUB',
            pricing: { currency: 'RUB', inputPerMillionRub: 0, outputPerMillionRub: 0, source: 'model_catalog' },
            estimatedImageTokens: 2670,
            promptTokens: 5070,
            completionTokens: 543,
            totalTokens: 5613,
            inputCostRub: 0,
            outputCostRub: 0,
            estimatedImageInputCostRub: 0,
            estimatedTextInputCostRub: 0,
            totalCostRub: 0,
          },
        },
      }),
    });
  });

  const usedPhoto = [...await readFile('fixtures/test-photos/litter-next-to-food.jpg')];
  const trayPhoto = [...await readFile('fixtures/test-photos/litter-used-urine.jpg')];
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  const purchases = await page.evaluate(async () => {
    const accountId = crypto.randomUUID();
    const result = {};
    for (const questId of ['litter-friendship', 'coat-care', 'outdoor-safety']) {
      const response = await fetch('/api/commerce/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ questId, accountId, confirm: true }),
      });
      const body = await response.json();
      result[questId] = body.receipt;
    }
    return { accountId, result };
  });
  await page.evaluate(async ({ accountId, purchases, usedPhoto, trayPhoto }) => {
    localStorage.setItem('spasi-quest-story-seen-v1:litter-friendship', '1');
    const { quest } = await import('/src/domain/quest.ts');
    const { createInitialQuestState, reduceQuest } = await import('/src/domain/engine.ts');
    const { saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const none = { mode: 'none' };
    const params = {
      source: 'test_only',
      label: 'TEST ONLY — not a product or veterinary rule',
      stageRules: {
        L1: { requiredEvidenceKinds: ['location_photo'], observation: none },
        L2: { requiredEvidenceKinds: ['tray_photo'], observation: none },
        L3: { requiredEvidenceKinds: ['use_mark'], observation: none },
        L4: { requiredEvidenceKinds: ['care_photo'], observation: none },
      },
    };
    let now = Date.now();
    let state = createInitialQuestState(quest);
    const send = (event) => { state = reduceQuest(state, event, quest, now++, params).state; };
    send({ type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'clear', profile: { ownerName: 'Саша', petName: 'Мята' } });
    const photos = [];
    const complete = (stageId, evidenceId, kind) => {
      send({ type: 'ACTION_RECORDED', stageId });
      send({ type: 'EVIDENCE_RECORDED', stageId, evidenceId, kind, value: 'Запись для проверки' });
      send({ type: 'CHECK_PREPARED', stageId });
      send({ type: 'ASSESSMENT_RECORDED', stageId, result: 'passed' });
    };
    complete('L1', 'photo-l1', 'location_photo');
    photos.push({ id: 'photo-l1', blob: new Blob([Uint8Array.from(usedPhoto)], { type: 'image/jpeg' }), fileName: 'litter-next-to-food.jpg', mimeType: 'image/jpeg', createdAt: new Date(now).toISOString(), stageId: 'L1', evidenceKind: 'location_photo' });
    complete('L2', 'photo-l2', 'tray_photo');
    photos.push({ id: 'photo-l2', blob: new Blob([Uint8Array.from(trayPhoto)], { type: 'image/jpeg' }), fileName: 'litter-used-urine.jpg', mimeType: 'image/jpeg', createdAt: new Date(now).toISOString(), stageId: 'L2', evidenceKind: 'tray_photo' });
    complete('L3', 'mark-l3', 'use_mark');
    complete('L4', 'photo-l4', 'care_photo');
    photos.push({ id: 'photo-l4', blob: new Blob([Uint8Array.from(usedPhoto)], { type: 'image/jpeg' }), fileName: 'litter-next-to-food.jpg', mimeType: 'image/jpeg', createdAt: new Date(now).toISOString(), stageId: 'L4', evidenceKind: 'care_photo' });
    const appState = {
      schemaVersion: 2,
      activeQuestId: 'litter-friendship',
      account: { id: accountId, purchases },
      states: { 'litter-friendship': state },
    };
    await saveSnapshot({ id: 'current', questVersion: quest.version, updatedAt: new Date(now).toISOString(), state: appState }, photos);
  }, { accountId: purchases.accountId, purchases: purchases.result, usedPhoto, trayPhoto });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await shot(page, '28-map-completed');
  await page.locator('#map-open-quest').click();
  await shot(page, '29-stages-completed');
  await page.getByRole('button', { name: /Итог маршрута/ }).click();
  await shot(page, '30-outcome');
  await page.locator('#open-review-button').click();
  await shot(page, '31-review-home');
  await page.getByRole('button', { name: 'Начать разбор' }).click();
  await shot(page, '32-consent');
  await page.locator('.review-screen details', { hasText: 'Оценка стоимости и токены' }).locator('summary').click();
  await page.locator('.review-screen').evaluate((el) => {
    const scroller = el.closest('.screen-scroll');
    if (scroller) scroller.scrollTop = 380;
  });
  await shot(page, '33-consent-cost');
  await page.locator('.review-screen').evaluate((el) => {
    const scroller = el.closest('.screen-scroll');
    if (scroller) scroller.scrollTop = 0;
  });
  await page.getByRole('button', { name: /Разрешить отправку/ }).click();
  await page.waitForTimeout(150);
  await shot(page, '34-review-pending');
  await page.waitForTimeout(700);
  await shot(page, '35-review-report');
  await page.locator('#screen-scroll').evaluate((el) => { el.scrollTop = 520; });
  await shot(page, '36-review-report-bottom');
  await page.locator('#screen-scroll').evaluate((el) => { el.scrollTop = 0; });
  await page.getByRole('button', { name: 'Другой вариант' }).click();
  await page.getByRole('button', { name: 'Посмотреть пример' }).click();
  await page.waitForTimeout(400);
  await shot(page, '37-review-example');
  await page.locator('.review-screen').evaluate((el) => {
    const scroller = el.closest('.screen-scroll');
    if (scroller) scroller.scrollTop = 420;
  });
  await shot(page, '38-review-example-report');
  await page.locator('#screen-scroll').evaluate((el) => { el.scrollTop = 0; });
  await page.setViewportSize({ width: 320, height: 640 });
  await shot(page, '39-review-320');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await shot(page, '40-review-desktop');
  console.log('part2 errors:', errors);
  await context.close();
}

// ---------- Part 3: checkout error and unverified (tampered) purchase ----------
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.locator('#map-open-q0').click();
  await page.getByRole('radio', { name: /Профилактическое знакомство/ }).check();
  await page.getByRole('button', { name: /Продолжить/ }).click();
  await page.getByRole('radio', { name: /Сейчас нет такой причины/ }).check();
  await page.getByRole('button', { name: /Подтвердить ответ/ }).click();
  await page.getByTestId('quest-map').waitFor();

  await page.route('**/api/commerce/checkout', (route) => route.fulfill({
    status: 500,
    contentType: 'application/json',
    body: JSON.stringify({ status: 'error', mode: 'commerce', error: { code: 'server_error', message: 'Сервис покупок временно недоступен.' } }),
  }));
  await page.locator('#map-open-outside').click();
  const sheet = page.getByTestId('purchase-sheet');
  await sheet.waitFor();
  await sheet.getByTestId('purchase-confirm').click();
  await sheet.getByTestId('purchase-error').waitFor();
  await shot(page, '41-checkout-error');
  await page.unroute('**/api/commerce/checkout');
  await sheet.getByTestId('purchase-confirm').click();
  await sheet.getByTestId('purchase-start').waitFor({ timeout: 8000 });
  await sheet.getByTestId('purchase-start').click();
  await page.getByTestId('quest-story').waitFor();
  await page.locator('.back-button').click();
  await page.getByTestId('quest-map').waitFor();

  // Tamper with the stored token: the server verification must lock the chapter again.
  await page.evaluate(async () => {
    const { loadSnapshot, saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const snapshot = await loadSnapshot();
    const state = snapshot.session.state;
    const token = state.account.purchases['outdoor-safety'].token;
    state.account.purchases['outdoor-safety'].token = token.slice(0, -4) + 'AAAA';
    await saveSnapshot(snapshot.session, snapshot.photos);
  });
  await page.reload({ waitUntil: 'load' });
  await page.getByTestId('quest-map').waitFor();
  await page.waitForFunction(() => {
    const card = document.querySelector('#map-open-outside');
    return card?.getAttribute('data-locked') === 'true' && card.textContent?.includes('Покупка не подтверждена');
  }, null, { timeout: 8000 });
  await shot(page, '42-purchase-unverified');
  console.log('part3 errors:', errors);
  await context.close();
}

// ---------- Part 4: risk stop outcome and map after risk ----------
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.locator('#map-open-q0').click();
  await page.getByRole('radio', { name: /Профилактическое знакомство/ }).check();
  await page.getByRole('button', { name: /Продолжить/ }).click();
  await page.getByRole('radio', { name: /Сейчас нет такой причины/ }).check();
  await page.getByRole('button', { name: /Подтвердить ответ/ }).click();
  await page.getByTestId('quest-map').waitFor();
  await buy(page, 'litter');
  const story = page.getByTestId('quest-story');
  if (await story.isVisible().catch(() => false)) {
    await story.getByRole('button', { name: /Начать путь|Продолжить путь/ }).click();
  }
  await page.locator('#stage-open-step').click();
  await page.getByTestId('step-modal').waitFor();
  await page.locator('.step-help-button').click();
  await page.getByRole('heading', { name: 'Маршрут остановлен' }).waitFor();
  await shot(page, '43-risk-outcome');
  await page.locator('#outcome-map-button').click();
  await page.getByTestId('quest-map').waitFor();
  await shot(page, '44-risk-map');
  console.log('part4 errors:', errors);
  await context.close();
}

await browser.close();
console.log('captured ->', outDir);
