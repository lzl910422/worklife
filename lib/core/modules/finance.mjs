// 记账模块：流水、分类、周期项目、按时间段统计
import { badRequest, notFound, conflict, requireText, optionalText, toId, toNumber } from '../http/errors.mjs';
import { isDateText, isMonthText } from '../db/time.mjs';

const KINDS = ['expense', 'income'];

function serializeTx(row) {
  return {
    id: row.id,
    kind: row.kind,
    amountCents: row.amount_cents,
    categoryId: row.category_id,
    categoryName: row.category_name,
    projectId: row.project_id ?? null,
    projectName: row.project_name ?? null,
    date: row.tx_date,
    note: row.note,
    createdAt: row.created_at,
  };
}

function findCategory(ctx, id) {
  const row = ctx.db.prepare('SELECT * FROM categories WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!row) throw notFound('分类不存在');
  return row;
}

function findProject(ctx, id) {
  const row = ctx.db.prepare('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!row) throw notFound('项目不存在');
  return row;
}

/**
 * 按日期区间汇总流水
 * @param {{ startDate?: string, endDate?: string, month?: string, categoryId?: number, projectId?: number }} range
 *        全部为空时表示不限日期（用于按项目查看总消费）
 */
function summaryByRange(ctx, { startDate, endDate, month, categoryId, projectId } = {}) {
  let where = 't.deleted_at IS NULL';
  const params = [];
  if (month) {
    where += ' AND t.tx_date LIKE ?';
    params.push(`${month}-%`);
  }
  if (startDate) {
    where += ' AND t.tx_date >= ?';
    params.push(startDate);
  }
  if (endDate) {
    where += ' AND t.tx_date <= ?';
    params.push(endDate);
  }
  if (categoryId) {
    where += ' AND t.category_id = ?';
    params.push(categoryId);
  }
  if (projectId) {
    where += ' AND t.project_id = ?';
    params.push(projectId);
  }

  const rows = ctx.db
    .prepare(
      `SELECT t.id, t.kind, t.amount_cents, t.category_id, t.project_id, t.tx_date, t.note, t.created_at,
              c.name AS category_name, p.name AS project_name
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       LEFT JOIN projects p ON p.id = t.project_id
       WHERE ${where}
       ORDER BY t.tx_date DESC, t.id DESC`
    )
    .all(...params);

  let expense = 0;
  let income = 0;
  let expenseCount = 0;
  let incomeCount = 0;
  const byCategory = new Map();
  for (const r of rows) {
    if (r.kind === 'expense') {
      expense += r.amount_cents;
      expenseCount += 1;
    } else {
      income += r.amount_cents;
      incomeCount += 1;
    }
    const key = `${r.kind}:${r.category_id}`;
    const prev = byCategory.get(key) || {
      kind: r.kind,
      categoryId: r.category_id,
      categoryName: r.category_name,
      cents: 0,
      count: 0,
    };
    prev.cents += r.amount_cents;
    prev.count += 1;
    byCategory.set(key, prev);
  }
  const categoryTotals = [...byCategory.values()].sort((a, b) => b.cents - a.cents);

  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.tx_date)) {
      groups.set(row.tx_date, {
        date: row.tx_date,
        items: [],
        expenseCents: 0,
        incomeCents: 0,
        count: 0,
      });
    }
    const g = groups.get(row.tx_date);
    g.items.push(serializeTx(row));
    g.count += 1;
    if (row.kind === 'expense') g.expenseCents += row.amount_cents;
    else g.incomeCents += row.amount_cents;
  }

  return {
    month: month || null,
    startDate: startDate || null,
    endDate: endDate || null,
    expenseCents: expense,
    incomeCents: income,
    balanceCents: income - expense,
    count: rows.length,
    expenseCount,
    incomeCount,
    categories: categoryTotals.map((c) => ({
      ...c,
      percent: c.kind === 'expense'
        ? expense === 0 ? 0 : Math.round((c.cents / expense) * 1000) / 10
        : income === 0 ? 0 : Math.round((c.cents / income) * 1000) / 10,
    })),
    days: [...groups.values()],
  };
}

function monthSummary(ctx, month) {
  return summaryByRange(ctx, { month });
}

