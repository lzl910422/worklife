// 今日计划模块
import { badRequest, notFound, requireText, optionalText, toId } from '../http/errors.mjs';
import { isDateText, addDays, weekdayOf } from '../db/time.mjs';
import { listPlanItems } from '../db/helpers.mjs';

const CATEGORIES = ['工作', '生活', '健身', '学习', '其他'];

function serialize(row) {
  return {
    id: row.id,
    planDate: row.plan_date,
    title: row.title,
    timeText: row.time_text,
    important: row.important === 1,
    category: row.category,
    done: row.done === 1,
    doneAt: row.done_at,
    carryFrom: row.carry_from,
    createdAt: row.created_at,
  };
}

function getItem(ctx, id) {
  const row = ctx.db
    .prepare('SELECT * FROM plan_items WHERE id = ? AND deleted_at IS NULL')
    .get(id);
  if (!row) throw notFound('计划条目不存在');
  return row;
}

function listByDate(ctx, date) {
  return listPlanItems(ctx.db, date).map(serialize);
}

export function createPlanModule(router, ctx) {
  router.get('/api/plans', ({ query }) => {
    const date = query.date;
    if (!isDateText(date)) throw badRequest('日期格式应为 YYYY-MM-DD');
    const items = listByDate(ctx, date);
    const done = items.filter((i) => i.done).length;
    return {
      date,
      weekday: weekdayOf(date),
      items,
      total: items.length,
      done,
      categories: CATEGORIES,
    };
  });

  router.post('/api/plans', ({ body }) => {
    const date = body.date;
    if (!isDateText(date)) throw badRequest('日期格式应为 YYYY-MM-DD');
    const title = requireText(body.title, '计划内容', { max: 200 });
    const timeText = optionalText(body.timeText, { max: 5 });
    if (timeText && !/^\d{2}:\d{2}$/.test(timeText)) throw badRequest('时间格式应为 HH:MM');
    const important = body.important === true || body.important === 1 ? 1 : 0;
    const category = CATEGORIES.includes(body.category) ? body.category : '其他';
    const now = ctx.now();
    const info = ctx.db
      .prepare(
        'INSERT INTO plan_items (plan_date, title, time_text, important, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(date, title, timeText, important, category, now, now);
    const row = getItem(ctx, Number(info.lastInsertRowid));
    return serialize(row);
  });

  router.patch('/api/plans/:id', ({ params, body }) => {
    const id = toId(params.id);
    const row = getItem(ctx, id);
    const fields = [];

    if (body.title !== undefined) {
      fields.push(['title', requireText(body.title, '计划内容', { max: 200 })]);
    }
    if (body.timeText !== undefined) {
      const t = optionalText(body.timeText, { max: 5 });
      if (t && !/^\d{2}:\d{2}$/.test(t)) throw badRequest('时间格式应为 HH:MM');
      fields.push(['time_text', t]);
    }
    if (body.important !== undefined) {
      fields.push(['important', body.important === true || body.important === 1 ? 1 : 0]);
    }
    if (body.category !== undefined) {
      if (!CATEGORIES.includes(body.category)) throw badRequest('分类不合法');
      fields.push(['category', body.category]);
    }
    if (body.done !== undefined) {
      const done = body.done === true || body.done === 1 ? 1 : 0;
      fields.push(['done', done]);
      fields.push(['done_at', done ? ctx.now() : null]);
    }
    if (fields.length === 0) return serialize(row);

    const sets = fields.map(([k]) => `${k} = ?`).join(', ');
    ctx.db
      .prepare(`UPDATE plan_items SET ${sets}, updated_at = ? WHERE id = ?`)
      .run(...fields.map(([, v]) => v), ctx.now(), id);
    return serialize(getItem(ctx, id));
  });

  router.delete('/api/plans/:id', ({ params }) => {
    const id = toId(params.id);
    getItem(ctx, id);
    ctx.db
      .prepare('UPDATE plan_items SET deleted_at = ?, updated_at = ? WHERE id = ?')
      .run(ctx.now(), ctx.now(), id);
    return { undoToken: ctx.registerUndo('plan_items', id) };
  });

  router.post('/api/plans/shift', ({ body }) => {
    const date = body.date;
    if (!isDateText(date)) throw badRequest('日期格式应为 YYYY-MM-DD');
    const tomorrow = addDays(date, 1);
    const pending = ctx.db
      .prepare('SELECT * FROM plan_items WHERE plan_date = ? AND done = 0 AND deleted_at IS NULL')
      .all(date);
    if (pending.length === 0) return { shiftId: null, count: 0, toDate: tomorrow };

    const shiftId = `shift-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const now = ctx.now();
    const softDelete = ctx.db.prepare(
      'UPDATE plan_items SET deleted_at = ?, updated_at = ? WHERE id = ?'
    );
    const insert = ctx.db.prepare(
      'INSERT INTO plan_items (plan_date, title, time_text, important, category, carry_from, shift_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );

    ctx.db.exec('BEGIN');
    try {
      for (const item of pending) {
        softDelete.run(now, now, item.id);
        insert.run(
          tomorrow, item.title, item.time_text, item.important, item.category, date, shiftId, now, now
        );
      }
      ctx.db.exec('COMMIT');
    } catch (err) {
      ctx.db.exec('ROLLBACK');
      throw err;
    }

    // 记录下来源条目，供撤销时精确还原
    ctx.shiftRegistry.set(shiftId, pending.map((r) => r.id));
    setTimeout(() => ctx.shiftRegistry.delete(shiftId), 10 * 60 * 1000).unref?.();

    return { shiftId, count: pending.length, toDate: tomorrow };
  });

  router.post('/api/plans/shift/undo', ({ body }) => {
    const shiftId = typeof body.shiftId === 'string' ? body.shiftId : '';
    if (!shiftId) throw badRequest('缺少顺延批次编号');
    const created = ctx.db
      .prepare('SELECT * FROM plan_items WHERE shift_id = ? AND deleted_at IS NULL')
      .all(shiftId);
    if (created.length === 0) throw notFound('没有可撤销的顺延记录');

    const sourceIds = ctx.shiftRegistry.get(shiftId) || [];
    const now = ctx.now();
    ctx.db.exec('BEGIN');
    try {
      for (const item of created) {
        ctx.db
          .prepare('UPDATE plan_items SET deleted_at = ?, updated_at = ? WHERE id = ?')
          .run(now, now, item.id);
      }
      for (const id of sourceIds) {
        ctx.db
          .prepare('UPDATE plan_items SET deleted_at = NULL, updated_at = ? WHERE id = ?')
          .run(now, id);
      }
      ctx.db.exec('COMMIT');
    } catch (err) {
      ctx.db.exec('ROLLBACK');
      throw err;
    }
    ctx.shiftRegistry.delete(shiftId);
    return { restored: created.length };
  });

  router.post('/api/plans/clear-done', ({ body }) => {
    const date = body.date;
    if (!isDateText(date)) throw badRequest('日期格式应为 YYYY-MM-DD');
    const doneRows = ctx.db
      .prepare('SELECT id FROM plan_items WHERE plan_date = ? AND done = 1 AND deleted_at IS NULL')
      .all(date);
    const now = ctx.now();
    const softDelete = ctx.db.prepare(
      'UPDATE plan_items SET deleted_at = ?, updated_at = ? WHERE id = ?'
    );
    ctx.db.exec('BEGIN');
    try {
      for (const row of doneRows) softDelete.run(now, now, row.id);
      ctx.db.exec('COMMIT');
    } catch (err) {
      ctx.db.exec('ROLLBACK');
      throw err;
    }
    return { removed: doneRows.length };
  });
}
