// 今日计划页
import { api, guard, deleteWithUndo } from '../api.mjs';
import { showToast, emptyState } from '../ui.mjs';
import { today, addDays, weekdayName, formatDate, escapeHtml } from '../util.mjs';

const esc = escapeHtml;
const CATEGORIES = ['工作', '生活', '健身', '学习', '其他'];

function catClass(category) {
  return { 工作: 'work', 生活: 'life', 健身: 'fitness', 学习: 'study' }[category] || 'other';
}

function timeSlot(timeText) {
  if (!timeText) return 'unscheduled';
  const h = Number(timeText.split(':')[0]);
  if (h < 12) return 'morning';
  if (h < 18) return 'afternoon';
  return 'evening';
}

const SLOT_LABELS = [
  ['morning', '上午'],
  ['afternoon', '下午'],
  ['evening', '晚上'],
  ['unscheduled', '未排时间'],
];

function itemHtml(item) {
  return `
    <div class="item${item.done ? ' done' : ''}" data-id="${item.id}">
      <input class="check" type="checkbox" ${item.done ? 'checked' : ''} aria-label="完成：${esc(item.title)}" />
      <div class="item-body">
        <div class="item-title">${item.timeText ? `<b>${esc(item.timeText)}</b>　` : ''}${esc(item.title)}</div>
        <div class="item-meta">
          ${item.important ? '<span class="tag tag-important">重要</span>' : ''}
          <span class="tag tag-${catClass(item.category)}">${esc(item.category)}</span>
          ${item.carryFrom ? `<span class="tag tag-carry">顺延自 ${esc(item.carryFrom.slice(5))}</span>` : ''}
        </div>
      </div>
      <div class="item-actions">
        <button class="btn btn-sm btn-icon btn-ghost" data-act="edit" title="编辑">改</button>
        <button class="btn btn-sm btn-icon btn-ghost" data-act="del" title="删除">删</button>
      </div>
    </div>`;
}

