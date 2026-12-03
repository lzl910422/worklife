// 应用骨架：哈希路由、导航高亮、快捷键
import { showToast } from './ui.mjs';
import { resetDate, store } from './store.mjs';
import { setupNavAutoHide } from './nav.mjs';

import { mountHome } from './pages/home.mjs';
import { mountPlan } from './pages/plan.mjs';
import { mountFitness } from './pages/fitness.mjs';
import { mountDiet } from './pages/diet.mjs';
import { mountPlay } from './pages/play.mjs';
import { mountMoney } from './pages/money.mjs';
import { mountSettings } from './pages/settings.mjs';

const PAGES = {
  home: { title: '首页总览', mount: mountHome },
  plan: { title: '今日计划', mount: mountPlan },
  fitness: { title: '健身计划', mount: mountFitness },
  diet: { title: '饮食计划', mount: mountDiet },
  play: { title: '游戏娱乐', mount: mountPlay },
  money: { title: '记账', mount: mountMoney },
  settings: { title: '设置', mount: mountSettings },
};

const main = document.getElementById('main');

let activeCleanup = null;
let navToken = 0;

function currentRoute() {
  const hash = location.hash.replace(/^#\/?/, '');
  const name = hash.split('?')[0] || 'home';
  return PAGES[name] ? name : 'home';
}

function setActiveNav(name) {
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.page === name);
  });
}

async function render() {
  const name = currentRoute();
  const page = PAGES[name];
  const token = ++navToken;

  if (activeCleanup) {
    try {
      activeCleanup();
    } catch {
      // 忽略
    }
    activeCleanup = null;
  }

  store.page = name;
  if (name !== 'money') resetDate();
  document.title = `${page.title} · 工作生活面板`;
  setActiveNav(name);

  main.innerHTML = '<div class="content" id="page"></div>';
  const pageEl = document.getElementById('page');

  try {
    activeCleanup = (await page.mount(pageEl)) || null;
  } catch (err) {
    console.error(err);
    pageEl.innerHTML = `<div class="error-box">页面加载失败：${String(err.message || err)}<br />请确认本地服务正在运行。</div>`;
  }
  if (token !== navToken) return;
  main.scrollTop = 0;
}

window.addEventListener('hashchange', render);

// 语法检查/测试环境不自动启动
if (!globalThis.__WORKLIFE_NO_BOOT__) {
  // 快捷键：G 前缀跳转
  let gPressed = false;
  let gTimer = null;
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = ['input', 'textarea', 'select'].includes(tag) || e.target.isContentEditable;
    if (tag === 'input' && e.target.type === 'checkbox') {
      // 允许在勾选框上使用快捷键
    } else if (typing) {
      return;
    }
    if (e.key === 'Escape') {
      document.dispatchEvent(new CustomEvent('app:escape'));
      return;
    }
    if (e.key.toLowerCase() === 'g' && !e.metaKey && !e.ctrlKey) {
      gPressed = true;
      clearTimeout(gTimer);
      gTimer = setTimeout(() => { gPressed = false; }, 1200);
      return;
    }
    if (gPressed) {
      const map = { h: 'home', p: 'plan', f: 'fitness', d: 'diet', e: 'play', m: 'money', s: 'settings' };
      const target = map[e.key.toLowerCase()];
      gPressed = false;
      clearTimeout(gTimer);
      if (target) {
        e.preventDefault();
        location.hash = `#/${target}`;
      }
    }
  });

  if (!location.hash) {
    location.hash = '#/home';
  }

  // 手机版：内容向下滚动（手指上滑）时收起底部导航，向上滚动再显示
  setupNavAutoHide({
    main,
    sidebar: document.querySelector('.sidebar'),
    raf: (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16)),
  });
  render().catch((err) => {
    console.error(err);
    main.innerHTML = `<div class="content"><div class="error-box">初始化失败：${String(err.message || err)}</div></div>`;
  });
}
