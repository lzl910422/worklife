// 健身周计划推荐方案：低 / 中 / 高 三套强度
export const FITNESS_PRESETS = [
  {
    id: 'low',
    name: '低强度',
    level: 1,
    summary: '每周 2–3 练，以全身基础和轻有氧为主，适合刚开始或恢复期',
    days: {
      1: '全身基础（深蹲/俯卧撑/平板支撑 各 2 组）',
      2: '',
      3: '快走或慢跑 25 分钟',
      4: '',
      5: '全身拉伸＋核心 15 分钟',
      6: '',
      7: '',
    },
  },
  {
    id: 'medium',
    name: '中强度',
    level: 2,
    summary: '每周 4 练，上下肢分化＋有氧，适合有基础的日常保持',
    days: {
      1: '胸＋三头（卧推/俯卧撑/臂屈伸）',
      2: '',
      3: '背＋二头（划船/引体/弯举）',
      4: '有氧 30 分钟',
      5: '腿＋核心（深蹲/硬拉/平板支撑）',
      6: '',
      7: '',
    },
  },
  {
    id: 'high',
    name: '高强度',
    level: 3,
    summary: '每周 6 练，五分化＋两次有氧，适合进阶训练者',
    days: {
      1: '胸＋三头',
      2: '背＋二头',
      3: '腿＋臀部',
      4: '有氧 40 分钟＋核心',
      5: '肩＋手臂',
      6: '全身循环或 HIIT 30 分钟',
      7: '',
    },
  },
];

export function findPreset(id) {
  return FITNESS_PRESETS.find((p) => p.id === id) || null;
}

/** 每个方案的训练日数量 */
export function trainingDayCount(preset) {
  return Object.values(preset.days).filter((v) => String(v).trim() !== '').length;
}
