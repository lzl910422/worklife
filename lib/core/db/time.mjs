// 时间工具：统一本地时间格式
const pad = (n) => String(n).padStart(2, '0');

/** 本地日期 YYYY-MM-DD */
export function dateText(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 本地日期时间 YYYY-MM-DD HH:MM:SS */
export function nowText(d = new Date()) {
  return `${dateText(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 本地时间 HH:MM */
export function timeText(d = new Date()) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 在日期字符串上加减天数 */
export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return dateText(dt);
}

/** 某日期是星期几：1=周一 … 7=周日 */
export function weekdayOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const w = new Date(y, m - 1, d).getDay(); // 0=周日
  return w === 0 ? 7 : w;
}

/** 是否合法日期 YYYY-MM-DD */
export function isDateText(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** 是否合法月份 YYYY-MM */
export function isMonthText(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}$/.test(s);
}

/** 比较两个日期时间文本，返回毫秒差 */
export function minutesBetween(a, b) {
  return (new Date(b.replace(' ', 'T')).getTime() - new Date(a.replace(' ', 'T')).getTime()) / 60000;
}
