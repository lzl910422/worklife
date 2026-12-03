// 健身计划页：固定周计划 + 每日打卡
import { api, guard } from '../api.mjs';
import { showToast } from '../ui.mjs';
import { today, weekdayName, formatDate, escapeHtml } from '../util.mjs';

const esc = escapeHtml;

function weekRows(week, todayWeekday) {
  return week
    .map(
      (d) => `
      <div class="week-row${d.weekday === todayWeekday ? ' today' : ''}">
        <span class="week-day">${d.name}</span>
        <span class="week-content${d.isRest ? ' rest' : ''}">${d.isRest ? '休息' : esc(d.content)}</span>
        <span class="small muted">${d.weekday === todayWeekday ? '今天' : ''}</span>
      </div>`
    )
    .join('');
}

function editRows(week) {
  return week
    .map(
      (d) => `
      <div class="week-row">
        <span class="week-day">${d.name}</span>
        <input type="text" maxlength="200" data-weekday="${d.weekday}" value="${esc(d.content)}" placeholder="填训练内容，留空=休息" />
      </div>`
    )
    .join('');
}

function trackHtml(recent) {
  return recent
    .map((d) => {
      const cls = d.checkedIn ? 'track-dot on' : d.planned ? 'track-dot planned' : 'track-dot';
      const title = `${d.date} ${weekdayName(d.date)}：${d.checkedIn ? `已打卡（${esc(d.content || '')}）` : d.planned ? `计划：${esc(d.planned)}，未打卡` : '休息'}`;
      return `<span class="${cls}" title="${title}">${d.checkedIn ? '✓' : ''}</span>`;
    })
    .join('');
}

