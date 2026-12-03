// 手机版本地存储：优先 IndexedDB，file:// 或受限环境回退 localStorage
const DB_NAME = 'worklife-local';
const STORE = 'kv';
const DB_KEY = 'sqlite-bytes';
const LS_KEY = 'worklife-local-db';

function canUseIdb() {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const storageKind = canUseIdb() ? 'IndexedDB' : 'localStorage';

export async function loadDbBytes() {
  if (canUseIdb()) {
    try {
      const idb = await openIdb();
      const tx = idb.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(DB_KEY);
      const value = await new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      await txDone(tx);
      idb.close();
      if (!value) return null;
      return value instanceof Uint8Array ? value : new Uint8Array(value);
    } catch (err) {
      console.warn('[storage] IndexedDB 读取失败，尝试 localStorage', err);
    }
  }
  try {
    const b64 = localStorage.getItem(LS_KEY);
    if (!b64) return null;
    return base64ToBytes(b64);
  } catch {
    return null;
  }
}

export async function saveDbBytes(bytes) {
  if (canUseIdb()) {
    try {
      const idb = await openIdb();
      const tx = idb.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(bytes, DB_KEY);
      await txDone(tx);
      idb.close();
      return;
    } catch (err) {
      console.warn('[storage] IndexedDB 写入失败，尝试 localStorage', err);
    }
  }
  localStorage.setItem(LS_KEY, bytesToBase64(bytes));
}

export async function clearDbBytes() {
  if (canUseIdb()) {
    try {
      const idb = await openIdb();
      const tx = idb.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(DB_KEY);
      await txDone(tx);
      idb.close();
    } catch {
      // 忽略
    }
  }
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    // 忽略
  }
}

export function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
