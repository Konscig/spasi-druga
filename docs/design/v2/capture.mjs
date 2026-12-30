import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = new URL('./prototype.html', import.meta.url);
const out = fileURLToPath(new URL('./png/', import.meta.url));
const screens = [
  'start', 'map-new', 'map-active', 'map-done', 'stages', 'stages-waiting',
  'stages-retry', 'q0', 'q0-safety', 'brief', 'action', 'photo', 'photo-error',
  'checklist', 'text', 'theory', 'check', 'stage-result', 'stopped', 'outcome',
  'review', 'consent', 'review-pending', 'review-report', 'review-example',
  'review-error', 'review-declined', 'journal', 'journal-no-photo','journal-empty',
];
const compact = new Set(['map-new','map-active','stages','q0-safety','photo','consent','journal']);
const browser = await chromium.launch();
await mkdir(out, { recursive: true });

async function open(page, key) {
  await page.goto(`${root.href}?screen=${key}#${key}`);
  await page.locator('h1').waitFor();
  await page.evaluate(async () => {
    for (const [family, weight] of [['Hachi Maru Pop',400],['Nunito Variable',600],['Unbounded Variable',650],['Caveat Variable',600]]) {
      if (!(await document.fonts.load(`${weight} 16px "${family}"`, 'Мята')).length) throw new Error(`Missing family ${family}`);
    }
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
  });
  if (key === 'brief') await page.locator('.brief-go').waitFor({ state: 'visible' });
}

try {
  for (const [width, height] of [[390,844],[320,640],[1440,1000]]) {
    const page = await browser.newPage({ viewport: {width,height}, reducedMotion:'reduce' });
    const errors = [];
    const remoteRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url())) remoteRequests.push(request.url()); });
    for (const key of width > 400 ? ['map-active','photo'] : screens) {
      await open(page,key);
      const failures = await page.evaluate(() => {
        const failures = [];
        const shell = document.querySelector('.phone').getBoundingClientRect();
        const stop = document.querySelector('#stop');
        const styles = ['Hachi Maru Pop','Nunito Variable','Unbounded Variable'];
        for (const family of styles) {
          if (!document.fonts.check(`16px "${family}"`, 'Мята')) failures.push(`font ${family}`);
        }
        for (const el of document.querySelectorAll('body, .phone, .top, main, main *')) {
          if (!el.getClientRects().length || el.namespaceURI.endsWith('svg') || el.classList.contains('visually-hidden')) continue;
          if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) failures.push(`overflow ${el.tagName}.${el.className}`);
        }
        for (const el of document.querySelectorAll('.btn, .choice, .link, summary, .nav a, .brand, .sources a')) {
          if (!el.getClientRects().length || !el.checkVisibility({checkVisibilityCSS:true})) continue;
          const r = el.getBoundingClientRect();
          if (r.height < 44 || r.width < 44) failures.push(`target ${el.textContent.trim()}`);
          if (r.left < shell.left || r.right > shell.right) failures.push(`clipped ${el.textContent.trim()}`);
        }
        if (stop && (stop.getBoundingClientRect().bottom > innerHeight || getComputedStyle(stop).animationName !== 'none')) failures.push('stop not visible or moving');
        for (const el of document.querySelectorAll('.top .btn, footer .btn, .nav a')) {
          const r = el.getBoundingClientRect();
          if (r.top < 0 || r.bottom > innerHeight) failures.push(`outside viewport ${el.textContent.trim()}`);
        }
        for (const row of document.querySelectorAll('[data-locked]')) {
          if (row.querySelector('button,a,input,[tabindex],[title],[aria-label],[aria-describedby]') ||
              !/^Этап [1-4]Закрыт$/.test(row.textContent.trim())) failures.push('locked stage leak');
        }
        if (matchMedia('(prefers-reduced-motion: reduce)').matches && document.getAnimations().length) failures.push('motion still running');
        return failures;
      });
      assert.deepEqual(failures, [], `${width} ${key}: ${failures.join(', ')}`);
      if (width === 390 || (width === 320 && compact.has(key)) || (width === 1440 && key === 'map-active')) {
        await page.screenshot({path:`${out}/${width === 390 ? '' : `${width}-`}${key}.png`, animations:'disabled'});
      }
    }
    await open(page,'photo');
    await page.locator('#stop').focus();
    await page.keyboard.press('Enter');
    await page.locator('dialog[open]').waitFor();
    assert.equal(await page.locator('#stop-dialog form button').evaluate(el => el === document.activeElement), true);
    if (width === 390) await page.screenshot({ path:`${out}/stop-confirm.png` });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#stop').evaluate(el => el === document.activeElement), true);
    await open(page,'stages');
    const trail = await page.locator('.trail').ariaSnapshot();
    assert.match(trail,/Этап 3/);
    assert.doesNotMatch(trail,/Первое знакомство|Закрепление/);
    await open(page,'q0-safety');
    await page.getByLabel('Есть причина или я сомневаюсь').check();
    await page.getByRole('button',{name:'Подтвердить ответ'}).click();
    await page.getByRole('heading',{name:'Маршрут остановлен'}).waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(remoteRequests, []);
    await page.close();
    console.log(`${width}×${height}: ${width > 400 ? 2 : screens.length} screens; stop dialog and locked trail verified`);
  }
} finally {
  await browser.close();
}
