// 通用交互组件：Toast、空状态、确认、表单辅助
const toastRoot = document.getElementById('toast-root');

export function showToast(message, { type = 'ok', duration = 1800, action = null } = {}) {
  if (!toastRoot) return;
  const el = document.createElement('div');
  el.className = `toast${type === 'err' ? ' err' : ''}`;
  el.setAttribute('role', 'status');

  const text = document.createElement('span');
  text.textContent = message;
  el.appendChild(text);

  let timer = null;
  const remove = () => {
    if (timer) clearTimeout(timer);
    el.remove();
  };

  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = action.label;
    btn.addEventListener('click', async () => {
      remove();
      await action.run();
    });
    el.appendChild(btn);
  }

  toastRoot.appendChild(el);
  timer = setTimeout(remove, duration);
  // 最多同时显示 3 条
  while (toastRoot.children.length > 3) toastRoot.firstElementChild.remove();
}

export function emptyState(text, actionLabel = '', actionAttr = '') {
  const btn = actionLabel
    ? `<button class="btn" type="button" ${actionAttr}>${escapeAttr(actionLabel)}</button>`
    : '';
  return `<div class="empty"><div>${escapeAttr(text)}</div>${btn}</div>`;
}

export function escapeAttr(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** 行内表单：传入 HTML，挂载后聚焦第一个输入 */
export function inlineForm(html) {
  return `<div class="inline-form">${html}</div>`;
}

/** 事件绑定辅助：在容器内按选择器绑定 */
export function on(root, selector, event, handler) {
  root.addEventListener(event, (e) => {
    const target = e.target.closest(selector);
    if (target && root.contains(target)) handler(e, target);
  });
}

/** 数字输入解析 */
export function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** 相对时间显示 */
export function relTime(text) {
  if (!text) return '';
  const d = new Date(text.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return text;
  const now = new Date();
  const diffMin = Math.floor((now - d) / 60000);
  if (diffMin < 1) return '刚刚';
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return '昨天';
  if (diffDay < 7) return `${diffDay} 天前`;
  return text.slice(0, 10);
}