/** 解析统计周期：优先自定义区间，否则按月；allowAllTime 时允许不传日期 */
function resolveRange(ctx, query, { allowAllTime = false } = {}) {
  if (query.startDate || query.endDate) {
    const startDate = query.startDate || null;
    const endDate = query.endDate || null;
    if (startDate && !isDateText(startDate)) throw badRequest('开始日期格式应为 YYYY-MM-DD');
    if (endDate && !isDateText(endDate)) throw badRequest('结束日期格式应为 YYYY-MM-DD');
    if (startDate && endDate && startDate > endDate) throw badRequest('开始日期不能晚于结束日期');
    return { startDate, endDate };
  }
  if (query.month) {
    if (!isMonthText(query.month)) throw badRequest('月份格式应为 YYYY-MM');
    return { month: query.month };
  }
  if (allowAllTime) return {};
  throw badRequest('请提供月份或日期范围');
}

/** 项目列表（含累计消费与笔数） */
function listProjects(ctx) {
  const rows = ctx.db
    .prepare(
      `SELECT p.id, p.name,
              COALESCE(SUM(CASE WHEN t.kind = 'expense' THEN t.amount_cents ELSE 0 END), 0) AS expense_cents,
              COALESCE(SUM(CASE WHEN t.kind = 'expense' THEN 1 ELSE 0 END), 0) AS tx_count,
              MAX(t.tx_date) AS last_date
       FROM projects p
       LEFT JOIN transactions t ON t.project_id = p.id AND t.deleted_at IS NULL
       WHERE p.deleted_at IS NULL
       GROUP BY p.id
       ORDER BY last_date IS NULL, last_date DESC, p.id DESC`
    )
    .all();
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    totalCents: Number(r.expense_cents),
    count: Number(r.tx_count),
    lastDate: r.last_date || null,
  }));
}

