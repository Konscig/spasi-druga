import { expect, test } from '@playwright/test';
import { installAiMocks } from './helpers';

test.beforeEach(async ({ page }) => {
  await installAiMocks(page);
  await page.goto('/');
  await page.getByLabel('Электронная почта').fill('storage@example.test');
  await page.getByLabel('Пароль для демонстрации').fill('storage-password-only');
  await page.getByRole('button', { name: /Открыть карту/ }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await page.evaluate(async () => {
    const { clearSnapshot } = await import('/src/storage/indexed-db.ts');
    await clearSnapshot();
  });
  await page.reload();
});

test('persists the session and photo Blob across reload, then clears both', async ({ page }) => {
  const beforeReload = await page.evaluate(async () => {
    const { loadSnapshot, saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const expectedBytes = [137, 80, 78, 71, 13, 10, 26, 10, 0, 255, 34, 128];
    const blob = new Blob([new Uint8Array(expectedBytes)], { type: 'image/png' });
    const session = {
      id: 'current' as const,
      questVersion: '0.4.0-educational',
      updatedAt: '2026-12-04T00:00:00.000Z',
      state: { routeStatus: 'active', stageId: 'L1', attemptCount: 2 },
    };
    await saveSnapshot(session, [{
      id: 'photo-1',
      blob,
      fileName: 'synthetic.png',
      mimeType: 'image/png',
      createdAt: '2026-12-04T00:00:00.000Z',
    }]);
    const snapshot = await loadSnapshot();
    const bytes = snapshot.photos[0]
      ? Array.from(new Uint8Array(await snapshot.photos[0].blob.arrayBuffer()))
      : [];
    return { session: snapshot.session, photo: snapshot.photos[0], bytes, expectedBytes };
  });

  expect(beforeReload.session).toMatchObject({
    id: 'current',
    questVersion: '0.4.0-educational',
    state: { routeStatus: 'active', stageId: 'L1', attemptCount: 2 },
  });
  expect(beforeReload.photo).toMatchObject({ id: 'photo-1', fileName: 'synthetic.png', mimeType: 'image/png' });
  expect(beforeReload.bytes).toEqual(beforeReload.expectedBytes);

  await page.reload();
  const afterReload = await page.evaluate(async () => {
    const { loadSnapshot } = await import('/src/storage/indexed-db.ts');
    const snapshot = await loadSnapshot();
    return {
      session: snapshot.session,
      photos: await Promise.all(snapshot.photos.map(async (photo) => ({
        id: photo.id,
        fileName: photo.fileName,
        mimeType: photo.mimeType,
        bytes: Array.from(new Uint8Array(await photo.blob.arrayBuffer())),
      }))),
    };
  });
  expect(afterReload.session).toEqual(beforeReload.session);
  expect(afterReload.photos).toEqual([{
    id: 'photo-1',
    fileName: 'synthetic.png',
    mimeType: 'image/png',
    bytes: beforeReload.expectedBytes,
  }]);

  await page.evaluate(async () => {
    const { clearSnapshot } = await import('/src/storage/indexed-db.ts');
    await clearSnapshot();
  });
  await page.reload();
  const cleared = await page.evaluate(async () => {
    const { loadSnapshot } = await import('/src/storage/indexed-db.ts');
    return loadSnapshot();
  });
  expect(cleared).toEqual({ session: null, photos: [] });
});

test('failed atomic write reports unsaved and retains the prior snapshot', async ({ page }) => {
  const outcome = await page.evaluate(async () => {
    const { loadSnapshot, saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const original = {
      id: 'current' as const,
      questVersion: '0.4.0-educational',
      updatedAt: '2026-12-04T00:00:00.000Z',
      state: { stageId: 'L1', routeStatus: 'active' },
    };
    await saveSnapshot(original, [{
      id: 'original-photo',
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
      fileName: 'original.png',
      mimeType: 'image/png',
      createdAt: '2026-12-04T00:00:00.000Z',
    }]);

    let error: { name: string; operation: string; message: string } | null = null;
    try {
      await saveSnapshot({
        ...original,
        updatedAt: '2026-12-04T00:01:00.000Z',
        state: { stageId: 'L2', invalidValue: () => 'not cloneable' },
      }, [{
        id: 'new-photo',
        blob: new Blob([new Uint8Array([9, 9, 9])], { type: 'image/png' }),
        fileName: 'new.png',
        mimeType: 'image/png',
        createdAt: '2026-12-04T00:01:00.000Z',
      }]);
    } catch (caught) {
      if (caught instanceof Error) {
        const storageError = caught as Error & { operation?: string };
        error = { name: caught.name, operation: storageError.operation ?? '', message: caught.message };
      }
    }

    const snapshot = await loadSnapshot();
    const bytes = snapshot.photos[0]
      ? Array.from(new Uint8Array(await snapshot.photos[0].blob.arrayBuffer()))
      : [];
    return { error, session: snapshot.session, photoIds: snapshot.photos.map(({ id }) => id), bytes };
  });

  expect(outcome.error).toMatchObject({
    name: 'StorageError',
    operation: 'write',
    message: 'Не удалось сохранить данные. Изменения не сохранены.',
  });
  expect(outcome.session).toMatchObject({
    updatedAt: '2026-12-04T00:00:00.000Z',
    state: { stageId: 'L1', routeStatus: 'active' },
  });
  expect(outcome.photoIds).toEqual(['original-photo']);
  expect(outcome.bytes).toEqual([1, 2, 3]);
});
