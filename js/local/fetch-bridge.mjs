// 把 /api/* 请求转给浏览器内的路由，页面代码无需改动
import { ApiError } from '../../lib/core/http/errors.mjs';

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function installFetchBridge({ router, ctx }) {
  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input, init = {}) => {
    const rawUrl = typeof input === 'string' ? input : input?.url;
    if (!rawUrl) return originalFetch(input, init);

    let url;
    try {
      url = new URL(rawUrl, location.href);
    } catch {
      return originalFetch(input, init);
    }
    if (!url.pathname.startsWith('/api/')) return originalFetch(input, init);

    const method = (init.method || (typeof input === 'object' && input.method) || 'GET').toUpperCase();
    const matched = router.match(method, url.pathname);
    if (!matched) {
      return jsonResponse(404, { error: { code: 'not_found', message: '接口不存在' } });
    }
    if (matched.methodNotAllowed) {
      return jsonResponse(405, { error: { code: 'method_not_allowed', message: '不支持的请求方法' } });
    }

    let body = {};
    if (method !== 'GET' && method !== 'HEAD') {
      const text = init.body ? String(init.body) : '';
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          return jsonResponse(400, { error: { code: 'invalid_json', message: '请求内容不是合法 JSON' } });
        }
      }
    }

    const query = Object.fromEntries(url.searchParams.entries());
    try {
      const data = await matched.handler({
        params: matched.params,
        query,
        body,
        req: null,
        res: null,
      });
      if (method !== 'GET' && method !== 'HEAD') await ctx.persist();
      return jsonResponse(200, { data });
    } catch (err) {
      if (err instanceof ApiError) {
        return jsonResponse(err.status, { error: { code: err.code, message: err.message } });
      }
      console.error('[local api]', err);
      return jsonResponse(500, { error: { code: 'internal_error', message: '本地处理出错：' + (err.message || err) } });
    }
  };
}
