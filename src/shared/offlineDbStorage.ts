import type { AllocationDatabase, AllocationDbSnapshot } from '../types/allocation';
import { getOfficeStorageKey } from './officeProfiles';

const IDB_NAME = 'khaddo_boraddo_offline_v1';
const IDB_VERSION = 1;
const STORE_NAME = 'kv';

const KEY_DB_RECORD = 'db_record_v1';
const KEY_SYNC_META = 'sync_meta_v1';
const KEY_SNAPSHOTS = 'snapshots_v1';
const KEY_SYNC_BASELINE = 'sync_baseline_v1';
const KEY_DELETED_KEYS = 'deleted_keys_v1';

export interface DurableDbRecord {
  db: AllocationDatabase;
  revision: number;
  updatedAt: string;
}

export interface DurableSyncMeta {
  pendingPush: boolean;
  syncedRevision: number;
  updatedAt: string;
}

export interface DurableDeletedKeysRecord {
  deletedSyncKeys: string[];
  deletedChallanKeys: string[];
  updatedAt: string;
}

interface AndroidOfflineStorageBridge {
  writeOfflineStoreFile?: (storeKey: string, dataJson: string) => boolean;
  readOfflineStoreFile?: (storeKey: string) => string;
  deleteOfflineStoreFile?: (storeKey: string) => boolean;
}

function getNativeStorageBridge(): AndroidOfflineStorageBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { AndroidBlobBridge?: AndroidOfflineStorageBridge }).AndroidBlobBridge;
}

let persistenceRequested = false;
export function requestPersistentPhoneStorage(): void {
  if (persistenceRequested || typeof navigator === 'undefined') return;
  persistenceRequested = true;
  try {
    const storageApi = navigator.storage as
      | { persist?: () => Promise<boolean>; persisted?: () => Promise<boolean> }
      | undefined;
    if (storageApi && typeof storageApi.persist === 'function') {
      void storageApi.persist().catch(() => {});
    }
  } catch {
    // ignore
  }
}

