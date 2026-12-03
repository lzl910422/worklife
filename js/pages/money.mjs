// 记账页：流水、分类统计、按时间段汇总、周期项目
import { api, guard } from '../api.mjs';
import { showToast, emptyState } from '../ui.mjs';
import { today, monthOf, shiftMonth, formatDate, weekdayName, escapeHtml, yuan, addDays } from '../util.mjs';
import { PERIOD_PRESETS, periodRange, rangeQuery, periodLabel } from '../periods.mjs';

const esc = escapeHtml;

function periodBar(state) {
  return `
    <div class="row" style="gap:6px;flex-wrap:wrap">
      ${PERIOD_PRESETS.map((p) => `<button class="btn btn-sm ${state.period === p.id ? 'btn-primary' : ''}" data-period="${p.id}">${p.label}</button>`).join('')}
      ${state.period === 'custom' ? `
        <input type="date" id="range-start" value="${state.customStart}" /> 至
        <input type="date" id="range-end" value="${state.customEnd}" />
        <button class="btn btn-sm btn-primary" data-act="apply-range">统计</button>` : ''}
    </div>`;
}

function categoryOptions(cats, selected) {
  return cats.map((c) => `<option value="${c.id}" ${String(c.id) === String(selected) ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
}

function projectOptions(projects, selected) {
  return `<option value="">不归入项目</option>${projects
    .map((p) => `<option value="${p.id}" ${String(p.id) === String(selected) ? 'selected' : ''}>${esc(p.name)}</option>`)
    .join('')}`;
}

function txRow(tx) {
  return `
    <div class="item" data-tx-id="${tx.id}">
      <div class="item-body">
        <div class="item-title">${esc(tx.note || tx.categoryName)}</div>
        <div class="item-meta">
          <span>${esc(tx.categoryName)}</span>
          ${tx.projectName ? `<span class="tag tag-carry">${esc(tx.projectName)}</span>` : ''}
        </div>
      </div>
      <div class="row" style="gap:8px">
        <span class="${tx.kind === 'expense' ? 'amount-expense' : 'amount-income'}">${tx.kind === 'expense' ? '-' : '+'}${yuan(tx.amountCents)}</span>
        <div class="item-actions" style="opacity:1">
          <button class="btn btn-sm btn-icon btn-ghost" data-act="edit" title="编辑">改</button>
          <button class="btn btn-sm btn-icon btn-ghost" data-act="del" title="删除">删</button>
        </div>
      </div>
    </div>`;
}

function projectBar(state) {
  const projects = state.projects || [];
  const chips = projects.map((p) => `
    <button class="btn btn-sm ${state.projectId === p.id ? 'btn-primary' : ''}" data-project-id="${p.id}"
      title="查看「${esc(p.name)}」的全部消费">
      ${esc(p.name)} ${yuan(p.totalCents)}
      <span class="small muted" style="font-weight:400">·${p.count}笔</span>
    </button>`).join('');

  return `
    <section class="card" style="padding:12px 14px">
      <div class="row between" style="gap:10px;align-items:flex-start">
        <div>
          <div class="card-sub" style="margin:0 0 6px">
            周期项目（如「12月旅行」：可装入交通、饮食、住宿等多笔支出；点项目看总消费，这些记录也照常计入分类与日期统计）
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <button class="btn btn-sm ${state.projectId ? '' : 'btn-primary'}" data-act="show-all">全部</button>
            ${chips || '<span class="small muted">还没有周期项目</span>'}
            <button class="btn btn-sm btn-ghost" data-act="add-project">+ 新建项目</button>
          </div>
        </div>
        <div class="small muted" style="text-align:right;white-space:nowrap">
          项目合计 ${yuan((state.projects || []).reduce((s, p) => s + p.totalCents, 0))}
        </div>
      </div>
      ${state.projectFormOpen ? `
        <div class="inline-form" style="margin-top:10px">
          <div class="add-row">
            <input class="grow" type="text" maxlength="30" data-new-project placeholder="项目名称，如：12月旅行、装修、大件消费" />
            <button class="btn btn-primary btn-sm" data-act="create-project">创建项目</button>
            <button class="btn btn-sm" data-act="close-project">取消</button>
          </div>
        </div>` : ''}
    </section>`;
}

function pageHtml(state) {
  const d = state.data;
  const cats = state.categories?.[state.kind] || [];
  const totalCats = d.categories.filter((c) => c.kind === state.kind);
  const kindLabel = state.kind === 'expense' ? '支出' : '收入';
  const primaryTotal = state.kind === 'expense' ? d.expenseCents : d.incomeCents;
  const primaryCount = state.kind === 'expense' ? d.expenseCount : d.incomeCount;
  const activeProject = (state.projects || []).find((p) => p.id === state.projectId);

  const dayGroups = d.days
    .map((day) => {
      const items = day.items.filter((i) => i.kind === state.kind);
      if (items.length === 0) return '';
      return `
        <div class="group-label">${formatDate(day.date)} ${weekdayName(day.date)}</div>
        <div class="list tx-list">${items.map(txRow).join('')}</div>`;
    })
    .join('');

  return `
    <div class="content">
      <header class="page-head">
        <div>
          <h1 class="page-title">记账</h1>
          <p class="page-sub">${state.projectId ? `项目「${esc(activeProject?.name || '')}」全部消费` : periodLabel(state.period, d)}　支出 ${yuan(d.expenseCents)}（${d.expenseCount} 笔） · 收入 ${yuan(d.incomeCents)}（${d.incomeCount} 笔） · 结余 ${yuan(d.balanceCents)}</p>
        </div>
        ${!state.projectId && (state.period === 'month' || state.period === 'lastMonth') ? `
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button class="btn" data-act="prev-month" title="上个月">‹</button>
          <input type="month" id="month-picker" value="${state.month}" />
          <button class="btn" data-act="next-month" title="下个月">›</button>
        </div>` : ''}
      </header>

      ${state.projectId ? `
        <div class="warn-box">
          正在查看项目「${esc(activeProject?.name || '')}」：共 ${d.count} 笔、合计 ${yuan(d.expenseCents)}。点「全部」返回按日期统计。
        </div>
      ` : `
        <section class="card" style="padding:12px 14px">
          <div class="row between" style="gap:10px;align-items:flex-start">
            <div>
              <div class="card-sub" style="margin:0 0 6px">统计周期</div>
              ${periodBar(state)}
            </div>
            <div class="small muted" style="text-align:right;white-space:nowrap">共 ${d.count} 笔</div>
          </div>
        </section>
      `}

      ${projectBar(state)}

      <div class="grid-3">
        <div class="summary">
          <span class="summary-label">${state.projectId ? `项目 · ${esc(activeProject?.name || '')}` : '支出'}</span>
          <span class="summary-value amount-expense">${yuan(d.expenseCents)}</span>
          <span class="summary-sub">${d.expenseCount} 笔</span>
        </div>
        <div class="summary">
          <span class="summary-label">收入</span>
          <span class="summary-value amount-income">${yuan(d.incomeCents)}</span>
          <span class="summary-sub">${d.incomeCount} 笔</span>
        </div>
        <div class="summary">
          <span class="summary-label">结余</span>
          <span class="summary-value">${yuan(d.balanceCents)}</span>
        </div>
      </div>

      <div class="grid-2">
        <section class="card">
          <div class="card-head">
            <div>
              <h2 class="card-title">分类汇总 · ${kindLabel}</h2>
              <p class="card-sub">合计 ${yuan(primaryTotal)} · ${primaryCount} 笔</p>
            </div>
            <div class="row">
              <button class="btn btn-sm ${state.kind === 'expense' ? 'btn-primary' : ''}" data-kind="expense">支出</button>
              <button class="btn btn-sm ${state.kind === 'income' ? 'btn-primary' : ''}" data-kind="income">收入</button>
            </div>
          </div>
          ${totalCats.length
            ? totalCats.map((c) => `
              <div class="cat-bar">
                <span class="cat-name">${esc(c.categoryName)}</span>
                <span class="cat-track"><span style="width:${c.percent}%"></span></span>
                <span class="cat-amount">${yuan(c.cents)}<span class="small muted"> ·${c.count}笔</span></span>
              </div>`).join('')
            : emptyState(`${state.projectId ? '该项目' : periodLabel(state.period, d)}还没有${kindLabel}`)}
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <h2 class="card-title">记一笔</h2>
              <p class="card-sub">金额单位为元，保存后可连续记</p>
            </div>
          </div>
          <div class="inline-form" style="margin:0">
            <div class="add-row">
              <label class="small">金额 <input type="number" min="0.01" step="0.01" data-tx-amount placeholder="0.00" style="width:110px" /></label>
              <label class="small">分类 <select data-tx-category>${categoryOptions(cats, state.lastCategoryId)}</select></label>
            </div>
            <div class="add-row">
              <label class="small">日期 <input type="date" data-tx-date value="${state.newDate}" /></label>
              ${state.kind === 'expense' ? `
                <label class="small">项目 <select data-tx-project>${projectOptions(state.projects || [], state.formProjectId ?? state.projectId)}</select></label>` : ''}
              <input class="grow" type="text" maxlength="200" data-tx-note placeholder="备注（可选）" />
            </div>
            <div class="row">
              <button class="btn btn-primary" data-act="save-tx">保存${kindLabel}</button>
              <button class="btn btn-ghost btn-sm" data-act="open-category">管理分类</button>
            </div>
          </div>
          ${state.categoryFormOpen ? `
            <div class="inline-form">
              <div class="add-row">
                <input class="grow" type="text" maxlength="20" data-new-cat placeholder="新分类名称" />
                <button class="btn btn-primary btn-sm" data-act="add-category">添加分类</button>
              </div>
            </div>` : ''}
        </section>
      </div>

      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">${kindLabel}明细</h2>
            <p class="card-sub">${state.projectId ? '项目的全部消费，按日期倒序' : '按日期倒序，按天分组'}</p>
          </div>
          ${state.projectId && activeProject ? `
            <div class="row">
              <button class="btn btn-sm" data-act="rename-project">重命名项目</button>
              <button class="btn btn-sm btn-danger" data-act="delete-project">删除项目</button>
            </div>` : ''}
        </div>
        <div id="tx-days">
          ${dayGroups || emptyState(`这个时间段还没有${kindLabel}记录`)}
        </div>
      </section>
    </div>`;
}

function editForm(tx, cats, projects) {
  return `
    <div class="inline-form" data-edit-tx="${tx.id}">
      <div class="add-row">
        <label class="small">金额 <input type="number" min="0.01" step="0.01" value="${(tx.amountCents / 100).toFixed(2)}" data-field="amount" style="width:110px" /></label>
        <label class="small">分类 <select data-field="categoryId">${categoryOptions(cats, tx.categoryId)}</select></label>
        <label class="small">日期 <input type="date" value="${tx.date}" data-field="date" /></label>
        ${tx.kind === 'expense' ? `
          <label class="small">项目 <select data-field="projectId">${projectOptions(projects, tx.projectId)}</select></label>` : ''}
        <input class="grow" type="text" maxlength="200" value="${esc(tx.note || '')}" data-field="note" placeholder="备注" />
        <button class="btn btn-primary btn-sm" data-act="save-edit">保存</button>
        <button class="btn btn-sm" data-act="cancel-edit">取消</button>
      </div>
    </div>`;
}

export async function mountMoney(root, { month, projectId } = {}) {
  const state = {
    today: today(),
    month: month || monthOf(today()),
    period: 'month',
    customStart: addDays(today(), -6),
    customEnd: today(),
    kind: 'expense',
    data: null,
    categories: null,
    projects: [],
    projectId: projectId || null,
    projectFormOpen: false,
    formProjectId: null,
    newDate: today(),
    lastCategoryId: null,
    categoryFormOpen: false,
  };

  function range() {
    return periodRange(state.period, state);
  }

  function txQuery() {
    if (state.projectId) return `projectId=${state.projectId}`;
    return rangeQuery(range());
  }

  async function load() {
    const [data, categories, projects] = await Promise.all([
      api.get(`/api/transactions?${txQuery()}`),
      api.get('/api/categories'),
      api.get('/api/projects'),
    ]);
    applyLoaded(data, categories, projects);
    render();
  }

  async function reload() {
    const [data, categories, projects] = await Promise.all([
      guard(api.get(`/api/transactions?${txQuery()}`)),
      guard(api.get('/api/categories')),
      guard(api.get('/api/projects')),
    ]);
    if (!data || !categories || !projects) return;
    applyLoaded(data, categories, projects);
    render();
  }

  function applyLoaded(data, categories, projects) {
    state.data = data;
    state.categories = categories;
    state.projects = projects.items;
    // 选中的项目被删除后回到总账
    if (state.projectId && !projects.items.some((p) => p.id === state.projectId)) {
      state.projectId = null;
    }
  }

  function render() {
    root.innerHTML = pageHtml(state);
    bind();
  }

  function bind() {
    const $ = (sel) => root.querySelector(sel);

    // 周期项目：查看 / 返回 / 新建 / 重命名 / 删除
    root.querySelectorAll('[data-project-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.projectId);
        state.projectId = state.projectId === id ? null : id;
        state.kind = 'expense';
        state.formProjectId = null;
        reload();
      });
    });
    $('[data-act="show-all"]')?.addEventListener('click', () => {
      state.projectId = null;
      reload();
    });
    $('[data-act="add-project"]')?.addEventListener('click', () => {
      state.projectFormOpen = true;
      render();
      root.querySelector('[data-new-project]')?.focus();
    });
    $('[data-act="close-project"]')?.addEventListener('click', () => {
      state.projectFormOpen = false;
      render();
    });
    $('[data-act="create-project"]')?.addEventListener('click', async () => {
      const name = root.querySelector('[data-new-project]')?.value.trim();
      if (!name) { showToast('填一下项目名称', { type: 'err' }); return; }
      const res = await guard(api.post('/api/projects', { name }));
      if (res) {
        showToast('项目已创建');
        state.projectFormOpen = false;
        state.formProjectId = res.id;
        await reload();
      }
    });
    $('[data-act="rename-project"]')?.addEventListener('click', async () => {
      const current = state.projects.find((p) => p.id === state.projectId);
      if (!current) return;
      const next = prompt('新的项目名称', current.name);
      if (next === null) return;
      const name = next.trim();
      if (!name || name === current.name) return;
      const res = await guard(api.patch(`/api/projects/${current.id}`, { name }));
      if (res) { showToast('已改名'); await reload(); }
    });
    $('[data-act="delete-project"]')?.addEventListener('click', async () => {
      const current = state.projects.find((p) => p.id === state.projectId);
      if (!current) return;
      if (!confirm(`删除项目「${current.name}」？\n\n其中的 ${current.count} 笔记账会保留，只是不再归入该项目。`)) return;
      const res = await guard(api.del(`/api/projects/${current.id}`));
      if (res) {
        showToast(`项目已删除，${res.detached} 笔记录已解除归类`);
        state.projectId = null;
        await reload();
      }
    });

    // 统计周期切换
    root.querySelectorAll('[data-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.period = btn.dataset.period;
        state.projectId = null;
        if (state.period === 'month') state.month = monthOf(today());
        if (state.period === 'custom') {
          root.innerHTML = pageHtml(state);
          bind();
          return;
        }
        reload();
      });
    });
    $('[data-act="apply-range"]')?.addEventListener('click', () => {
      const start = root.querySelector('#range-start').value;
      const end = root.querySelector('#range-end').value;
      if (!start || !end) { showToast('请填写完整的起止日期', { type: 'err' }); return; }
      if (start > end) { showToast('开始日期不能晚于结束日期', { type: 'err' }); return; }
      state.customStart = start;
      state.customEnd = end;
      reload();
    });

    $('#month-picker')?.addEventListener('change', (e) => {
      state.month = e.target.value || monthOf(today());
      reload();
    });
    $('[data-act="prev-month"]')?.addEventListener('click', () => { state.month = shiftMonth(state.month, -1); reload(); });
    $('[data-act="next-month"]')?.addEventListener('click', () => { state.month = shiftMonth(state.month, 1); reload(); });

    root.querySelectorAll('[data-kind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.kind = btn.dataset.kind;
        state.lastCategoryId = null;
        // 项目视图只统计支出；切到收入时回到按日期统计
        if (state.projectId) {
          state.projectId = null;
          reload();
          return;
        }
        render();
      });
    });

    $('[data-act="save-tx"]')?.addEventListener('click', async () => {
      const amount = Number(root.querySelector('[data-tx-amount]').value);
      const categoryId = Number(root.querySelector('[data-tx-category]').value);
      const date = root.querySelector('[data-tx-date]').value;
      const note = root.querySelector('[data-tx-note]').value;
      const projectSelect = root.querySelector('[data-tx-project]');
      const projectId = projectSelect && projectSelect.value ? Number(projectSelect.value) : null;
      if (!(amount > 0)) { showToast('金额要大于 0', { type: 'err' }); return; }
      if (!categoryId) { showToast('请选择分类', { type: 'err' }); return; }
      const res = await guard(api.post('/api/transactions', { kind: state.kind, amount, categoryId, date, note, projectId }));
      if (res) {
        showToast('已记一笔');
        state.lastCategoryId = categoryId;
        state.newDate = date;
        state.formProjectId = projectId;
        await reload();
        root.querySelector('[data-tx-amount]')?.focus();
      }
    });

    root.querySelector('[data-tx-amount]')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); $('[data-act="save-tx"]')?.click(); }
    });

    $('[data-act="open-category"]')?.addEventListener('click', () => {
      state.categoryFormOpen = !state.categoryFormOpen;
      render();
    });
    $('[data-act="add-category"]')?.addEventListener('click', async () => {
      const name = root.querySelector('[data-new-cat]').value.trim();
      if (!name) { showToast('填一下分类名称', { type: 'err' }); return; }
      const res = await guard(api.post('/api/categories', { kind: state.kind, name }));
      if (res) {
        showToast('分类已添加');
        state.lastCategoryId = res.id;
        state.categoryFormOpen = false;
        await reload();
      }
    });

    root.querySelectorAll('[data-tx-id]').forEach((itemEl) => {
      itemEl.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const id = itemEl.dataset.txId;
        const day = state.data.days.find((g) => g.items.some((i) => String(i.id) === id));
        const tx = day?.items.find((i) => String(i.id) === id);
        if (!tx) return;

        if (btn.dataset.act === 'del') {
          if (!confirm('删除这笔记录？')) return;
          const res = await guard(api.del(`/api/transactions/${id}`));
          if (!res) return;
          showToast('已删除', {
            duration: 5000,
            action: {
              label: '撤销',
              run: async () => { await guard(api.post('/api/undo', { undoToken: res.undoToken })); await reload(); },
            },
          });
          await reload();
        }

        if (btn.dataset.act === 'edit') {
          const holder = document.createElement('div');
          holder.innerHTML = editForm(tx, state.categories[tx.kind], state.projects);
          itemEl.replaceWith(holder.firstElementChild);
          const form = holder.firstElementChild;
          form.querySelector('[data-field="amount"]').focus();
          form.querySelector('[data-act="save-edit"]').addEventListener('click', async () => {
            const amount = Number(form.querySelector('[data-field="amount"]').value);
            if (!(amount > 0)) { showToast('金额要大于 0', { type: 'err' }); return; }
            const projectSelect = form.querySelector('[data-field="projectId"]');
            const patch = {
              amount,
              categoryId: Number(form.querySelector('[data-field="categoryId"]').value),
              date: form.querySelector('[data-field="date"]').value,
              note: form.querySelector('[data-field="note"]').value,
            };
            if (projectSelect) patch.projectId = projectSelect.value ? Number(projectSelect.value) : null;
            const res = await guard(api.patch(`/api/transactions/${id}`, patch));
            if (res) showToast('已保存');
            await reload();
          });
          form.querySelector('[data-act="cancel-edit"]').addEventListener('click', reload);
          const onEsc = (ev) => {
            if (ev.key === 'Escape') { document.removeEventListener('app:escape', onEsc); reload(); }
          };
          document.addEventListener('app:escape', onEsc, { once: true });
        }
      });
    });
  }

  await load();
  return () => {};
}
