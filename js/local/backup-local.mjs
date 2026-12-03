// 手机版本地备份：导出/导入 SQLite 文件（与电脑版格式兼容）
import { badRequest, ApiError } from '../../lib/core/http/errors.mjs';
import { createSchema } from '../../lib/core/db/schema.mjs';
import { seedInitialData } from '../../lib/core/db/seed.mjs';
import { createSqliteAdapter } from './sqlite-adapter.mjs';
import { bytesToBase64, base64ToBytes } from './storage.mjs';

const REQUIRED_TABLES = [
  'meta', 'plan_items', 'memos', 'fitness_week_plan', 'fitness_checkins',
  'foods', 'meal_entries', 'play_items', 'categories', 'transactions', 'projects',
];

const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

function validateBackup(SQL, bytes) {
  let raw;
  try {
    raw = new SQL.Database(bytes);
  } catch {
    throw badRequest('这不是有效的备份文件', 'invalid_backup');
  }
  try {
    const res = raw.exec("SELECT name FROM sqlite_master WHERE type = 'table'");
    const tables = res[0] ? res[0].values.map((row) => String(row[0])) : [];
    const missing = REQUIRED_TABLES.filter((t) => !tables.includes(t));
    if (missing.length > 0) {
      throw badRequest(`备份文件缺少必要数据表：${missing.join('、')}`, 'invalid_backup');
    }
    const ver = raw.exec("SELECT value FROM meta WHERE key = 'schema_version'");
    if (!ver[0] || ver[0].values.length === 0) {
      throw badRequest('备份文件缺少版本信息', 'invalid_backup');
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw badRequest('备份文件已损坏或格式不正确', 'invalid_backup');
  } finally {
    raw.close();
  }
}

export function createLocalBackupModule(router, ctx) {
  router.post('/api/backup/export', async () => {
    const bytes = ctx.exportBytes();
    const fileName = `worklife-备份-${stamp()}.db`;
    const now = ctx.now();
    ctx.db
      .prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run('last_backup_at', now);
    await ctx.persist();

    const sizeLabel = bytes.length > 1024 * 1024
      ? `${(bytes.length / 1024 / 1024).toFixed(1)} MB`
      : `${Math.round(bytes.length / 1024)} KB`;

    return {
      path: '手机浏览器下载目录',
      fileName,
      bytes: bytes.length,
      base64: bytesToBase64(bytes),
      lastBackupAt: now,
      sizeLabel,
    };
  });

  router.post('/api/backup/import', async ({ body }) => {
    if (typeof body.base64 !== 'string' || body.base64.length === 0) {
      throw badRequest('请选择备份文件');
    }
    const bytes = base64ToBytes(body.base64);
    if (bytes.length < 100) throw badRequest('备份文件内容不完整');
    validateBackup(ctx.SQL, bytes);

    // 覆盖前留底到 localStorage（可能超限，失败不影响主流程）
    try {
      const prev = ctx.exportBytes();
      localStorage.setItem('worklife-safety-db', bytesToBase64(prev));
    } catch {
      // 忽略
    }

    const raw = new ctx.SQL.Database(bytes);
    const adapter = createSqliteAdapter(raw);
    createSchema(adapter);
    seedInitialData(adapter);

    ctx.swapDb(adapter);
    ctx.undoStore.clear();
    ctx.shiftRegistry.clear();
    ctx.fitnessPresetRegistry.clear();
    await ctx.persist();

    return { restored: true, safetyBackupPath: '导入前的数据已暂存在浏览器本地（worklife-safety-db）' };
  });

  router.get('/api/backup/info', () => {
    const last = ctx.db.prepare("SELECT value FROM meta WHERE key = 'last_backup_at'").get();
    return {
      lastBackupAt: last ? last.value : null,
      dataDir: ctx.dataDir(),
      dbPath: ctx.dbPath(),
    };
  });
}
