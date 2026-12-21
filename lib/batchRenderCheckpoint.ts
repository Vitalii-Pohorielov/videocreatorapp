const DATABASE_NAME = "cliplab-batch-render";
const DATABASE_VERSION = 1;
const STORE_NAME = "workspace";
const STATE_KEY = "active";

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open Batch Render storage."));
  });
}

export async function saveBatchRenderCheckpoint<T>(value: T) {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(value, STATE_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save Batch Render state."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Batch Render save was aborted."));
  });
  database.close();
}

export async function loadBatchRenderCheckpoint<T>() {
  const database = await openDatabase();
  const value = await new Promise<T | null>((resolve, reject) => {
    const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(STATE_KEY);
    request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error("Could not read Batch Render state."));
  });
  database.close();
  return value;
}

export async function clearBatchRenderCheckpoint() {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(STATE_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear Batch Render state."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Batch Render clear was aborted."));
  });
  database.close();
}