export function createFinanceModule(router, ctx) {
  router.get('/api/categories', () => {
    const rows = ctx.db
      .prepare("SELECT * FROM categories WHERE deleted_at IS NULL ORDER BY kind, sort_order, id")
      .all();
    const usage = new Map(
      ctx.db
        .prepare('SELECT category_id, COUNT(*) AS c FROM transactions WHERE deleted_at IS NULL GROUP BY category_id')
        .all()
        .map((r) => [r.category_id, r.c])
    );
    const toDto = (r) => ({
      id: r.id,
      kind: r.kind,
      name: r.name,
      builtin: r.builtin === 1,
      usage: usage.get(r.id) || 0,
    });
    return {
      expense: rows.filter((r) => r.kind === 'expense').map(toDto),
      income: rows.filter((r) => r.kind === 'income').map(toDto),
    };
  });

  // ---------- 周期项目（如“12月旅行”） ----------
  router.get('/api/projects', () => {
    const items = listProjects(ctx);
    return {
      items,
      totalCents: items.reduce((s, p) => s + p.totalCents, 0),
    };
  });

  router.post('/api/projects', ({ body }) => {
    const name = requireText(body.name, '项目名称', { max: 30 });
    const exists = ctx.db
      .prepare('SELECT id FROM projects WHERE name = ? AND deleted_at IS NULL')
      .get(name);
    if (exists) throw conflict('同名项目已存在');
    const now = ctx.now();
    const info = ctx.db
      .prepare('INSERT INTO projects (name, created_at, updated_at) VALUES (?, ?, ?)')
      .run(name, now, now);
    return { id: Number(info.lastInsertRowid), name, totalCents: 0, count: 0, lastDate: null };
  });

  router.patch('/api/projects/:id', ({ params, body }) => {
    const id = toId(params.id);
    const row = findProject(ctx, id);
    if (body.name === undefined) return { id: row.id, name: row.name };
    const name = requireText(body.name, '项目名称', { max: 30 });
    const dup = ctx.db
      .prepare('SELECT id FROM projects WHERE name = ? AND deleted_at IS NULL AND id != ?')
      .get(name, id);
    if (dup) throw conflict('同名项目已存在');
    ctx.db.prepare('UPDATE projects SET name = ?, updated_at = ? WHERE id = ?').run(name, ctx.now(), id);
    return { id, name };
  });

  // 删除项目只解除归类，不删流水
  router.delete('/api/projects/:id', ({ params }) => {
    const id = toId(params.id);
    findProject(ctx, id);
    const now = ctx.now();
    const detached = ctx.db
      .prepare('UPDATE transactions SET project_id = NULL, updated_at = ? WHERE project_id = ? AND deleted_at IS NULL')
      .run(now, id).changes;
    ctx.db.prepare('UPDATE projects SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
    return { deleted: true, detached: Number(detached) };
  });

  // ---------- 分类 ----------
  router.post('/api/categories', ({ body }) => {
    const kind = body.kind;
    if (!KINDS.includes(kind)) throw badRequest('类型必须是 expense 或 income');
    const name = requireText(body.name, '分类名称', { max: 20 });
    const exists = ctx.db
      .prepare('SELECT id FROM categories WHERE kind = ? AND name = ? AND deleted_at IS NULL')
      .get(kind, name);
    if (exists) throw conflict('同名分类已存在');
    const maxSort = ctx.db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM categories WHERE kind = ?')
      .get(kind).m;
    const info = ctx.db
      .prepare('INSERT INTO categories (kind, name, sort_order, builtin) VALUES (?, ?, ?, 0)')
      .run(kind, name, Number(maxSort) + 1);
    const row = ctx.db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(info.lastInsertRowid));
    return { id: row.id, kind: row.kind, name: row.name, builtin: false, usage: 0 };
  });

  router.patch('/api/categories/:id', ({ params, body }) => {
    const id = toId(params.id);
    const row = findCategory(ctx, id);
    const fields = [];
    if (body.name !== undefined) {
      const name = requireText(body.name, '分类名称', { max: 20 });
      const dup = ctx.db
        .prepare('SELECT id FROM categories WHERE kind = ? AND name = ? AND deleted_at IS NULL AND id != ?')
        .get(row.kind, name, id);
      if (dup) throw conflict('同名分类已存在');
      fields.push(['name', name]);
    }
    if (body.sortOrder !== undefined) fields.push(['sort_order', Number(body.sortOrder) || 0]);
    if (fields.length === 0) return { id: row.id, kind: row.kind, name: row.name };
    const sets = fields.map(([k]) => `${k} = ?`).join(', ');
    ctx.db.prepare(`UPDATE categories SET ${sets} WHERE id = ?`).run(...fields.map(([, v]) => v), id);
    const updated = ctx.db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    return { id: updated.id, kind: updated.kind, name: updated.name, builtin: updated.builtin === 1 };
  });

  router.delete('/api/categories/:id', ({ params }) => {
    const id = toId(params.id);
    findCategory(ctx, id);
    const used = ctx.db
      .prepare('SELECT COUNT(*) AS c FROM transactions WHERE category_id = ? AND deleted_at IS NULL')
      .get(id).c;
    if (used > 0) throw conflict('该分类下还有记账记录，请先修改或删除相关记录', 'category_in_use');
    ctx.db.prepare('UPDATE categories SET deleted_at = ? WHERE id = ?').run(ctx.now(), id);
    return { deleted: true };
  });

  // ---------- 流水 ----------
  router.get('/api/transactions', ({ query }) => {
    let projectId = null;
    if (query.projectId !== undefined && query.projectId !== '') {
      projectId = toId(query.projectId);
      findProject(ctx, projectId);
    }
    const range = resolveRange(ctx, query, { allowAllTime: Boolean(projectId) });

    const kind = query.kind && KINDS.includes(query.kind) ? query.kind : null;
    let categoryId = null;
    if (query.categoryId !== undefined && query.categoryId !== '') {
      categoryId = toId(query.categoryId);
      findCategory(ctx, categoryId);
    }
    const summary = summaryByRange(ctx, { ...range, categoryId, projectId });
    let days = summary.days;
    if (kind) {
      days = days
        .map((day) => {
          const items = day.items.filter((i) => i.kind === kind);
          if (items.length === 0) return null;
          return {
            date: day.date,
            items,
            count: items.length,
            expenseCents: items.filter((i) => i.kind === 'expense').reduce((s, i) => s + i.amountCents, 0),
            incomeCents: items.filter((i) => i.kind === 'income').reduce((s, i) => s + i.amountCents, 0),
          };
        })
        .filter(Boolean);
    }
    return {
      ...summary,
      categoryId,
      projectId,
      days,
      filter: { kind },
    };
  });

  router.post('/api/transactions', ({ body }) => {
    const kind = body.kind;
    if (!KINDS.includes(kind)) throw badRequest('类型必须是 expense 或 income');
    const amountCents = Math.round(toNumber(body.amount, '金额', { min: 0.01, max: 99999999 }) * 100);
    if (amountCents <= 0) throw badRequest('金额必须大于 0');
    const categoryId = toId(body.categoryId);
    const category = findCategory(ctx, categoryId);
    if (category.kind !== kind) throw badRequest('分类与收支类型不匹配');
    if (!isDateText(body.date)) throw badRequest('日期格式应为 YYYY-MM-DD');

    let projectId = null;
    if (body.projectId !== undefined && body.projectId !== null && body.projectId !== '') {
      if (kind !== 'expense') throw badRequest('只有支出可以归入周期项目');
      projectId = findProject(ctx, toId(body.projectId)).id;
    }

    const note = optionalText(body.note, { max: 200 });
    const now = ctx.now();
    const info = ctx.db
      .prepare(
        'INSERT INTO transactions (kind, amount_cents, category_id, project_id, tx_date, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(kind, amountCents, categoryId, projectId, body.date, note, now, now);
    const row = ctx.db
      .prepare(
        `SELECT t.*, c.name AS category_name, p.name AS project_name
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
         LEFT JOIN projects p ON p.id = t.project_id
         WHERE t.id = ?`
      )
      .get(Number(info.lastInsertRowid));
    return serializeTx(row);
  });

  router.patch('/api/transactions/:id', ({ params, body }) => {
    const id = toId(params.id);
    const row = ctx.db
      .prepare('SELECT * FROM transactions WHERE id = ? AND deleted_at IS NULL')
      .get(id);
    if (!row) throw notFound('记录不存在');
    const fields = [];
    if (body.amount !== undefined) {
      const cents = Math.round(toNumber(body.amount, '金额', { min: 0.01, max: 99999999 }) * 100);
      fields.push(['amount_cents', cents]);
    }
    if (body.categoryId !== undefined) {
      const cat = findCategory(ctx, toId(body.categoryId));
      if (cat.kind !== row.kind) throw badRequest('分类与收支类型不匹配');
      fields.push(['category_id', cat.id]);
    }
    if (body.projectId !== undefined) {
      if (body.projectId === null || body.projectId === '') {
        fields.push(['project_id', null]);
      } else {
        if (row.kind !== 'expense') throw badRequest('只有支出可以归入周期项目');
        fields.push(['project_id', findProject(ctx, toId(body.projectId)).id]);
      }
    }
    if (body.date !== undefined) {
      if (!isDateText(body.date)) throw badRequest('日期格式应为 YYYY-MM-DD');
      fields.push(['tx_date', body.date]);
    }
    if (body.note !== undefined) fields.push(['note', optionalText(body.note, { max: 200 })]);
    if (fields.length === 0) {
      const current = ctx.db
        .prepare(
          `SELECT t.*, c.name AS category_name, p.name AS project_name
           FROM transactions t
           JOIN categories c ON c.id = t.category_id
           LEFT JOIN projects p ON p.id = t.project_id
           WHERE t.id = ?`
        )
        .get(id);
      return serializeTx(current);
    }
    const sets = fields.map(([k]) => `${k} = ?`).join(', ');
    ctx.db
      .prepare(`UPDATE transactions SET ${sets}, updated_at = ? WHERE id = ?`)
      .run(...fields.map(([, v]) => v), ctx.now(), id);
    const updated = ctx.db
      .prepare(
        `SELECT t.*, c.name AS category_name, p.name AS project_name
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
         LEFT JOIN projects p ON p.id = t.project_id
         WHERE t.id = ?`
      )
      .get(id);
    return serializeTx(updated);
  });

  router.delete('/api/transactions/:id', ({ params }) => {
    const id = toId(params.id);
    const row = ctx.db
      .prepare('SELECT * FROM transactions WHERE id = ? AND deleted_at IS NULL')
      .get(id);
    if (!row) throw notFound('记录不存在');
    const now = ctx.now();
    ctx.db.prepare('UPDATE transactions SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
    return { undoToken: ctx.registerUndo('transactions', id) };
  });
}

export { monthSummary, listProjects };
