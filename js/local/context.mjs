// 浏览器内运行时的上下文（与 server/http/app.mjs 的 ctx 保持一致）
import { nowText } from '../../lib/core/db/time.mjs';

export function createLocalContext({ adapter, SQL, storageKind }) {
  let db = adapter;
  const undoStore = new Map();
  const shiftRegistry = new Map();
  const fitnessPresetRegistry = new Map();

  const registerUndo = (table, id) => {
    const token = `${table}:${id}:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    undoStore.set(token, { table, id, deletedAt: Date.now() });
    setTimeout(() => undoStore.delete(token), 60 * 1000).unref?.();
    return token;
  };

  return {
    get db() {
      return db;
    },
    SQL,
    storageKind,
    dbPath: () => `浏览器本地数据库（${storageKind}）`,
    dataDir: () => '手机浏览器本地存储',
    registerUndo,
    undoStore,
    undoWindowMinutes: 10,
    shiftRegistry,
    fitnessPresetRegistry,
    now: () => nowText(),
    exportBytes: () => db.exportBytes(),
    swapDb: (next) => {
      db = next;
    },
  };
}
