// 游戏娱乐页：自由清单
import { api, guard } from '../api.mjs';
import { showToast, emptyState } from '../ui.mjs';
import { escapeHtml } from '../util.mjs';

const esc = escapeHtml;
const CATEGORIES = ['游戏', '影视', '其他'];

function itemHtml(item) {
  return `
    <div class="item${item.status === 'done' ? ' done' : ''}" data-play-id="${item.id}">
      <input class="check" type="checkbox" ${item.status === 'done' ? 'checked' : ''} aria-label="完成：${esc(item.title)}" />
      <div class="item-body">
        <div class="item-title">${esc(item.title)}</div>
        <div class="item-meta">
          <span class="tag">${esc(item.category)}</span>
          ${item.note ? `<span>${esc(item.note)}</span>` : ''}
          <span>${item.status === 'done' ? `完成于 ${esc((item.completedAt || '').slice(0, 10))}` : `添加于 ${esc(item.createdAt.slice(0, 10))}`}</span>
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
    <div class="inline-form" data-edit-play="${item.id}">
      <div class="add-row">
        <input class="grow" data-field="title" type="text" maxlength="120" value="${esc(item.title)}" />
        <input data-field="note" type="text" maxlength="500" value="${esc(item.note || '')}" placeholder="备注（可选）" />
        <select data-field="category">
          ${CATEGORIES.map((c) => `<option ${c === item.category ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
        <button class="btn btn-primary btn-sm" data-act="save-edit">保存</button>
        <button class="btn btn-sm" data-act="cancel-edit">取消</button>
      </div>
    </div>`;
}

function pageHtml(state) {
  const { data } = state;
  const filtered = state.filter === '全部' ? data.items : data.items.filter((i) => i.category === state.filter);
  const todo = filtered.filter((i) => i.status === 'todo');
  const done = filtered.filter((i) => i.status === 'done');

  return `
    <div class="content">
      <header class="page-head">
        <div>
          <h1 class="page-title">游戏娱乐</h1>
          <p class="page-sub">待做 ${data.counts.todo} 件 · 已完成 ${data.counts.done} 件</p>
        </div>
      </header>

      <section class="card">
        <div class="add-row">
          <input class="grow" id="play-title" type="text" maxlength="120" placeholder="想玩点什么、想看什么、想去哪…（回车添加）" />
          <select id="play-category">
            ${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}
          </select>
          <button class="btn btn-primary" id="play-add" type="button">添加</button>
        </div>
        <div class="row" style="margin-top:12px">
          ${data.categories.map((c) => {
            const isActive = state.filter === c;
            const count = c === '全部' ? data.counts.todo : data.items.filter((i) => i.category === c && i.status === 'todo').length;
            const label = c === '全部' ? c : `${c} ${count}`;
            const activeClass = isActive ? ' btn-primary' : '';
            return `<button class="btn btn-sm${activeClass}" data-filter="${c}">${label}</button>`;
          }).join('')}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <h2 class="card-title">待做</h2>
        </div>
        <div class="list">
          ${todo.length ? todo.map(itemHtml).join('') : emptyState('这里空了，记点想玩的想看的吧')}
        </div>
        ${done.length ? `
          <div class="group-label">已完成（${done.length}）</div>
          <div class="list">${done.map(itemHtml).join('')}</div>
        ` : ''}
      </section>
    </div>`;
}

export async function mountPlay(root) {
  const state = { data: null, filter: '全部' };

  async function load() {
    const data = await api.get('/api/play');
    state.data = data;
    render();
  }

  async function reload() {
    const data = await guard(api.get('/api/play'));
    if (!data) return;
    state.data = data;
    render();
  }

  function render() {
    root.innerHTML = pageHtml(state);
    bind();
  }

  function bind() {
    const $ = (sel) => root.querySelector(sel);

    const add = async () => {
      const title = $('#play-title').value.trim();
      if (!title) { $('#play-title').focus(); return; }
      const res = await guard(api.post('/api/play', { title, category: $('#play-category').value }));
      if (res) {
        showToast('已添加');
        await reload();
        root.querySelector('#play-title')?.focus();
      }
    };
    $('#play-add').addEventListener('click', add);
    $('#play-title').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); add(); }
    });

    root.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filter = btn.dataset.filter;
        render();
      });
    });

    root.querySelectorAll('[data-play-id] .check').forEach((box) => {
      box.addEventListener('change', async (e) => {
        const id = e.target.closest('[data-play-id]').dataset.playId;
        const res = await guard(api.patch(`/api/play/${id}`, { status: e.target.checked ? 'done' : 'todo' }));
        if (!res) { e.target.checked = !e.target.checked; return; }
        showToast(e.target.checked ? '已完成' : '已放回待做');
        await reload();
      });
    });

    root.querySelectorAll('[data-play-id]').forEach((itemEl) => {
      itemEl.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const id = itemEl.dataset.playId;
        const item = state.data.items.find((i) => String(i.id) === id);
        if (!item) return;

        if (btn.dataset.act === 'del') {
          if (!confirm('删除这条娱乐清单？')) return;
          const res = await guard(api.del(`/api/play/${id}`));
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
          holder.innerHTML = editForm(item);
          itemEl.replaceWith(holder.firstElementChild);
          const form = holder.firstElementChild;
          form.querySelector('[data-field="title"]').focus();
          form.querySelector('[data-act="save-edit"]').addEventListener('click', async () => {
            const title = form.querySelector('[data-field="title"]').value.trim();
            if (!title) { showToast('标题不能为空', { type: 'err' }); return; }
            const res = await guard(api.patch(`/api/play/${id}`, {
              title,
              note: form.querySelector('[data-field="note"]').value,
              category: form.querySelector('[data-field="category"]').value,
            }));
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
