import { expect, test } from '@playwright/test';
import { clearLocalData, enterDemo, installAiMocks, openQuestChapter } from './helpers';

test.beforeEach(async ({ page }) => {
  await installAiMocks(page);
  await page.goto('/');
  await page.evaluate(async () => {
    const { clearSnapshot } = await import('/src/storage/indexed-db.ts');
    await clearSnapshot();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
});

test('persists v2 AppState with photo Blob across reload and clears both', async ({ page }) => {
  const beforeReload = await page.evaluate(async () => {
    const { quest } = await import('/src/domain/quest.ts');
    const { createAppState } = await import('/src/domain/app-state.ts');
    const { createInitialQuestState } = await import('/src/domain/engine.ts');
    const { loadSnapshot, saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const expectedBytes = [137, 80, 78, 71, 13, 10, 26, 10, 0, 255, 34, 128];
    const photoBlob = new Blob([new Uint8Array(expectedBytes)], { type: 'image/png' });
    const state = createAppState(quest);
    state.states[quest.questId] = createInitialQuestState(quest);
    const session = {
      id: 'current' as const,
      questVersion: quest.version,
      updatedAt: '2026-12-31T00:00:00.000Z',
      state,
    };
    await saveSnapshot(session, [{
      id: 'photo-1',
      blob: photoBlob,
      fileName: 'synthetic.png',
      mimeType: 'image/png',
      createdAt: '2026-12-31T00:00:00.000Z',
    }]);
    const snapshot = await loadSnapshot();
    const bytes = snapshot.photos[0]
      ? Array.from(new Uint8Array(await snapshot.photos[0].blob.arrayBuffer()))
      : [];
    return { session: snapshot.session, photo: snapshot.photos[0] ? {
      id: snapshot.photos[0].id,
      fileName: snapshot.photos[0].fileName,
      mimeType: snapshot.photos[0].mimeType,
    } : null, bytes, expectedBytes };
  });

  expect(beforeReload.session).toMatchObject({
    id: 'current',
    questVersion: '0.4.0-educational',
    state: { schemaVersion: 2, activeQuestId: 'litter-friendship' },
  });
  expect(beforeReload.photo).toEqual({ id: 'photo-1', fileName: 'synthetic.png', mimeType: 'image/png' });
  expect(beforeReload.bytes).toEqual(beforeReload.expectedBytes);

  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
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
    id: 'photo-1', fileName: 'synthetic.png', mimeType: 'image/png', bytes: beforeReload.expectedBytes,
  }]);

  await clearLocalData(page);
  await page.reload();
  const cleared = await page.evaluate(async () => {
    const { loadSnapshot } = await import('/src/storage/indexed-db.ts');
    return loadSnapshot();
  });
  expect(cleared).toEqual({ session: null, photos: [] });
});

test('failed atomic write reports unsaved and retains the prior snapshot', async ({ page }) => {
  const outcome = await page.evaluate(async () => {
    const { quest } = await import('/src/domain/quest.ts');
    const { createAppState } = await import('/src/domain/app-state.ts');
    const { loadSnapshot, saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const original = {
      id: 'current' as const,
      questVersion: quest.version,
      updatedAt: '2026-12-31T00:00:00.000Z',
      state: createAppState(quest),
    };
    await saveSnapshot(original, [{
      id: 'original-photo',
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
      fileName: 'original.png',
      mimeType: 'image/png',
      createdAt: '2026-12-31T00:00:00.000Z',
    }]);

    let error: { name: string; operation: string; message: string } | null = null;
    try {
      await saveSnapshot({
        ...original,
        updatedAt: '2026-12-31T00:01:00.000Z',
        state: { ...original.state, invalidValue: () => 'not cloneable' },
      }, [{
        id: 'new-photo',
        blob: new Blob([new Uint8Array([9, 9, 9])], { type: 'image/png' }),
        fileName: 'new.png',
        mimeType: 'image/png',
        createdAt: '2026-12-31T00:01:00.000Z',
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
  expect(outcome.session).toMatchObject({ updatedAt: '2026-12-31T00:00:00.000Z' });
  expect(outcome.photoIds).toEqual(['original-photo']);
  expect(outcome.bytes).toEqual([1, 2, 3]);
});

test('legacy single-quest saved state migrates into v2 multi-quest state on reload', async ({ page }) => {
  await page.evaluate(async () => {
    const { quest } = await import('/src/domain/quest.ts');
    const { createInitialQuestState, reduceQuest } = await import('/src/domain/engine.ts');
    const { saveSnapshot } = await import('/src/storage/indexed-db.ts');
    const initial = createInitialQuestState(quest);
    const next = reduceQuest(initial, { type: 'INTAKE_ANSWERED', applicability: 'applicable', safety: 'clear' }, quest, Date.now());
    await saveSnapshot({
      id: 'current',
      questVersion: quest.version,
      updatedAt: new Date().toISOString(),
      state: next.state,
    }, []);
  });
  await page.reload();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  await expect(page.locator('#map-open-quest')).toBeVisible();
  // The migrated quest is locked until bought; purchase unlocks the preserved active state.
  await openQuestChapter(page, 'litter');
  await expect(page.getByTestId('quest-story').or(page.getByTestId('quest-stages'))).toBeVisible();
  const migratedSnapshot = await page.evaluate(async () => {
    const { loadSnapshot } = await import('/src/storage/indexed-db.ts');
    const snapshot = await loadSnapshot();
    return snapshot.session?.state as { account?: { id: string; purchases: Record<string, unknown> }; activeQuestId?: string; states?: Record<string, { routeStatus: string }> } | undefined;
  });
  expect(migratedSnapshot?.account?.id).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
  expect(Object.keys(migratedSnapshot?.account?.purchases ?? {})).toEqual(['litter-friendship']);
  expect(migratedSnapshot?.activeQuestId).toBe('litter-friendship');
  expect(migratedSnapshot?.states?.['litter-friendship']?.routeStatus).toBe('active');
});

test('incompatible saved state shows explicit reset screen and deleting old save clears storage', async ({ page }) => {
  await page.evaluate(async () => {
    const { saveSnapshot } = await import('/src/storage/indexed-db.ts');
    await saveSnapshot({
      id: 'current',
      questVersion: '0.4.0-educational',
      updatedAt: new Date().toISOString(),
      state: { brokenPayload: true },
    }, []);
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Версия сохранения изменилась' })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Удалить старое сохранение' }).click();
  await expect(page.getByTestId('quest-map')).toBeVisible();
  const snapshot = await page.evaluate(async () => {
    const { loadSnapshot } = await import('/src/storage/indexed-db.ts');
    return loadSnapshot();
  });
  expect(snapshot.session).toBeNull();
});
