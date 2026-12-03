// 游戏娱乐模块：自由清单
import { badRequest, notFound, requireText, optionalText, toId } from '../http/errors.mjs';

const CATEGORIES = ['游戏', '影视', '其他'];

function serialize(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    note: row.note,
    status: row.status,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

function getItem(ctx, id) {
  const row = ctx.db.prepare('SELECT * FROM play_items WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!row) throw notFound('条目不存在');
  return row;
}

export function createPlayModule(router, ctx) {
  router.get('/api/play', ({ query }) => {
    const category = query.category && query.category !== '全部' ? query.category : null;
    if (category && !CATEGORIES.includes(category)) throw badRequest('类别不合法');
    const rows = category
      ? ctx.db
          .prepare(
            "SELECT * FROM play_items WHERE deleted_at IS NULL AND category = ? ORDER BY status = 'done' ASC, id DESC"
          )
          .all(category)
      : ctx.db
          .prepare(
            "SELECT * FROM play_items WHERE deleted_at IS NULL ORDER BY status = 'done' ASC, id DESC"
          )
          .all();
    const items = rows.map(serialize);
    return {
      items,
      categories: ['全部', ...CATEGORIES],
      counts: {
        todo: items.filter((i) => i.status === 'todo').length,
        done: items.filter((i) => i.status === 'done').length,
      },
    };
  });

  router.post('/api/play', ({ body }) => {
    const title = requireText(body.title, '标题', { max: 120 });
    if (body.category !== undefined && !CATEGORIES.includes(body.category)) throw badRequest('类别不合法');
    const category = body.category || '其他';
    const note = optionalText(body.note, { max: 500 });
    const now = ctx.now();
    const info = ctx.db
      .prepare('INSERT INTO play_items (title, category, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(title, category, note, 'todo', now, now);
    return serialize(getItem(ctx, Number(info.lastInsertRowid)));
  });

  router.patch('/api/play/:id', ({ params, body }) => {
    const id = toId(params.id);
    const row = getItem(ctx, id);
    const fields = [];
    if (body.title !== undefined) fields.push(['title', requireText(body.title, '标题', { max: 120 })]);
    if (body.note !== undefined) fields.push(['note', optionalText(body.note, { max: 500 })]);
    if (body.category !== undefined) {
      if (!CATEGORIES.includes(body.category)) throw badRequest('类别不合法');
      fields.push(['category', body.category]);
    }
    if (body.status !== undefined) {
      if (!['todo', 'done'].includes(body.status)) throw badRequest('状态不合法');
      fields.push(['status', body.status]);
      fields.push(['completed_at', body.status === 'done' ? ctx.now() : null]);
    }
    if (fields.length === 0) return serialize(row);
    const sets = fields.map(([k]) => `${k} = ?`).join(', ');
    ctx.db
      .prepare(`UPDATE play_items SET ${sets}, updated_at = ? WHERE id = ?`)
      .run(...fields.map(([, v]) => v), ctx.now(), id);
    return serialize(getItem(ctx, id));
  });

  router.delete('/api/play/:id', ({ params }) => {
    const id = toId(params.id);
    getItem(ctx, id);
    const now = ctx.now();
    ctx.db.prepare('UPDATE play_items SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
    return { undoToken: ctx.registerUndo('play_items', id) };
  });
}
