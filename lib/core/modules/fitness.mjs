// 健身计划模块：固定周计划 + 每日打卡
import { badRequest, notFound } from '../http/errors.mjs';
import { isDateText, weekdayOf } from '../db/time.mjs';
import { computeStreak, computeRecentTrack } from '../db/helpers.mjs';
import { FITNESS_PRESETS, findPreset, trainingDayCount } from './fitnessPresets.mjs';

const WEEKDAY_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function serializeCheckin(row) {
  if (!row) return null;
  return {
    id: row.id,
    date: row.checkin_date,
    content: row.content,
    isOverride: row.is_override === 1,
    createdAt: row.created_at,
  };
}

export function createFitnessModule(router, ctx) {
  router.get('/api/fitness/presets', () => {
    return {
      presets: FITNESS_PRESETS.map((p) => ({
        id: p.id,
        name: p.name,
        level: p.level,
        summary: p.summary,
        trainingDays: trainingDayCount(p),
        days: p.days,
      })),
    };
  });

  router.post('/api/fitness/presets/:id/apply', ({ params }) => {
    const preset = findPreset(params.id);
    if (!preset) throw badRequest('推荐方案不存在');

    // 记录原有内容，便于撤销
    const before = ctx.db
      .prepare('SELECT weekday, content FROM fitness_week_plan ORDER BY weekday')
      .all()
      .map((r) => ({ weekday: r.weekday, content: r.content }));

    const now = ctx.now();
    const stmt = ctx.db.prepare('UPDATE fitness_week_plan SET content = ?, updated_at = ? WHERE weekday = ?');
    ctx.db.exec('BEGIN');
    try {
      for (let weekday = 1; weekday <= 7; weekday += 1) {
        const content = (preset.days[weekday] || '').trim().slice(0, 200);
        stmt.run(content, now, weekday);
      }
      ctx.db.exec('COMMIT');
    } catch (err) {
      ctx.db.exec('ROLLBACK');
      throw err;
    }

    const undoToken = ctx.registerUndo('fitness_presets', 0);
    ctx.fitnessPresetRegistry.set(undoToken, before);
    setTimeout(() => ctx.fitnessPresetRegistry.delete(undoToken), 10 * 60 * 1000).unref?.();

    return {
      applied: preset.id,
      name: preset.name,
      days: Object.fromEntries(
        Array.from({ length: 7 }, (_, i) => [i + 1, (preset.days[i + 1] || '').trim()])
      ),
      undoToken,
    };
  });

  router.post('/api/fitness/presets/undo', ({ body }) => {
    const token = typeof body.undoToken === 'string' ? body.undoToken : '';
    const before = ctx.fitnessPresetRegistry.get(token);
    if (!before) throw notFound('没有可撤销的方案填入记录');
    const now = ctx.now();
    const stmt = ctx.db.prepare('UPDATE fitness_week_plan SET content = ?, updated_at = ? WHERE weekday = ?');
    ctx.db.exec('BEGIN');
    try {
      for (const day of before) stmt.run(day.content, now, day.weekday);
      ctx.db.exec('COMMIT');
    } catch (err) {
      ctx.db.exec('ROLLBACK');
      throw err;
    }
    ctx.fitnessPresetRegistry.delete(token);
    return { restored: true };
  });

  router.get('/api/fitness/week', ({ query }) => {
    const today = query.date;
    if (!isDateText(today)) throw badRequest('日期格式应为 YYYY-MM-DD');
    const planRows = ctx.db
      .prepare('SELECT weekday, content FROM fitness_week_plan ORDER BY weekday')
      .all();
    const week = planRows.map((r) => ({
      weekday: r.weekday,
      name: WEEKDAY_NAMES[r.weekday],
      content: r.content,
      isRest: r.content.trim() === '',
    }));
    const todayWeekday = weekdayOf(today);
    const todayPlan = week.find((w) => w.weekday === todayWeekday) || null;
    const checkin = ctx.db
      .prepare('SELECT * FROM fitness_checkins WHERE checkin_date = ? AND deleted_at IS NULL')
      .get(today);
    return {
      today,
      todayWeekday,
      week,
      todayPlan,
      checkin: serializeCheckin(checkin),
      streak: computeStreak(ctx.db, { fromDate: today }),
      recent: computeRecentTrack(ctx.db, { endDate: today, days: 14 }),
    };
  });

  router.put('/api/fitness/week', ({ body }) => {
    const days = body.days;
    if (!Array.isArray(days) || days.length !== 7) throw badRequest('需要提供 7 天的训练内容');
    const now = ctx.now();
    const stmt = ctx.db.prepare('UPDATE fitness_week_plan SET content = ?, updated_at = ? WHERE weekday = ?');
    ctx.db.exec('BEGIN');
    try {
      for (const day of days) {
        const weekday = Number(day.weekday);
        if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) throw badRequest('星期不合法');
        const content = String(day.content ?? '').trim().slice(0, 200);
        stmt.run(content, now, weekday);
      }
      ctx.db.exec('COMMIT');
    } catch (err) {
      ctx.db.exec('ROLLBACK');
      throw err;
    }
    return { saved: 7 };
  });

  router.post('/api/fitness/checkins', ({ body }) => {
    const date = body.date;
    if (!isDateText(date)) throw badRequest('日期格式应为 YYYY-MM-DD');
    const todayWeekday = weekdayOf(date);
    const weekRow = ctx.db
      .prepare('SELECT content FROM fitness_week_plan WHERE weekday = ?')
      .get(todayWeekday);
    const overrideContent = typeof body.content === 'string' && body.content.trim() !== ''
      ? body.content.trim().slice(0, 200)
      : null;
    const content = overrideContent || (weekRow ? weekRow.content.trim() : '') || '训练';
    const isOverride = overrideContent && overrideContent !== (weekRow ? weekRow.content.trim() : '') ? 1 : 0;

    const existing = ctx.db
      .prepare('SELECT * FROM fitness_checkins WHERE checkin_date = ?')
      .get(date);

    if (existing) {
      ctx.db
        .prepare(
          'UPDATE fitness_checkins SET content = ?, is_override = ?, deleted_at = NULL WHERE id = ?'
        )
        .run(content, isOverride, existing.id);
      const row = ctx.db.prepare('SELECT * FROM fitness_checkins WHERE id = ?').get(existing.id);
      return serializeCheckin(row);
    }

    const info = ctx.db
      .prepare(
        'INSERT INTO fitness_checkins (checkin_date, content, is_override, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(date, content, isOverride, ctx.now());
    const row = ctx.db.prepare('SELECT * FROM fitness_checkins WHERE id = ?').get(Number(info.lastInsertRowid));
    return serializeCheckin(row);
  });

  router.delete('/api/fitness/checkins/:date', ({ params }) => {
    const date = params.date;
    if (!isDateText(date)) throw badRequest('日期格式应为 YYYY-MM-DD');
    const row = ctx.db
      .prepare('SELECT * FROM fitness_checkins WHERE checkin_date = ? AND deleted_at IS NULL')
      .get(date);
    if (!row) throw notFound('该日期没有打卡记录');
    ctx.db
      .prepare('UPDATE fitness_checkins SET deleted_at = ? WHERE id = ?')
      .run(ctx.now(), row.id);
    return { undoToken: ctx.registerUndo('fitness_checkins', row.id) };
  });
}
