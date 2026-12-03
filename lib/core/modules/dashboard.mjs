// 首页聚合：一次返回今日计划、备忘与四个模块摘要
import { badRequest } from '../http/errors.mjs';
import { isDateText, weekdayOf, minutesBetween } from '../db/time.mjs';
import { computeStreak, computeDayNutrition, listPlanItems } from '../db/helpers.mjs';
import { readSettings } from './settings.mjs';
import { readTargets } from './diet.mjs';
import { monthSummary } from './finance.mjs';

const WEEKDAY_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function createDashboardModule(router, ctx) {
  router.get('/api/dashboard', ({ query }) => {
    const date = query.date;
    if (!isDateText(date)) throw badRequest('日期格式应为 YYYY-MM-DD');

    // 今日计划
    const planRows = listPlanItems(ctx.db, date);

    // 备忘
    const memos = ctx.db
      .prepare('SELECT * FROM memos WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 5')
      .all();

    // 健身
    const weekday = weekdayOf(date);
    const weekRow = ctx.db
      .prepare('SELECT content FROM fitness_week_plan WHERE weekday = ?')
      .get(weekday);
    const checkin = ctx.db
      .prepare('SELECT * FROM fitness_checkins WHERE checkin_date = ? AND deleted_at IS NULL')
      .get(date);
    const fitness = {
      weekday,
      weekdayName: WEEKDAY_NAMES[weekday],
      planned: weekRow ? weekRow.content : '',
      checkedIn: Boolean(checkin),
      content: checkin ? checkin.content : null,
      streak: computeStreak(ctx.db, { fromDate: date }),
    };

    // 饮食
    const targets = readTargets(ctx.db);
    const nutrition = computeDayNutrition(ctx.db, { date, targets });
    const diet = {
      kcal: nutrition.kcal,
      protein: nutrition.protein,
      fat: nutrition.fat,
      carbs: nutrition.carbs,
      targetKcal: targets.daily_kcal,
      targetProtein: targets.protein_g,
      targetFat: targets.fat_g,
      targetCarbs: targets.carbs_g,
    };

    // 娱乐
    const todoCount = ctx.db
      .prepare("SELECT COUNT(*) AS c FROM play_items WHERE deleted_at IS NULL AND status = 'todo'")
      .get().c;

    // 记账
    const month = date.slice(0, 7);
    const summary = monthSummary(ctx, month);

    // 备份提醒
    const lastBackup = ctx.db.prepare("SELECT value FROM meta WHERE key = 'last_backup_at'").get();
    let stale = true;
    if (lastBackup) {
      stale = false;
      const days = minutesBetween(lastBackup.value, `${date} 00:00:00`) / 1440;
      stale = days > 7;
    }

    const doneCount = planRows.filter((r) => r.done === 1).length;

    return {
      date,
      weekday,
      weekdayName: WEEKDAY_NAMES[weekday],
      plan: {
        total: planRows.length,
        done: doneCount,
        items: planRows.slice(0, 8).map((r) => ({
          id: r.id,
          title: r.title,
          timeText: r.time_text,
          important: r.important === 1,
          category: r.category,
          done: r.done === 1,
        })),
      },
      memos: memos.map((m) => ({
        id: m.id,
        content: m.content,
        createdAt: m.created_at,
      })),
      fitness,
      diet,
      play: { todoCount },
      finance: {
        month,
        expenseCents: summary.expenseCents,
        incomeCents: summary.incomeCents,
        balanceCents: summary.balanceCents,
      },
      backup: {
        lastBackupAt: lastBackup ? lastBackup.value : null,
        stale,
      },
    };
  });
}
