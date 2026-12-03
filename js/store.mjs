// 前端共享状态
import { today } from './util.mjs';

export const store = {
  page: 'home',
  date: today(),
  month: today().slice(0, 7),
  targets: null,
};

export function resetDate() {
  store.date = today();
  store.month = today().slice(0, 7);
}
