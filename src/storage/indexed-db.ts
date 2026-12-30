const DATABASE_NAME = 'spasi-druga-local';
const DATABASE_VERSION = 1;
const SESSION_STORE = 'sessions';
const PHOTO_STORE = 'photos';

export type StoredSession = {
  id: 'current';
  questVersion: string;
  updatedAt: string;
  /**
   * Persisted as-is. Current format is AppState v2 from src/domain/app-state.ts
   * (multi-quest); legacy single-quest QuestEngineState payloads remain readable
   * and are migrated by migrateStoredState().
   */
  state: unknown;
};

export type StoredPhoto = {
  id: string;
  blob: Blob;
  fileName: string;
  mimeType: string;
  createdAt: string;
  stageId?: string;
  evidenceKind?: string;
};

export type StoredSnapshot = {
  session: StoredSession | null;
  photos: StoredPhoto[];
};

export type StorageOperation = 'open' | 'read' | 'write' | 'clear';

const operationMessages: Record<StorageOperation, string> = {
  open: 'Локальное хранилище недоступно на этом устройстве.',
  read: 'Не удалось прочитать сохранённые данные.',
  write: 'Не удалось сохранить данные. Изменения не сохранены.',
  clear: 'Не удалось удалить локальные данные.',
};

export class StorageError extends Error {
  readonly operation: StorageOperation;

  constructor(operation: StorageOperation, cause?: unknown) {
    super(operationMessages[operation], { cause });
    this.name = 'StorageError';
    this.operation = operation;
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    } catch (cause) {
      reject(new StorageError('open', cause));
      return;
    }

    let settled = false;
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(SESSION_STORE)) {
        database.createObjectStore(SESSION_STORE, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(PHOTO_STORE)) {
        database.createObjectStore(PHOTO_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(new StorageError('open', request.error));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new StorageError('open', new Error('Database upgrade blocked')));
    };
  });
}

function transactionCompletion(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted'));
    transaction.onerror = () => reject(transaction.error ?? new Error('Transaction failed'));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function toStorageError(operation: StorageOperation, cause: unknown): StorageError {
  return cause instanceof StorageError && cause.operation === operation
    ? cause
    : new StorageError(operation, cause);
}

export async function saveSnapshot(
  session: StoredSession,
  photos: StoredPhoto[],
): Promise<void> {
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch (cause) {
    throw toStorageError('write', cause);
  }

  let transaction: IDBTransaction;
  try {
    transaction = database.transaction([SESSION_STORE, PHOTO_STORE], 'readwrite');
  } catch (cause) {
    database.close();
    throw new StorageError('write', cause);
  }
  const completed = transactionCompletion(transaction);

  try {
    transaction.objectStore(SESSION_STORE).clear();
    transaction.objectStore(PHOTO_STORE).clear();
    transaction.objectStore(SESSION_STORE).put(session);
    for (const photo of photos) {
      transaction.objectStore(PHOTO_STORE).put(photo);
    }
    await completed;
  } catch (cause) {
    try {
      transaction.abort();
    } catch {
      // The transaction may already have aborted or completed.
    }
    await completed.catch(() => undefined);
    throw toStorageError('write', cause);
  } finally {
    database.close();
  }
}

export async function loadSnapshot(): Promise<StoredSnapshot> {
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch (cause) {
    throw toStorageError('read', cause);
  }

  try {
    const transaction = database.transaction([SESSION_STORE, PHOTO_STORE], 'readonly');
    const completed = transactionCompletion(transaction);
    const sessionRequest = requestResult<StoredSession | undefined>(
      transaction.objectStore(SESSION_STORE).get('current'),
    );
    const photosRequest = requestResult<StoredPhoto[]>(
      transaction.objectStore(PHOTO_STORE).getAll(),
    );
    const [session, photos] = await Promise.all([sessionRequest, photosRequest]);
    await completed;
    return { session: session ?? null, photos };
  } catch (cause) {
    throw toStorageError('read', cause);
  } finally {
    database.close();
  }
}

export async function clearSnapshot(): Promise<void> {
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch (cause) {
    throw toStorageError('clear', cause);
  }

  let transaction: IDBTransaction | undefined;
  try {
    transaction = database.transaction([SESSION_STORE, PHOTO_STORE], 'readwrite');
    const completed = transactionCompletion(transaction);
    transaction.objectStore(SESSION_STORE).clear();
    transaction.objectStore(PHOTO_STORE).clear();
    await completed;
  } catch (cause) {
    try {
      transaction?.abort();
    } catch {
      // The transaction may already have aborted or completed.
    }
    throw toStorageError('clear', cause);
  } finally {
    database.close();
  }
}
