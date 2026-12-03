// 首页总览
import { api, guard } from '../api.mjs';
import { showToast, emptyState, relTime } from '../ui.mjs';
import { today, weekdayName, formatDate, escapeHtml, yuan, greeting, monthOf } from '../util.mjs';

const esc = escapeHtml;

function planRow(item) {
  return `
    <div class="item${item.done ? ' done' : ''}" data-plan-id="${item.id}">
      <input class="check" type="checkbox" ${item.done ? 'checked' : ''} aria-label="完成：${esc(item.title)}" />
      <div class="item-body">
        <div class="item-title">${item.timeText ? `<b>${esc(item.timeText)}</b>　` : ''}${esc(item.title)}</div>
        <div class="item-meta">
          ${item.important ? '<span class="tag tag-important">重要</span>' : ''}
          <span class="tag tag-${catClass(item.category)}">${esc(item.category)}</span>
        </div>
      </div>
    </div>`;
}

function catClass(category) {
  return { 工作: 'work', 生活: 'life', 健身: 'fitness', 学习: 'study' }[category] || 'other';
}

function memoRow(memo) {
  return `
    <div class="item" data-memo-id="${memo.id}">
      <div class="item-body">
        <div class="item-title">${esc(memo.content)}</div>
        <div class="item-meta"><span>${esc(relTime(memo.createdAt))}</span></div>
      </div>
      <div class="item-actions">
        <button class="btn btn-sm btn-icon btn-ghost" data-act="edit-memo" title="编辑">改</button>
        <button class="btn btn-sm btn-icon btn-ghost" data-act="del-memo" title="删除">删</button>
      </div>
    </div>`;
}

function pageHtml(data) {
  const { plan, fitness, diet, play, finance, memos } = data;
  const kcalPct = diet.targetKcal ? Math.min(100, Math.round((diet.kcal / diet.targetKcal) * 100)) : 0;
  const kcalOver = diet.kcal > diet.targetKcal;
  const remaining = Math.max(0, diet.targetKcal - diet.kcal);

  return `
    <div class="content">
      <header class="page-head">
        <div>
          <h1 class="page-title">${formatDate(data.date)} · ${weekdayName(data.date)}</h1>
          <p class="page-sub">${greeting()}，今天还有 ${Math.max(0, plan.total - plan.done)} 件事没完成</p>
        </div>
        <div class="row">
          <a class="btn" href="#/plan">今日计划</a>
          <a class="btn btn-primary" href="#/plan">去安排</a>
        </div>
      </header>

      ${data.backup.stale ? `<div class="warn-box">已经超过 7 天没有备份数据了，<a class="link" href="#/settings">去导出备份</a></div>` : ''}

      <div class="grid-2">
        <section class="card">
          <div class="card-head">
            <div>
              <h2 class="card-title">今日计划</h2>
              <p class="card-sub">已完成 ${plan.done}/${plan.total}</p>
            </div>
            <a class="btn btn-sm" href="#/plan">去计划 →</a>
          </div>
          <div class="list" id="home-plan">
            ${plan.items.length
              ? plan.items.map(planRow).join('')
              : emptyState('今天还没安排，添加第一件事', '去添加', 'data-goto="plan"')}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <h2 class="card-title">快速备忘</h2>
              <p class="card-sub">随手记一句，不用归类</p>
            </div>
          </div>
          <div class="add-row" style="margin-bottom:10px">
            <input class="grow" id="memo-input" type="text" maxlength="500" placeholder="想到什么写一句…" />
            <button class="btn btn-primary" id="memo-add" type="button">添加</button>
          </div>
          <div class="list" id="memo-list">
            ${memos.length ? memos.map(memoRow).join('') : emptyState('还没有备忘，写一句试试')}
          </div>
        </section>
      </div>

      <div class="grid-4">
        <a class="summary" href="#/fitness">
          <span class="summary-label">健身 · 今天</span>
          <span class="summary-value">${fitness.planned ? esc(fitness.planned) : '休息'}</span>
          <span class="summary-sub">${fitness.checkedIn ? '✓ 已打卡' : '还没打卡'}　连续 ${fitness.streak} 天</span>
        </a>
        <a class="summary" href="#/diet">
          <span class="summary-label">饮食 · 今天</span>
          <span class="summary-value">${diet.kcal} <span class="small muted">/ ${diet.targetKcal} kcal</span></span>
          <span class="bar"><span class="${kcalOver ? 'over' : ''}" style="width:${kcalPct}%"></span></span>
          <span class="summary-sub">蛋白质 ${diet.protein} / ${diet.targetProtein} g${kcalOver ? '　已超出目标' : ''}</span>
        </a>
        <a class="summary" href="#/play">
          <span class="summary-label">娱乐 · 待做</span>
          <span class="summary-value">${play.todoCount} 件</span>
          <span class="summary-sub">想玩的、想看的，记下来</span>
        </a>
        <a class="summary" href="#/money">
          <span class="summary-label">记账 · ${formatMonth(monthOf(data.date))}</span>
          <span class="summary-value">${yuan(finance.expenseCents)}</span>
          <span class="summary-sub">收入 ${yuan(finance.incomeCents)}　结余 ${yuan(finance.balanceCents)}</span>
        </a>
      </div>
    </div>`;
}

