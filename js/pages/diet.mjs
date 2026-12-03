// 饮食计划页：按餐记录、营养汇总、目标设置
import { api, guard } from '../api.mjs';
import { showToast, emptyState } from '../ui.mjs';
import { today, weekdayName, formatDate, escapeHtml } from '../util.mjs';

const esc = escapeHtml;
const MEALS = [
  ['breakfast', '早餐'],
  ['lunch', '午餐'],
  ['dinner', '晚餐'],
  ['snack', '加餐'],
];

// 快捷胶囊：四个餐次 + 收藏
export const QUICK_GROUPS = [...MEALS, ['favorite', '收藏']];

// 胶囊里点一下直接入库时的默认份量：克/毫升按 100，其余（个/碗/份…）按 1
export function defaultQuickAmount(food) {
  const unit = String((food && food.unit) || '克').trim().toLowerCase();
  return ['克', 'g', 'ml', '毫升'].includes(unit) ? 100 : 1;
}

/**
 * 收纳标签：默认收起，点标题展开内容。
 * 用于「贵州常吃」「最近常吃」这类快捷入口，避免一打开表单就铺满屏幕。
 */
export function panelHtml({ key, label, count = 0, body = '', open = false }) {
  const badge = count > 0 ? `<span class="chip-count">${count}</span>` : '';
  return `
    <div class="chip-panel" data-panel="${key}">
      <button class="chip" type="button" data-act="toggle-panel" data-panel-key="${key}" aria-expanded="${open ? 'true' : 'false'}">
        <span>${label}</span>${badge}<span class="chip-caret">▾</span>
      </button>
      <div class="chip-body${open ? '' : ' hidden'}" data-panel-body="${key}">${body}</div>
    </div>`;
}

/**
 * 绑定收纳标签的展开/收起。
 * @param {object} root      容器（支持 querySelector / querySelectorAll）
 * @param {(key:string, open:boolean)=>void} [onChange] 状态变化回调
 */
export function bindPanels(root, onChange) {
  root.querySelectorAll('[data-act="toggle-panel"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.panelKey;
      const body = root.querySelector(`[data-panel-body="${key}"]`);
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (body) body.classList.toggle('hidden', !open);
      if (onChange) onChange(key, open);
    });
  });
}

function pct(current, target) {
  if (!target) return 0;
  return Math.min(100, Math.round((current / target) * 100));
}

function barClass(current, target) {
  if (!target) return '';
  if (current > target) return 'over';
  if (current >= target * 0.9) return 'warn';
  return '';
}

function macroRow(label, current, target, unit = 'g') {
  return `
    <div class="kv">
      <span class="k">${label}</span>
      <span><b>${current}</b> / ${target} ${unit}</span>
    </div>
    <span class="bar" style="display:block;margin:2px 0 8px">
      <span class="${barClass(current, target)}" style="width:${pct(current, target)}%"></span>
    </span>`;
}

function entryRow(entry) {
  return `
    <div class="item" data-entry-id="${entry.id}">
      <div class="item-body">
        <div class="item-title">${esc(entry.foodName)} <span class="small muted"><span data-amount>${entry.amount}</span>${esc(entry.unit)}</span></div>
        <div class="item-meta">
          <span>${entry.kcal} kcal</span>
          <span>蛋白 ${entry.protein}g</span>
          <span>脂肪 ${entry.fat}g</span>
          <span>碳水 ${entry.carbs}g</span>
        </div>
      </div>
      <div class="item-actions">
        <button class="btn btn-sm btn-icon btn-ghost" data-act="edit-amount" title="改份量">量</button>
        <button class="btn btn-sm btn-icon btn-ghost" data-act="del-entry" title="删除">删</button>
      </div>
    </div>`;
}

function mealHtml(group) {
  return `
    <div class="meal" data-meal-box="${group.key}">
      <div class="meal-head">
        <span class="meal-name">${group.name}</span>
        <button class="btn btn-sm" data-act="open-add" data-meal="${group.key}">+ 添加食物</button>
      </div>
      <div class="list">
        ${group.items.length ? group.items.map(entryRow).join('') : '<div class="small muted" style="padding:4px 6px 8px">还没记，点右上角添加</div>'}
      </div>
      <div data-add-slot="${group.key}"></div>
    </div>`;
}

