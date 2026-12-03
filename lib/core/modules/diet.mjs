// 饮食计划模块：食物库、四餐记录、营养汇总
import { badRequest, notFound, requireText, optionalText, toId, toNumber, assert } from '../http/errors.mjs';
import { isDateText } from '../db/time.mjs';
import { computeDayNutrition } from '../db/helpers.mjs';

const MEALS = [
  { key: 'breakfast', name: '早餐' },
  { key: 'lunch', name: '午餐' },
  { key: 'dinner', name: '晚餐' },
  { key: 'snack', name: '加餐' },
];
const MEAL_KEYS = MEALS.map((m) => m.key);
const round1 = (n) => Math.round(n * 10) / 10;

// 贵州常见成品食物关键词（用于“贵州常吃”快捷入口）
const GUIZHOU_KEYWORDS = [
  '酸汤', '辣子鸡', '丝娃娃', '肠旺面', '牛肉粉', '羊肉粉', '豆腐圆子',
  '洋芋', '烙锅', '酸辣粉', '折耳根', '刺梨', '冰浆', '糯米饭', '米豆腐',
];

function serializeFood(row) {
  return {
    id: row.id,
    name: row.name,
    kcal: row.kcal,
    protein: row.protein,
    fat: row.fat,
    carbs: row.carbs,
    unit: row.unit,
    builtin: row.builtin === 1,
  };
}

function serializeEntry(row) {
  return {
    id: row.id,
    date: row.entry_date,
    meal: row.meal,
    foodId: row.food_id,
    foodName: row.food_name,
    amount: row.amount,
    unit: row.amount_unit,
    kcal: row.kcal,
    protein: row.protein,
    fat: row.fat,
    carbs: row.carbs,
    createdAt: row.created_at,
  };
}

function calcNutrition(food, amount) {
  const ratio = amount / 100;
  return {
    kcal: round1(food.kcal * ratio),
    protein: round1(food.protein * ratio),
    fat: round1(food.fat * ratio),
    carbs: round1(food.carbs * ratio),
  };
}

