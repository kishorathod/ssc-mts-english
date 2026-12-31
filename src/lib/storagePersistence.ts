export type StoragePersistenceStatus = 'persisted' | 'not-persisted' | 'unsupported';

interface StorageManagerLike {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
}

function getStorageManager(): StorageManagerLike | null {
  if (typeof navigator === 'undefined') return null;
  const storage = (navigator as Navigator & { storage?: StorageManagerLike }).storage;
  return storage ?? null;
}

/**
 * Checks whether browser storage is already marked persistent without prompting.
 */
export async function checkStoragePersistence(
  storage: StorageManagerLike | null = getStorageManager(),
): Promise<StoragePersistenceStatus> {
  if (!storage || typeof storage.persisted !== 'function') {
    return 'unsupported';
  }
  try {
    return (await storage.persisted()) ? 'persisted' : 'not-persisted';
  } catch {
    return 'unsupported';
  }
}

/**
 * Requests persistent browser storage via `navigator.storage.persist()` so the
 * browser does not evict IndexedDB data during inactivity or storage pressure.
 * Safe no-op in browsers or environments where the API is unavailable.
 */
export async function requestPersistentStorage(
  storage: StorageManagerLike | null = getStorageManager(),
): Promise<StoragePersistenceStatus> {
  if (!storage || typeof storage.persist !== 'function') {
    return 'unsupported';
  }

  try {
    if (typeof storage.persisted === 'function' && (await storage.persisted())) {
      return 'persisted';
    }
    const granted = await storage.persist();
    return granted ? 'persisted' : 'not-persisted';
  } catch {
    return 'unsupported';
  }
}
