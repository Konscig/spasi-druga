import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const syntheticPhoto = resolve(process.cwd(), 'fixtures/litter-corner-clear.png');

async function startRoute(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Перед началом' })).toBeVisible();
  await page.getByRole('radio', { name: /Профилактическое знакомство или ситуацию уже оценил ветеринар/ }).check();
  await page.getByRole('button', { name: /Сохранить и продолжить/ }).click();
  await expect(page.getByText('Нет ли сейчас причины срочно обратиться за помощью?')).toBeVisible();
  await page.getByRole('radio', { name: /Сейчас нет такой причины/ }).check();
  await page.getByRole('button', { name: /Подтвердить ответ/ }).click();
  await expect(page.getByRole('heading', { name: 'Уютный уголок' })).toBeVisible();
}

async function completeStage(page: Page, evidenceKinds: string[]) {
  await page.getByRole('button', { name: 'Отметить действие владельца' }).click();
  for (const kind of evidenceKinds) {
    const card = page.getByTestId(`evidence-${kind}`);
    if (kind.endsWith('_photo')) {
      await card.locator('input[type="file"]').setInputFiles(syntheticPhoto);
    } else if (kind === 'environment_checklist' || kind === 'use_mark') {
      await card.getByRole('button', { name: 'Добавить учебную отметку' }).click();
    } else {
      await card.getByRole('textbox').fill('Учебная запись для проверки интерфейса');
      await card.getByRole('button', { name: 'Сохранить запись' }).click();
    }
  }
  await page.getByRole('button', { name: 'Продолжить учебный маршрут' }).click();
}