function readNativeStoreJson<T>(key: string): T | null {
  try {
    const bridge = getNativeStorageBridge();
    if (!bridge || typeof bridge.readOfflineStoreFile !== 'function') return null;
    const raw = bridge.readOfflineStoreFile(key);
    if (!raw || typeof raw !== 'string') return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

const pendingNativePayloads = new Map<string, () => string>();
let nativeFlushTimer: ReturnType<typeof setTimeout> | null = null;

function writeNativeStoreDirect(key: string, json: string): void {
  try {
    const bridge = getNativeStorageBridge();
    if (!bridge || typeof bridge.writeOfflineStoreFile !== 'function') return;
    bridge.writeOfflineStoreFile(key, json);
  } catch {
    // ignore native file write error
  }
}

export function flushNativePhoneStorageWrites(): void {
  if (nativeFlushTimer) {
    clearTimeout(nativeFlushTimer);
    nativeFlushTimer = null;
  }
  if (pendingNativePayloads.size === 0) return;
  const entries = Array.from(pendingNativePayloads.entries());
  pendingNativePayloads.clear();
  for (const [key, stringifyFn] of entries) {
    try {
      writeNativeStoreDirect(key, stringifyFn());
    } catch {
      // ignore serialization failure
    }
  }
}

function scheduleNativeStoreWrite(key: string, stringifyFn: () => string, immediate = false): void {
  const bridge = getNativeStorageBridge();
  if (!bridge || typeof bridge.writeOfflineStoreFile !== 'function') return;
  pendingNativePayloads.set(key, stringifyFn);
  if (immediate) {
    flushNativePhoneStorageWrites();
    return;
  }
  if (nativeFlushTimer) return;
  nativeFlushTimer = setTimeout(() => {
    nativeFlushTimer = null;
    flushNativePhoneStorageWrites();
  }, 80);
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  requestPersistentPhoneStorage();
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        try {
          const database = req.result;
          if (!database.objectStoreNames.contains(STORE_NAME)) {
            database.createObjectStore(STORE_NAME);
          }
        } catch {
          // ignore upgrade race
        }
      };
      req.onsuccess = () => {
        const database = req.result;
        database.onversionchange = () => {
          database.close();
          dbPromise = null;
        };
        resolve(database);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

async function idbGet<T>(key: string): Promise<T | null> {
  const database = await openOfflineDb();
  if (!database) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const tx = database.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const database = await openOfflineDb();
  if (!database) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbDelete(key: string): Promise<boolean> {
  const database = await openOfflineDb();
  if (!database) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function deleteNativeStoreDirect(key: string): void {
  try {
    const bridge = getNativeStorageBridge();
    if (!bridge || typeof bridge.deleteOfflineStoreFile !== 'function') return;
    bridge.deleteOfflineStoreFile(key);
  } catch {
    // ignore
  }
}

export async function deleteDurableOfficeRecords(officeId: string): Promise<void> {
  const baseKeys = [
    KEY_DB_RECORD,
    KEY_SYNC_META,
    KEY_SNAPSHOTS,
    KEY_SYNC_BASELINE,
    KEY_DELETED_KEYS,
  ];
  await Promise.all(
    baseKeys.map(async (base) => {
      const scoped = getOfficeStorageKey(base, officeId);
      if (scoped === base) return;
      deleteNativeStoreDirect(scoped);
      await idbDelete(scoped);
    })
  );
}

export async function loadDurableDbRecord(officeId?: string): Promise<DurableDbRecord | null> {
  const key = getOfficeStorageKey(KEY_DB_RECORD, officeId);
  const [idbRaw, nativeRaw] = await Promise.all([
    idbGet<DurableDbRecord>(key),
    Promise.resolve(readNativeStoreJson<DurableDbRecord>(key)),
  ]);

  const validIdb =
    idbRaw && typeof idbRaw === 'object' && idbRaw.db && typeof idbRaw.db === 'object'
      ? {
          db: idbRaw.db,
          revision: Number.isFinite(Number(idbRaw.revision))
            ? Math.max(0, Number(idbRaw.revision))
            : 0,
          updatedAt: typeof idbRaw.updatedAt === 'string' ? idbRaw.updatedAt : '',
        }
      : null;

  const validNative =
    nativeRaw && typeof nativeRaw === 'object' && nativeRaw.db && typeof nativeRaw.db === 'object'
      ? {
          db: nativeRaw.db,
          revision: Number.isFinite(Number(nativeRaw.revision))
            ? Math.max(0, Number(nativeRaw.revision))
            : 0,
          updatedAt: typeof nativeRaw.updatedAt === 'string' ? nativeRaw.updatedAt : '',
        }
      : null;

  if (validIdb && validNative) {
    if (validNative.revision > validIdb.revision) return validNative;
    if (validIdb.revision > validNative.revision) return validIdb;
    return validNative.updatedAt > validIdb.updatedAt ? validNative : validIdb;
  }
  return validIdb || validNative;
}

export async function saveDurableDbRecord(
  db: AllocationDatabase,
  revision: number,
  officeId?: string
): Promise<boolean> {
  const key = getOfficeStorageKey(KEY_DB_RECORD, officeId);
  const payload: DurableDbRecord = {
    db,
    revision: Math.max(0, Math.floor(revision)),
    updatedAt: new Date().toISOString(),
  };
  scheduleNativeStoreWrite(key, () => JSON.stringify(payload));
  return idbSet<DurableDbRecord>(key, payload);
}

export async function loadDurableSyncMeta(officeId?: string): Promise<DurableSyncMeta | null> {
  const key = getOfficeStorageKey(KEY_SYNC_META, officeId);
  const [idbRaw, nativeRaw] = await Promise.all([
    idbGet<DurableSyncMeta>(key),
    Promise.resolve(readNativeStoreJson<DurableSyncMeta>(key)),
  ]);

  const norm = (raw: DurableSyncMeta | null): DurableSyncMeta | null =>
    raw && typeof raw === 'object'
      ? {
          pendingPush: Boolean(raw.pendingPush),
          syncedRevision: Number.isFinite(Number(raw.syncedRevision))
            ? Math.max(0, Number(raw.syncedRevision))
            : 0,
          updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
        }
      : null;

  const a = norm(idbRaw);
  const b = norm(nativeRaw);
  if (a && b) {
    if (b.syncedRevision !== a.syncedRevision) {
      return b.syncedRevision > a.syncedRevision ? b : a;
    }
    return b.updatedAt > a.updatedAt ? b : a;
  }
  return a || b;
}

export async function saveDurableSyncMeta(
  meta: {
    pendingPush: boolean;
    syncedRevision: number;
  },
  officeId?: string
): Promise<boolean> {
  const key = getOfficeStorageKey(KEY_SYNC_META, officeId);
  const payload: DurableSyncMeta = {
    pendingPush: Boolean(meta.pendingPush),
    syncedRevision: Math.max(0, Math.floor(meta.syncedRevision)),
    updatedAt: new Date().toISOString(),
  };
  scheduleNativeStoreWrite(key, () => JSON.stringify(payload));
  return idbSet<DurableSyncMeta>(key, payload);
}

export async function loadDurableSnapshots(officeId?: string): Promise<AllocationDbSnapshot[]> {
  const key = getOfficeStorageKey(KEY_SNAPSHOTS, officeId);
  const [idbRaw, nativeRaw] = await Promise.all([
    idbGet<AllocationDbSnapshot[]>(key),
    Promise.resolve(readNativeStoreJson<AllocationDbSnapshot[]>(key)),
  ]);
  const a = Array.isArray(idbRaw) ? idbRaw.slice(0, 12) : [];
  const b = Array.isArray(nativeRaw) ? nativeRaw.slice(0, 12) : [];
  return b.length > a.length ? b : a;
}

export async function saveDurableSnapshots(
  snapshots: AllocationDbSnapshot[],
  officeId?: string
): Promise<boolean> {
  const key = getOfficeStorageKey(KEY_SNAPSHOTS, officeId);
  const list = snapshots.slice(0, 12);
  scheduleNativeStoreWrite(key, () => JSON.stringify(list));
  return idbSet<AllocationDbSnapshot[]>(key, list);
}

export async function loadDurableSyncBaseline(
  officeId?: string
): Promise<Record<string, string> | null> {
  const key = getOfficeStorageKey(KEY_SYNC_BASELINE, officeId);
  const [idbRaw, nativeRaw] = await Promise.all([
    idbGet<Record<string, string>>(key),
    Promise.resolve(readNativeStoreJson<Record<string, string>>(key)),
  ]);
  const a = idbRaw && typeof idbRaw === 'object' ? idbRaw : null;
  const b = nativeRaw && typeof nativeRaw === 'object' ? nativeRaw : null;
  if (a && b) {
    return Object.keys(b).length > Object.keys(a).length ? b : a;
  }
  return a || b;
}

export async function saveDurableSyncBaseline(
  baseline: Record<string, string>,
  officeId?: string
): Promise<boolean> {
  const key = getOfficeStorageKey(KEY_SYNC_BASELINE, officeId);
  scheduleNativeStoreWrite(key, () => JSON.stringify(baseline));
  return idbSet<Record<string, string>>(key, baseline);
}

export async function loadDurableDeletedKeys(
  officeId?: string
): Promise<DurableDeletedKeysRecord | null> {
  const key = getOfficeStorageKey(KEY_DELETED_KEYS, officeId);
  const [idbRaw, nativeRaw] = await Promise.all([
    idbGet<DurableDeletedKeysRecord>(key),
    Promise.resolve(readNativeStoreJson<DurableDeletedKeysRecord>(key)),
  ]);
  const norm = (raw: DurableDeletedKeysRecord | null): DurableDeletedKeysRecord | null =>
    raw && typeof raw === 'object'
      ? {
          deletedSyncKeys: Array.isArray(raw.deletedSyncKeys)
            ? raw.deletedSyncKeys.map(String)
            : [],
          deletedChallanKeys: Array.isArray(raw.deletedChallanKeys)
            ? raw.deletedChallanKeys.map(String)
            : [],
          updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
        }
      : null;
  const a = norm(idbRaw);
  const b = norm(nativeRaw);
  if (a && b) {
    return b.updatedAt > a.updatedAt ? b : a;
  }
  return a || b;
}

export async function saveDurableDeletedKeys(
  record: {
    deletedSyncKeys: string[];
    deletedChallanKeys: string[];
  },
  officeId?: string
): Promise<boolean> {
  const key = getOfficeStorageKey(KEY_DELETED_KEYS, officeId);
  const payload: DurableDeletedKeysRecord = {
    deletedSyncKeys: Array.from(new Set(record.deletedSyncKeys)),
    deletedChallanKeys: Array.from(new Set(record.deletedChallanKeys)),
    updatedAt: new Date().toISOString(),
  };
  scheduleNativeStoreWrite(key, () => JSON.stringify(payload));
  return idbSet<DurableDeletedKeysRecord>(key, payload);
}

export async function loadDurableEntryJson<T>(entryKey: string): Promise<T | null> {
  const cleanKey = `entry_${entryKey}`;
  const [idbRaw, nativeRaw] = await Promise.all([
    idbGet<T>(cleanKey),
    Promise.resolve(readNativeStoreJson<T>(cleanKey)),
  ]);
  return idbRaw ?? nativeRaw ?? null;
}

export async function saveDurableEntryJson<T>(entryKey: string, value: T): Promise<boolean> {
  const cleanKey = `entry_${entryKey}`;
  scheduleNativeStoreWrite(cleanKey, () => JSON.stringify(value));
  return idbSet<T>(cleanKey, value);
}
