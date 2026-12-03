// 设置页：偏好、分类管理、备份恢复、危险操作
import { api, guard } from '../api.mjs';
import { showToast, relTime } from '../ui.mjs';
import { escapeHtml } from '../util.mjs';

const esc = escapeHtml;

function categoryGroup(title, kind, cats, state) {
  return `
    <div style="margin-bottom:14px">
      <div class="group-label" style="margin-top:0">${title}</div>
      <div class="list">
        ${cats.map((c) => `
          <div class="item" data-cat-id="${c.id}" data-cat-kind="${kind}">
            <div class="item-body">
              <div class="item-title">${esc(c.name)}</div>
              <div class="item-meta">
                ${c.builtin ? '<span class="tag">内置</span>' : '<span class="tag tag-carry">自定义</span>'}
                <span>${c.usage} 条记录</span>
              </div>
            </div>
            <div class="item-actions" style="opacity:1">
              <button class="btn btn-sm btn-icon btn-ghost" data-act="rename-cat" title="改名">改</button>
              <button class="btn btn-sm btn-icon btn-ghost" data-act="del-cat" title="删除">删</button>
            </div>
          </div>`).join('')}
      </div>
      ${state.addingKind === kind ? `
        <div class="inline-form" style="margin-top:8px">
          <div class="add-row">
            <input class="grow" type="text" maxlength="20" data-new-category placeholder="新分类名称" />
            <button class="btn btn-primary btn-sm" data-act="save-category" data-kind="${kind}">保存</button>
            <button class="btn btn-sm" data-act="cancel-category">取消</button>
          </div>
        </div>` : `
        <button class="btn btn-sm" data-act="add-category" data-kind="${kind}" style="margin-top:8px">+ 添加${title.replace('管理', '')}</button>`}
    </div>`;
}

function pageHtml(state) {
  const s = state.settings;
  const cats = state.categories;
  return `
    <div class="content">
      <header class="page-head">
        <div>
          <h1 class="page-title">设置</h1>
          <p class="page-sub">数据都保存在这台电脑上，不联网、不上传</p>
        </div>
      </header>

      <div class="grid-2">
        <section class="card">
          <div class="card-head">
            <div>
              <h2 class="card-title">备份与恢复</h2>
              <p class="card-sub">最近一次备份：${s.lastBackupAt ? esc(s.lastBackupAt) : '还没有备份过'}</p>
            </div>
            ${s.lastBackupAt ? `<span class="tag tag-done">${esc(relTime(s.lastBackupAt))}</span>` : '<span class="tag tag-important">建议马上备份</span>'}
          </div>
          <p class="small muted">备份文件可以存到 U 盘或网盘同步文件夹；换电脑时导入即可恢复全部数据。</p>
          <div class="row" style="margin-top:10px">
            <button class="btn btn-primary" data-act="export">导出备份</button>
            <button class="btn" data-act="import">从备份恢复</button>
            <input type="file" id="import-file" accept=".db,application/octet-stream" class="hidden" />
          </div>
          ${state.lastExport ? `
            <div class="divider" style="margin-top:14px"></div>
            <div class="kv"><span class="k">已导出文件</span><span class="mono">${esc(state.lastExport.fileName)}</span></div>
            <div class="kv"><span class="k">大小</span><span>${esc(state.lastExport.sizeLabel)}</span></div>
            <div class="kv"><span class="k">位置</span><span class="small mono" style="word-break:break-all">${esc(state.lastExport.path)}</span></div>
          ` : ''}
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">数据位置</h2>
          </div>
          <div class="kv"><span class="k">数据文件夹</span><span class="small mono" style="word-break:break-all">${esc(s.dataDir)}</span></div>
          <div class="kv"><span class="k">数据文件</span><span class="small mono" style="word-break:break-all">${esc(s.dbPath)}</span></div>
          <div class="kv"><span class="k">结构版本</span><span>${esc(s.schemaVersion || '1')}</span></div>
          <p class="small muted" style="margin-top:10px">直接拷贝整个数据文件夹也可以完整迁移数据，但建议先导出备份。</p>
        </section>
      </div>

      <div class="grid-2 align-start">
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">偏好</h2>
          </div>
          <div class="add-row" style="margin-bottom:12px">
            <span class="small">每周从</span>
            <select id="week-start">
              <option value="1" ${s.weekStart === 1 ? 'selected' : ''}>周一开始</option>
              <option value="7" ${s.weekStart === 7 ? 'selected' : ''}>周日开始</option>
            </select>
          </div>
          <label class="row small" style="margin-bottom:12px">
            <input type="checkbox" id="done-sink" ${s.doneSink ? 'checked' : ''} />
            已完成的任务自动沉到底部
          </label>
          <div class="row">
            <button class="btn btn-primary" data-act="save-prefs">保存偏好</button>
          </div>
          <div class="divider" style="margin:16px 0 10px"></div>
          <div class="kv"><span class="k">每日热量目标</span><span>${s.targets.daily_kcal} kcal</span></div>
          <div class="kv"><span class="k">蛋白质 / 脂肪 / 碳水</span><span>${s.targets.protein_g} / ${s.targets.fat_g} / ${s.targets.carbs_g} g</span></div>
          <a class="link small" href="#/diet">去饮食页修改目标 →</a>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">分类管理</h2>
          </div>
          ${categoryGroup('支出分类', 'expense', cats.expense, state)}
          ${categoryGroup('收入分类', 'income', cats.income, state)}
        </section>
      </div>

      <section class="card" style="border-color:#f0c4c4">
        <div class="card-head">
          <div>
            <h2 class="card-title" style="color:var(--danger)">危险操作</h2>
            <p class="card-sub">清空所有记录（保留偏好与内置数据）。此操作不可撤销，建议先导出备份。</p>
          </div>
        </div>
        ${state.clearOpen ? `
          <div class="inline-form" style="border-color:#f0c4c4">
            <label class="small">如果确定要清空，请输入「确认清空」四个字：</label>
            <div class="add-row">
              <input class="grow" type="text" id="clear-confirm" placeholder="确认清空" />
              <button class="btn btn-danger" data-act="do-clear">确认清空全部数据</button>
              <button class="btn" data-act="cancel-clear">取消</button>
            </div>
          </div>` : `
          <button class="btn btn-danger" data-act="open-clear">清空全部数据</button>`}
      </section>

      <section class="card">
        <div class="card-head">
          <h2 class="card-title">快捷键</h2>
        </div>
        <div class="kv"><span class="k">G 然后 H / P / F / D / E / M</span><span>依次跳到 首页 / 计划 / 健身 / 饮食 / 娱乐 / 记账</span></div>
        <div class="kv"><span class="k">Esc</span><span>关闭正在编辑的行内表单</span></div>
      </section>
    </div>`;
}

