// 共享业务计算：健身连续打卡、饮食营养汇总
import { addDays, weekdayOf } from './time.mjs';

/** 连续打卡天数：休息日跳过不打断，有安排但未打卡则中断 */
export function computeStreak(db, { fromDate, limit = 3650 } = {}) {
  const weekPlan = new Map(
    db.prepare('SELECT weekday, content FROM fitness_week_plan').all().map((r) => [r.weekday, r.content])
  );
  let day = fromDate;
  let streak = 0;
  let guard = 0;
  while (guard < limit) {
    guard += 1;
    const planned = (weekPlan.get(weekdayOf(day)) || '').trim();
    if (planned === '') {
      day = addDays(day, -1);
      continue;
    }
    const checkin = db
      .prepare('SELECT id FROM fitness_checkins WHERE checkin_date = ? AND deleted_at IS NULL')
      .get(day);
    if (!checkin) break;
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}

/** 最近 N 天打卡轨迹 */
export function computeRecentTrack(db, { endDate, days = 14 } = {}) {
  const weekPlan = new Map(
    db.prepare('SELECT weekday, content FROM fitness_week_plan').all().map((r) => [r.weekday, r.content])
  );
  const track = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDays(endDate, -i);
    const checkin = db
      .prepare('SELECT content FROM fitness_checkins WHERE checkin_date = ? AND deleted_at IS NULL')
      .get(date);
    track.push({
      date,
      weekday: weekdayOf(date),
      planned: (weekPlan.get(weekdayOf(date)) || '').trim(),
      checkedIn: Boolean(checkin),
      content: checkin ? checkin.content : null,
    });
  }
  return track;
}

/** 计划列表排序：默认保持时间顺序；开启“已完成沉底”时已完成项排到最后 */
export function listPlanItems(db, date) {
  const sinkRow = db.prepare("SELECT value_json FROM settings WHERE key = 'done_sink'").get();
  const doneSink = sinkRow ? JSON.parse(sinkRow.value_json) === true : false;
  const order = doneSink
    ? 'done ASC, time_text IS NULL, time_text, id ASC'
    : 'time_text IS NULL, time_text, id ASC';
  return db
    .prepare(`SELECT * FROM plan_items WHERE plan_date = ? AND deleted_at IS NULL ORDER BY ${order}`)
    .all(date);
}

/** 某日营养汇总 */
export function computeDayNutrition(db, { date, targets }) {
  const rows = db
    .prepare('SELECT kcal, protein, fat, carbs FROM meal_entries WHERE entry_date = ? AND deleted_at IS NULL')
    .all(date);
  const sum = rows.reduce(
    (acc, r) => {
      acc.kcal += r.kcal;
      acc.protein += r.protein;
      acc.fat += r.fat;
      acc.carbs += r.carbs;
      return acc;
    },
    { kcal: 0, protein: 0, fat: 0, carbs: 0 }
  );
  const round1 = (n) => Math.round(n * 10) / 10;
  return {
    kcal: round1(sum.kcal),
    protein: round1(sum.protein),
    fat: round1(sum.fat),
    carbs: round1(sum.carbs),
    targets,
  };
}
