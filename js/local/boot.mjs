// 手机版启动：加载 sql.js、打开本地数据库、挂载本地接口，然后启动界面
import { createSqliteAdapter } from './sqlite-adapter.mjs';
import { createSchema } from '../../lib/core/db/schema.mjs';
import { seedInitialData } from '../../lib/core/db/seed.mjs';
import { loadDbBytes, saveDbBytes, storageKind } from './storage.mjs';
import { createLocalContext } from './context.mjs';
import { buildLocalRouter } from './router-local.mjs';
import { installFetchBridge } from './fetch-bridge.mjs';

async function boot() {
  if (typeof window.initSqlJs !== 'function') {
    throw new Error('sql.js 没有加载（lib/sql.js/sql-wasm.js）');
  }

  const SQL = await window.initSqlJs({
    locateFile: (file) => new URL(`../../lib/sql.js/${file}`, import.meta.url).href,
  });

  const existing = await loadDbBytes();
  const raw = existing && existing.length > 8 ? new SQL.Database(existing) : new SQL.Database();
  const adapter = createSqliteAdapter(raw);
  createSchema(adapter);
  seedInitialData(adapter);

  const ctx = createLocalContext({ adapter, SQL, storageKind });
  ctx.persist = async () => {
    await saveDbBytes(ctx.exportBytes());
  };
  await ctx.persist();

  const router = buildLocalRouter(ctx);
  installFetchBridge({ router, ctx });
  window.__WORKLIFE_LOCAL__ = { ctx, router, storageKind };

  await import('../app.mjs');
  registerServiceWorker();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (!location.protocol.startsWith('http')) return;
  navigator.serviceWorker
    .register(new URL('../../sw.js', import.meta.url))
    .catch((err) => console.warn('Service Worker 注册失败', err));
}

boot().catch((err) => {
  console.error(err);
  const main = document.getElementById('main');
  const message = err && err.message ? err.message : String(err);
  if (main) {
    main.innerHTML = `<div class="content"><div class="error-box">手机版加载失败：${message}<br />请确认文件完整，或重新导入备份后刷新。</div></div>`;
  }
});