export async function mountSettings(root) {
  const state = {
    settings: null,
    categories: null,
    addingKind: null,
    lastExport: null,
    clearOpen: false,
  };

  async function load() {
    const [settings, categories] = await Promise.all([
      api.get('/api/settings'),
      api.get('/api/categories'),
    ]);
    state.settings = settings;
    state.categories = categories;
    render();
  }

  async function reload() {
    const [settings, categories] = await Promise.all([
      guard(api.get('/api/settings')),
      guard(api.get('/api/categories')),
    ]);
    if (!settings || !categories) return;
    state.settings = settings;
    state.categories = categories;
    render();
  }

  function render() {
    root.innerHTML = pageHtml(state);
    bind();
  }

  function bind() {
    const $ = (sel) => root.querySelector(sel);

    // 导出
    $('[data-act="export"]')?.addEventListener('click', async () => {
      const res = await guard(api.post('/api/backup/export'));
      if (!res) return;
      state.lastExport = res;
      showToast(`备份已生成（${res.sizeLabel}）`);
      const bytes = Uint8Array.from(atob(res.base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: 'application/x-sqlite3' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      await reload();
      state.lastExport = res;
      render();
    });

    // 导入
    $('[data-act="import"]')?.addEventListener('click', () => $('#import-file')?.click());
    $('#import-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (!confirm(`确定用「${file.name}」恢复数据吗？\n\n当前所有数据会被备份文件覆盖，恢复前会自动留底。`)) return;
      const buffer = await file.arrayBuffer();
      let base64 = '';
      const bytes = new Uint8Array(buffer);
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        base64 += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      base64 = btoa(base64);
      const res = await guard(api.post('/api/backup/import', { base64 }));
      if (res) {
        showToast('恢复完成，数据已回到备份时的状态');
        await reload();
      }
    });

    // 偏好
    $('[data-act="save-prefs"]')?.addEventListener('click', async () => {
      const weekStart = Number($('#week-start').value);
      const doneSink = $('#done-sink').checked;
      const res = await guard(api.put('/api/settings', { weekStart, doneSink }));
      if (res) {
        showToast('偏好已保存');
        await reload();
      }
    });

    // 分类
    root.querySelectorAll('[data-act="add-category"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.addingKind = btn.dataset.kind;
        render();
        root.querySelector('[data-new-category]')?.focus();
      });
    });
    $('[data-act="cancel-category"]')?.addEventListener('click', () => { state.addingKind = null; render(); });
    $('[data-act="save-category"]')?.addEventListener('click', async () => {
      const name = $('[data-new-category]').value.trim();
      if (!name) { showToast('填一下分类名称', { type: 'err' }); return; }
      const res = await guard(api.post('/api/categories', { kind: state.addingKind, name }));
      if (res) {
        showToast('分类已添加');
        state.addingKind = null;
        await reload();
      }
    });
    root.querySelector('[data-new-category]')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('[data-act="save-category"]')?.click();
    });

    root.querySelectorAll('[data-cat-id]').forEach((itemEl) => {
      itemEl.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const id = itemEl.dataset.catId;
        const name = itemEl.querySelector('.item-title').textContent;
        if (btn.dataset.act === 'del-cat') {
          if (!confirm(`删除分类「${name}」？`)) return;
          const res = await guard(api.del(`/api/categories/${id}`));
          if (res) {
            showToast('分类已删除');
            await reload();
          }
        }
        if (btn.dataset.act === 'rename-cat') {
          const next = prompt('新的分类名称', name);
          if (next === null) return;
          const trimmed = next.trim();
          if (!trimmed || trimmed === name) return;
          const res = await guard(api.patch(`/api/categories/${id}`, { name: trimmed }));
          if (res) {
            showToast('已改名');
            await reload();
          }
        }
      });
    });

    // 清空数据
    $('[data-act="open-clear"]')?.addEventListener('click', () => { state.clearOpen = true; render(); });
    $('[data-act="cancel-clear"]')?.addEventListener('click', () => { state.clearOpen = false; render(); });
    $('[data-act="do-clear"]')?.addEventListener('click', async () => {
      const text = $('#clear-confirm').value.trim();
      if (text !== '确认清空') {
        showToast('请输入「确认清空」四个字', { type: 'err' });
        return;
      }
      const res = await guard(api.post('/api/settings/clear-data', { confirm: text }));
      if (res) {
        showToast('全部数据已清空');
        state.clearOpen = false;
        await reload();
      }
    });
  }

  await load();
  return () => {};
}