function editForm(item) {
  return `
    <div class="inline-form" data-edit-id="${item.id}">
      <div class="add-row">
        <input class="grow" data-field="title" type="text" maxlength="200" value="${esc(item.title)}" placeholder="做什么" />
        <input data-field="timeText" type="time" value="${esc(item.timeText || '')}" />
        <label class="row small"><input type="checkbox" data-field="important" ${item.important ? 'checked' : ''} /> 重要</label>
        <select data-field="category">
          ${CATEGORIES.map((c) => `<option ${c === item.category ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
        <button class="btn btn-primary btn-sm" data-act="save-edit">保存</button>
        <button class="btn btn-sm" data-act="cancel-edit">取消</button>
      </div>
    </div>`;
}

function pageHtml(state) {
  const { date, data } = state;
  const pct = data.total ? Math.round((data.done / data.total) * 100) : 0;
  const groups = SLOT_LABELS.map(([key, label]) => ({
    key,
    label,
    items: data.items.filter((i) => timeSlot(i.timeText) === key),
  })).filter((g) => g.items.length > 0);

  const dateOptions = [-1, 0, 1].map((d) => {
    const ds = addDays(today(), d);
    return `<option value="${ds}" ${ds === date ? 'selected' : ''}>${formatDate(ds)} ${weekdayName(ds)}${d === 0 ? '（今天）' : ''}</option>`;
  }).join('');

  return `
    <div class="content">
      <header class="page-head">
        <div>
          <h1 class="page-title">今日计划</h1>
          <p class="page-sub">${formatDate(date)} · ${weekdayName(date)}　已完成 ${data.done}/${data.total}</p>
        </div>
        <div class="row">
          <button class="btn" data-act="prev-day" title="前一天">‹</button>
          <input type="date" id="date-picker" value="${date}" />
          <button class="btn" data-act="next-day" title="后一天">›</button>
          <button class="btn" data-act="go-today" ${date === today() ? 'disabled' : ''}>回到今天</button>
        </div>
      </header>

      <section class="card">
        <div class="add-row">
          <input class="grow" id="new-title" type="text" maxlength="200" placeholder="添加一件事…（回车即添加）" />
          <input id="new-time" type="time" />
          <label class="row small"><input id="new-important" type="checkbox" /> 重要</label>
          <select id="new-category">
            ${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}
          </select>
          <button class="btn btn-primary" id="add-btn" type="button">添加</button>
        </div>
        <div class="divider" style="margin-top:14px"></div>
        <div class="row between">
          <div class="row" style="gap:8px;flex:1;max-width:420px">
            <span class="small muted">完成进度</span>
            <span class="bar" style="flex:1"><span style="width:${pct}%"></span></span>
            <span class="small">${pct}%</span>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">当天安排</h2>
            <p class="card-sub">按时间分组显示；已完成 ${data.done} 件</p>
          </div>
        </div>
        <div id="plan-list">
          ${groups.length
            ? groups.map((g) => `
              <div class="group-label">${g.label}</div>
              <div class="list">${g.items.map(itemHtml).join('')}</div>
            `).join('')
            : emptyState('这一天还没有安排，在上面输入一件事开始')}
        </div>
        <div class="divider" style="margin-top:14px"></div>
        <div class="row between">
          <span class="small muted">未完成 ${data.total - data.done} 件</span>
          <div class="row">
            <button class="btn" data-act="shift" ${data.total - data.done === 0 ? 'disabled' : ''}>全部顺延到明天</button>
            <button class="btn" data-act="clear-done" ${data.done === 0 ? 'disabled' : ''}>清空已完成</button>
          </div>
        </div>
      </section>
    </div>`;
}

export async function mountPlan(root, { date } = {}) {
  const state = { date: date || today(), data: null };

  async function load() {
    const data = await api.get(`/api/plans?date=${state.date}`);
    state.data = data;
    root.innerHTML = pageHtml(state);
    bind();
  }

  async function reload() {
    const data = await guard(api.get(`/api/plans?date=${state.date}`));
    if (!data) return;
    state.data = data;
    root.innerHTML = pageHtml(state);
    bind();
  }

  function bind() {
    const $ = (sel) => root.querySelector(sel);

    // 日期切换
    $('#date-picker').addEventListener('change', (e) => {
      state.date = e.target.value;
      reload();
    });
    $('[data-act="prev-day"]')?.addEventListener('click', () => { state.date = addDays(state.date, -1); reload(); });
    $('[data-act="next-day"]')?.addEventListener('click', () => { state.date = addDays(state.date, 1); reload(); });
    $('[data-act="go-today"]')?.addEventListener('click', () => { state.date = today(); reload(); });

    // 添加
    const add = async () => {
      const title = $('#new-title').value.trim();
      if (!title) {
        $('#new-title').focus();
        return;
      }
      const res = await guard(api.post('/api/plans', {
        date: state.date,
        title,
        timeText: $('#new-time').value || null,
        important: $('#new-important').checked,
        category: $('#new-category').value,
      }));
      if (res) {
        showToast('已添加');
        await reload();
        root.querySelector('#new-title')?.focus();
      }
    };
    $('#add-btn').addEventListener('click', add);
    $('#new-title').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); add(); }
    });

    // 勾选完成
    root.querySelectorAll('[data-id] .check').forEach((box) => {
      box.addEventListener('change', async (e) => {
        const id = e.target.closest('[data-id]').dataset.id;
        const res = await guard(api.patch(`/api/plans/${id}`, { done: e.target.checked }));
        if (!res) { e.target.checked = !e.target.checked; return; }
        showToast(e.target.checked ? '已完成' : '已取消完成');
        await reload();
      });
    });

    // 每条的操作
    root.querySelectorAll('[data-id]').forEach((itemEl) => {
      itemEl.addEventListener('click', async (e) => {
        const id = itemEl.dataset.id;
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const item = state.data.items.find((i) => String(i.id) === id);
        if (!item) return;

        if (btn.dataset.act === 'del') {
          if (!confirm('删除这条计划？')) return;
          if (await deleteWithUndo(`/api/plans/${id}`)) await reload();
        }
        if (btn.dataset.act === 'edit') {
          const holder = document.createElement('div');
          holder.innerHTML = editForm(item);
          itemEl.replaceWith(holder.firstElementChild);
          const form = holder.firstElementChild;
          form.querySelector('[data-field="title"]').focus();
          form.querySelector('[data-act="save-edit"]').addEventListener('click', async () => {
            const patch = {
              title: form.querySelector('[data-field="title"]').value.trim(),
              timeText: form.querySelector('[data-field="timeText"]').value || null,
              important: form.querySelector('[data-field="important"]').checked,
              category: form.querySelector('[data-field="category"]').value,
            };
            if (!patch.title) { showToast('内容不能为空', { type: 'err' }); return; }
            const res = await guard(api.patch(`/api/plans/${id}`, patch));
            if (res) showToast('已保存');
            await reload();
          });
          form.querySelector('[data-act="cancel-edit"]').addEventListener('click', reload);
          const onEsc = (ev) => {
            if (ev.key === 'Escape') {
              document.removeEventListener('app:escape', onEsc);
              reload();
            }
          };
          document.addEventListener('app:escape', onEsc, { once: true });
        }
      });
    });

    // 顺延
    $('[data-act="shift"]')?.addEventListener('click', async () => {
      if (!confirm('把今天所有未完成的计划顺延到明天？')) return;
      const res = await guard(api.post('/api/plans/shift', { date: state.date }));
      if (!res) return;
      if (!res.shiftId) {
        showToast('没有需要顺延的未完成项');
        return;
      }
      showToast(`已顺延 ${res.count} 件到明天`, {
        duration: 5000,
        action: {
          label: '撤销',
          run: async () => {
            const undo = await guard(api.post('/api/plans/shift/undo', { shiftId: res.shiftId }));
            if (undo) { showToast('已撤销顺延'); await reload(); }
          },
        },
      });
      await reload();
    });

    // 清空已完成
    $('[data-act="clear-done"]')?.addEventListener('click', async () => {
      if (!confirm('清空当天所有已完成的计划？')) return;
      const res = await guard(api.post('/api/plans/clear-done', { date: state.date }));
      if (res) {
        showToast(`已清空 ${res.removed} 条`);
        await reload();
      }
    });
  }

  await load();
  return () => {};
}
