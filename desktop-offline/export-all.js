// ============================================================
// export-all.js - 全局导出组件（自包含，多页共用）
// 引入方式：<script src="export-all.js"></script>（放在 </body> 前）
// 功能：
//   - 在侧边栏注入"📦 导出全部"入口
//   - 点击后弹选择框：可多选 角色 / 世界观 / 人物背景 / 关系网
//   - 默认全选，可「全选 / 全不选」，一个都不选时确定按钮禁用
//   - 只把勾选的区块写进一个 JSON 文件
//   - 各区块的字段映射与各页"选择导出"完全一致
//   - 数据来自 /api/characters、/api/world-buildings、/api/relations
//
// ⚠️ 世界观与人物背景是同一张表（world_buildings）按 main_category 拆分：
//      '意识体世界设定' → 世界观
//      '人物背景故事'   → 人物背景
//    用 !== '人物背景故事' 判断世界观，这样将来新增其他大类也会自动归入世界观。
// ============================================================

(function () {
  if (window.__ocExportAll) return;
  window.__ocExportAll = true;

  var BGP_CATEGORY = '人物背景故事';

  // 四个可导出区块。key = JSON 顶层键，label = 界面显示名。
  // 注意：关系网的 JSON 键沿用历史的「关系」，避免已导出文件的键名漂移。
  var PARTS = [
    { key: '角色',     label: '角色',   from: 'chars' },
    { key: '世界观',   label: '世界观', from: 'worlds', isWorld: true },
    { key: '人物背景', label: '人物背景', from: 'worlds', isBgp: true },
    { key: '关系',     label: '关系网', from: 'rels' }
  ];

  // ---------- 弹窗样式（自包含，随组件注入一次） ----------
  function injectStyle() {
    if (document.getElementById('exportAllStyle')) return;
    var style = document.createElement('style');
    style.id = 'exportAllStyle';
    style.textContent =
      '.ea-overlay {' +
      '  display: none; position: fixed; inset: 0; z-index: 10000;' +
      '  background: rgba(0,0,0,.45);' +
      '  align-items: center; justify-content: center; padding: 20px;' +
      '}' +
      '.ea-overlay.active { display: flex; }' +
      '.ea-modal {' +
      '  background: var(--card-bg, #fffef9); color: var(--text, #3d322b);' +
      '  width: 100%; max-width: 400px;' +
      '  border: 1px solid var(--border, #e0d5c7);' +
      '  border-radius: var(--radius, 14px);' +
      '  box-shadow: var(--shadow-lg, 0 8px 40px rgba(60,40,20,.12));' +
      '  padding: 22px 20px 18px;' +
      '  animation: eaPop .18s ease-out;' +
      '}' +
      '@keyframes eaPop { from { opacity: 0; transform: translateY(8px) scale(.97); } to { opacity: 1; transform: none; } }' +
      '.ea-title {' +
      '  font-size: 1.05rem; font-weight: 600; margin-bottom: 8px; text-align: center;' +
      '  font-family: var(--font-serif, Georgia, serif);' +
      '}' +
      '.ea-msg { font-size: .84rem; color: var(--text-light, #8c7b6e); line-height: 1.6; text-align: center; }' +
      '.ea-list { margin: 14px 0 2px; display: flex; flex-direction: column; gap: 1px; }' +
      '.ea-item {' +
      '  display: flex; align-items: center; gap: 10px;' +
      '  padding: 9px 10px; border-radius: 8px; cursor: pointer;' +
      '  transition: background .15s; user-select: none;' +
      '}' +
      '.ea-item:hover { background: var(--accent-pale, #f0e4d4); }' +
      '.ea-item input {' +
      '  width: 16px; height: 16px; margin: 0; flex: none;' +
      '  accent-color: var(--accent, #8b5e3c); cursor: pointer;' +
      '}' +
      '.ea-item .ea-name { flex: 1; font-size: .9rem; color: var(--text, #3d322b); }' +
      '.ea-item .ea-count { font-size: .78rem; color: var(--text-light, #8c7b6e); font-variant-numeric: tabular-nums; }' +
      '.ea-quick { display: flex; gap: 16px; justify-content: center; margin-top: 8px; }' +
      '.ea-quick button {' +
      '  background: none; border: none; padding: 2px 0; margin: 0;' +
      '  font: inherit; font-size: .82rem; color: var(--accent, #8b5e3c); cursor: pointer;' +
      '}' +
      '.ea-quick button:hover { text-decoration: underline; }' +
      '.ea-actions { display: flex; gap: 10px; margin-top: 18px; }' +
      '.ea-btn {' +
      '  flex: 1; padding: 11px; border-radius: var(--radius-sm, 8px);' +
      '  font-size: .92rem; font-weight: 500; cursor: pointer;' +
      '  font-family: inherit; transition: var(--transition, .25s);' +
      '}' +
      '.ea-btn:active { transform: scale(.97); }' +
      '.ea-btn-cancel { background: transparent; color: var(--text-light, #8c7b6e); border: 1.5px solid var(--border, #e0d5c7); }' +
      '.ea-btn-cancel:hover { background: var(--accent-pale, #f0e4d4); }' +
      '.ea-btn-confirm { background: var(--accent, #8b5e3c); color: #fff; border: 1.5px solid var(--accent, #8b5e3c); }' +
      '.ea-btn-confirm:hover { filter: brightness(1.08); }' +
      '.ea-btn-confirm:disabled { opacity: .45; cursor: not-allowed; filter: none; }' +
      'html[data-theme="dark"] .ea-overlay { background: rgba(0,0,0,.62); }';
    document.head.appendChild(style);
  }

  // ---------- 字段映射（与各页单独导出保持一致） ----------
  function mapChar(c) {
    return {
      姓名: c.name, 别名: c.alias || '', 代表高校: c.university || '', 地区: c.region || '',
      诞生地: c.birthplace || '', 存在状态: c.status || '存在', 性别: c.gender || '', 身高: c.height || '',
      生日: c.birthday || '', 外貌: c.appearance || '', 身份存在时间: c.identity_period || '',
      诞生时间: c.birth_time || '', 取名依据: c.naming_rationale || '', 设定: c.setting || ''
    };
  }
  function mapWorld(e) {
    return { 标题: e.title, 大类: e.main_category || '', 分类: e.category || '', 内容: e.content || '' };
  }
  function mapRel(r) {
    return { 角色A: r.from_name || '', 角色B: r.to_name || '', 关系类型: r.relation_type || '', 关系描述: r.description || '' };
  }
  function toast(msg, type) {
    if (typeof showToast === 'function') showToast(msg, type || 'success');
  }

  // ---------- 数据缓存（打开弹窗时取一次，导出时复用） ----------
  var _cache = null;
  function fetchAll() {
    // 失败返回 null（区别于「确实是 0 条」），条数显示「—」而不是「0 条」
    function safe(url) {
      return fetch(url)
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .catch(function () { return null; });
    }
    return Promise.all([
      safe('/api/characters'),
      safe('/api/world-buildings'),
      safe('/api/relations')
    ]).then(function (arr) {
      _cache = {
        chars: arr[0] || [],
        worlds: arr[1] || [],
        rels: arr[2] || [],
        failed: { chars: arr[0] === null, worlds: arr[1] === null, rels: arr[2] === null }
      };
      return _cache;
    });
  }

  function isBgp(w) { return (w.main_category || '') === BGP_CATEGORY; }
  function isWorld(w) { return (w.main_category || '') !== BGP_CATEGORY; }

  function itemsOf(part, data) {
    if (part.from === 'chars') return data.chars || [];
    if (part.from === 'rels') return data.rels || [];
    var worlds = data.worlds || [];
    return part.isBgp ? worlds.filter(isBgp) : worlds.filter(isWorld);
  }

  function findPart(key) {
    for (var i = 0; i < PARTS.length; i++) { if (PARTS[i].key === key) return PARTS[i]; }
    return null;
  }

  // ---------- 真正的导出动作 ----------
  function doExport(keys) {
    var p = _cache ? Promise.resolve(_cache) : fetchAll();
    p.then(function (data) {
      var out = {};
      var summary = [];
      var skipped = [];
      keys.forEach(function (key) {
        var part = findPart(key);
        if (!part) return;
        // 该项数据源读取失败：不写空数组，避免导出文件里出现「看起来是空分组」的键
        if (data.failed[part.from]) { skipped.push(part.label); return; }
        var list = itemsOf(part, data);
        if (part.from === 'chars') out[key] = list.map(mapChar);
        else if (part.from === 'worlds') out[key] = list.map(mapWorld);
        else out[key] = list.map(mapRel);
        summary.push(part.label + ' ' + list.length);
      });

      if (!summary.length) {
        toast('导出失败：数据读取异常，请重试', 'error');
        return;
      }

      var blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      var all = keys.length === PARTS.length;
      a.download = '高校拟人OC_' + (all ? '全量导出_' : '导出_') +
        new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast('已导出（' + summary.join(' / ') + '）' +
        (skipped.length ? '，' + skipped.join('、') + ' 读取失败已跳过' : ''));
    }).catch(function () {
      toast('导出失败，请重试', 'error');
    });
  }

  // ---------- 关闭 ----------
  function closeConfirm() {
    var ov = document.getElementById('exportAllOverlay');
    if (ov) ov.classList.remove('active');
  }
  window.closeExportAllConfirm = closeConfirm;

  // ---------- 打开选择框 ----------
  function openConfirm() {
    injectStyle();
    var overlay = document.getElementById('exportAllOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'ea-overlay';
      overlay.id = 'exportAllOverlay';
      // 点遮罩空白处 = 取消
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closeConfirm();
      });
      document.body.appendChild(overlay);
    }

    var rows = PARTS.map(function (p) {
      return '<label class="ea-item">' +
        '<input type="checkbox" data-key="' + p.key + '" checked>' +
        '<span class="ea-name">' + p.label + '</span>' +
        '<span class="ea-count" data-count="' + p.key + '">—</span>' +
        '</label>';
    }).join('');

    overlay.innerHTML =
      '<div class="ea-modal" role="dialog" aria-modal="true" aria-labelledby="eaTitle">' +
      '  <div class="ea-title" id="eaTitle">导出数据</div>' +
      '  <div class="ea-msg">选择要导出的内容，将汇总为一个 JSON 文件。</div>' +
      '  <div class="ea-list">' + rows + '</div>' +
      '  <div class="ea-quick">' +
      '    <button type="button" id="eaSelAll">全选</button>' +
      '    <button type="button" id="eaSelNone">全不选</button>' +
      '  </div>' +
      '  <div class="ea-actions">' +
      '    <button type="button" class="ea-btn ea-btn-cancel" id="eaCancelBtn">取消</button>' +
      '    <button type="button" class="ea-btn ea-btn-confirm" id="eaConfirmBtn">确定导出</button>' +
      '  </div>' +
      '</div>';
    overlay.classList.add('active');

    var boxes = overlay.querySelectorAll('.ea-item input[type="checkbox"]');
    var confirmBtn = document.getElementById('eaConfirmBtn');

    function syncConfirmState() {
      var any = false;
      for (var i = 0; i < boxes.length; i++) { if (boxes[i].checked) { any = true; break; } }
      confirmBtn.disabled = !any;
    }
    function setAll(v) {
      for (var i = 0; i < boxes.length; i++) boxes[i].checked = v;
      syncConfirmState();
    }

    for (var i = 0; i < boxes.length; i++) boxes[i].addEventListener('change', syncConfirmState);
    document.getElementById('eaSelAll').addEventListener('click', function () { setAll(true); });
    document.getElementById('eaSelNone').addEventListener('click', function () { setAll(false); });
    document.getElementById('eaCancelBtn').addEventListener('click', closeConfirm);
    confirmBtn.addEventListener('click', function () {
      var keys = [];
      for (var j = 0; j < boxes.length; j++) {
        if (boxes[j].checked) keys.push(boxes[j].getAttribute('data-key'));
      }
      if (!keys.length) return;
      closeConfirm();
      doExport(keys);
    });
    syncConfirmState();

    // 并发取一次数据，填充各项条数（读取失败显示「—」，与「0 条」区分开）
    fetchAll().then(function (data) {
      if (!document.getElementById('exportAllOverlay')) return;
      PARTS.forEach(function (p) {
        var el = overlay.querySelector('[data-count="' + p.key + '"]');
        if (!el) return;
        el.textContent = data.failed[p.from] ? '—' : (itemsOf(p, data).length + ' 条');
      });
    });
  }
  window.openExportAllConfirm = openConfirm;

  // Esc 关闭
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeConfirm();
  });

  // 向后兼容：原全局函数名保持可用（现在走选择框）
  window.exportAllData = openConfirm;

  // ---------- 侧边栏入口注入 ----------
  function injectSidebar() {
    var nav = document.querySelector('.sidebar-nav');
    if (!nav || document.getElementById('globalExportBtn')) return;
    var btn = document.createElement('a');
    btn.className = 'sidebar-item';
    btn.id = 'globalExportBtn';
    btn.href = 'javascript:void(0)';
    btn.title = '导出数据（可选择角色 / 世界观 / 人物背景 / 关系网）';
    btn.innerHTML = '<span class="sidebar-icon">📦</span><span class="sidebar-text">导出全部</span>';
    btn.addEventListener('click', openConfirm);
    nav.appendChild(btn);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectSidebar);
  } else {
    injectSidebar();
  }
})();
