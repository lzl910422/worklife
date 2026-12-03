// 快速备忘模块
import { notFound, requireText, toId } from '../http/errors.mjs';

function serialize(row) {
  return {
    id: row.id,
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createMemoModule(router, ctx) {
  router.get('/api/memos', ({ query }) => {
    const limit = Math.min(Number(query.limit) || 20, 100);
    const rows = ctx.db
      .prepare('SELECT * FROM memos WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT ?')
      .all(limit);
    return { items: rows.map(serialize) };
  });

  router.post('/api/memos', ({ body }) => {
    const content = requireText(body.content, '备忘内容', { max: 500 });
    const now = ctx.now();
    const info = ctx.db
      .prepare('INSERT INTO memos (content, created_at, updated_at) VALUES (?, ?, ?)')
      .run(content, now, now);
    const row = ctx.db.prepare('SELECT * FROM memos WHERE id = ?').get(Number(info.lastInsertRowid));
    return serialize(row);
  });

  router.patch('/api/memos/:id', ({ params, body }) => {
    const id = toId(params.id);
    const row = ctx.db.prepare('SELECT * FROM memos WHERE id = ? AND deleted_at IS NULL').get(id);
    if (!row) throw notFound('备忘不存在');
    const content = requireText(body.content, '备忘内容', { max: 500 });
    ctx.db.prepare('UPDATE memos SET content = ?, updated_at = ? WHERE id = ?').run(content, ctx.now(), id);
    return serialize(ctx.db.prepare('SELECT * FROM memos WHERE id = ?').get(id));
  });

  router.delete('/api/memos/:id', ({ params }) => {
    const id = toId(params.id);
    const row = ctx.db.prepare('SELECT * FROM memos WHERE id = ? AND deleted_at IS NULL').get(id);
    if (!row) throw notFound('备忘不存在');
    const now = ctx.now();
    ctx.db.prepare('UPDATE memos SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
    return { undoToken: ctx.registerUndo('memos', id) };
  });
}