function addFormHtml(mealKey) {
  return `
    <div class="inline-form" data-add-form="${mealKey}">
      <div class="add-row">
        <input type="search" class="grow" data-food-search placeholder="搜索食物，例如：鸡胸肉、米饭、酸汤鱼…" autocomplete="off" />
        <button class="btn btn-sm" data-act="close-add" type="button">关闭</button>
      </div>
      <div data-quick></div>
      <div data-featured></div>
      <div class="list" data-food-results></div>
      <div class="add-row hidden" data-portion-row>
        <span class="small" data-picked-name></span>
        <label class="small row">数量 <input type="number" min="0.1" step="1" value="100" data-portion style="width:90px" /></label>
        <span class="small muted" data-unit>克</span>
        <button class="btn btn-primary btn-sm" data-act="add-entry" type="button">加入</button>
        <button class="btn btn-sm btn-ghost" data-act="favorite-food" type="button">放入收藏</button>
      </div>
      <div class="row">
        <button class="btn btn-sm btn-ghost" data-act="open-food-form" type="button">找不到？手动添加食物</button>
      </div>
      <div data-food-form-slot></div>
    </div>`;
}

function pageHtml(state) {
  const { data } = state;
  const t = data.totals.targets;
  const total = data.totals;
  const kcalBar = barClass(total.kcal, t.daily_kcal);

  return `
    <div class="content">
      <header class="page-head">
        <div>
          <h1 class="page-title">饮食计划</h1>
          <p class="page-sub">${formatDate(data.date)} · ${weekdayName(data.date)}　热量 ${total.kcal} / ${t.daily_kcal} kcal</p>
        </div>
        <div class="row">
          <button class="btn" data-act="prev-day">‹</button>
          <input type="date" id="diet-date" value="${data.date}" />
          <button class="btn" data-act="next-day">›</button>
          <button class="btn" data-act="open-targets">设置目标</button>
        </div>
      </header>

      <section class="card">
        <div class="grid-4" style="gap:18px">
          <div>
            <div class="summary-label">热量</div>
            <div class="stat-big">${total.kcal}</div>
            <div class="small muted">/ ${t.daily_kcal} kcal</div>
            <span class="bar" style="display:block;margin-top:8px"><span class="${kcalBar}" style="width:${pct(total.kcal, t.daily_kcal)}%"></span></span>
          </div>
          <div>
            <div class="summary-label">蛋白质</div>
            <div class="stat-big">${total.protein}<span class="small muted"> g</span></div>
            <span class="bar" style="display:block;margin-top:8px"><span class="${barClass(total.protein, t.protein_g)}" style="width:${pct(total.protein, t.protein_g)}%"></span></span>
          </div>
          <div>
            <div class="summary-label">脂肪</div>
            <div class="stat-big">${total.fat}<span class="small muted"> g</span></div>
            <span class="bar" style="display:block;margin-top:8px"><span class="${barClass(total.fat, t.fat_g)}" style="width:${pct(total.fat, t.fat_g)}%"></span></span>
          </div>
          <div>
            <div class="summary-label">碳水</div>
            <div class="stat-big">${total.carbs}<span class="small muted"> g</span></div>
            <span class="bar" style="display:block;margin-top:8px"><span class="${barClass(total.carbs, t.carbs_g)}" style="width:${pct(total.carbs, t.carbs_g)}%"></span></span>
          </div>
        </div>
        ${total.kcal > t.daily_kcal ? '<p class="warn-box" style="margin:14px 0 0">今天热量已超出目标</p>' : ''}
      </section>

      <section class="card">
        ${state.targetsOpen ? `
          <div class="inline-form">
            <div class="card-title">设置每日目标</div>
            <div class="add-row">
              <label class="small">热量 <input type="number" min="500" max="10000" value="${t.daily_kcal}" data-t="daily_kcal" style="width:100px" /></label>
              <label class="small">蛋白质 <input type="number" min="0" max="500" value="${t.protein_g}" data-t="protein_g" style="width:80px" /></label>
              <label class="small">脂肪 <input type="number" min="0" max="500" value="${t.fat_g}" data-t="fat_g" style="width:80px" /></label>
              <label class="small">碳水 <input type="number" min="0" max="1000" value="${t.carbs_g}" data-t="carbs_g" style="width:80px" /></label>
              <button class="btn btn-primary btn-sm" data-act="save-targets">保存</button>
              <button class="btn btn-sm" data-act="close-targets">取消</button>
            </div>
          </div>` : ''}
        <div class="card-head">
          <div>
            <h2 class="card-title">今日四餐</h2>
            <p class="card-sub">热量按食物库每 100 克数据换算，记录时保存快照</p>
          </div>
        </div>
        ${data.meals.map(mealHtml).join('')}
      </section>
    </div>`;
}

