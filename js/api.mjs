// 接口调用：统一请求、错误处理与撤销
import { showToast } from './ui.mjs';

export class ApiError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function request(method, url, body) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new ApiError('无法连接本地服务，请双击「启动.cmd」后刷新页面', 'offline', 0);
  }
  if (res.status === 0 || res.status >= 500) {
    // 继续尝试解析
  }
  let json = null;
  const text = await res.text();
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const message = json?.error?.message || `请求失败（${res.status}）`;
    throw new ApiError(message, json?.error?.code || 'http_error', res.status);
  }
  return json?.data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body),
  put: (url, body) => request('PUT', url, body),
  patch: (url, body) => request('PATCH', url, body),
  del: (url) => request('DELETE', url),
};

/** 执行请求；失败时提示并返回 null */
export async function guard(promise, { silent = false } = {}) {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'undo_expired') return null;
    if (!silent) showToast(err.message || '操作失败', { type: 'err' });
    return null;
  }
}

/** 删除并提供 5 秒撤销 */
export async function deleteWithUndo(url, { confirmText = '已删除' } = {}) {
  const res = await guard(api.del(url));
  if (!res) return false;
  showToast(confirmText, {
    duration: 5000,
    action: {
      label: '撤销',
      run: async () => {
        await guard(api.post('/api/undo', { undoToken: res.undoToken }));
      },
    },
  });
  return true;
}
