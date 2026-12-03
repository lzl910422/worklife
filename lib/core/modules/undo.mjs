// 撤销删除：5 秒窗口内恢复软删除记录
import { badRequest, notFound, ApiError } from '../http/errors.mjs';

const ALLOWED_TABLES = [
  'plan_items',
  'memos',
  'meal_entries',
  'play_items',
  'transactions',
  'fitness_checkins',
];

export function createUndoModule(router, ctx) {
  router.post('/api/undo', ({ body }) => {
    const token = typeof body.undoToken === 'string' ? body.undoToken : '';
    if (!token) throw badRequest('缺少撤销凭证');
    const entry = ctx.undoStore.get(token);
    if (!entry) throw notFound('这段操作已无法撤销');
    if (!ALLOWED_TABLES.includes(entry.table)) throw badRequest('不支持撤销的类型');

    const windowMs = (ctx.undoWindowMinutes ?? 10) * 60 * 1000;
    const ageMs = Date.now() - entry.deletedAt;
    if (ageMs > windowMs) {
      ctx.undoStore.delete(token);
      throw new ApiError(410, 'undo_expired', '撤销时间已过');
    }

    const row = ctx.db.prepare(`SELECT deleted_at FROM ${entry.table} WHERE id = ?`).get(entry.id);
    if (!row) throw notFound('记录不存在');

    ctx.db.prepare(`UPDATE ${entry.table} SET deleted_at = NULL WHERE id = ?`).run(entry.id);
    ctx.undoStore.delete(token);
    return { restored: true };
  });
}