export async function mountDiet(root, { meal } = {}) {
  const state = {
    date: today(),
    data: null,
    openMeal: meal || null,
    targetsOpen: false,
    picked: null,
    foodFormOpen: false,
    query: '',
    quickOpen: null,
  };

  async function load() {
    const data = await api.get(`/api/meals?date=${state.date}`);
    state.data = data;
    render();
  }

  async function reload() {
    const data = await guard(api.get(`/api/meals?date=${state.date}`));
    if (!data) return;
    state.data = data;
    render();
    if (state.openMeal) openAddForm(state.openMeal, { focus: false });
  }

  function render() {
    root.innerHTML = pageHtml(state);
    if (state.openMeal) openAddForm(state.openMeal);
    bind();
  }

  function openAddForm(mealKey, { focus = true } = {}) {
    const slot = root.querySelector(`[data-add-slot="${mealKey}"]`);
    if (!slot) return;
    state.openMeal = mealKey;
    state.picked = null;
    slot.innerHTML = addFormHtml(mealKey);
    const form = slot.querySelector('[data-add-form]');
    const search = form.querySelector('[data-food-search]');
    if (focus) search.focus();
    let timer = null;

    // 快捷胶囊状态：四个餐次各最近 10 条 + 收藏（展开状态跨刷新保留）
    const quick = { meals: {}, favorites: [], open: state.quickOpen || null };
    const quickBox = form.querySelector('[data-quick]');
    const quickItems = (key) => (key === 'favorite' ? quick.favorites : quick.meals[key] || []);

    // 「放入收藏」按钮跟随当前选中的食物
    const syncFavBtn = () => {
      const btn = form.querySelector('[data-act="favorite-food"]');
      if (!btn) return;
      const on = Boolean(state.picked) && quick.favorites.some((f) => f.id === state.picked.id);
      btn.textContent = on ? '已收藏' : '放入收藏';
      btn.classList.toggle('active', on);
    };

    // 选中某个食物后展示份量输入
    const pickFood = (food) => {
      state.picked = food;
      const portionRow = form.querySelector('[data-portion-row]');
      portionRow.classList.remove('hidden');
      form.querySelector('[data-picked-name]').textContent = food.name;
      form.querySelector('[data-unit]').textContent = food.unit;
      form.querySelector('[data-portion]').focus();
      form.querySelector('[data-portion]').select();
      syncFavBtn();
    };

    // 点胶囊里的食物：按默认份量直接记一笔，可撤销
    const mealLabel = (MEALS.find(([key]) => key === mealKey) || [mealKey, mealKey])[1];
    const quickAdd = async (food) => {
      const amount = defaultQuickAmount(food);
      const res = await guard(api.post('/api/meals', {
        date: state.date,
        meal: mealKey,
        foodId: food.id,
        amount,
      }));
      if (!res) return;
      showToast(`已加入${mealLabel} · ${food.name} ${amount}${food.unit}`, {
        duration: 5000,
        action: {
          label: '撤销',
          run: async () => {
            await guard(api.del(`/api/meals/${res.id}`));
            await reload();
          },
        },
      });
      await reload();
    };

    const renderResults = (items) => {
      const list = form.querySelector('[data-food-results]');
      if (items.length === 0) {
        list.innerHTML = '<div class="small muted" style="padding:6px">没有找到，试试手动添加</div>';
        return;
      }
      list.innerHTML = items
        .map(
          (f) => `<button class="food-result" type="button" data-food-id="${f.id}">
            <span>${esc(f.name)}</span>
            <span class="kcal">${f.kcal} kcal / 100${esc(f.unit)}</span>
          </button>`
        )
        .join('');
      list.querySelectorAll('[data-food-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.foodId);
          pickFood(items.find((f) => f.id === id));
        });
      });
    };

    const runSearch = async () => {
      const q = search.value.trim();
      state.query = q;
      const res = await guard(api.get(`/api/foods?q=${encodeURIComponent(q)}`));
      if (!res) return;
      renderResults(res.items);
    };

    // 贵州常吃：收进「收纳标签」里，默认收起，点开才显示快捷入口
    (async () => {
      const box = form.querySelector('[data-featured]');
      if (!box) return;
      const res = await guard(api.get('/api/foods/featured'));
      if (!res || res.items.length === 0) return;
      box.innerHTML = panelHtml({
        key: 'featured',
        label: '贵州常吃',
        count: res.items.length,
        body: res.items
          .map((f) => `<button class="btn btn-sm" type="button" data-featured-id="${f.id}">${esc(f.name)}</button>`)
          .join(''),
      });
      bindPanels(box);
      box.querySelectorAll('[data-featured-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.featuredId);
          pickFood(res.items.find((f) => f.id === id));
        });
      });
    })();

    // 快捷胶囊：早餐/午餐/晚餐/加餐 各最近 10 条 + 收藏，点一条直接选用
    const renderQuick = () => {
      if (!quickBox) return;
      const chips = QUICK_GROUPS.map(([key, label]) => {
        const count = quickItems(key).length;
        const open = quick.open === key;
        return `<button class="chip" type="button" data-quick-chip="${key}" data-count="${count}" aria-expanded="${open}"${count ? '' : ' disabled'}>${label}<span class="chip-count">${count}</span></button>`;
      }).join('');
      let body = '';
      if (quick.open) {
        const items = quickItems(quick.open);
        body = `<div class="chip-body quick-body" data-quick-body="${quick.open}">${
          items.length
            ? items
                .map((f) => `<button class="btn btn-sm" type="button" data-quick-food="${f.id}">${esc(f.name)}</button>`)
                .join('')
            : '<span class="small muted">这里还是空的</span>'
        }</div>`;
      }
      quickBox.innerHTML = `<div class="quick-bar">${chips}</div>${body}`;
      quickBox.querySelectorAll('[data-quick-chip]').forEach((chip) => {
        chip.addEventListener('click', () => {
          const key = chip.dataset.quickChip;
          quick.open = quick.open === key ? null : key;
          state.quickOpen = quick.open;
          renderQuick();
        });
      });
      quickBox.querySelectorAll('[data-quick-food]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const food = quickItems(quick.open).find((f) => f.id === Number(btn.dataset.quickFood));
          if (food) quickAdd(food);
        });
      });
    };

    const loadQuick = async () => {
      const res = await guard(api.get('/api/diet/quick-foods'));
      if (!res) return;
      quick.meals = res.meals || {};
      quick.favorites = res.favorites || [];
      renderQuick();
      syncFavBtn();
    };

    // 把当前选中的食物放进 / 移出「收藏」胶囊
    form.querySelector('[data-act="favorite-food"]').addEventListener('click', async () => {
      if (!state.picked) return;
      const on = quick.favorites.some((f) => f.id === state.picked.id);
      const url = `/api/foods/${state.picked.id}/favorite`;
      const res = await guard(on ? api.del(url) : api.post(url));
      if (!res) return;
      showToast(on ? '已移出收藏' : '已放入收藏');
      await loadQuick();
    });

    loadQuick();

    search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(runSearch, 180);
    });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (state.picked) addEntry();
        else runSearch();
      }
    });

    const addEntry = async () => {
      if (!state.picked) return;
      const amount = Number(form.querySelector('[data-portion]').value);
      if (!(amount > 0)) {
        showToast('数量要大于 0', { type: 'err' });
        return;
      }
      const res = await guard(api.post('/api/meals', {
        date: state.date,
        meal: mealKey,
        foodId: state.picked.id,
        amount,
      }));
      if (res) {
        showToast('已记录');
        state.openMeal = null;
        await reload();
      }
    };

    form.querySelector('[data-act="add-entry"]').addEventListener('click', addEntry);
    form.querySelector('[data-portion]');
    form.querySelector('[data-portion]').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addEntry(); }
    });
    form.querySelector('[data-act="close-add"]').addEventListener('click', () => {
      state.openMeal = null;
      slot.innerHTML = '';
    });
    form.querySelector('[data-act="open-food-form"]').addEventListener('click', () => {
      const slot2 = form.querySelector('[data-food-form-slot]');
      if (slot2.innerHTML) { slot2.innerHTML = ''; return; }
      slot2.innerHTML = `
        <div class="inline-form" style="border-style:solid">
          <div class="add-row">
            <input type="text" class="grow" data-cf-name placeholder="食物名称" maxlength="60" />
            <label class="small">热量 <input type="number" min="0" value="100" data-cf-kcal style="width:80px" /></label>
            <label class="small">蛋白 <input type="number" min="0" value="0" data-cf-protein style="width:70px" /></label>
            <label class="small">脂肪 <input type="number" min="0" value="0" data-cf-fat style="width:70px" /></label>
            <label class="small">碳水 <input type="number" min="0" value="0" data-cf-carbs style="width:70px" /></label>
            <button class="btn btn-primary btn-sm" data-act="save-food">保存并选用</button>
          </div>
          <p class="small muted" style="margin:0">热量与三大营养素按每 100 克填写。</p>
        </div>`;
      slot2.querySelector('[data-act="save-food"]').addEventListener('click', async () => {
        const name = slot2.querySelector('[data-cf-name]').value.trim();
        if (!name) { showToast('填一下食物名称', { type: 'err' }); return; }
        const res = await guard(api.post('/api/foods', {
          name,
          kcal: Number(slot2.querySelector('[data-cf-kcal]').value),
          protein: Number(slot2.querySelector('[data-cf-protein]').value),
          fat: Number(slot2.querySelector('[data-cf-fat]').value),
          carbs: Number(slot2.querySelector('[data-cf-carbs]').value),
        }));
        if (res) {
          showToast('已加入食物库');
          state.picked = res;
          const portionRow = form.querySelector('[data-portion-row]');
          portionRow.classList.remove('hidden');
          form.querySelector('[data-picked-name]').textContent = res.name;
          form.querySelector('[data-unit]').textContent = res.unit;
          slot2.innerHTML = '';
        }
      });
    });
  }

  function bind() {
    const $ = (sel) => root.querySelector(sel);
    $('#diet-date').addEventListener('change', (e) => {
      state.date = e.target.value;
      state.openMeal = null;
      reload();
    });
    $('[data-act="prev-day"]')?.addEventListener('click', async () => { state.date = shiftDay(state.date, -1); state.openMeal = null; await reload(); });
    $('[data-act="next-day"]')?.addEventListener('click', async () => { state.date = shiftDay(state.date, 1); state.openMeal = null; await reload(); });

    $('[data-act="open-targets"]')?.addEventListener('click', () => {
      state.targetsOpen = true;
      root.innerHTML = pageHtml(state);
      bind();
    });
    $('[data-act="close-targets"]')?.addEventListener('click', () => {
      state.targetsOpen = false;
      root.innerHTML = pageHtml(state);
      bind();
    });
    $('[data-act="save-targets"]')?.addEventListener('click', async () => {
      const t = {};
      root.querySelectorAll('[data-t]').forEach((el) => { t[el.dataset.t] = Number(el.value); });
      const res = await guard(api.put('/api/diet/targets', t));
      if (res) {
        showToast('目标已保存');
        state.targetsOpen = false;
        await reload();
      }
    });

    root.querySelectorAll('[data-act="open-add"]').forEach((btn) => {
      btn.addEventListener('click', () => openAddForm(btn.dataset.meal));
    });

    // 每条记录的操作
    root.querySelectorAll('[data-entry-id]').forEach((itemEl) => {
      itemEl.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const id = itemEl.dataset.entryId;
        if (btn.dataset.act === 'del-entry') {
          if (!confirm('删除这条饮食记录？')) return;
          const res = await guard(api.del(`/api/meals/${id}`));
          if (res) {
            showToast('已删除', {
              duration: 5000,
              action: {
                label: '撤销',
                run: async () => { await guard(api.post('/api/undo', { undoToken: res.undoToken })); await reload(); },
              },
            });
            await reload();
          }
        }
        if (btn.dataset.act === 'edit-amount') {
          const amountSpan = itemEl.querySelector('[data-amount]');
          const current = amountSpan.textContent;
          amountSpan.innerHTML = `<input type="number" min="0.1" step="1" value="${current}" style="width:72px" />`;
          const box = amountSpan.querySelector('input');
          box.focus();
          box.select();
          const save = async () => {
            const amount = Number(box.value);
            if (!(amount > 0)) return reload();
            const res = await guard(api.patch(`/api/meals/${id}`, { amount }));
            if (res) showToast('份量已更新');
            await reload();
          };
          box.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') { ev.preventDefault(); save(); }
            if (ev.key === 'Escape') { ev.stopPropagation(); reload(); }
          });
          box.addEventListener('blur', save);
        }
      });
    });
  }

  await load();
  return () => {};
}

function shiftDay(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}