function formatMonth(month) {
  const [, m] = month.split('-');
  return `${Number(m)}月`;
}

export async function mountHome(root) {
  const data = await api.get(`/api/dashboard?date=${today()}`);
  root.innerHTML = pageHtml(data);

  const refresh = async () => {
    const next = await guard(api.get(`/api/dashboard?date=${today()}`));
    if (!next) return;
    root.innerHTML = pageHtml(next);
    bind();
  };

  const bind = () => {
    root.querySelectorAll('[data-goto]').forEach((el) => {
      el.addEventListener('click', () => { location.hash = '#/plan'; });
    });

    // 今日计划勾选
    root.querySelectorAll('[data-plan-id] .check').forEach((box) => {
      box.addEventListener('change', async (e) => {
        const id = e.target.closest('[data-plan-id]').dataset.planId;
        const res = await guard(api.patch(`/api/plans/${id}`, { done: e.target.checked }));
        if (res) {
          showToast(e.target.checked ? '已完成' : '已取消完成');
          await refresh();
        } else {
          e.target.checked = !e.target.checked;
        }
      });
    });

    // 备忘添加
    const input = root.querySelector('#memo-input');
    const add = async () => {
      const content = input.value.trim();
      if (!content) return;
      const res = await guard(api.post('/api/memos', { content }));
      if (res) {
        input.value = '';
        await refresh();
      }
    };
    root.querySelector('#memo-add')?.addEventListener('click', add);
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        add();
      }
    });

    // 备忘编辑/删除
    root.querySelectorAll('[data-memo-id]').forEach((item) => {
      item.addEventListener('click', async (e) => {
        const id = item.dataset.memoId;
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        if (btn.dataset.act === 'del-memo') {
          if (!confirm('删除这条备忘？')) return;
          const res = await guard(api.del(`/api/memos/${id}`));
          if (res) {
            showToast('已删除', {
              duration: 5000,
              action: {
                label: '撤销',
                run: async () => {
                  await guard(api.post('/api/undo', { undoToken: res.undoToken }));
                  await refresh();
                },
              },
            });
            await refresh();
          }
        }
        if (btn.dataset.act === 'edit-memo') {
          const line = item.querySelector('.item-title');
          const old = line.textContent;
          line.innerHTML = `<input type="text" maxlength="500" value="${esc(old)}" style="width:100%" />`;
          const box = line.querySelector('input');
          box.focus();
          box.select();
          const save = async () => {
            const content = box.value.trim();
            if (!content) return refresh();
            const res = await guard(api.patch(`/api/memos/${id}`, { content }));
            if (res) showToast('已保存');
            await refresh();
          };
          box.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') { ev.preventDefault(); save(); }
            if (ev.key === 'Escape') { ev.stopPropagation(); refresh(); }
          });
          box.addEventListener('blur', save);
        }
      });
    });
  };

  bind();
  return () => {};
}
