import { MwpVideoItem } from '../data/mwpContent';

const DB_NAME = 'rotary_dhanvantari_mwp_db';
const DB_VERSION = 1;
const VIDEO_STORE = 'mwp_videos';
const CUSTOM_MWP_STORAGE_KEY = 'rotary_dhanvantari_custom_mwps_v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(VIDEO_STORE)) {
        db.createObjectStore(VIDEO_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveVideoBlob(mwpId: string, file: Blob): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VIDEO_STORE, 'readwrite');
    tx.objectStore(VIDEO_STORE).put(file, mwpId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function getAllStoredVideoUrls(): Promise<Record<string, string>> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(VIDEO_STORE, 'readonly');
      const store = tx.objectStore(VIDEO_STORE);
      const keysReq = store.getAllKeys();
      const valsReq = store.getAll();
      tx.oncomplete = () => {
        db.close();
        const result: Record<string, string> = {};
        keysReq.result.forEach((key, idx) => {
          const blob = valsReq.result[idx];
          if (typeof key === 'string' && blob instanceof Blob) {
            result[key] = URL.createObjectURL(blob);
          }
        });
        resolve(result);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    return {};
  }
}

export async function deleteVideoBlob(mwpId: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(VIDEO_STORE, 'readwrite');
      tx.objectStore(VIDEO_STORE).delete(mwpId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore cleanup failures in restricted storage contexts
  }
}

export function loadCustomMwps(): MwpVideoItem[] {
  try {
    const raw = localStorage.getItem(CUSTOM_MWP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: MwpVideoItem) => {
      const normalized: MwpVideoItem = {
        ...item,
        moduleType: item.moduleType || 'MWP',
        modelPreset: item.modelPreset || 'pump-train',
      };
      if (typeof normalized.videoUrl === 'string' && normalized.videoUrl.length > 0) {
        try {
          const url = new URL(normalized.videoUrl);
          if (url.protocol !== 'https:' && url.protocol !== 'http:') {
            return { ...normalized, videoUrl: undefined };
          }
        } catch {
          return { ...normalized, videoUrl: undefined };
        }
      }
      return normalized;
    });
  } catch {
    return [];
  }
}

export function saveCustomMwps(items: MwpVideoItem[]): void {
  try {
    localStorage.setItem(CUSTOM_MWP_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota errors cleanly
  }
}