function presetCards(state) {
  const presets = state.presets || [];
  if (presets.length === 0) return '';
  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">推荐方案</h2>
          <p class="card-sub">一键填入周计划；填入后可撤销，不会立刻覆盖正在进行的打卡记录</p>
        </div>
      </div>
      <div class="grid-3">
        ${presets.map((p) => `
          <div class="card" style="box-shadow:none;background:var(--surface-2);padding:14px">
            <div class="row between" style="margin-bottom:6px">
              <b>${esc(p.name)}</b>
              <span class="tag">${'●'.repeat(p.level)}${'○'.repeat(3 - p.level)}</span>
            </div>
            <p class="small muted" style="margin:0 0 8px;min-height:38px">${esc(p.summary)}</p>
            <p class="small muted" style="margin:0 0 10px">每周 ${p.trainingDays} 练</p>
            <button class="btn btn-primary btn-sm" data-act="apply-preset" data-preset="${p.id}">一键填入</button>
          </div>`).join('')}
      </div>
    </section>`;
}

function pageHtml(state) {
  const { data } = state;
  const todayPlan = data.todayPlan;
  const checked = Boolean(data.checkin);

  return `
    <div class="content">
      <header class="page-head">
        <div>
          <h1 class="page-title">健身计划</h1>
          <p class="page-sub">${formatDate(data.today)} · ${weekdayName(data.today)}　连续打卡 ${data.streak} 天</p>
        </div>
        <div class="row">
          <button class="btn" data-act="edit-week" ${state.editing ? 'disabled' : ''}>编辑周计划</button>
        </div>
      </header>

      ${presetCards(state)}

      <div class="grid-2">
        <section class="card">
          <div class="card-head">
            <div>
              <h2 class="card-title">本周安排</h2>
              <p class="card-sub">固定周计划，休息日留空</p>
            </div>
            <span class="small muted">${state.editing ? '编辑中' : ''}</span>
          </div>
          <div class="week" id="week-rows">
            ${state.editing ? editRows(data.week) : weekRows(data.week, data.todayWeekday)}
          </div>
          ${state.editing ? `
            <div class="row" style="margin-top:12px">
              <button class="btn btn-primary" data-act="save-week">保存周计划</button>
              <button class="btn" data-act="cancel-week">取消</button>
            </div>` : ''}
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <h2 class="card-title">今天</h2>
              <p class="card-sub">${todayPlan && !todayPlan.isRest ? esc(todayPlan.content) : '今天是休息日'}</p>
            </div>
            ${checked ? '<span class="tag tag-done">已打卡</span>' : ''}
          </div>

          ${checked
            ? `<div class="item-meta" style="margin-bottom:12px"><span>实际完成：${esc(data.checkin.content)}</span>${data.checkin.isOverride ? '<span class="tag tag-carry">改练</span>' : ''}</div>
               <div class="row"><button class="btn btn-danger" data-act="cancel-checkin">取消打卡</button></div>`
            : `<div class="row">
                 <button class="btn btn-primary" data-act="checkin">完成打卡</button>
                 <button class="btn" data-act="override">今天改练别的…</button>
               </div>
               <p class="small muted" style="margin-top:10px">${todayPlan && !todayPlan.isRest ? '点打卡即记录今天完成了计划内容。' : '休息日也可以打卡，表示额外练了一次。'}</p>`}

          ${state.overrideOpen ? `
            <div class="inline-form" style="margin-top:12px">
              <input type="text" id="override-input" maxlength="200" placeholder="今天实际练了什么，例如：有氧 40 分钟" value="" />
              <div class="row">
                <button class="btn btn-primary btn-sm" data-act="confirm-override">打卡并保存</button>
                <button class="btn btn-sm" data-act="cancel-override">取消</button>
              </div>
            </div>` : ''}

          <div class="divider" style="margin:16px 0 10px"></div>
          <div class="card-sub" style="margin:0 0 8px">最近 14 天</div>
          <div class="track">${trackHtml(data.recent)}</div>
          <p class="small muted" style="margin-top:8px">实心＝已打卡，空心带蓝边＝有安排但未打卡，灰色＝休息日</p>
        </section>
      </div>
    </div>`;
}

export async function mountFitness(root) {
  const state = { data: null, presets: [], editing: false, overrideOpen: false };

  async function load() {
    const [data, presetData] = await Promise.all([
      api.get(`/api/fitness/week?date=${today()}`),
      api.get('/api/fitness/presets'),
    ]);
    state.data = data;
    state.presets = presetData.presets;
    root.innerHTML = pageHtml(state);
    bind();
  }

  async function reload() {
    const [data, presetData] = await Promise.all([
      guard(api.get(`/api/fitness/week?date=${today()}`)),
      guard(api.get('/api/fitness/presets')),
    ]);
    if (!data || !presetData) return;
    state.data = data;
    state.presets = presetData.presets;
    root.innerHTML = pageHtml(state);
    bind();
  }

  function bind() {
    const $ = (sel) => root.querySelector(sel);

    // 推荐方案一键填入
    root.querySelectorAll('[data-act="apply-preset"]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.preset;
        const preset = state.presets.find((p) => p.id === id);
        if (!preset) return;
        if (!confirm(`用「${preset.name}」方案覆盖整个周计划吗？\n\n当前周计划内容会被替换（可在提示条里撤销）。`)) return;
        const res = await guard(api.post(`/api/fitness/presets/${id}/apply`));
        if (!res) return;
        showToast(`已填入「${res.name}」方案`, {
          duration: 6000,
          action: {
            label: '撤销',
            run: async () => {
              const undo = await guard(api.post('/api/fitness/presets/undo', { undoToken: res.undoToken }));
              if (undo) {
                showToast('已恢复原周计划');
                await reload();
              }
            },
          },
        });
        await reload();
      });
    });

    $('[data-act="edit-week"]')?.addEventListener('click', () => {
      state.editing = true;
      root.innerHTML = pageHtml(state);
      bind();
    });
    $('[data-act="cancel-week"]')?.addEventListener('click', () => {
      state.editing = false;
      root.innerHTML = pageHtml(state);
      bind();
    });
    $('[data-act="save-week"]')?.addEventListener('click', async () => {
      const days = [...root.querySelectorAll('[data-weekday]')].map((el) => ({
        weekday: Number(el.dataset.weekday),
        content: el.value,
      }));
      const res = await guard(api.put('/api/fitness/week', { days }));
      if (res) {
        showToast('周计划已保存');
        state.editing = false;
        await reload();
      }
    });
    root.querySelectorAll('[data-weekday]').forEach((el) => {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') $('[data-act="save-week"]')?.click();
      });
    });

    $('[data-act="checkin"]')?.addEventListener('click', async () => {
      const res = await guard(api.post('/api/fitness/checkins', { date: today() }));
      if (res) {
        showToast('已打卡');
        await reload();
      }
    });

    $('[data-act="cancel-checkin"]')?.addEventListener('click', async () => {
      if (!confirm('取消今天的打卡？')) return;
      const res = await guard(api.del(`/api/fitness/checkins/${today()}`));
      if (res) {
        showToast('已取消打卡');
        await reload();
      }
    });

    $('[data-act="override"]')?.addEventListener('click', () => {
      state.overrideOpen = true;
      root.innerHTML = pageHtml(state);
      bind();
      root.querySelector('#override-input')?.focus();
    });
    $('[data-act="cancel-override"]')?.addEventListener('click', () => {
      state.overrideOpen = false;
      root.innerHTML = pageHtml(state);
      bind();
    });
    $('[data-act="confirm-override"]')?.addEventListener('click', async () => {
      const content = root.querySelector('#override-input').value.trim();
      if (!content) {
        showToast('写一下今天练了什么', { type: 'err' });
        return;
      }
      const res = await guard(api.post('/api/fitness/checkins', { date: today(), content }));
      if (res) {
        showToast('已打卡');
        state.overrideOpen = false;
        await reload();
      }
    });
    root.querySelector('#override-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('[data-act="confirm-override"]')?.click();
    });
  }

  await load();
  return () => {};
}
