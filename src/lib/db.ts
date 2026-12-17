// Tiny promise wrapper around IndexedDB. All data stays on the device.
export type StoreName = 'entries' | 'water' | 'custom' | 'recipes' | 'favorites' | 'kv';

const DB_NAME = 'kalo';
const VERSION = 1;
let dbp: Promise<IDBDatabase> | null = null;

export function openDB(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('entries')) d.createObjectStore('entries', { keyPath: 'id' }).createIndex('date', 'date');
        if (!d.objectStoreNames.contains('water')) d.createObjectStore('water', { keyPath: 'id' }).createIndex('date', 'date');
        if (!d.objectStoreNames.contains('custom')) d.createObjectStore('custom', { keyPath: 'key' });
        if (!d.objectStoreNames.contains('recipes')) d.createObjectStore('recipes', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('favorites')) d.createObjectStore('favorites', { keyPath: 'key' });
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => {
        dbp = null;
        reject(r.error);
      };
    });
  }
  return dbp;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const d = await openDB();
  return req(d.transaction(store).objectStore(store).getAll()) as Promise<T[]>;
}

export async function putMany<T>(store: Exclude<StoreName, 'kv'>, values: T[]): Promise<void> {
  const d = await openDB();
  const tx = d.transaction(store, 'readwrite');
  const s = tx.objectStore(store);
  for (const v of values) s.put(v);
  return done(tx);
}

export async function remove(store: StoreName, key: string): Promise<void> {
  const d = await openDB();
  const tx = d.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return done(tx);
}

export async function getKV<T>(key: string): Promise<T | undefined> {
  const d = await openDB();
  return req(d.transaction('kv').objectStore('kv').get(key)) as Promise<T | undefined>;
}

export async function setKV(key: string, value: unknown): Promise<void> {
  const d = await openDB();
  const tx = d.transaction('kv', 'readwrite');
  tx.objectStore('kv').put(value, key);
  return done(tx);
}

export async function clearAll(): Promise<void> {
  const d = await openDB();
  const names: StoreName[] = ['entries', 'water', 'custom', 'recipes', 'favorites', 'kv'];
  const tx = d.transaction(names, 'readwrite');
  for (const n of names) tx.objectStore(n).clear();
  return done(tx);
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
