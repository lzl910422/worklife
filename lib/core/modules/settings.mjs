// 设置模块：偏好、数据位置、备份信息
import { badRequest } from '../http/errors.mjs';

const EDITABLE = {
  weekStart: (v) => (v === 1 || v === 7 ? v : null),
  week_start: (v) => (v === 1 || v === 7 ? v : null),
  doneSink: (v) => (typeof v === 'boolean' ? v : null),
  done_sink: (v) => (typeof v === 'boolean' ? v : null),
};

const STORAGE_KEY = { weekStart: 'week_start', week_start: 'week_start', doneSink: 'done_sink', done_sink: 'done_sink' };

export function readSettings(db) {
  const rows = db.prepare('SELECT key, value_json FROM settings').all();
  const map = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value_json)]));
  return {
    weekStart: map.week_start ?? 1,
    doneSink: map.done_sink ?? false,
    targets: {
      daily_kcal: map.daily_kcal ?? 1800,
      protein_g: map.protein_g ?? 120,
      fat_g: map.fat_g ?? 60,
      carbs_g: map.carbs_g ?? 200,
    },
  };
}

export function createSettingsModule(router, ctx) {
  router.get('/api/settings', () => {
    const backup = ctx.db.prepare("SELECT value FROM meta WHERE key = 'last_backup_at'").get();
    const version = ctx.db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
    return {
      ...readSettings(ctx.db),
      lastBackupAt: backup ? backup.value : null,
      dataDir: ctx.dataDir(),
      dbPath: ctx.dbPath(),
      schemaVersion: version ? version.value : null,
    };
  });

  router.post('/api/settings/clear-data', ({ body }) => {
    if (body.confirm !== '确认清空') throw badRequest('请输入「确认清空」四个字以确认');
    const tables = ['plan_items', 'memos', 'meal_entries', 'play_items', 'transactions', 'fitness_checkins'];
    const now = ctx.now();
    ctx.db.exec('BEGIN');
    try {
      for (const table of tables) {
        ctx.db.prepare(`UPDATE ${table} SET deleted_at = ? WHERE deleted_at IS NULL`).run(now);
      }
      ctx.db.prepare('UPDATE foods SET deleted_at = ? WHERE builtin = 0 AND deleted_at IS NULL').run(now);
      ctx.db.prepare('UPDATE categories SET deleted_at = ? WHERE builtin = 0 AND deleted_at IS NULL').run(now);
      ctx.db.exec('COMMIT');
    } catch (err) {
      ctx.db.exec('ROLLBACK');
      throw err;
    }
    ctx.undoStore.clear();
    ctx.shiftRegistry.clear();
    return { cleared: true };
  });

  router.put('/api/settings', ({ body }) => {
    const now = ctx.now();
    const stmt = ctx.db.prepare(
      'INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
    );
    let changed = 0;
    for (const [key, normalize] of Object.entries(EDITABLE)) {
      if (body[key] === undefined) continue;
      const value = normalize(body[key]);
      if (value === null) throw badRequest(`${key} 取值不合法`);
      stmt.run(STORAGE_KEY[key], JSON.stringify(value), now);
      changed += 1;
    }
    if (changed === 0) throw badRequest('没有可保存的设置项');
    return { saved: changed };
  });
}