test('runs Q0 with optional fields skipped, then restores the active stage and photo after reload', async ({ page }) => {
  await startRoute(page);
  await page.getByRole('button', { name: 'Отметить действие владельца' }).click();
  await page.getByTestId('evidence-environment_checklist').getByRole('button', { name: 'Добавить учебную отметку' }).click();
  await page.getByTestId('evidence-location_photo').locator('input[type="file"]').setInputFiles(syntheticPhoto);
  await expect(page.getByText('Сохранено на этом устройстве')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Уютный уголок' })).toBeVisible();
  await expect(page.getByText(/Сохранено локально · litter-corner-clear\.png/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Действие записано' })).toBeDisabled();
  const journal = page.getByTestId('journal');
  await expect(journal.getByText('Знакомство Q0')).toBeVisible();
  await expect(journal.getByTestId('journal-entry-evidence_recorded')).toHaveCount(2);
  await expect(journal.getByText(/litter-corner-clear\.png · сохранено на этом устройстве/)).toBeVisible();

  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Удалить локальные данные' }).click();
  await expect(page.getByRole('heading', { name: 'Перед началом' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Перед началом' })).toBeVisible();
  await expect(page.getByTestId('journal')).toHaveCount(0);
  const cleared = await page.evaluate(async () => {
    const { loadSnapshot } = await import('/src/storage/indexed-db.ts');
    return loadSnapshot();
  });
  expect(cleared).toEqual({ session: null, photos: [] });
});

test('stops safely without requiring a photo', async ({ page }) => {
  await startRoute(page);
  await page.getByRole('button', { name: 'Отметить действие владельца' }).click();
  await page.getByTestId('evidence-environment_checklist').getByRole('button', { name: 'Добавить учебную отметку' }).click();
  await expect(page.getByRole('button', { name: 'Продолжить учебный маршрут' })).toBeDisabled();
  await page.getByRole('button', { name: 'Нужна помощь — остановить' }).click();
  await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
  await expect(page.getByText(/Не ждите фото, таймер или итоговое ревью/)).toBeVisible();
  const review = page.getByTestId('final-review');
  await expect(review).toBeVisible();
  await expect(review.getByTestId('real-review-unavailable')).toContainText('реальный вызов не проверен');
  await review.getByRole('button', { name: 'Не передавать данные' }).click();
  await expect(review.getByText(/Вы отказались от внешней передачи/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Маршрут остановлен' })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('final-review').getByText(/Вы отказались от внешней передачи/)).toBeVisible();
});

test('restores an observation wait after reload and keeps early checking from becoming failure', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/Данные появятся после первого ответа/)).toBeVisible();
  const waitUntil = await page.evaluate(async () => {
    const { quest } = await import('/src/domain/quest.ts');
    const { createInitialQuestState, reduceQuest } = await import('/src/domain/engine.ts');
    const { saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const now = Date.now();
    const parameters = {
      source: 'test_only' as const,
      label: 'TEST ONLY — not a product or veterinary rule' as const,
      stageRules: {
        L1: { requiredEvidenceKinds: [], observation: { mode: 'wait' as const, durationMs: 60_000 } },
        L2: { requiredEvidenceKinds: [], observation: { mode: 'none' as const } },
        L3: { requiredEvidenceKinds: [], observation: { mode: 'none' as const } },
        L4: { requiredEvidenceKinds: [], observation: { mode: 'none' as const } },
      },
    };
    let state = createInitialQuestState(quest);
    state = reduceQuest(state, {
      type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'clear',
    }, quest, now, parameters).state;
    state = reduceQuest(state, { type: 'ACTION_RECORDED', stageId: 'L1' }, quest, now + 1, parameters).state;
    state = reduceQuest(state, { type: 'CHECK_PREPARED', stageId: 'L1' }, quest, now + 2, parameters).state;
    await saveSnapshot({
      id: 'current',
      questVersion: quest.version,
      updatedAt: new Date(now + 2).toISOString(),
      state,
    }, []);
    return state.waitUntil;
  });

  expect(waitUntil).not.toBeNull();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Уютный уголок' })).toBeVisible();
  await expect(page.getByText(/Ожидание сохранено до/)).toBeVisible();
  await page.getByRole('button', { name: 'Проверить ожидание' }).click();
  await expect(page.getByText(/Ранняя проверка не считается неуспехом/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Уютный уголок' })).toBeVisible();
});

test('projects repeated attempts into the journal without granting skill achievement', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/Данные появятся после первого ответа/)).toBeVisible();
  await page.evaluate(async () => {
    const { quest } = await import('/src/domain/quest.ts');
    const { createInitialQuestState, reduceQuest } = await import('/src/domain/engine.ts');
    const { saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const parameters = {
      source: 'test_only' as const,
      label: 'TEST ONLY — not a product or veterinary rule' as const,
      stageRules: {
        L1: {
          requiredEvidenceKinds: ['environment_checklist' as const],
          observation: { mode: 'none' as const },
          maxAttempts: 2,
          onLimit: 'complete_without_achievement' as const,
        },
        L2: { requiredEvidenceKinds: [], observation: { mode: 'none' as const } },
        L3: { requiredEvidenceKinds: [], observation: { mode: 'none' as const } },
        L4: { requiredEvidenceKinds: [], observation: { mode: 'none' as const } },
      },
    };
    let now = Date.now();
    let state = createInitialQuestState(quest);
    const dispatch = (event: Parameters<typeof reduceQuest>[1]) => {
      state = reduceQuest(state, event, quest, now++, parameters).state;
    };
    dispatch({ type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'clear' });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      dispatch({ type: 'ACTION_RECORDED', stageId: 'L1' });
      dispatch({
        type: 'EVIDENCE_RECORDED',
        stageId: 'L1',
        evidenceId: `checklist-${attempt}`,
        kind: 'environment_checklist',
        value: 'Тестовая отметка',
      });
      dispatch({ type: 'CHECK_PREPARED', stageId: 'L1' });
      dispatch({ type: 'ASSESSMENT_RECORDED', stageId: 'L1', result: 'not_met' });
    }
    await saveSnapshot({
      id: 'current',
      questVersion: quest.version,
      updatedAt: new Date(now).toISOString(),
      state,
    }, []);
  });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  const journal = page.getByTestId('journal');
  await expect(journal.getByTestId('journal-entry-assessment_recorded')).toHaveCount(2);
  await expect(journal.getByText(/попытка 1/)).toBeVisible();
  await expect(journal.getByText(/попытка 2/)).toBeVisible();
  await expect(page.getByText('Неизвестно', { exact: true })).toBeVisible();
});

test('completes the educational route without awarding skill achievement', async ({ page }) => {
  await startRoute(page);
  await completeStage(page, ['location_photo', 'environment_checklist']);
  await expect(page.getByRole('heading', { name: 'Подходящий лоток' })).toBeVisible();

  await completeStage(page, ['tray_photo', 'measurements', 'equipment_answers']);
  await expect(page.getByRole('heading', { name: 'Первое знакомство' })).toBeVisible();

  await page.getByRole('button', { name: 'Отметить действие владельца' }).click();
  const observation = page.getByTestId('evidence-observations');
  await page.getByTestId('evidence-use_mark').getByRole('button', { name: 'Добавить учебную отметку' }).click();
  await observation.getByRole('button', { name: 'Пока неизвестно' }).click();
  await expect(observation.getByText('Неизвестно', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Продолжить учебный маршрут' })).toBeDisabled();
  await observation.getByRole('textbox').fill('Учебная запись для проверки интерфейса');
  await observation.getByRole('button', { name: 'Сохранить запись' }).click();
  await page.getByRole('button', { name: 'Продолжить учебный маршрут' }).click();
  await expect(page.getByRole('heading', { name: 'Закрепление' })).toBeVisible();

  await completeStage(page, ['care_photo', 'observations']);
  await expect(page.getByRole('heading', { name: 'Учебный маршрут завершён' })).toBeVisible();
  await expect(page.getByText('Неизвестно', { exact: true })).toBeVisible();
  await expect(page.getByText(/Достижение не присвоено/)).toBeVisible();
  const journal = page.getByTestId('journal');
  await expect(journal.getByTestId('journal-entry-assessment_recorded')).toHaveCount(4);
  await expect(journal.getByTestId('journal-entry-evidence_recorded').filter({ hasText: 'Неизвестное свидетельство' })).toHaveCount(1);
  await expect(journal.locator('.journal-photo')).toHaveCount(3);

  const externalRequests: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:')) externalRequests.push(request.url());
  });
  const review = page.getByTestId('final-review');
  await review.getByRole('button', { name: 'Посмотреть учебный пример' }).click();
  const report = review.getByTestId('educational-review-report');
  await expect(report).toContainText('Учебный пример, ИИ не вызывался');
  await expect(report).toContainText('не относится к вашему маршруту, профилю или фотографиям');
  await expect(report.getByRole('heading', { name: 'Сильные стороны' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Зоны для внимания' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Неизвестные данные' })).toBeVisible();
  await expect(journal.getByText(/Учебный пример, ИИ не вызывался/)).toBeVisible();
  expect(externalRequests).toEqual([]);

  await page.reload();
  await expect(page.getByTestId('educational-review-report')).toBeVisible();
  await expect(page.getByTestId('final-review').getByText('Учебный пример открыт')).toBeVisible();
});