export function createDietModule(router, ctx) {
  router.get('/api/foods/featured', () => {
    const rows = ctx.db
      .prepare('SELECT * FROM foods WHERE deleted_at IS NULL AND builtin = 1 ORDER BY id')
      .all();
    const items = rows
      .filter((r) => GUIZHOU_KEYWORDS.some((k) => r.name.includes(k)))
      .map(serializeFood);
    return { items, note: '贵州常见成品食物，按每 100 克估算' };
  });

  // 最近常吃：最近记录过的 10 种食物（按最近一次记录的先后倒序，去重）
  router.get('/api/foods/recent', ({ query }) => {
    const raw = Number(query.limit);
    const limit = Math.min(Math.max(Number.isFinite(raw) ? raw : 10, 1), 20);
    const rows = ctx.db
      .prepare(
        `SELECT f.*, MAX(m.id) AS last_used_id
           FROM meal_entries m
           JOIN foods f ON f.id = m.food_id
          WHERE m.deleted_at IS NULL AND f.deleted_at IS NULL
          GROUP BY f.id
          ORDER BY last_used_id DESC
          LIMIT ?`
      )
      .all(limit);
    return { items: rows.map(serializeFood), limit };
  });

  // 快捷胶囊：四个餐次各取最近 10 种食物，外加「收藏」
  router.get('/api/diet/quick-foods', () => {
    const meals = {};
    for (const key of MEAL_KEYS) {
      const rows = ctx.db
        .prepare(
          `SELECT f.*, MAX(m.id) AS last_used_id
             FROM meal_entries m
             JOIN foods f ON f.id = m.food_id
            WHERE m.deleted_at IS NULL AND f.deleted_at IS NULL AND m.meal = ?
            GROUP BY f.id
            ORDER BY last_used_id DESC
            LIMIT 10`
        )
        .all(key);
      meals[key] = rows.map(serializeFood);
    }
    const favorites = ctx.db
      .prepare(
        `SELECT f.*
           FROM food_favorites ff
           JOIN foods f ON f.id = ff.food_id
          WHERE f.deleted_at IS NULL
          ORDER BY ff.id DESC`
      )
      .all()
      .map(serializeFood);
    return { meals, favorites, limit: 10 };
  });

  // 放入 / 移出收藏胶囊
  router.post('/api/foods/:id/favorite', ({ params }) => {
    const id = toId(params.id);
    const food = ctx.db.prepare('SELECT * FROM foods WHERE id = ? AND deleted_at IS NULL').get(id);
    if (!food) throw notFound('食物不存在');
    ctx.db.prepare('INSERT OR IGNORE INTO food_favorites (food_id, created_at) VALUES (?, ?)').run(id, ctx.now());
    return { favorited: true, food: serializeFood(food) };
  });

  router.delete('/api/foods/:id/favorite', ({ params }) => {
    const id = toId(params.id);
    ctx.db.prepare('DELETE FROM food_favorites WHERE food_id = ?').run(id);
    return { favorited: false };
  });

  router.get('/api/foods', ({ query }) => {
    const q = String(query.q ?? '').trim();
    const limit = Math.min(Number(query.limit) || 20, 50);
    const rows = q
      ? ctx.db
          .prepare(
            'SELECT * FROM foods WHERE deleted_at IS NULL AND name LIKE ? ORDER BY builtin DESC, name LIMIT ?'
          )
          .all(`%${q}%`, limit)
      : ctx.db
          .prepare('SELECT * FROM foods WHERE deleted_at IS NULL ORDER BY builtin DESC, name LIMIT ?')
          .all(limit);
    return { items: rows.map(serializeFood), query: q };
  });

  router.post('/api/foods', ({ body }) => {
    const name = requireText(body.name, '食物名称', { max: 60 });
    const kcal = toNumber(body.kcal, '热量', { min: 0, max: 10000 });
    const protein = toNumber(body.protein ?? 0, '蛋白质', { min: 0, max: 1000 });
    const fat = toNumber(body.fat ?? 0, '脂肪', { min: 0, max: 1000 });
    const carbs = toNumber(body.carbs ?? 0, '碳水', { min: 0, max: 1000 });
    const unit = optionalText(body.unit, { max: 10 }) || '克';
    const now = ctx.now();
    const info = ctx.db
      .prepare(
        'INSERT INTO foods (name, kcal, protein, fat, carbs, unit, builtin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)'
      )
      .run(name, kcal, protein, fat, carbs, unit, now, now);
    const row = ctx.db.prepare('SELECT * FROM foods WHERE id = ?').get(Number(info.lastInsertRowid));
    return serializeFood(row);
  });

  router.get('/api/meals', ({ query }) => {
    const date = query.date;
    if (!isDateText(date)) throw badRequest('日期格式应为 YYYY-MM-DD');
    const rows = ctx.db
      .prepare('SELECT * FROM meal_entries WHERE entry_date = ? AND deleted_at IS NULL ORDER BY id ASC')
      .all(date);
    const groups = MEALS.map((m) => ({
      ...m,
      items: rows.filter((r) => r.meal === m.key).map(serializeEntry),
    }));
    const targets = readTargets(ctx.db);
    const totals = computeDayNutrition(ctx.db, { date, targets });
    return { date, meals: groups, totals };
  });

  router.post('/api/meals', ({ body }) => {
    const date = body.date;
    if (!isDateText(date)) throw badRequest('日期格式应为 YYYY-MM-DD');
    const meal = body.meal;
    if (!MEAL_KEYS.includes(meal)) throw badRequest('餐次不合法');
    const foodId = toId(body.foodId);
    const amount = toNumber(body.amount, '数量', { min: 0.1, max: 100000 });
    const food = ctx.db.prepare('SELECT * FROM foods WHERE id = ? AND deleted_at IS NULL').get(foodId);
    if (!food) throw notFound('食物不存在');
    const unit = optionalText(body.unit, { max: 10 }) || food.unit || '克';
    const nutrition = calcNutrition(food, amount);
    const now = ctx.now();
    const info = ctx.db
      .prepare(
        'INSERT INTO meal_entries (entry_date, meal, food_id, food_name, amount, amount_unit, kcal, protein, fat, carbs, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        date,
        meal,
        food.id,
        food.name,
        amount,
        unit,
        nutrition.kcal,
        nutrition.protein,
        nutrition.fat,
        nutrition.carbs,
        now,
        now
      );
    const row = ctx.db.prepare('SELECT * FROM meal_entries WHERE id = ?').get(Number(info.lastInsertRowid));
    return serializeEntry(row);
  });

  router.patch('/api/meals/:id', ({ params, body }) => {
    const id = toId(params.id);
    const row = ctx.db
      .prepare('SELECT * FROM meal_entries WHERE id = ? AND deleted_at IS NULL')
      .get(id);
    if (!row) throw notFound('饮食记录不存在');
    if (body.amount === undefined) return serializeEntry(row);
    const amount = toNumber(body.amount, '数量', { min: 0.1, max: 100000 });
    const food = ctx.db.prepare('SELECT * FROM foods WHERE id = ?').get(row.food_id);
    const nutrition = calcNutrition(food, amount);
    ctx.db
      .prepare(
        'UPDATE meal_entries SET amount = ?, kcal = ?, protein = ?, fat = ?, carbs = ?, updated_at = ? WHERE id = ?'
      )
      .run(amount, nutrition.kcal, nutrition.protein, nutrition.fat, nutrition.carbs, ctx.now(), id);
    return serializeEntry(ctx.db.prepare('SELECT * FROM meal_entries WHERE id = ?').get(id));
  });

  router.delete('/api/meals/:id', ({ params }) => {
    const id = toId(params.id);
    const row = ctx.db
      .prepare('SELECT * FROM meal_entries WHERE id = ? AND deleted_at IS NULL')
      .get(id);
    if (!row) throw notFound('饮食记录不存在');
    const now = ctx.now();
    ctx.db.prepare('UPDATE meal_entries SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
    return { undoToken: ctx.registerUndo('meal_entries', id) };
  });

  router.get('/api/diet/targets', () => readTargets(ctx.db));

  router.put('/api/diet/targets', ({ body }) => {
    const targets = {
      daily_kcal: toNumber(body.daily_kcal, '目标热量', { min: 500, max: 10000 }),
      protein_g: toNumber(body.protein_g ?? 0, '目标蛋白质', { min: 0, max: 500 }),
      fat_g: toNumber(body.fat_g ?? 0, '目标脂肪', { min: 0, max: 500 }),
      carbs_g: toNumber(body.carbs_g ?? 0, '目标碳水', { min: 0, max: 1000 }),
    };
    assert(Object.values(targets).every((v) => Number.isFinite(v)), 400, 'bad_request', '目标值不合法');
    const now = ctx.now();
    const stmt = ctx.db.prepare(
      'INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
    );
    for (const [key, value] of Object.entries(targets)) stmt.run(key, JSON.stringify(value), now);
    return readTargets(ctx.db);
  });
}

export function readTargets(db) {
  const rows = db
    .prepare(
      "SELECT key, value_json FROM settings WHERE key IN ('daily_kcal','protein_g','fat_g','carbs_g')"
    )
    .all();
  const map = Object.fromEntries(rows.map((r) => [r.key, Number(JSON.parse(r.value_json))]));
  return {
    daily_kcal: map.daily_kcal ?? 1800,
    protein_g: map.protein_g ?? 120,
    fat_g: map.fat_g ?? 60,
    carbs_g: map.carbs_g ?? 200,
  };
}
