// 记账统计周期的纯计算逻辑（与界面分离，便于测试）
import { addDays } from './util.mjs';

export const PERIOD_PRESETS = [
  { id: 'month', label: '本月' },
  { id: 'lastMonth', label: '上月' },
  { id: 'last7', label: '近 7 天' },
  { id: 'last30', label: '近 30 天' },
  { id: 'year', label: '今年' },
  { id: 'custom', label: '自定义' },
];

export function shiftMonthText(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
}

/**
 * 计算统计周期对应的查询范围
 * @param {string} presetId 预设周期
 * @param {{ today: string, month: string, customStart: string, customEnd: string }} state
 */
export function periodRange(presetId, state) {
  const now = state.today;
  const year = now.slice(0, 4);
  switch (presetId) {
    case 'month':
      return { month: state.month };
    case 'lastMonth':
      return { month: shiftMonthText(state.month, -1) };
    case 'last7':
      return { startDate: addDays(now, -6), endDate: now };
    case 'last30':
      return { startDate: addDays(now, -29), endDate: now };
    case 'year':
      return { startDate: `${year}-01-01`, endDate: `${year}-12-31` };
    case 'custom':
    default:
      return { startDate: state.customStart, endDate: state.customEnd };
  }
}

/** 把范围转成查询字符串 */
export function rangeQuery(range) {
  if (range.month) return `month=${range.month}`;
  const params = [];
  if (range.startDate) params.push(`startDate=${range.startDate}`);
  if (range.endDate) params.push(`endDate=${range.endDate}`);
  return params.join('&');
}

/** 周期标签：预设周期显示名称，自定义区间显示起止日期 */
export function periodLabel(presetId, data = {}) {
  const preset = PERIOD_PRESETS.find((p) => p.id === presetId);
  if (presetId === 'custom') {
    return `${data.startDate || '不限'} 至 ${data.endDate || '不限'}`;
  }
  if ((presetId === 'month' || presetId === 'lastMonth') && data.month) {
    const [y, m] = data.month.split('-');
    return `${y}年${Number(m)}月`;
  }
  if (presetId === 'year' && data.startDate) return `${data.startDate.slice(0, 4)} 年`;
  return preset ? preset.label : (data.month || '');
}
