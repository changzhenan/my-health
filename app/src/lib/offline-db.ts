import { demoMode, storageKey } from "../transport";
import type { DashboardData } from "../types";

// Only explicitly opted-in, single-user deployments may persist health snapshots.
export const persistent = !demoMode && import.meta.env.VITE_OFFLINE_CACHE === "true";
const memory = new Map<string, unknown>();
const DB_NAME = storageKey("offline");
const DB_VERSION = 1;
const STORE_NAME = "kv";
const DASHBOARD_KEY = "dashboard_snapshot";

export interface CachedDashboard {
  data: DashboardData;
  savedAt: number;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  if (!persistent) return (memory.get(key) as T | undefined) ?? null;
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      tx.oncomplete = tx.onabort = () => db.close();
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut<T>(key: string, value: T): Promise<boolean> {
  if (!persistent) {
    memory.set(key, value);
    return true;
  }
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); resolve(false); };
      tx.onabort = () => { db.close(); resolve(false); };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export const loadOfflineValue = idbGet;
export const saveOfflineValue = idbPut;

export async function saveCachedDashboard(data: DashboardData): Promise<number> {
  const savedAt = Date.now();
  await idbPut<CachedDashboard>(DASHBOARD_KEY, { data, savedAt });
  return savedAt;
}

export async function loadCachedDashboard(): Promise<CachedDashboard | null> {
  return idbGet<CachedDashboard>(DASHBOARD_KEY);
}

export async function saveCachedFitZip(activityId: string, bytes: ArrayBuffer): Promise<void> {
  await idbPut<ArrayBuffer>(`fit:${activityId}`, bytes);
}

export async function loadCachedFitZip(activityId: string): Promise<ArrayBuffer | null> {
  return idbGet<ArrayBuffer>(`fit:${activityId}`);
}
