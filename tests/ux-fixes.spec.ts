import { expect, test } from '@playwright/test';
import {
  completeQ0,
  enterDemo,
  expectNoHorizontalOverflow,
  openMap,
  startRoute,
  syntheticPhoto,
} from './helpers';

test('long nickname keeps the map layout and uses a neutral greeting at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await page.getByRole('radio', { name: /Профилактическое знакомство/ }).check();
  await page.locator('details.optional-profile summary').click();
  await page.getByLabel('Кличка питомца').fill('ОченьДлиннаяКличкаКошкиДляПроверкиПереносовВЗаголовке');
  await page.getByRole('button', { name: /Продолжить/ }).click();
  await page.getByRole('radio', { name: /Сейчас нет такой причины/ }).check();
  await page.getByRole('button', { name: /Подтвердить ответ/ }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Карта заботы', exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const metrics = await page.evaluate(() => {
    const phone = document.querySelector('.phone-frame')!;
    return { sw: phone.scrollWidth, cw: phone.clientWidth };
  });
  expect(metrics.sw).toBe(metrics.cw);
  // Full nickname remains available in the profile summary.
  await page.getByRole('button', { name: 'Профиль и знакомство' }).click();
  await expect(page.getByTestId('q0-screen')).toContainText('ОченьДлиннаяКличкаКошкиДляПроверкиПереносовВЗаголовке');
});

test('Q0 safety "Не знаю" shows one short inline warning without pushing the options off-screen at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await page.getByRole('radio', { name: /Профилактическое знакомство/ }).check();
  await page.getByRole('button', { name: /Продолжить/ }).click();
  await expect(page.getByText('Нет ли сейчас причины срочно обратиться за помощью?')).toBeVisible();
  const legendBox = await page.locator('.q0-screen fieldset legend').boundingBox();
  expect(legendBox).not.toBeNull();
  expect(legendBox!.y + legendBox!.height).toBeLessThanOrEqual(568);
  await page.getByRole('radio', { name: /^Не знаю/ }).check();
  await page.getByRole('button', { name: /Подтвердить ответ/ }).click();
  const warning = page.locator('.q0-safety-warning');
  await expect(warning).toBeVisible();
  await expect(warning).toHaveCount(1);
  await expect(warning).toContainText('Нужен более определённый ответ');
  await expect(page.locator('.q0-screen')).toBeVisible();
});

test('checklist shows progress count and keeps confirm disabled until every item is checked', async ({ page }) => {
  await enterDemo(page);
  const modal = await startRoute(page);
  await modal.locator('.step-footer .btn.primary').click();
  await modal.locator('input[type="file"]').setInputFiles(syntheticPhoto);
  const checklist = modal.locator('[data-testid="evidence-environment_checklist"]');
  await expect(checklist).toBeVisible();
  const caption = modal.locator('.evidence-checklist-caption');
  await expect(caption).toContainText('Отмечено 0 из 4');
  const confirm = modal.locator('.step-footer .btn.primary');
  await checklist.getByRole('checkbox').first().check();
  await expect(caption).toContainText('Отмечено 1 из 4');
  await expect(confirm).toBeDisabled();
  const boxes = checklist.getByRole('checkbox');
  for (let index = 1; index < 4; index += 1) await boxes.nth(index).check();
  await expect(caption).toContainText('Отмечено 4 из 4');
  await expect(confirm).toBeEnabled();
});

test('brand link on journal and review returns to the map tab instead of changing only the URL hash', async ({ page }) => {
  await enterDemo(page);
  await page.locator('#map-open-q0').click();
  await completeQ0(page);
  await page.getByRole('button', { name: 'Дневник', exact: true }).click();
  await expect(page.getByTestId('journal-locked')).toBeVisible();
  await page.locator('.brand').click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Карта', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.locator('#app-tab-review').click();
  await expect(page.getByTestId('final-review')).toBeVisible();
  await page.locator('.brand').click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
});

test('195x422 (200% zoom equivalent) has no horizontal clipping on locked map, Q0, purchase and locked review/journal', async ({ page }) => {
  await page.setViewportSize({ width: 195, height: 422 });
  await enterDemo(page);
  const checkPhone = async () => {
    await expectNoHorizontalOverflow(page);
    const metrics = await page.evaluate(() => {
      const phone = document.querySelector('.phone-frame')!;
      return { sw: phone.scrollWidth, cw: phone.clientWidth };
    });
    expect(metrics.sw).toBe(metrics.cw);
  };
  await checkPhone();
  await page.locator('#map-open-q0').click();
  await checkPhone();
  await page.keyboard.press('Escape');
  await page.locator('#map-open-q0').click();
  await completeQ0(page);
  await checkPhone();
  await page.locator('#map-open-fur').click();
  await expect(page.getByTestId('purchase-sheet')).toBeVisible();
  await checkPhone();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Разбор', exact: true }).click();
  await expect(page.getByTestId('final-review')).toBeVisible();
  await checkPhone();
  await page.getByRole('button', { name: 'Дневник', exact: true }).click();
  await expect(page.getByTestId('journal-locked')).toBeVisible();
  await checkPhone();
  await openMap(page);
  await expect(page.getByTestId('quest-map')).toBeVisible();
});
