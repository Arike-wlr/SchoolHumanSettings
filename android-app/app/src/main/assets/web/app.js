/* ============================================================
   全局工具函数
   ============================================================ */
 function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }

/* ============================================================
   主题切换
   ============================================================ */
function applyTheme(theme) {
  var html = document.documentElement;
  if (theme === 'dark') html.setAttribute('data-theme', 'dark');
  else html.removeAttribute('data-theme');
  var icon = document.getElementById('themeIcon');
  var label = document.getElementById('themeLabel');
  if (icon) icon.textContent = theme === 'dark' ? '☀️' : '🌙';
  if (label) label.textContent = theme === 'dark' ? '浅色模式' : '深色模式';
}
function toggleTheme() {
  var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  var next = isDark ? 'light' : 'dark';
  try { localStorage.setItem('oc-theme', next); } catch(e) {}
  applyTheme(next);
  // 关系图谱是 canvas 绘制，切换后需重绘以更新网格与标签底色
  try { if (window.VM && VM.relations && VM.relations.graphRedraw) VM.relations.graphRedraw(); } catch(e) {}
}
// 读取当前主题下的 CSS 变量值（供 canvas 绘制使用）
function themeVar(name, fallback) {
  try {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch(e) { return fallback; }
}

/* ============================================================
   可点击的输入建议下拉（替代 <datalist>）
   Android WebView 里 <input list="..."> 的建议列表只会画出来、点它没反应，
   等于只能手打。这里自己画一层能点的下拉：点箭头展开、点选项直接填入，
   同时保留自由输入（分类/关系类型都允许用户写新的）。
   ============================================================ */
function closestByClass(el, cls) {
  while (el && el.nodeType === 1) {
    if (el.classList && el.classList.contains(cls)) return el;
    el = el.parentNode;
  }
  return null;
}

function attachComboPicker(inputId, getOptions) {
  var input = document.getElementById(inputId);
  if (!input) return null;
  if (input._comboPicker) return input._comboPicker;   // 重复挂载直接复用

  input.removeAttribute('list');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('autocorrect', 'off');
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('spellcheck', 'false');

  var wrap = document.createElement('div');
  wrap.className = 'combo';
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);

  var toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'combo-toggle';
  toggle.setAttribute('aria-label', '展开选项');
  toggle.setAttribute('tabindex', '-1');
  toggle.innerHTML = '<span class="combo-caret"></span>';   // 用 CSS 画三角，避免字体缺 ▾ 字形
  wrap.appendChild(toggle);

  var panel = document.createElement('div');
  panel.className = 'combo-panel';
  panel.setAttribute('role', 'listbox');
  wrap.appendChild(panel);

  var items = [];
  var isOpen = false;
  var skipNextInput = false;   // 选完选项后派发的 input 事件不再触发展开

  function currentOptions() {
    var raw;
    try { raw = getOptions() || []; } catch (e) { raw = []; }
    var seen = {}, out = [];
    for (var i = 0; i < raw.length; i++) {
      var v = raw[i] == null ? '' : String(raw[i]).trim();
      if (!v || seen[v]) continue;
      seen[v] = 1;
      out.push(v);
    }
    return out;
  }

  function render(filterText) {
    var all = currentOptions();
    var typed = (filterText == null ? '' : String(filterText)).trim().toLowerCase();
    items = typed ? all.filter(function (v) { return v.toLowerCase().indexOf(typed) !== -1; }) : all;
    if (!items.length) {
      panel.innerHTML = '<div class="combo-empty">' + (all.length ? '没有匹配项，可直接输入' : '还没有可选项，直接输入即可') + '</div>';
      return;
    }
    var cur = (input.value || '').trim(), html = '';
    for (var i = 0; i < items.length; i++) {
      html += '<button type="button" class="combo-item' + (items[i] === cur ? ' current' : '') + '" data-combo-idx="' + i + '">' + esc(items[i]) + '</button>';
    }
    panel.innerHTML = html;
  }

  // 往上找最近的滚动容器（网页版弹窗自己会滚动，列表不能超出它的可视范围）
  function scrollBoundary(el) {
    var p = el.parentNode;
    while (p && p.nodeType === 1 && p !== document.body) {
      var oy = '';
      try { oy = getComputedStyle(p).overflowY; } catch (e) {}
      if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return p;
      p = p.parentNode;
    }
    return null;
  }

  function place() {
    // 下方空间不够就向上翻；高度按可视区（软键盘弹出时 visualViewport 会变小）
    // 和滚动容器边界一起限，免得选项列表被屏幕底部、按钮栏或弹窗边缘挡住。
    var vv = window.visualViewport;
    var viewBottom = (vv && vv.height) ? (vv.offsetTop || 0) + vv.height : window.innerHeight;
    var bound = scrollBoundary(wrap);
    var br = bound ? bound.getBoundingClientRect() : null;
    var r = input.getBoundingClientRect();
    var bottomLimit = br ? Math.min(viewBottom, br.bottom) : viewBottom;
    var topLimit = br ? Math.max(0, br.top) : 0;
    var below = bottomLimit - r.bottom - 6;
    var above = r.top - topLimit - 6;
    var up = below < 200 && above > below;
    wrap.classList.toggle('combo-up', up);
    panel.style.maxHeight = Math.max(96, Math.min(216, up ? above : below)) + 'px';
  }

  // showAll=true：点箭头展开时列出全部选项（输入框里已有的值只做高亮）；
  // 打字时才按输入内容过滤
  function open(showAll) {
    render(showAll ? '' : input.value);
    place();
    panel.classList.add('show');
    wrap.classList.add('open');
    isOpen = true;
    // 弹窗入场/键盘动画还在跑的时候位置会量偏，动画收尾后再校一次
    setTimeout(function () { if (isOpen) place(); }, 280);
  }
  function close() {
    if (!isOpen) return;
    panel.classList.remove('show');
    wrap.classList.remove('open');
    isOpen = false;
  }
  function choose(v) {
    input.value = v;
    close();
    // 这里要派发 input/change（别的监听者可能靠它更新），但别让自己的 input 监听把面板又打开
    skipNextInput = true;
    try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
    try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
    skipNextInput = false;
  }

  // 箭头：先挡掉 mousedown，否则输入框失焦会把面板关掉后 click 又把它打开
  toggle.addEventListener('mousedown', function (e) { e.preventDefault(); });
  toggle.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (isOpen) close(); else open(true);
  });

  // 选项：mousedown 阻止失焦，click 才是真正的选中
  panel.addEventListener('mousedown', function (e) { e.preventDefault(); });
  panel.addEventListener('click', function (e) {
    var btn = closestByClass(e.target, 'combo-item');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    var idx = Number(btn.getAttribute('data-combo-idx'));
    if (items[idx] != null) choose(items[idx]);
  });

  // 打字即过滤：输入就展开，继续输入就按内容筛
  input.addEventListener('input', function () {
    if (skipNextInput) return;
    if (!isOpen) open(); else { render(input.value); place(); }
  });
  input.addEventListener('blur', function () { setTimeout(close, 150); });
  document.addEventListener('click', function (e) {
    if (!wrap.contains(e.target)) close();
  });
  // 软键盘弹出/收起会改变可视区高度，重新算一次，别让列表被键盘盖住
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () { if (isOpen) place(); });
  }

  var api = {
    open: function (showAll) { open(showAll !== false); },
    close: close,
    refresh: function () { if (isOpen) { render(input.value); place(); } }
  };
  input._comboPicker = api;
  return api;
}
document.addEventListener('DOMContentLoaded', function () {
  applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

});
 function safeImageSrc(src) {
   // img:// 引用是本地图片仓库的内容指纹，这里换算成 WebView 能直接加载的 https 地址
   // （由原生 WebViewAssetLoader 从磁盘流式提供，字节不经过 JS 堆）；
   // data:/blob:/https 原样放行，其余一律拒绝。所有渲染路径都从这里出去。
   return imageRefToSrcSafe(String(src || '').trim());
 }
 function imageRepairHint() { return '<div class="image-repair-hint">图片不可用，请重新同步</div>'; }
function showToast(msg, type) {
  var t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show' + (type ? ' '+type : '');
  setTimeout(function() { t.classList.remove('show'); }, 2200);
}
function saveExportFile(jsonStr, fileName, msg) {
  if (typeof Android !== 'undefined' && Android.saveFile) {
    var blob = new Blob([jsonStr], {type: 'application/json'});
    var reader = new FileReader();
    reader.onloadend = function() { Android.saveFile(reader.result, fileName); };
    reader.readAsDataURL(blob);
    showToast('请选择保存位置', 'success');
  } else {
    var blob = new Blob([jsonStr], {type: 'application/json'});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
    showToast(msg, 'success');
  }
}

// 导出字段映射（与各页单独导出保持一致；全局导出复用同一套，保证内容完全相同）
function mapCharExport(c) {
  return { 姓名: c.name, 别名: c.alias || '', 代表高校: c.university || '', 地区: c.region || '', 诞生地: c.birthplace || '', 存在状态: c.status || '存在', 性别: c.gender || '', 身高: c.height || '', 生日: c.birthday || '', 外貌: c.appearance || '', 身份存在时间: c.identity_period || '', 诞生时间: c.birth_time || '', 取名依据: c.naming_rationale || '', 设定: c.setting || '' };
}
function mapWorldExport(e) {
  return { 标题: e.title, 大类: e.main_category || '', 分类: e.category || '', 内容: e.content || '' };
}
function mapRelExport(r) {
  return { 角色A: r.from_name || '', 角色B: r.to_name || '', 关系类型: r.relation_type || '', 关系描述: r.description || '' };
}

// ============================================================
// 导出全部：可选区块（角色 / 世界观 / 人物背景 / 关系网）
// ⚠️ 世界观与人物背景同属 world_buildings，按 main_category 拆分：
//      '意识体世界设定' → 世界观
//      '人物背景故事'   → 人物背景
//    用 !== '人物背景故事' 判断世界观，将来新增其他大类会自动归入世界观。
// ============================================================
var EXPORT_ALL_PARTS = [
  { key: '角色',     label: '角色',   from: 'chars' },
  { key: '世界观',   label: '世界观', from: 'worlds', isWorld: true },
  { key: '人物背景', label: '人物背景', from: 'worlds', isBgp: true },
  { key: '关系',     label: '关系网', from: 'rels' }
];
var _exportAllCache = null;

function _exportAllIsBgp(w) { return (w.main_category || '') === '人物背景故事'; }

function _exportAllItems(part, d) {
  if (part.from === 'chars') return d.chars || [];
  if (part.from === 'rels') return d.rels || [];
  var ws = d.worlds || [];
  return part.isBgp ? ws.filter(_exportAllIsBgp)
                    : ws.filter(function (w) { return !_exportAllIsBgp(w); });
}

// 失败返回 null（区别于「确实是 0 条」），条数显示「—」而不是「0 条」
function _exportAllFetch() {
  function safe(u) {
    return fetch(u)
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .catch(function () { return null; });
  }
  return Promise.all([
    safe('/api/characters'),
    safe('/api/world-buildings'),
    safe('/api/relations')
  ]).then(function (a) {
    _exportAllCache = {
      chars: a[0] || [],
      worlds: a[1] || [],
      rels: a[2] || [],
      failed: { chars: a[0] === null, worlds: a[1] === null, rels: a[2] === null }
    };
    return _exportAllCache;
  });
}

function _exportAllFindPart(key) {
  for (var i = 0; i < EXPORT_ALL_PARTS.length; i++) {
    if (EXPORT_ALL_PARTS[i].key === key) return EXPORT_ALL_PARTS[i];
  }
  return null;
}

function _exportAllBoxes() {
  var ov = document.getElementById('exportAllOverlay');
  return ov ? ov.querySelectorAll('.ea-item input[type="checkbox"]') : [];
}

// 一个都不选时禁用「确定导出」
function _syncExportAllConfirm() {
  var boxes = _exportAllBoxes();
  var any = false;
  for (var i = 0; i < boxes.length; i++) { if (boxes[i].checked) { any = true; break; } }
  var btn = document.getElementById('exportAllConfirmBtn');
  if (btn) btn.disabled = !any;
}

function exportAllSelectAll(v) {
  var boxes = _exportAllBoxes();
  for (var i = 0; i < boxes.length; i++) boxes[i].checked = !!v;
  _syncExportAllConfirm();
}
window.exportAllSelectAll = exportAllSelectAll;

// 全局导出：按勾选的区块汇总到一个 JSON 文件（各分区内容与单独导出完全一致）
// 点击「导出全部」先弹选择框，用户点「确定导出」才真正下载（与桌面端一致）
function openExportAllConfirm() {
  if (!AppNavigation.isInternal()) return AppNavigation.enter('exportAllOverlay', openExportAllConfirm);
  var ov = document.getElementById('exportAllOverlay');
  if (!ov) return;
  // 每次打开都重置为全选，条数先占位
  var boxes = ov.querySelectorAll('.ea-item input[type="checkbox"]');
  for (var i = 0; i < boxes.length; i++) boxes[i].checked = true;
  var counts = ov.querySelectorAll('[data-count]');
  for (var j = 0; j < counts.length; j++) counts[j].textContent = '—';
  _syncExportAllConfirm();
  ov.classList.add('active');
  // 取一次数据填条数（导出时复用这份缓存）；读取失败显示「—」
  _exportAllFetch().then(function (d) {
    var els = ov.querySelectorAll('[data-count]');
    for (var k = 0; k < els.length; k++) {
      var key = els[k].getAttribute('data-count');
      var part = _exportAllFindPart(key);
      if (!part) continue;
      els[k].textContent = d.failed[part.from] ? '—' : (_exportAllItems(part, d).length + ' 条');
    }
  });
}
function closeExportAllConfirm() {
  if (!AppNavigation.isInternal()) return AppNavigation.close('exportAllOverlay');
  var ov = document.getElementById('exportAllOverlay');
  if (ov) ov.classList.remove('active');
}
function confirmExportAll() {
  var boxes = _exportAllBoxes();
  var keys = [];
  for (var i = 0; i < boxes.length; i++) {
    if (boxes[i].checked) keys.push(boxes[i].getAttribute('data-key'));
  }
  if (!keys.length) return;
  closeExportAllConfirm();
  exportAllData(keys);
}
AppNavigation.register('exportAllOverlay', { dispose: closeExportAllConfirm });
window.openExportAllConfirm = openExportAllConfirm;
window.closeExportAllConfirm = closeExportAllConfirm;
window.confirmExportAll = confirmExportAll;

// 点遮罩空白处 = 取消（Esc 由全局 keydown 处理）；顺带绑勾选状态同步
(function () {
  var ov = document.getElementById('exportAllOverlay');
  if (!ov) return;
  ov.addEventListener('click', function (e) { if (e.target === ov) closeExportAllConfirm(); });
  var boxes = ov.querySelectorAll('.ea-item input[type="checkbox"]');
  for (var i = 0; i < boxes.length; i++) boxes[i].addEventListener('change', _syncExportAllConfirm);
})();

// 兼容旧调用名：无参时默认导出全部四个区块
function exportAllData(keys) {
  if (!keys || !keys.length) {
    keys = EXPORT_ALL_PARTS.map(function (p) { return p.key; });
  }
  var p = _exportAllCache ? Promise.resolve(_exportAllCache) : _exportAllFetch();
  p.then(function (d) {
    var out = {};
    var summary = [];
    var skipped = [];
    keys.forEach(function (key) {
      var part = _exportAllFindPart(key);
      if (!part) return;
      // 该项数据源读取失败：不写空数组，避免导出文件里出现「看起来是空分组」的键
      if (d.failed[part.from]) { skipped.push(part.label); return; }
      var list = _exportAllItems(part, d);
      if (part.from === 'chars') out[key] = list.map(mapCharExport);
      else if (part.from === 'worlds') out[key] = list.map(mapWorldExport);
      else out[key] = list.map(mapRelExport);
      summary.push(part.label + ' ' + list.length);
    });

    if (!summary.length) {
      showToast('导出失败：数据读取异常，请重试', 'error');
      return;
    }

    var all = keys.length === EXPORT_ALL_PARTS.length;
    var fn = '高校拟人OC_' + (all ? '全量导出_' : '导出_') + new Date().toISOString().slice(0, 10) + '.json';
    saveExportFile(JSON.stringify(out, null, 2), fn,
      '已导出（' + summary.join(' / ') + '）' +
      (skipped.length ? '，' + skipped.join('、') + ' 读取失败已跳过' : ''));
  }).catch(function () { showToast('导出失败', 'error'); });
}
/* ============================================================
   视图间共享的内存数据（不再向 sessionStorage 序列化记录）
   序列化含原图的角色记录既慢又会产生重复副本；改为保留内存引用，
   由 window.appDataRevision（写入/同步后自增）判定是否仍然有效。
   ============================================================ */
var _sharedCharacters = { revision: -1, shape: null, data: null };
// shape：'list' = 列表投影（含全部文本字段）、'names' = 关系页 names 投影（只有 id/name/学校/家族）。
// list 记录可满足 names 的需求；names 记录**不得**被列表复用（否则列表缺文本字段）。
function _putSharedCharacters(data, revision, shape) { _sharedCharacters = { revision: revision, shape: shape || 'list', data: data }; }
function _getSharedCharacters(revision, shape) {
  if (!_sharedCharacters.data || _sharedCharacters.revision !== revision) return null;
  if (_sharedCharacters.shape === shape) return _sharedCharacters.data;
  if (shape === 'names' && _sharedCharacters.shape === 'list') return _sharedCharacters.data;
  return null;
}

/* ============================================================
   列表 DOM 复用：按稳定 key 复用节点，只重建内容变化的节点；
   数据不变时整个列表 DOM 保持不变，不做整表重建。
   ============================================================ */
function nodeFromHTML(html) {
  var holder = document.createElement('div');
  holder.innerHTML = html;
  return holder.firstElementChild;
}
function renderKeyedList(container, items) {
  var existing = {};
  var i;
  for (i = 0; i < container.children.length; i++) {
    var old = container.children[i];
    var oldKey = old.getAttribute && old.getAttribute('data-key');
    if (oldKey) existing[oldKey] = old;
  }
  var kept = [];
  var cursor = container.firstChild;
  for (i = 0; i < items.length; i++) {
    var item = items[i];
    var node = existing[item.key];
    if (!node) {
      node = nodeFromHTML(item.html());
    } else if (node.getAttribute('data-sig') !== item.sig) {
      var fresh = nodeFromHTML(item.html());
      container.replaceChild(fresh, node);
      // 旧节点已被移出容器：游标若正指向它，必须跟着挪到新节点上。
      // 否则下面的 insertBefore 会拿一个"已不在容器里"的节点当参照物，
      // 抛 NotFoundError，整次重渲染在第一张变化的卡片上就中断（后面的卡片全部保持旧样子）。
      if (cursor === node) cursor = fresh;
      node = fresh;
    }
    node.setAttribute('data-key', item.key);
    node.setAttribute('data-sig', item.sig);
    kept.push(node);
    if (node !== cursor) container.insertBefore(node, cursor);
    cursor = node.nextSibling;
  }
  var keepKeys = {};
  for (i = 0; i < kept.length; i++) keepKeys[kept[i].getAttribute('data-key')] = true;
  var remaining = Array.prototype.slice.call(container.children);
  for (i = 0; i < remaining.length; i++) {
    if (!keepKeys[remaining[i].getAttribute('data-key')]) container.removeChild(remaining[i]);
  }
}
// 图片引用签名：不逐字比较可能上百 KB 的原图 data URL，只用长度+头尾判断是否变化。
function imageRefSig(ref) {
  var s = String(ref || '');
  return s.length + '\u0001' + s.slice(0, 24) + '\u0001' + s.slice(-16);
}

/* ============================================================
   卡片缩略图（派生缓存，见 D004）
   列表卡片只显示 images[0]，且显示盒仅 88×64 CSS px。直接内嵌原图 base64
   会把上百 MiB 文本塞进 DOM 并触发全分辨率解码。这里按“显示盒 × devicePixelRatio”
   等比降采样，保证 cover 裁剪后无需放大；原图 images 原样保留供详情/导出/同步。
   ============================================================ */
var CARD_BOX_W = 88, CARD_BOX_H = 64;

// 缩略图基准尺寸：统一按「大屏档」128×92 生成。
// 原因：缩略图是按 ref 持久化进 IndexedDB 的派生缓存，横竖屏切换时 ref 不变、
// 不会重新生成。若按当前视口选档，pad 上会拿到手机档 88×64 再被放大而变糊。
// 采用大屏档后，手机端只是在 88×64 显示盒里缩小显示（不会糊），一份缓存两端通用。
function cardBoxSize() { return { w: 128, h: 92 }; }

// 目标尺寸：两维都不小于显示物理像素（cover 后不放大）；源图更小则不放大。
function thumbTargetSize(w, h, dpr) {
  var box = cardBoxSize();
  var s = Math.max((box.w * dpr) / w, (box.h * dpr) / h);
  if (!isFinite(s) || s <= 0 || s > 1) s = 1;
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

// 缩略图是否含透明通道（决定 PNG/JPEG）；取不到像素时保守用 PNG。
function thumbCanvasHasAlpha(ctx, w, h) {
  try {
    var d = ctx.getImageData(0, 0, w, h).data;
    for (var i = 3; i < d.length; i += 4) { if (d[i] < 255) return true; }
    return false;
  } catch (e) { return true; }
}

// 由 img:// 引用 / data URL / Blob 生成卡片缩略图 data URL；失败返回空串（调用方回退原图）。
async function makeCardThumb(source) {
  // 老 WebView 无 createImageBitmap：不生成缩略图，卡片继续用原图（行为不变，仅无收益）。
  if (typeof createImageBitmap !== 'function') return '';
  // 引用形态的图片去仓库取字节（原生直接读盘），data URL 就地解码。
  // 无论哪种都只解码一次，p05 的"每张图 createImageBitmap=1"约束依旧成立。
  var blob = (source instanceof Blob) ? source
    : (isImageRef(source) ? await imageRefToBlob(source) : dataUrlToBlob(source));
  var bmp = null;
  try {
    // 每张图只解码一次：直接由已解码位图让画布降采样，不再为取宽高做第二次全分辨率解码。
    bmp = await createImageBitmap(blob);
    var dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    var t = thumbTargetSize(bmp.width, bmp.height, dpr);
    var canvas = document.createElement('canvas');
    canvas.width = t.w; canvas.height = t.h;
    var ctx = canvas.getContext('2d');
    if ('imageSmoothingEnabled' in ctx) ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, t.w, t.h);
    return thumbCanvasHasAlpha(ctx, t.w, t.h)
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.92);
  } catch (e) {
    return '';
  } finally {
    if (bmp && bmp.close) bmp.close();
  }
}

// 首图缩略图（并行数组，本阶段只填 index 0）。
function cardThumbOf(c) {
  if (!c || !Array.isArray(c.thumbs)) return '';
  return (typeof c.thumbs[0] === 'string' && c.thumbs[0]) ? c.thumbs[0] : '';
}

// 第 i 张图的缩略图；没有就返回空串（调用方回退原图）。
// 目前 thumbs 只在 backfill 里生成了首图（下标 0），其余下标自然回退原图。
function imageThumbOf(c, i) {
  if (!c || !Array.isArray(c.thumbs)) return '';
  var t = c.thumbs[i];
  return (typeof t === 'string' && t) ? t : '';
}

/* ============================================================
   导航
   ============================================================ */
var currentView = 'home';
var viewInited = { home: true, index: false, worldview: false, relations: false, documents: false, stats: false };

function navigateTo(name) {
  if (currentView === name) return Promise.resolve();
  return AppNavigation.enter('view:' + name, function () {
    AppNavigation.suspendLayers();
    var ready = renderView(name);
    window.scrollTo(0, 0);
    return ready;
  });
}
function renderView(name, refresh) {
  document.getElementById('view-' + currentView).style.display = 'none';
  document.getElementById('view-' + name).style.display = '';
  currentView = name;

  var nav = document.getElementById('bottomNav');
  if (name === 'home') {
    nav.style.display = 'none';
    document.body.classList.add('home-active');
  } else {
    nav.style.display = '';
    document.body.classList.remove('home-active');
    document.querySelectorAll('#bottomNav .nav-item').forEach(function(el) {
      el.classList.toggle('active', el.dataset.view === name);
    });
  }

  // home 是静态视图，没有对应的 VM 模块，这里必须容错：
  // 否则每次返回首页都会抛 "Cannot read properties of undefined (reading 'refresh')"。
  if (refresh === false) return;
  if (!viewInited[name]) {
    viewInited[name] = true;
    if (VM[name] && VM[name].init) return VM[name].init();
  } else if (VM[name] && VM[name].refresh) {
    return VM[name].refresh();
  }
}

/* ============================================================
   视图模块 VM
   ============================================================ */
var VM = {};
function formNavigationSignature(id, extra) {
  var form = document.getElementById(id);
  return JSON.stringify([Array.prototype.map.call(form.elements, function (el) {
    return el.type === 'file' ? '' : el.value;
  }), extra || null]);
}

// 同步完成后只刷新当前视图；进入其它视图时仍沿用其既有 refresh 入口。
function refreshCurrentView() {
  if (VM[currentView] && VM[currentView].refresh) VM[currentView].refresh();
}
function markAppDataChanged() { window.appDataRevision = (window.appDataRevision || 0) + 1; }

// ======================== 角色设定 ========================
VM.index = (function() {
  var API = '/api/characters';
  var deleteTargetId = null;
  var allCharacters = [];
  var activeRegion = '全部';
  var currentImageUrls = [];
  var currentImageFiles = [];
  var currentFaceCrop = '';   // 当前表单的取脸参数（字符串 JSON；'' = 未取脸）
  var exportMode = false;
  var selectedIds = new Set();
  var detailCharId = null;
  var detailImages = [];
  var detailImageIdx = 0;
  var editBaseline = "";
  var loadGeneration = 0;
  var loadedRevision = -1;   // 已加载完成的数据版本（同版本返回不再查询/重绘）
  var loadingRevision = -1;  // 同版本请求在途标记，避免重复发起
  var regionTabsSig = null;

  function normalizeImages(c) {
    var imgs = c.images;
    if (typeof imgs === 'string') { try { imgs = JSON.parse(imgs); } catch (e) { imgs = []; } }
    if (!Array.isArray(imgs)) imgs = [];
    if (imgs.length === 0 && c.image_url) imgs = [c.image_url];
    return imgs;
  }

  // 列表渲染用的图片引用视图（P06）：
  // - 完整记录（单条 GET / 默认全量接口）走 normalizeImages；
  // - 轻量投影没有 images，用 images_count + firstRef 复现等价视图：
  //   长度 = 真实图片数（徽标“共N张”用），[0] = 可用的首图引用
  //   （有缩略图时用缩略图，缺失时由投影读路径补原图引用）。
  // 详情/编辑/导出/同步仍一律使用完整记录与原图。
  function listImageRefs(c) {
    if (!c) return [];
    if (Array.isArray(c.images)) return normalizeImages(c);
    var n = (typeof c.images_count === 'number' && c.images_count > 0) ? c.images_count : 0;
    if (n === 0) return [];
    var out = new Array(n);
    // [0] 必须是"卡片可用的首图引用"：优先原始引用（缩略图缺失时由读路径补），
    // 其次缩略图 —— cardHTML 用 [0] 判断"是否有图"，用 thumbs[0] 决定实际 src。
    out[0] = c.firstRef || (Array.isArray(c.thumbs) ? (c.thumbs[0] || '') : '');
    for (var i = 1; i < n; i++) out[i] = '';
    return out;
  }

  function handleImageUpload(event) {
    var files = Array.from(event.target.files || []);
    if (files.length === 0) return;
    var added = false;
    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      if (!file.type.startsWith('image/')) { showToast('文件 '+file.name+' 不是图片，已跳过', 'error'); continue; }
      if (file.size > 20*1024*1024) { showToast('图片 '+file.name+' 超过20MB，已跳过', 'error'); continue; }
      currentImageFiles.push({ file: file, previewUrl: URL.createObjectURL(file) });
      added = true;
    }
    renderImagePreview();
    event.target.value = '';
    // 还从未取过脸时，直接为第一张图打开圈选浮层，减少一次点击。
    if (added && !(window.FaceCrop && FaceCrop.parse(currentFaceCrop))) {
      setTimeout(function () { cropImageFace(0); }, 80);
    }
  }

  function renderImagePreview() {
    var grid = document.getElementById('indexImagePreviewGrid');
    var items = [];
    for (var i = 0; i < currentImageUrls.length; i++) items.push({ url: currentImageUrls[i], index: i });
    for (var j = 0; j < currentImageFiles.length; j++) items.push({ url: currentImageFiles[j].previewUrl, index: currentImageUrls.length+j });
    if (items.length === 0) { grid.style.display = 'none'; grid.innerHTML = ''; return; }
    var fc = window.FaceCrop ? FaceCrop.parse(currentFaceCrop) : null;
    grid.style.display = 'grid';
    grid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(72px, 1fr))';
    grid.style.gap = '8px';
    grid.innerHTML = items.map(function(it) {
      var isFace = fc && fc.img === it.index;
      var badge = isFace ? '<span style="position:absolute;left:2px;bottom:2px;background:var(--accent,#8b5e3c);color:#fff;font-size:.62rem;padding:1px 6px;border-radius:8px;pointer-events:none;">人脸</span>' : '';
      return '<div style="position:relative;aspect-ratio:1;border-radius:6px;overflow:hidden;border:2px solid '+(isFace?'var(--accent,#8b5e3c)':'var(--border)')+';cursor:pointer;" onclick="VM.index.cropImageFace('+it.index+')">' +
        (safeImageSrc(it.url) ? '<img src="'+safeImageSrc(it.url)+'" alt="预览" style="width:100%;height:100%;object-fit:cover;">' : imageRepairHint()) +
        badge +
        '<button type="button" onclick="event.stopPropagation();VM.index.removeImageItem('+it.index+')" style="position:absolute;top:2px;right:2px;width:20px;height:20px;border-radius:50%;border:none;background:rgba(0,0,0,0.6);color:#fff;cursor:pointer;font-size:12px;line-height:1;display:flex;align-items:center;justify-content:center;">✕</button></div>';
    }).join('');
  }

  // 圈选人脸：对指定图片打开取脸浮层，确认后把参数记进 currentFaceCrop。
  function cropImageFace(index) {
    if (!window.FaceCrop) { showToast('取脸组件未加载', 'error'); return; }
    var uc = currentImageUrls.length;
    var src, ref;
    if (index < uc) { ref = currentImageUrls[index]; src = safeImageSrc(ref); }
    else { ref = currentImageFiles[index - uc].previewUrl; src = ref; }
    if (!src) { showToast('该图片不可用，无法取脸', 'error'); return; }
    var preset = FaceCrop.parse(currentFaceCrop);
    FaceCrop.open({
      src: src,
      crop: (preset && preset.img === index) ? preset : null,
      onConfirm: function(c) {
        c.img = index;
        currentFaceCrop = FaceCrop.stringify(c);
        renderImagePreview();
        showToast('已圈选人脸', 'success');
      }
    });
  }

  function removeImageItem(index) {
    var uc = currentImageUrls.length;
    if (index < uc) { currentImageUrls.splice(index, 1); }
    else { var fi = index - uc; URL.revokeObjectURL(currentImageFiles[fi].previewUrl); currentImageFiles.splice(fi, 1); }
    // 删除图片后修正 face_crop：被删的正是取脸图则清空；在其之前的图被删则下标前移。
    var fc = window.FaceCrop ? FaceCrop.parse(currentFaceCrop) : null;
    if (fc) {
      if (fc.img === index) currentFaceCrop = '';
      else if (fc.img > index) { fc.img--; currentFaceCrop = FaceCrop.stringify(fc); }
    }
    renderImagePreview();
  }

  function resetImageUpload() {
    currentImageFiles.forEach(function(item) { URL.revokeObjectURL(item.previewUrl); });
    currentImageUrls = []; currentImageFiles = []; currentFaceCrop = '';
    var grid = document.getElementById('indexImagePreviewGrid');
    grid.style.display = 'none'; grid.innerHTML = '';
    document.getElementById('indexImage').value = '';
  }

  var _detailView = null;
  var _detailThumbs = [];   // 当前详情角色已生成的缩略图（下标对齐 detailImages）；缺位回退原图

  // 结构只创建一次；切换图片只更新主图 src、计数与缩略图选中态。
  function renderDetailImage() {
    var imgs = detailImages;
    var wrap = document.getElementById('indexDetailImage');
    _detailView = null;
    if (!imgs || imgs.length===0) { wrap.style.display='none'; wrap.innerHTML=''; return; }
    var btn='width:32px;height:32px;border-radius:50%;border:1px solid var(--border);background:var(--bg);cursor:pointer;font-size:18px;line-height:1;color:var(--text);flex-shrink:0;';
    // 左右按钮常驻 DOM：切换时只改可见性，绝不能把目标索引写死进 onclick——
    // 结构不再重建，写死索引会让"翻到第二张后按钮依旧指向第 2 张"，表现就是翻不动。
    var prev='<button id="indexDetailPrev" onclick="VM.index.detailImageStep(-1)" style="'+btn+'" title="上一张">‹</button>';
    var next='<button id="indexDetailNext" onclick="VM.index.detailImageStep(1)" style="'+btn+'" title="下一张">›</button>';
    var multi=imgs.length>1;
    var cnt=multi?'<div id="indexDetailCounter" style="font-size:0.75rem;color:var(--text-light);margin-top:4px;"></div>':'';
    var thumbs=multi?imgs.map(function(u,i){
      // 42×42 的小图条不必加载原图：优先用已生成的缩略图（下标对齐），缺位才回退原图。
      var tv=_detailThumbs[i];
      var src=safeImageSrc((typeof tv==='string'&&tv)?tv:u);
      return src?'<img data-thumb="'+i+'" src="'+src+'" onclick="VM.index.detailImageGo('+i+')" style="width:42px;height:42px;object-fit:cover;border-radius:4px;cursor:pointer;border:2px solid transparent;">':'<div data-thumb="'+i+'" class="image-repair-hint" onclick="VM.index.detailImageGo('+i+')" style="cursor:pointer;">图片不可用</div>';
    }).join(''):'';
    wrap.innerHTML='<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">'+prev+'<div style="flex:1;text-align:center;min-width:0;">'+
      '<img id="indexDetailMain" style="max-width:100%;max-height:240px;border-radius:6px;object-fit:contain;display:none;">'+
      '<div id="indexDetailHint" class="image-repair-hint" style="display:none;">图片不可用，请重新同步</div>'+cnt+'</div>'+next+'</div>'+
      (thumbs?'<div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;">'+thumbs+'</div>':'');
    wrap.style.display='block';
    _detailView={imgs:imgs,main:document.getElementById('indexDetailMain'),hint:document.getElementById('indexDetailHint'),counter:document.getElementById('indexDetailCounter'),thumbs:multi?wrap.querySelectorAll('[data-thumb]'):[],prev:document.getElementById('indexDetailPrev'),next:document.getElementById('indexDetailNext')};
    updateDetailImage();
  }

  function updateDetailImage() {
    if (!_detailView) return;
    var idx = detailImageIdx;
    var src = safeImageSrc(_detailView.imgs[idx]);
    if (src) { _detailView.main.src = src; _detailView.main.style.display=''; _detailView.hint.style.display='none'; }
    else { _detailView.main.removeAttribute('src'); _detailView.main.style.display='none'; _detailView.hint.style.display=''; }
    if (_detailView.counter) _detailView.counter.textContent = (idx+1)+' / '+_detailView.imgs.length;
    // 用 visibility 而非 display：保持两侧占位宽度，切换时主图不会左右跳动。
    if (_detailView.prev) _detailView.prev.style.visibility = idx > 0 ? 'visible' : 'hidden';
    if (_detailView.next) _detailView.next.style.visibility = idx < _detailView.imgs.length - 1 ? 'visible' : 'hidden';
    for (var i = 0; i < _detailView.thumbs.length; i++) {
      var el = _detailView.thumbs[i];
      if (el.tagName === 'IMG') el.style.borderColor = (i === idx) ? 'var(--primary)' : 'transparent';
    }
  }

  function detailImageGo(idx) { if (idx>=0 && idx<detailImages.length) { detailImageIdx=idx; updateDetailImage(); } }

  // 相对翻页：按钮只传 ±1，边界在这里兜住（到头时按钮已隐藏，越界也直接返回）。
  function detailImageStep(delta) {
    var next = detailImageIdx + delta;
    if (next < 0 || next >= detailImages.length) return;
    detailImageIdx = next;
    updateDetailImage();
  }

  function groupByRegion(chars) {
    var g = {};
    for (var i=0;i<chars.length;i++) { var c=chars[i], r=c.region||'未分类'; if (!g[r]) g[r]=[]; g[r].push(c); }
    return g;
  }

  function buildRegionTabs() {
    var ct=document.getElementById('regionTabs');
    var g=groupByRegion(allCharacters);
    var ordered=Object.entries(g).filter(function(e){return e[1].length>0;}).sort(function(a,b){return b[1].length-a[1].length;}).map(function(e){return e[0];});
    var h='<button class="region-tab'+(activeRegion==='全部'?' active':'')+'" data-region="全部" onclick="VM.index.selectRegion(\'全部\')">全部<span class="tab-count">'+allCharacters.length+'</span></button>';
    for (var i=0;i<ordered.length;i++) { var r=ordered[i]; h+='<button class="region-tab'+(activeRegion===r?' active':'')+'" data-region="'+esc(r)+'" onclick="VM.index.selectRegion(\''+esc(r)+'\')">'+esc(r)+'<span class="tab-count">'+g[r].length+'</span></button>'; }
    var sig=activeRegion+'\u0001'+h;
    if (sig===regionTabsSig) return;   // 未变化：保留现有 tab DOM
    regionTabsSig=sig;
    ct.innerHTML=h;
  }

  function selectRegion(r) {
    activeRegion=r;
    document.querySelectorAll('.region-tab').forEach(function(t){t.classList.remove('active');});
    var tab=document.querySelector('.region-tab[data-region="'+r+'"]');
    if(tab)tab.classList.add('active');
    applyFilter();
  }

  var searchTimer = null;
  function onSearch() {
    var v=document.getElementById('indexSearchInput').value.trim();
    document.getElementById('indexSearchWrap').classList.toggle('has-value', v.length>0);
    if(searchTimer)clearTimeout(searchTimer);
    searchTimer=setTimeout(function(){searchTimer=null;applyFilter();},120);   // 输入防抖，避免每个字符都重建列表
  }
  function clearSearch() {
    document.getElementById('indexSearchInput').value='';
    document.getElementById('indexSearchWrap').classList.remove('has-value');
    if(searchTimer){clearTimeout(searchTimer);searchTimer=null;}
    applyFilter();
  }

  function applyFilter() {
    var sv=document.getElementById('indexSearchInput').value.trim().toLowerCase();
    var f=allCharacters;
    if (activeRegion!=='全部') f=f.filter(function(c){return c.region===activeRegion;});
    if (sv) f=f.filter(function(c){return (c.university||'').toLowerCase().indexOf(sv)!==-1||(c.name||'').toLowerCase().indexOf(sv)!==-1;});
    renderGrid(f);
    if(exportMode)updateExportButtons();
  }

  function cardHTML(c, gIdx) {
    var gc=c.gender==='男'?'male':c.gender==='女'?'female':'other';
    var st=c.status||'存在';
    var sb=st!=='存在'?'<span class="status-badge'+(st==='普通人'?' ordinary':'')+' perished">'+st+'</span>':'';
    var cx=st==='已消逝'?' perished':st==='普通人'?' ordinary':'';
    var t=c.setting||'';
    var tp=t.length>80?t.substring(0,80)+'…':t;
    var ni=listImageRefs(c);
    var ic=ni.length, cu=ni[0]||'';
    var cv=cardThumbOf(c)||cu;   // 优先派生缩略图；缺失时回退原图（行为不变）
    var ph='';
    if(cu&&cu.trim()!==''){
      var bd=ic>1?'<span style="position:absolute;right:2px;bottom:2px;background:rgba(0,0,0,0.65);color:#fff;font-size:10px;padding:1px 4px;border-radius:7px;line-height:1.3;">共'+ic+'张</span>':'';
      ph='<div style="flex-shrink:0;width:var(--card-thumb-w,88px);position:relative;align-self:stretch;margin-right:4px;margin-top:4px;min-height:var(--card-thumb-h,64px);"><div style="width:100%;height:100%;border-radius:4px;overflow:hidden;border:1px solid var(--border);background:#f8f9fa;">'+(safeImageSrc(cv)?'<img src="'+safeImageSrc(cv)+'" alt="'+esc(c.name)+'" loading="lazy" style="width:100%;height:100%;object-fit:cover;">':imageRepairHint())+'</div>'+bd+'</div>';
    }
    var tf='';
    if(c.alias) tf+='<div class="field-row"><span class="field-label">别名</span><span class="field-value">'+esc(c.alias)+'</span></div>';
    if(c.height) tf+='<div class="field-row"><span class="field-label">身高</span><span class="field-value">'+esc(c.height)+'</span></div>';
    if(c.birthday) tf+='<div class="field-row"><span class="field-label">生日</span><span class="field-value">'+esc(c.birthday)+'</span></div>';
    var ec=selectedIds.has(c.id)?'checked':'';
    var es=selectedIds.has(c.id)?' selected':'';
    return '<div class="card'+cx+es+'" data-drag-id="'+c.id+'" data-drag-idx="'+(gIdx!==undefined?gIdx:0)+'" onclick="VM.index.handleCardClick('+c.id+')">'+
      '<input type="checkbox" class="card-check" '+ec+' onclick="event.stopPropagation();VM.index.toggleCardSelect('+c.id+',this.checked)" title="选择导出">'+
      '<div style="display:flex;gap:10px;align-items:stretch;"><div style="flex:1;min-width:0;"><div class="card-header">'+
      '<button class="sort-btn" title="上移" onclick="event.stopPropagation();VM.index.moveCharUp('+c.id+');return false;">↑</button>'+
      '<button class="sort-btn" title="下移" onclick="event.stopPropagation();VM.index.moveCharDown('+c.id+');return false;">↓</button>'+
      '<span class="card-name">'+esc(c.name)+'</span>'+(c.university?'<span class="uni-tag">'+esc(c.university)+'</span>':'')+(c.gender?'<span class="gender-badge '+gc+'">'+esc(c.gender)+'</span>':'')+sb+
      '</div><div class="card-fields">'+tf+'</div></div>'+ph+'</div>'+
      (tp?'<div class="setting-preview">'+esc(tp)+'</div>':'')+
      '<div class="card-actions"><button class="btn-action" onclick="event.stopPropagation();VM.index.openEditModal('+c.id+')">编辑</button><button class="btn-action danger" onclick="event.stopPropagation();VM.index.openDeleteModal('+c.id+',\''+esc(c.name)+'\')">删除</button></div></div>';
  }

  // 卡片签名：覆盖 cardHTML 用到的全部字段，签名相同就不重建该节点。
  function cardSig(c, gIdx) {
    var imgs = listImageRefs(c);
    var imgSig = '';
    for (var i = 0; i < imgs.length; i++) imgSig += imageRefSig(imgs[i]) + '|';
    return [c.id, gIdx, c.name, c.alias, c.university, c.region, c.gender, c.status, c.height, c.birthday,
      c.setting, c.appearance, c.identity_period, c.birth_time, c.naming_rationale,
      imgSig, imageRefSig(cardThumbOf(c)), (exportMode && selectedIds.has(c.id)) ? 'sel' : ''].join('\u0001');
  }

  function renderGrid(chars) {
    var grid=document.getElementById('charGrid');
    var empty=document.getElementById('indexEmptyState');
    var nr=document.getElementById('indexNoResult');
    var cnt=document.getElementById('charCount');
    var sv=document.getElementById('indexSearchInput').value.trim();
    cnt.textContent=(sv||activeRegion!=='全部')?chars.length+'/'+allCharacters.length:allCharacters.length;
    if(allCharacters.length===0){renderKeyedList(grid,[]);empty.style.display='block';nr.style.display='none';return;}
    empty.style.display='none';
    if(chars.length===0&&(sv||activeRegion!=='全部')){renderKeyedList(grid,[]);nr.style.display='block';return;}
    nr.style.display='none';
    var im={};
    for(var i=0;i<allCharacters.length;i++){im[allCharacters[i].id]=i;}
    var items=[];
    function pushCard(c){
      items.push({key:'c:'+c.id,sig:cardSig(c,im[c.id]),html:(function(c){return function(){return cardHTML(c,im[c.id]);};})(c)});
    }
    if(activeRegion==='全部'&&!sv){
      var g=groupByRegion(chars);
      var ord=Object.entries(g).filter(function(e){return e[1].length>0;}).sort(function(a,b){return b[1].length-a[1].length;}).map(function(e){return e[0];});
      for(var k=0;k<ord.length;k++){
        var r=ord[k];
        items.push({key:'d:'+r,sig:'d'+r+g[r].length,html:(function(r,len){return function(){return '<div class="region-divider">'+esc(r)+' · '+len+'位</div>';};})(r,g[r].length)});
        g[r].forEach(pushCard);
      }
    } else {
      chars.forEach(pushCard);
    }
    renderKeyedList(grid,items);
  }

  // ---- 首图缩略图 backfill（D004）----
  // 异步、分批、不阻塞首屏：等首屏渲染完成后再逐张生成，批次间让出主线程。
  // 期间卡片回退原图（行为不变）；只处理“有首图、缺首图缩略图”的角色，且只生成首图。
  var thumbBackfill = { running: false, revision: -1, loading: false };

  function thumbBackfillCandidates() {
    var out = [];
    for (var i = 0; i < allCharacters.length; i++) {
      var c = allCharacters[i];
      if (cardThumbOf(c)) continue;
      // img:// 引用也要纳入：它的卡片 src 指向的是**原图**（引用很短，投影直接给卡片），
      // 不生成缩略图就会让每张卡片都加载整张原图，长列表下解码内存会炸 —— 正是本次要治的病。
      if (/^data:image\//i.test(listImageRefs(c)[0] || '') || isImageRef(listImageRefs(c)[0])) out.push(c);
    }
    return out;
  }

  function scheduleThumbBackfill() {
    if (thumbBackfill.running) return;
    // 数据还没加载过（如"同步完直接点补缩略图"、冷启动未进列表）→ 先拉一遍再排队。
    // 拉取是幂等的（loadCharacters 内部按 revision 去重），这里只负责把数据准备好。
    if (!allCharacters || allCharacters.length === 0) {
      if (thumbBackfill.loading) return;
      thumbBackfill.loading = true;
      Promise.resolve(loadCharacters()).then(function () {
        thumbBackfill.loading = false;
        scheduleThumbBackfill();
      }).catch(function () { thumbBackfill.loading = false; });
      return;
    }
    var queue = thumbBackfillCandidates();
    if (queue.length === 0) return;
    thumbBackfill.running = true;
    thumbBackfill.revision = window.appDataRevision || 0;
    setTimeout(function () { runThumbBatch(queue, 0); }, 300);   // 首屏先画出来再开工
  }

  // 同步进行中避让：`_syncInFlight` 是 sync.js 的顶层 let（跨脚本全局词法绑定，不在 window 上），
  // 用防御式引用；取不到就当作“未同步中”，正确性由 updateThumb 的原子读-改-写兜底。
  function syncBusy() {
    try { return (typeof _syncInFlight !== 'undefined') && !!_syncInFlight; } catch (e) { return false; }
  }
  var THUMB_SYNC_WAIT_MS = 250, THUMB_SYNC_MAX_WAIT = 40;   // 最多让路约 10s，避免同步异常时无限等待

  function runThumbBatch(queue, index, waited) {
    // 数据版本变了（写入/同步）：放弃本轮，避免把陈旧记录写回。
    if ((window.appDataRevision || 0) !== thumbBackfill.revision) { thumbBackfill.running = false; return; }
    if (index >= queue.length) { thumbBackfill.running = false; return; }
    // 页面已不可见（切后台/退出）：立刻停下解码与写库。
    // 应用退到后台后 WebView 仍会跑定时器，这里不停就会在"用户以为已经退出"的时候
    // 继续 createImageBitmap 解码原图 + 写 IndexedDB，正好和退出备份撞在一起把内存顶爆。
    // 未生成的首图缩略图不丢，下次进入时 scheduleThumbBackfill 会重新排队。
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      thumbBackfill.running = false;
      return;
    }
    if (syncBusy() && (waited || 0) < THUMB_SYNC_MAX_WAIT) {
      setTimeout(function () { runThumbBatch(queue, index, (waited || 0) + 1); }, THUMB_SYNC_WAIT_MS);
      return;
    }
    var c = queue[index];
    var ref = listImageRefs(c)[0] || '';
    makeCardThumb(ref).then(function (thumb) {
      if (!thumb || (window.appDataRevision || 0) !== thumbBackfill.revision) return;
      // 原子读-改-写：只改 thumbs，且仅当记录当前首图未变；绝不整条覆盖（否则会回退并发同步/编辑）。
      return charDB.updateThumb(c.id, ref, thumb).then(function (result) {
        if (result === 'ok') { c.thumbs = [thumb]; scheduleThumbApply(); }
      });
    }).catch(function () { /* 单张失败不打断，卡片继续用原图 */ }).then(function () {
      setTimeout(function () { runThumbBatch(queue, index + 1, 0); }, 16);   // 批次间让出主线程
    });
  }

  // 缩略图批量刷新：applyFilter() 是**全量重建**（82 张卡片全在 DOM 里），
  // 每生成一张就刷一次 = 82 次全量重排，能在中低端机上肉眼可见地卡。
  // 攒到一批（或补图全部结束）再刷一次，视觉上仍是"陆续出现"，开销降一个量级。
  var thumbApplyTimer = null;
  function scheduleThumbApply() {
    if (thumbApplyTimer) return;
    thumbApplyTimer = setTimeout(function () {
      thumbApplyTimer = null;
      try { applyFilter(); } catch (e) {}
    }, 240);
  }

  var navigationLoad = null;
  function loadCharacters(force) {
    var revision = window.appDataRevision || 0;
    // 未变更返回：同版本数据已经加载过，直接沿用内存数据与现有 DOM。
    if (!force && loadedRevision === revision) {
      document.getElementById('indexLoadingState').style.display = 'none';
      return;
    }
    if (!force && loadingRevision === revision) return navigationLoad;   // 同版本请求已在途
    loadingRevision = revision;
    var generation = ++loadGeneration;
    // P06：列表只需要"列表字段 + 首图缩略图 + 图数"，显式请求轻量投影。
    return navigationLoad = fetch(API + '?projection=list').then(function(r){return r.json();}).then(function(data){
      if (generation !== loadGeneration || revision !== (window.appDataRevision || 0)) return;
      loadingRevision = -1;
      allCharacters = data;
      loadedRevision = revision;
      _putSharedCharacters(allCharacters, revision, 'list');
      document.getElementById('indexLoadingState').style.display = 'none';
      buildRegionTabs();
      applyFilter();
      scheduleThumbBackfill();   // 首屏已渲染，异步补首图缩略图
    }).catch(function(){
      if (generation !== loadGeneration || revision !== (window.appDataRevision || 0)) return;
      loadingRevision = -1;
      document.getElementById('indexLoadingState').style.display='none';
      if(loadedRevision !== revision)showToast('加载失败，请确认后端已启动','error');
    });
  }

  function openCreateModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('indexModalOverlay', function () { return openCreateModal(); });
    document.getElementById('indexModalTitle').textContent='添加新角色';
    document.getElementById('indexSubmitBtn').textContent='确认添加';
    document.getElementById('indexEditId').value='';
    document.getElementById('indexCharForm').reset();
    resetImageUpload();
    document.getElementById('indexModalOverlay').classList.add('active');
    editBaseline = editSignature();
  }

  function openEditModal(id) {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('indexModalOverlay', function () { return openEditModal(id); });
    var navigationToken = AppNavigation.token();
    return fetch(API+'/'+id).then(function(r){if (!r.ok) throw new Error("内容不存在"); return r.json();}).then(function(c){
      if (!AppNavigation.isCurrent(navigationToken)) return;
      document.getElementById('indexModalTitle').textContent='编辑角色';
      document.getElementById('indexSubmitBtn').textContent='保存修改';
      document.getElementById('indexEditId').value=c.id;
      document.getElementById('indexName').value=c.name;
      document.getElementById('indexAlias').value=c.alias||'';
      document.getElementById('indexUniversity').value=c.university||'';
      document.getElementById('indexRegion').value=c.region||'';
      document.getElementById('indexNamingRationale').value=c.naming_rationale||'';
      document.getElementById('indexHeight').value=c.height||'';
      document.getElementById('indexGender').value=c.gender||'';
      document.getElementById('indexBirthday').value=c.birthday||'';
      document.getElementById('indexAppearance').value=c.appearance||'';
      document.getElementById('indexIdentityPeriod').value=c.identity_period||'';
      document.getElementById('indexBirthTime').value=c.birth_time||'';
      document.getElementById('indexBirthplace').value=c.birthplace||'';
      document.getElementById('indexStatus').value=c.status||'存在';
      document.getElementById('indexSetting').value=c.setting||'';
      resetImageUpload();
      currentImageUrls=normalizeImages(c);
      currentFaceCrop=c.face_crop||'';
      renderImagePreview();
      document.getElementById('indexModalOverlay').classList.add('active');
      editBaseline = editSignature();
    });
  }


  function doSubmitFinal(editId, data) {
    // currentImageUrls 已含新图上传后的完整顺序？—— 否：新图 URL 在 data.newUrls，
    // 这里把它拼到 currentImageUrls 之后，与 renderImagePreview 的下标口径一致。
    var allImages=currentImageUrls.concat(data.newUrls||[]);
    if(allImages.length>0){data.images=allImages;data.image_url=allImages[0];}
    else{data.images=[];data.image_url='';}
    // 取脸参数：下标基于 allImages；取脸图已被删除或越界则清空。
    var fc = window.FaceCrop ? FaceCrop.parse(currentFaceCrop) : null;
    if (fc && fc.img < allImages.length) data.face_crop = FaceCrop.stringify(fc);
    else data.face_crop = '';
    delete data.newUrls;
    // 首图变了才清派生缩略图：api-shim 的 PUT 会合并旧记录，不清会留下陈旧缩略图；
    // 首图没变则保留，避免只改文字字段时卡片短暂回退原图。
    if(editId){
      var prev=null;
      for(var pi=0;pi<allCharacters.length;pi++){if(String(allCharacters[pi].id)===String(editId)){prev=allCharacters[pi];break;}}
      // 首图是否变化用 O(1) 签名比较：投影记录带 firstRefSig，完整记录回退到现算（P06）。
      if(prev){
        var prevSig=prev.firstRefSig||imageRefSig(normalizeImages(prev)[0]||'');
        if(prevSig!==imageRefSig(allImages[0]||''))data.thumbs=[];
      }
    }
    var url=editId?API+'/'+editId:API;
    var method=editId?'PUT':'POST';
    return fetch(url,{method:method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}).then(function(r){
      if(!r.ok)throw new Error();
      markAppDataChanged();
      showToast(editId?'已更新':'已创建','success');
      return closeModal();
    });
  }

  function submitForm(e) {
    e.preventDefault();
    return AppNavigation.save(async function () {
      var form=document.getElementById('indexCharForm');
      if(!form.checkValidity()){form.reportValidity();showToast('请填写完整后再返回，或点取消放弃修改','error');return false;}
      var editId=document.getElementById('indexEditId').value;
      var data={
        name:document.getElementById('indexName').value.trim(),
        alias:document.getElementById('indexAlias').value.trim(),
        university:document.getElementById('indexUniversity').value.trim(),
        region:document.getElementById('indexRegion').value.trim(),
        naming_rationale:document.getElementById('indexNamingRationale').value.trim(),
        height:document.getElementById('indexHeight').value.trim(),
        gender:document.getElementById('indexGender').value,
        birthday:document.getElementById('indexBirthday').value.trim(),
        appearance:document.getElementById('indexAppearance').value.trim(),
        identity_period:document.getElementById('indexIdentityPeriod').value.trim(),
        birth_time:document.getElementById('indexBirthTime').value.trim(),
        birthplace:document.getElementById('indexBirthplace').value.trim(),
        status:document.getElementById('indexStatus').value,
        setting:document.getElementById('indexSetting').value.trim(),
      };
      if(currentImageFiles.length===0)return doSubmitFinal(editId,data);
      data.newUrls = await Promise.all(currentImageFiles.map(async function (item) {
        var fd = new FormData(); fd.append('file', item.file);
        var response = await fetch('/api/images/upload', { method: 'POST', body: fd });
        if (!response.ok) throw new Error('图片上传失败，请重试');
        return (await response.json()).image_url;
      }));
      return doSubmitFinal(editId, data);
    });
  }

  function openDeleteModal(id,name) {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('indexDeleteOverlay', function () { return openDeleteModal(id,name); });
    deleteTargetId=id;
    document.getElementById('indexDeleteName').textContent=name;
    document.getElementById('indexDeleteOverlay').classList.add('active');
  }
  function closeDeleteModal(){
    if (!AppNavigation.isInternal()) return AppNavigation.close('indexDeleteOverlay');document.getElementById('indexDeleteOverlay').classList.remove('active');deleteTargetId=null;}
  function confirmDelete(){
    if(!deleteTargetId)return;
    fetch(API+'/'+deleteTargetId,{method:'DELETE'}).then(function(){
      closeDeleteModal();markAppDataChanged();loadCharacters();showToast('已移入回收站','success');
    }).catch(function(){showToast('删除失败','error');});
  }
  function closeModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('indexModalOverlay');
    document.getElementById('indexModalOverlay').classList.remove('active');
    resetImageUpload();
  }

  function editSignature() {
    return formNavigationSignature('indexCharForm', [currentImageUrls.map(imageRefSig), currentImageFiles.map(function (item) { return [item.file.name, item.file.size]; }), currentFaceCrop]);
  }
  function closeModalAutoSave() {
    if (AppNavigation.isBusy()) return;
    if (editSignature() === editBaseline) return closeModal();
    return submitForm({ preventDefault: function () {} });
  }

  function cancelEdit() {
    if (!AppNavigation.isBusy()) return closeModal();
  }
  window.cancelEditIndex = cancelEdit;
  window.closeModalAutoSaveIndex = closeModalAutoSave;

  function openDetailModal(id){
    if (!AppNavigation.isInternal()) return AppNavigation.enter('indexDetailOverlay', function () { return openDetailModal(id); });
    var navigationToken = AppNavigation.token();
    return fetch(API+'/'+id).then(function(r){if (!r.ok) throw new Error("内容不存在"); return r.json();}).then(function(c){
      if (!AppNavigation.isCurrent(navigationToken)) return;
      detailCharId=c.id;
      document.getElementById('indexDetailName').textContent=c.name;
      detailImages=normalizeImages(c);detailImageIdx=0;
      _detailThumbs=Array.isArray(c.thumbs)?c.thumbs:[];   // 详情页小图条也走缩略图（42px，不必用原图）
      renderDetailImage();
      var body='';
      if(c.university)body+=detailSection('代表高校',c.university);
      if(c.alias)body+=detailSection('别名',c.alias);
      if(c.region)body+=detailSection('地区',c.region);
      if(c.birthplace)body+=detailSection('诞生地',c.birthplace);
      var st=c.status||'存在';
      if(st!=='存在')body+=detailSection('存在状态',st);
      body+='<div class="detail-info-row">';
      if(c.height)body+=detailSection('身高',c.height);
      if(c.gender)body+=detailSection('性别',c.gender);
      body+='</div>';
      // 生日是自由文本，长起来能到几十字（如"10月8日，非常巧的和中国航天事业创建纪念日是同一天！"）。
      // 放进上面那个两列网格会被挤在半屏 174px 里折成 3 行、断点还落在词中间 —— 单独占整行。
      if(c.birthday)body+=detailSection('生日',c.birthday);
      if(c.appearance)body+=detailSection('外貌',c.appearance);
      if(c.identity_period)body+=detailSection('身份存在时间',c.identity_period);
      if(c.birth_time)body+=detailSection('诞生时间',c.birth_time);
      if(c.naming_rationale)body+=detailSection('取名依据',c.naming_rationale);
      if(c.setting)body+=detailSection('设定',c.setting);
      document.getElementById('indexDetailBody').innerHTML=body;
      document.getElementById('indexDetailOverlay').classList.add('active');
    });
  }

  function detailSection(label,value){return '<div class="detail-section"><div class="detail-label">'+label+'</div><div class="detail-value">'+esc(value)+'</div></div>';}
  function closeDetailModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('indexDetailOverlay');
    document.getElementById('indexDetailOverlay').classList.remove('active');
    detailCharId = null; detailImages = []; _detailView = null; _detailThumbs = [];
    document.getElementById('indexDetailImage').innerHTML = '';
  }
  function detailEdit() {
    var id = detailCharId;
    if (id) return AppNavigation.enter('indexModalOverlay', function () {
      document.getElementById('indexDetailOverlay').classList.remove('active');
      return openEditModal(id);
    });
  }

  // 导出
  function updateExportButtons(){
    var btn=document.getElementById('indexConfirmExportBtn');
    if(!btn)return;
    btn.disabled=selectedIds.size===0;
    btn.textContent=selectedIds.size>0?'确认导出 ('+selectedIds.size+')':'确认导出';
  }
  function enterExportMode(){if (!AppNavigation.isInternal()) return AppNavigation.enter('indexExportMode', enterExportMode);exportMode=true;selectedIds.clear();document.body.classList.add('export-mode');applyFilter();}
  function cancelExport(){if (!AppNavigation.isInternal()) return AppNavigation.close('indexExportMode');exportMode=false;selectedIds.clear();document.body.classList.remove('export-mode');applyFilter();}
  function handleCardClick(id){
    if(exportMode){
      var cb=document.querySelector('#charGrid .card[data-drag-id="'+id+'"] .card-check');
      if(cb){cb.checked=!cb.checked;toggleCardSelect(id,cb.checked);}
      return;
    }
    openDetailModal(id);
  }
  function toggleCardSelect(id,checked){
    if(checked)selectedIds.add(id);else selectedIds.delete(id);
    var card=document.querySelector('#charGrid .card[data-drag-id="'+id+'"]');
    if(card)card.classList.toggle('selected',checked);
    updateExportButtons();
  }
  // 只把勾选态刷到已有 DOM 上，不整表重建：卡片含 base64 缩略图，全选时重建会明显卡顿。
  function syncSelectionToDom(){
    document.querySelectorAll('#charGrid .card[data-drag-id]').forEach(function(card){
      var on=selectedIds.has(parseInt(card.dataset.dragId,10));
      card.classList.toggle('selected',on);
      var cb=card.querySelector('.card-check');if(cb)cb.checked=on;
    });
    updateExportButtons();
  }
  function toggleSelectAll(){
    var cards=document.querySelectorAll('#charGrid .card[data-drag-id]');
    if(cards.length===0)return;
    var vi=[];cards.forEach(function(c){vi.push(parseInt(c.dataset.dragId,10));});
    var as=vi.every(function(id){return selectedIds.has(id);});
    if(as){vi.forEach(function(id){selectedIds.delete(id);});}
    else{vi.forEach(function(id){selectedIds.add(id);});}
    syncSelectionToDom();
  }
  function confirmExport(){
    if(selectedIds.size===0)return;
    var sel=allCharacters.filter(function(c){return selectedIds.has(c.id);});
    var ed=sel.map(mapCharExport);
    var js=JSON.stringify(ed,null,2);
    var fn='高校拟人OC_'+sel.length+'位角色_'+new Date().toISOString().slice(0,10)+'.json';
    saveExportFile(js,fn,'已导出 '+sel.length+' 位角色');
    cancelExport();
  }

  // 触控拖拽
  var td=false,tdEl=null,tdGhost=null,tdIdx=-1;
  var tdSY=0,tdSX=0,tdCY=0,tdTimer=null,tdList=null;

  function tdCreateGhost(){
    if(!tdEl)return;
    var r=tdEl.getBoundingClientRect();
    tdGhost=tdEl.cloneNode(true);
    tdGhost.style.cssText='position:fixed;z-index:9999;width:'+r.width+'px;left:'+r.left+'px;top:'+(tdCY-r.height/2)+'px;opacity:0.94;transform:scale(1.03);box-shadow:0 8px 28px rgba(0,0,0,.2);pointer-events:none;transition:none;border-radius:12px;background:#fffef9;';
    var h=tdGhost.querySelector('.drag-handle');if(h)h.remove();
    document.body.appendChild(tdGhost);
    tdEl.classList.add('dragging');
  }

  function tdFindTarget(y){
    var bi=tdIdx,bd=Infinity;
    tdList.querySelectorAll('[data-drag-id]:not(.dragging)').forEach(function(item){
      var r=item.getBoundingClientRect(),mid=r.top+r.height/2,d=Math.abs(y-mid);
      if(d<bd){bd=d;bi=parseInt(item.dataset.dragIdx);}
    });
    return bd<40?bi:tdIdx;
  }

  function tdSwap(a,b){if(a===b)return;var i=allCharacters.splice(a,1)[0];allCharacters.splice(b,0,i);}

  function initTouchDrag(){
    tdList=document.getElementById('charGrid');
    if(!tdList)return;
    tdList.addEventListener('touchstart',function(e){
      var h=e.target.closest('.drag-handle');if(!h)return;
      var c=h.closest('[data-drag-id]');if(!c)return;
      tdEl=c;tdIdx=parseInt(c.dataset.dragIdx);
      tdSX=e.touches[0].clientX;tdSY=e.touches[0].clientY;tdCY=tdSY;
      tdTimer=setTimeout(function(){td=true;tdCreateGhost();if(navigator.vibrate)navigator.vibrate(10);},400);
    },{passive:false});
    tdList.addEventListener('touchmove',function(e){
      if(!td){
        if(tdTimer&&(Math.abs(e.touches[0].clientY-tdSY)>8||Math.abs(e.touches[0].clientX-tdSX)>8)){clearTimeout(tdTimer);tdTimer=null;tdEl=null;tdIdx=-1;}
        return;
      }
      e.preventDefault();
      tdCY=e.touches[0].clientY;
      if(tdGhost)tdGhost.style.top=(tdCY-tdGhost.offsetHeight/2)+'px';
      var edge=70;
      if(tdCY<edge)window.scrollBy(0,-6);
      else if(tdCY>window.innerHeight-edge)window.scrollBy(0,6);
      var ni=tdFindTarget(tdCY);
      if(ni!==tdIdx){tdSwap(tdIdx,ni);tdIdx=ni;applyFilter();
        var nc=tdList.querySelector('[data-drag-idx="'+tdIdx+'"]');
        if(nc){tdEl=nc;tdEl.classList.add('dragging');}
        if(tdGhost){tdGhost.remove();tdCreateGhost();}
      }
    },{passive:false});
    tdList.addEventListener('touchend',tdEndDrag);tdList.addEventListener('touchcancel',tdEndDrag);
  }

  function tdEndDrag(){
    clearTimeout(tdTimer);tdTimer=null;
    if(td){td=false;if(tdGhost){tdGhost.remove();tdGhost=null;}if(tdEl){tdEl.classList.remove('dragging');tdEl=null;}saveCharOrder();applyFilter();}
    tdEl=null;tdIdx=-1;
  }

  function saveCharOrder() {
    fetch(API + '/reorder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: allCharacters.map(function(c, i) { return { id: c.id, sort_order: i }; }) }) }).catch(function() {});
    markAppDataChanged();   // 顺序已变：其它视图下次进入时重新取数据
  }

  function moveCharUp(id){
    var idx=allCharacters.findIndex(function(c){return c.id===id;});
    if(idx<=0)return;
    var t=allCharacters[idx-1];allCharacters[idx-1]=allCharacters[idx];allCharacters[idx]=t;
    saveCharOrder();applyFilter();
  }
  function moveCharDown(id){
    var idx=allCharacters.findIndex(function(c){return c.id===id;});
    if(idx<0||idx>=allCharacters.length-1)return;
    var t=allCharacters[idx+1];allCharacters[idx+1]=allCharacters[idx];allCharacters[idx]=t;
    saveCharOrder();applyFilter();
  }

  document.getElementById('indexDeleteOverlay').addEventListener('click',function(e){if(e.target===this)closeDeleteModal();});
  document.getElementById('indexDetailOverlay').addEventListener('click',function(e){if(e.target===this)closeDetailModal();});

  function init(){initTouchDrag();return loadCharacters();}

  AppNavigation.register('indexDetailOverlay', {
    capture: function () { return { id: detailCharId, image: detailImageIdx }; },
    restore: function (state) { return openDetailModal(state.id).then(function () { detailImageGo(state.image); }); }, dispose: closeDetailModal
  });
  AppNavigation.register('indexModalOverlay', { dispose: closeModal, back: closeModalAutoSave });
  AppNavigation.register('indexDeleteOverlay', { dispose: closeDeleteModal });
  AppNavigation.register('indexExportMode', { isOpen: function () { return currentView === 'index' && exportMode; }, dispose: cancelExport });
  function captureNavigation() { return { region: activeRegion, search: document.getElementById('indexSearchInput').value, exporting: exportMode, selected: Array.from(selectedIds) }; }
  function restoreNavigation(state) {
    if (state) { activeRegion = state.region; document.getElementById('indexSearchInput').value = state.search; exportMode = state.exporting; selectedIds = new Set(state.selected); }
    return Promise.resolve(loadCharacters()).then(function () { selectRegion(activeRegion); onSearch(); document.body.classList.toggle('export-mode', exportMode); });
  }
  return {
    captureNavigation: captureNavigation, restoreNavigation: restoreNavigation,
    init:init, refresh:loadCharacters,
    onSearch:onSearch, clearSearch:clearSearch, selectRegion:selectRegion,
    openCreateModal:openCreateModal, openEditModal:openEditModal, submitForm:submitForm,
    openDeleteModal:openDeleteModal, closeDeleteModal:closeDeleteModal, confirmDelete:confirmDelete,
    closeModal:closeModal, closeDetailModal:closeDetailModal, detailEdit:detailEdit,
    // 供统计页榜单直接打开某角色详情（统计页 → 角色卡片）
    openDetailModal:openDetailModal,
    handleImageUpload:handleImageUpload, removeImageItem:removeImageItem, detailImageGo:detailImageGo, detailImageStep:detailImageStep,
    cropImageFace:cropImageFace,
    handleCardClick:handleCardClick,
    enterExportMode:enterExportMode, cancelExport:cancelExport,
    toggleCardSelect:toggleCardSelect, toggleSelectAll:toggleSelectAll, confirmExport:confirmExport,
    moveCharUp:moveCharUp, moveCharDown:moveCharDown,
    // 供同步完成后立刻补缩略图（见 sync.js）：把"打开列表页才生成"提前到"同步完就生成"，
    // 这样用户同步完第一次进列表，thumbs[] 已就绪，不必先用原图跑一遍。
    backfillThumbs:function(){ try { scheduleThumbBackfill(); } catch(e){} }
  };
})();

// ======================== 世界设定 ========================
VM.worldview = (function() {
  var API = '/api/world-buildings';
  var MAIN_CATS = ['意识体世界设定', '人物背景故事'];
  var allEntries = [];
  var activeMainCategory = '意识体世界设定';
  var activeCategory = '全部';
  var deleteTargetId = null;
  var detailEntryId = null;
  var editBaseline = "";
  var selectedIds = new Set();
  var exportMode = false;

  var loadGeneration = 0;
  var loadedKey = null;    // "大类@数据版本"：同一版本同一大类返回时不重新查询/重绘
  var loadingKey = null;

  // 触控拖拽
  var _tdEnabled = false, _tdEl = null, _tdGhost = null, _tdIdx = -1;
  var _tdStartY = 0, _tdStartX = 0, _tdCurY = 0, _tdTimer = null, _tdListEl = null;

  var navigationLoad = null;
  function loadEntries(force) {
    var revision = window.appDataRevision || 0;
    var key = activeMainCategory + '@' + revision;
    if (!force && loadedKey === key) {
      document.getElementById('worldLoadingState').style.display = 'none';
      return;
    }
    if (!force && loadingKey === key) return navigationLoad;
    loadingKey = key;
    var generation = ++loadGeneration;
    var q = activeMainCategory ? '?main_category=' + encodeURIComponent(activeMainCategory) : '';
    return navigationLoad = fetch(API + q).then(function(r) { return r.json(); }).then(function(data) {
      if (generation !== loadGeneration || revision !== (window.appDataRevision || 0)) return;
      loadingKey = null;
      allEntries = data;
      loadedKey = key;
      document.getElementById('worldLoadingState').style.display = 'none';
      var currentIds = new Set();
      allEntries.forEach(function(e) { currentIds.add(e.id); });
      selectedIds.forEach(function(id) { if (!currentIds.has(id)) selectedIds.delete(id); });
      buildCatTabs();
      applyFilter();
      updateEmptyText();
    }).catch(function() {
      if (generation !== loadGeneration || revision !== (window.appDataRevision || 0)) return;
      loadingKey = null;
      document.getElementById('worldLoadingState').style.display = 'none';
      if (loadedKey !== key) showToast('加载失败', 'error');
    });
  }

  function updateEmptyText() {
    document.getElementById('worldEmptyText').textContent = (activeMainCategory === '人物背景故事') ? '还没有人物背景故事' : '还没有世界设定';
  }

  function selectMainCategory(mainCat) {
    activeMainCategory = mainCat;
    activeCategory = '全部';
    document.querySelectorAll('#view-worldview .main-cat-tab').forEach(function(t) { t.classList.remove('active'); });
    var tab = document.querySelector('#view-worldview .main-cat-tab[data-main="' + mainCat + '"]');
    if (tab) tab.classList.add('active');
    document.getElementById('worldSearchInput').value = '';
    document.getElementById('worldSearchWrap').classList.remove('has-value');
    // 分类标签页对所有大类都显示（人物背景故事分「单人 / 多人」）
    document.getElementById('catTabs').style.display = '';
    return loadEntries();
  }

  function buildCatTabs() {
    var container = document.getElementById('catTabs');
    var groups = {};
    for (var i = 0; i < allEntries.length; i++) {
      var e = allEntries[i];
      var cat = e.category || '未分类';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(e);
    }
    var ordered = Object.entries(groups).sort(function(a, b) { return b[1].length - a[1].length; });
    var html = '<button class="cat-tab active" data-cat="全部" onclick="VM.worldview.selectCategory(\'全部\')">全部<span class="tab-count">' + allEntries.length + '</span></button>';
    for (var i = 0; i < ordered.length; i++) {
      var cat = ordered[i][0], list = ordered[i][1];
      html += '<button class="cat-tab" data-cat="' + esc(cat) + '" onclick="VM.worldview.selectCategory(\'' + esc(cat) + '\')">' + esc(cat) + '<span class="tab-count">' + list.length + '</span></button>';
    }
    container.innerHTML = html;
    var dl = document.getElementById('worldCatList');
    if (dl) dl.innerHTML = ordered.map(function(e) { return '<option value="' + esc(e[0]) + '">'; }).join('');
    if (categoryCombo) categoryCombo.refresh();
  }

  function selectCategory(cat) {
    activeCategory = cat;
    document.querySelectorAll('#view-worldview .cat-tab').forEach(function(t) { t.classList.remove('active'); });
    var tab = document.querySelector('#view-worldview .cat-tab[data-cat="' + cat + '"]');
    if (tab) tab.classList.add('active');
    applyFilter();
  }

  var searchTimer = null;
  function onSearch() {
    var val = document.getElementById('worldSearchInput').value.trim();
    document.getElementById('worldSearchWrap').classList.toggle('has-value', val.length > 0);
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function() { searchTimer = null; applyFilter(); }, 120);   // 输入防抖
  }

  function clearSearch() {
    document.getElementById('worldSearchInput').value = '';
    document.getElementById('worldSearchWrap').classList.remove('has-value');
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
    applyFilter();
  }

  function applyFilter() {
    var sv = document.getElementById('worldSearchInput').value.trim().toLowerCase();
    var f = allEntries;
    if (activeCategory !== '全部') f = f.filter(function(e) { return e.category === activeCategory; });
    if (sv) f = f.filter(function(e) { return (e.title || '').toLowerCase().indexOf(sv) !== -1 || (e.content || '').toLowerCase().indexOf(sv) !== -1; });
    renderGrid(f);
  }

  // 卡片签名：覆盖 cardHTML 用到的字段与展示状态，签名相同不重建节点。
  function worldCardSig(e, gi) {
    return [e.id, gi, e.title, e.category, e.content, e.main_category, activeMainCategory,
      (exportMode && selectedIds.has(e.id)) ? 'sel' : ''].join('\u0001');
  }

  function renderGrid(entries) {
    var grid = document.getElementById('entryGrid');
    var empty = document.getElementById('worldEmptyState');
    var noResult = document.getElementById('worldNoResult');
    var count = document.getElementById('worldEntryCount');
    var sv = document.getElementById('worldSearchInput').value.trim();
    count.textContent = (sv || activeCategory !== '全部') ? entries.length + '/' + allEntries.length : allEntries.length;
    if (allEntries.length === 0) { renderKeyedList(grid, []); empty.style.display = 'block'; noResult.style.display = 'none'; return; }
    empty.style.display = 'none';
    if (entries.length === 0 && (sv || activeCategory !== '全部')) { renderKeyedList(grid, []); noResult.style.display = 'block'; return; }
    noResult.style.display = 'none';
    var idxMap = {};
    for (var i = 0; i < allEntries.length; i++) idxMap[allEntries[i].id] = i;
    var items = [];
    function pushCard(e) {
      items.push({ key: 'e:' + e.id, sig: worldCardSig(e, idxMap[e.id]), html: (function(e) { return function() { return cardHTML(e, idxMap[e.id]); }; })(e) });
    }
    if (activeCategory === '全部' && !sv) {
      var groups = {};
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var cat = e.category || '未分类';
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push(e);
      }
      var orderedCats = Object.keys(groups).sort(function(a,b){return groups[b].length - groups[a].length;});
      for (var i = 0; i < orderedCats.length; i++) {
        var cat = orderedCats[i], list = groups[cat];
        var groupSig = 'g' + cat + '|' + list.map(function(e) { return worldCardSig(e, idxMap[e.id]); }).join('~');
        items.push({ key: 'g:' + cat, sig: groupSig, html: (function(cat, list) { return function() {
          return '<div class="cat-group"><h3 class="cat-group-title">' + esc(cat) + ' <span class="tab-count">' + list.length + '</span></h3><div class="card-row">' +
            list.map(function(e) { return cardHTML(e, idxMap[e.id]); }).join('') + '</div></div>';
        }; })(cat, list) });
      }
    } else {
      entries.forEach(pushCard);
    }
    renderKeyedList(grid, items);
    if (exportMode) updateExportButtons();
  }

  function cardHTML(e, gi) {
    var ct = e.content || '';
    var preview = ct.length > 120 ? ct.substring(0, 120) + '…' : ct;
    var showCat = !!e.category;
    var ec = selectedIds.has(e.id) ? ' selected' : '';
    var selec = selectedIds.has(e.id) ? ' selected' : '';
    return '<div class="card' + ec + '" data-drag-id="' + e.id + '" data-drag-idx="' + (gi !== undefined ? gi : 0) + '" onclick="VM.worldview.handleCardClick(' + e.id + ')">' +
      '<input type="checkbox" class="card-check" ' + (selectedIds.has(e.id) ? 'checked' : '') + ' onclick="event.stopPropagation();VM.worldview.toggleCardSelect(' + e.id + ',this.checked)" title="选择导出">' +
      '<div class="card-header">' +
      '<button class="sort-btn" title="上移" onclick="event.stopPropagation();VM.worldview.moveWorldUp(' + e.id + ');return false;">↑</button>' +
      '<button class="sort-btn" title="下移" onclick="event.stopPropagation();VM.worldview.moveWorldDown(' + e.id + ');return false;">↓</button>' +
      '<span class="card-title">' + esc(e.title) + '</span>' +
      (showCat ? '<span class="cat-tag">' + esc(e.category) + '</span>' : '') +
      '</div>' +
      (preview ? '<div class="content-preview">' + esc(preview) + '</div>' : '') +
      '<div class="card-actions"><button class="btn-action" onclick="event.stopPropagation();VM.worldview.openEditModal(' + e.id + ')">编辑</button><button class="btn-action danger" onclick="event.stopPropagation();VM.worldview.openDeleteModal(' + e.id + ',\'' + esc(e.title) + '\')">删除</button></div></div>';
  }

  // 分类字段显隐：人物背景故事用「单人/多人」下拉，其余大类用自由文本
  function syncCategoryFields(mainCat, categoryValue) {
    var isBgp = mainCat === '人物背景故事';
    document.getElementById('worldCategoryGroup').style.display = isBgp ? 'none' : '';
    document.getElementById('worldBgpCategoryGroup').style.display = isBgp ? '' : 'none';
    if (isBgp) {
      var sel = document.getElementById('worldBgpCategorySelect');
      sel.value = (categoryValue === '单人' || categoryValue === '多人') ? categoryValue : '单人';
    }
  }

  function openCreateModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('worldModalOverlay', function () { return openCreateModal(); });
    if (categoryCombo) categoryCombo.close();
    document.getElementById('worldModalTitle').textContent = '添加新设定';
    document.getElementById('worldSubmitBtn').textContent = '确认添加';
    document.getElementById('worldEditId').value = '';
    document.getElementById('worldEntryForm').reset();
    document.getElementById('worldMainCategoryInput').value = activeMainCategory;
    syncCategoryFields(activeMainCategory, '');
    document.getElementById('worldModalOverlay').classList.add('active');
    editBaseline = formNavigationSignature('worldEntryForm');
  }

  function openEditModal(id) {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('worldModalOverlay', function () { return openEditModal(id); });
    var navigationToken = AppNavigation.token();
    return fetch(API + '/' + id).then(function(r) { if (!r.ok) throw new Error("内容不存在"); return r.json(); }).then(function(e) {
      if (!AppNavigation.isCurrent(navigationToken)) return;
      if (categoryCombo) categoryCombo.close();
      document.getElementById('worldModalTitle').textContent = '编辑设定';
      document.getElementById('worldSubmitBtn').textContent = '保存修改';
      document.getElementById('worldEditId').value = e.id;
      document.getElementById('worldMainCategoryInput').value = e.main_category || '';
      document.getElementById('worldTitle').value = e.title || '';
      document.getElementById('worldCategoryInput').value = e.category || '';
      document.getElementById('worldContent').value = e.content || '';
      syncCategoryFields(e.main_category || '', e.category || '');
      document.getElementById('worldModalOverlay').classList.add('active');
      editBaseline = formNavigationSignature('worldEntryForm');
    });
  }

  function submitForm(e) {
    e.preventDefault();
    return AppNavigation.save(function () {
      var editId = document.getElementById('worldEditId').value;
      var mainCat = document.getElementById('worldMainCategoryInput').value;
      // 人物背景故事取「单人/多人」下拉值，其余大类取自由文本输入
      var category = (mainCat === '人物背景故事')
        ? document.getElementById('worldBgpCategorySelect').value
        : document.getElementById('worldCategoryInput').value.trim();
      var data = {
        main_category: mainCat,
        title: document.getElementById('worldTitle').value.trim(),
        category: category,
        content: document.getElementById('worldContent').value.trim()
      };
      if (!data.title) { showToast('标题不能为空', 'error'); return; }
      var url = editId ? API + '/' + editId : API;
      var method = editId ? 'PUT' : 'POST';
      return fetch(url, { method: method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).then(function(r) {
        if (!r.ok) throw new Error();
        markAppDataChanged();
        showToast(editId ? '已更新' : '已创建', 'success');
        return closeModal();
      });
    });
  }

  function openDeleteModal(id, name) {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('worldDeleteOverlay', function () { return openDeleteModal(id, name); });
    deleteTargetId = id;
    document.getElementById('worldDeleteName').textContent = name;
    document.getElementById('worldDeleteOverlay').classList.add('active');
  }
  function closeDeleteModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('worldDeleteOverlay'); document.getElementById('worldDeleteOverlay').classList.remove('active'); deleteTargetId = null; }
  function confirmDelete() {
    if (!deleteTargetId) return;
    fetch(API + '/' + deleteTargetId, { method: 'DELETE' }).then(function() {
      closeDeleteModal(); markAppDataChanged(); loadEntries(); showToast('已移入回收站', 'success');
    }).catch(function() { showToast('删除失败', 'error'); });
  }
  function closeModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('worldModalOverlay');
    document.getElementById('worldModalOverlay').classList.remove('active');
  }

  function closeModalAutoSave() {
    if (AppNavigation.isBusy()) return;
    if (formNavigationSignature('worldEntryForm') === editBaseline) return closeModal();
    return submitForm({ preventDefault: function () {} });
  }

  function cancelEdit() { if (!AppNavigation.isBusy()) return closeModal();
  }
  window.cancelEditWorld = cancelEdit;
  window.closeModalAutoSaveWorld = closeModalAutoSave;

  function openDetailModal(id) {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('worldDetailOverlay', function () { return openDetailModal(id); });
    var navigationToken = AppNavigation.token();
    return fetch(API + '/' + id).then(function(r) { if (!r.ok) throw new Error("内容不存在"); return r.json(); }).then(async function(e) {
      if (!AppNavigation.isCurrent(navigationToken)) return;
      if (e.main_category && e.main_category !== activeMainCategory) await selectMainCategory(e.main_category);
      if (!AppNavigation.isCurrent(navigationToken)) return;
      detailEntryId = e.id;
      document.getElementById('worldDetailTitle').textContent = e.title;
      var body = '';
      if (e.category) body += '<div class="detail-section"><div class="detail-label">分类</div><div class="detail-value">' + esc(e.category) + '</div></div>';
      if (e.content) body += '<div class="detail-section"><div class="detail-label">内容</div><div class="detail-value">' + renderContentWithDocLinks(e.content) + '</div></div>';
      document.getElementById('worldDetailBody').innerHTML = body || '<p style="color:var(--text-light);text-align:center;padding:20px;">暂无内容</p>';
      document.getElementById('worldDetailOverlay').classList.add('active');
    });
  }
  function closeDetailModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('worldDetailOverlay');
    document.getElementById('worldDetailOverlay').classList.remove('active');
    detailEntryId = null;
  }
  function detailEdit() {
    var id = detailEntryId;
    if (id) return AppNavigation.enter('worldModalOverlay', function () {
      document.getElementById('worldDetailOverlay').classList.remove('active');
      return openEditModal(id);
    });
  }

  // ====== 文档链接功能 ======
  // 渲染详情内容时把 [[doc:文件名|显示文字]] 或 [[文件名|显示文字]] 转成可点击链接
  function renderContentWithDocLinks(text) {
    if (!text) return '';
    var safe = esc(text);
    // [[doc:文件名|显示文字]] 或 [[文件名|显示文字]]
    safe = safe.replace(/\[\[(?:doc:)?([^|<>\]]+)\|([^\]]*)\]\]/g, function(m, fname, label) {
      return '<a href="#" onclick="VM.worldview.openDocFromLink(\'' + fname.replace(/'/g, "\\'") + '\');return false;" style="color:var(--accent);text-decoration:underline;">' + (label || fname) + '</a>';
    });
    // [[doc:文件名]] 或 [[文件名]]
    safe = safe.replace(/\[\[(?:doc:)?([^<>\]]+)\]\]/g, function(m, fname) {
      return '<a href="#" onclick="VM.worldview.openDocFromLink(\'' + fname.replace(/'/g, "\\'") + '\');return false;" style="color:var(--accent);text-decoration:underline;">' + fname + '</a>';
    });
    return safe;
  }

  // 从链接跳转：切到文档页并打开对应文件。
  // 同时登记「来源条目」，这样用户关掉文档后能回到刚刚那条世界观详情
  // （Android 是单页应用，不走 URL，只能靠内存里传这个标记）。
  function openDocFromLink(fname) {
    return AppNavigation.enter('docViewerOverlay', function () {
      navigateTo('documents');
      return VM.documents.openViewer(encodeURIComponent(fname));
    });
  }

  // 插入文档链接：弹出文档选择器
  function insertDocLink() {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('worldDocLinkOverlay', function () { return insertDocLink(); });
    var body = document.getElementById('worldDocLinkBody');
    body.innerHTML = '<p style="padding:16px;text-align:center;color:var(--text-light);">加载中…</p>';
    document.getElementById('worldDocLinkOverlay').classList.add('active');
    // 从 API 获取文档列表
    fetch('/api/files').then(function(r) { return r.json(); }).then(function(files) {
      if (!files || files.length === 0) {
        body.innerHTML = '<p style="padding:20px;text-align:center;color:var(--text-light);">暂无文档，请先上传文档</p>';
        return;
      }
      var html = files.map(function(f) {
        var disp = f.name;
        if (f.size_display) disp += ' (' + f.size_display + ')';
        return '<div style="padding:12px 8px;border-bottom:1px solid var(--border);cursor:pointer;" onclick="VM.worldview.pickDocLink(\'' + f.name.replace(/'/g, "\\'") + '\')" ontouchstart=""><span style="font-size:.9rem;">📄 ' + esc(disp) + '</span></div>';
      }).join('');
      body.innerHTML = html;
    }).catch(function() {
      // 走 api-shim 也失败 → 尝试从 docDB 拿文档列表
      if (typeof docDB !== 'undefined' && docDB.list) {
        docDB.list().then(function(files) {
          if (files && files.length) {
            body.innerHTML = files.map(function(f) {
              var disp = f.name;
              if (f.size_display) disp += ' (' + f.size_display + ')';
              return '<div style="padding:12px 8px;border-bottom:1px solid var(--border);cursor:pointer;" onclick="VM.worldview.pickDocLink(\'' + f.name.replace(/'/g, "\\'") + '\')" ontouchstart="">📄 ' + esc(disp) + '</div>';
            }).join('');
          } else {
            body.innerHTML = '<p style="padding:20px;text-align:center;color:var(--text-light);">暂无文档</p>';
          }
        }).catch(function() { body.innerHTML = '<p style="padding:20px;text-align:center;color:var(--text-light);">加载失败</p>'; });
      } else {
        body.innerHTML = '<p style="padding:20px;text-align:center;color:var(--text-light);">加载失败</p>';
      }
    });
  }

  function closeDocLinkPicker() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('worldDocLinkOverlay'); document.getElementById('worldDocLinkOverlay').classList.remove('active'); }

  function pickDocLink(fname) {
    closeDocLinkPicker();
    var ta = document.getElementById('worldContent');
    var linkText = '[[' + fname + '|' + fname + ']]';
    if (ta && typeof ta.setSelectionRange === 'function') {
      var start = ta.selectionStart, end = ta.selectionEnd;
      var sel = ta.value.substring(start, end);
      if (sel) linkText = '[[' + fname + '|' + sel + ']]';
      ta.value = ta.value.substring(0, start) + linkText + ta.value.substring(end);
      ta.focus();
      var newCursor = start + linkText.length;
      ta.setSelectionRange(newCursor, newCursor);
    } else if (ta) {
      ta.value += linkText;
      ta.focus();
    }
  }

  function enterExportMode() { if (!AppNavigation.isInternal()) return AppNavigation.enter('worldExportMode', enterExportMode); exportMode = true; selectedIds.clear(); document.body.classList.add('export-mode'); applyFilter(); }
  function cancelExport() { if (!AppNavigation.isInternal()) return AppNavigation.close('worldExportMode'); exportMode = false; selectedIds.clear(); document.body.classList.remove('export-mode'); applyFilter(); }
  function handleCardClick(id) {
    if (exportMode) {
      var cb = document.querySelector('#entryGrid .card[data-drag-id="' + id + '"] .card-check');
      if (cb) { cb.checked = !cb.checked; toggleCardSelect(id, cb.checked); }
      return;
    }
    openDetailModal(id);
  }
  function toggleCardSelect(id, checked) {
    if (checked) selectedIds.add(id); else selectedIds.delete(id);
    var card = document.querySelector('#entryGrid .card[data-drag-id="' + id + '"]');
    if (card) card.classList.toggle('selected', checked);
    updateExportButtons();
  }
  // 只把勾选态刷到已有 DOM 上，不整表重建：全选时重建整页会明显卡顿。
  function syncSelectionToDom() {
    document.querySelectorAll('#entryGrid .card[data-drag-id]').forEach(function(card) {
      var on = selectedIds.has(parseInt(card.dataset.dragId, 10));
      card.classList.toggle('selected', on);
      var cb = card.querySelector('.card-check'); if (cb) cb.checked = on;
    });
    updateExportButtons();
  }
  function toggleSelectAll() {
    var cards = document.querySelectorAll('#entryGrid .card[data-drag-id]');
    if (cards.length === 0) return;
    var vi = [];
    cards.forEach(function(c) { vi.push(parseInt(c.dataset.dragId, 10)); });
    var as = vi.every(function(id) { return selectedIds.has(id); });
    if (as) vi.forEach(function(id) { selectedIds.delete(id); });
    else vi.forEach(function(id) { selectedIds.add(id); });
    syncSelectionToDom();
  }
  function updateExportButtons() {
    var btn = document.getElementById('worldConfirmExportBtn');
    if (!btn) return;
    btn.disabled = selectedIds.size === 0;
    btn.textContent = selectedIds.size > 0 ? '确认导出 (' + selectedIds.size + ')' : '确认导出';
  }
  function confirmExport() {
    if (selectedIds.size === 0) return;
    var sel = allEntries.filter(function(e) { return selectedIds.has(e.id); });
    var ed = sel.map(mapWorldExport);
    var js = JSON.stringify(ed, null, 2);
    var fn = '世界观设定_' + sel.length + '条_' + new Date().toISOString().slice(0, 10) + '.json';
    saveExportFile(js, fn, '已导出 ' + sel.length + ' 条设定');
    cancelExport();
  }

  function moveWorldUp(id) {
    var idx = allEntries.findIndex(function(e) { return e.id === id; });
    if (idx <= 0) return;
    var t = allEntries[idx - 1]; allEntries[idx - 1] = allEntries[idx]; allEntries[idx] = t;
    saveWorldOrder(); applyFilter();
  }
  function moveWorldDown(id) {
    var idx = allEntries.findIndex(function(e) { return e.id === id; });
    if (idx < 0 || idx >= allEntries.length - 1) return;
    var t = allEntries[idx + 1]; allEntries[idx + 1] = allEntries[idx]; allEntries[idx] = t;
    saveWorldOrder(); applyFilter();
  }

  // 触控拖拽
  function _tdGetItems() { return [].slice.call(_tdListEl.querySelectorAll('[data-drag-id]:not(.dragging)')); }
  function _tdFindTargetIdx(y) {
    var bi = _tdIdx, bd = Infinity;
    _tdGetItems().forEach(function(item) {
      var r = item.getBoundingClientRect(), mid = r.top + r.height / 2, d = Math.abs(y - mid);
      if (d < bd) { bd = d; bi = parseInt(item.dataset.dragIdx); }
    });
    return bd < 40 ? bi : _tdIdx;
  }
  function _tdCreateGhost() {
    if (!_tdEl) return;
    var r = _tdEl.getBoundingClientRect();
    _tdGhost = _tdEl.cloneNode(true);
    _tdGhost.style.cssText = 'position:fixed;z-index:9999;width:' + r.width + 'px;left:' + r.left + 'px;top:' + (_tdCurY - r.height / 2) + 'px;opacity:0.94;transform:scale(1.03);box-shadow:0 8px 28px rgba(0,0,0,.2);pointer-events:none;transition:none;border-radius:12px;background:#fffef9;';
    document.body.appendChild(_tdGhost);
    _tdEl.classList.add('dragging');
  }
  function _tdSwap(a, b) { if (a === b) return; var i = allEntries.splice(a, 1)[0]; allEntries.splice(b, 0, i); }
  function initTouchDrag() {
    _tdListEl = document.getElementById('entryGrid');
    if (!_tdListEl) return;
    _tdListEl.addEventListener('touchstart', function(ev) {
      var h = ev.target.closest('.drag-handle'); if (!h) return;
      var c = h.closest('[data-drag-id]'); if (!c) return;
      _tdEl = c; _tdIdx = parseInt(c.dataset.dragIdx);
      _tdStartX = ev.touches[0].clientX; _tdStartY = ev.touches[0].clientY; _tdCurY = _tdStartY;
      _tdTimer = setTimeout(function() { _tdEnabled = true; _tdCreateGhost(); if (navigator.vibrate) navigator.vibrate(10); }, 400);
    }, { passive: false });
    _tdListEl.addEventListener('touchmove', function(ev) {
      if (!_tdEnabled) {
        if (_tdTimer && (Math.abs(ev.touches[0].clientY - _tdStartY) > 8 || Math.abs(ev.touches[0].clientX - _tdStartX) > 8)) { clearTimeout(_tdTimer); _tdTimer = null; _tdEl = null; _tdIdx = -1; }
        return;
      }
      ev.preventDefault();
      _tdCurY = ev.touches[0].clientY;
      if (_tdGhost) _tdGhost.style.top = (_tdCurY - _tdGhost.offsetHeight / 2) + 'px';
      var edge = 70;
      if (_tdCurY < edge) window.scrollBy(0, -6);
      else if (_tdCurY > window.innerHeight - edge) window.scrollBy(0, 6);
      var ni = _tdFindTargetIdx(_tdCurY);
      if (ni !== _tdIdx) { _tdSwap(_tdIdx, ni); _tdIdx = ni; applyFilter();
        var nc = _tdListEl.querySelector('[data-drag-idx="' + _tdIdx + '"]');
        if (nc) { _tdEl = nc; _tdEl.classList.add('dragging'); }
        if (_tdGhost) { _tdGhost.remove(); _tdCreateGhost(); }
      }
    }, { passive: false });
    _tdListEl.addEventListener('touchend', _tdEndDrag); _tdListEl.addEventListener('touchcancel', _tdEndDrag);
  }
  function _tdEndDrag() {
    clearTimeout(_tdTimer); _tdTimer = null;
    if (_tdEnabled) { _tdEnabled = false; if (_tdGhost) { _tdGhost.remove(); _tdGhost = null; } if (_tdEl) { _tdEl.classList.remove('dragging'); _tdEl = null; } saveWorldOrder(); applyFilter(); }
    _tdEl = null; _tdIdx = -1;
  }
  function saveWorldOrder() {
    fetch(API + '/reorder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: allEntries.map(function(e, i) { return { id: e.id, sort_order: i }; }) }) }).catch(function() {});
    markAppDataChanged();   // 顺序已变：其它视图下次进入时重新取数据
  }

  document.getElementById('worldDeleteOverlay').addEventListener('click', function(ev) { if (ev.target === this) closeDeleteModal(); });
  document.getElementById('worldDetailOverlay').addEventListener('click', function(ev) { if (ev.target === this) closeDetailModal(); });

  // 分类输入框挂可点的历史分类下拉（取代原来点不动的 datalist）
  var categoryCombo = null;
  function initCategoryCombo() {
    if (categoryCombo) return;
    categoryCombo = attachComboPicker('worldCategoryInput', function () {
      var seen = {}, list = [];
      for (var i = 0; i < allEntries.length; i++) {
        var c = (allEntries[i].category || '').trim();
        if (c && !seen[c]) { seen[c] = 1; list.push(c); }
      }
      return list;
    });
  }

  function init() { initTouchDrag(); initCategoryCombo(); return loadEntries(); }

  AppNavigation.register('worldDetailOverlay', { capture: function () { return detailEntryId; }, restore: openDetailModal, dispose: closeDetailModal });
  AppNavigation.register('worldModalOverlay', { dispose: closeModal, back: closeModalAutoSave });
  AppNavigation.register('worldDeleteOverlay', { dispose: closeDeleteModal });
  AppNavigation.register('worldDocLinkOverlay', { dispose: closeDocLinkPicker });
  AppNavigation.register('worldExportMode', { isOpen: function () { return currentView === 'worldview' && exportMode; }, dispose: cancelExport });
  function captureNavigation() { return { main: activeMainCategory, category: activeCategory, search: document.getElementById('worldSearchInput').value, exporting: exportMode, selected: Array.from(selectedIds) }; }
  function restoreNavigation(state) {
    if (state) { activeMainCategory = state.main; activeCategory = state.category; document.getElementById('worldSearchInput').value = state.search; exportMode = state.exporting; selectedIds = new Set(state.selected); }
    document.querySelectorAll('#view-worldview .main-cat-tab').forEach(function (el) { el.classList.toggle('active', el.dataset.main === activeMainCategory); });
    document.getElementById('catTabs').style.display = '';
    return Promise.resolve(loadEntries()).then(function () { selectCategory(activeCategory); onSearch(); document.body.classList.toggle('export-mode', exportMode); });
  }
  return {
    captureNavigation: captureNavigation, restoreNavigation: restoreNavigation,
    init: init, refresh: loadEntries,
    onSearch: onSearch, clearSearch: clearSearch, selectMainCategory: selectMainCategory, selectCategory: selectCategory,
    openCreateModal: openCreateModal, openEditModal: openEditModal, submitForm: submitForm,
    openDeleteModal: openDeleteModal, closeDeleteModal: closeDeleteModal, confirmDelete: confirmDelete,
    closeModal: closeModal, closeDetailModal: closeDetailModal, detailEdit: detailEdit,
    // 供统计页榜单直接打开某世界观条目详情（统计页 → 世界观卡片）。
    openDetailModal: openDetailModal,
    getMainCategory: function () { return activeMainCategory; },
    insertDocLink: insertDocLink, closeDocLinkPicker: closeDocLinkPicker, pickDocLink: pickDocLink, openDocFromLink: openDocFromLink,
    handleCardClick: handleCardClick,
    enterExportMode: enterExportMode, cancelExport: cancelExport,
    toggleCardSelect: toggleCardSelect, toggleSelectAll: toggleSelectAll, confirmExport: confirmExport,
    moveWorldUp: moveWorldUp, moveWorldDown: moveWorldDown
  };
})();

// ======================== 文档管理 ========================
VM.documents = (function() {
  var API = '/api/files';
  var deleteTarget = null;
  var currentViewFile = '';
  var currentDocxSid = '';      // docx 图片懒加载会话 id（api-shim 的 _docxSessions）
  var loadGeneration = 0;
  var viewerGeneration = 0;

  function onFileSelect(e) { if (e.target.files.length > 0) uploadFiles(e.target.files); e.target.value = ''; }

  function uploadFiles(fileList) {
    var fd = new FormData();
    for (var i = 0; i < fileList.length; i++) fd.append('files', fileList[i]);
    fetch(API + '/upload', { method: 'POST', body: fd }).then(function(r) {
      if (!r.ok) return r.json().then(function(e) { throw new Error(e.detail || '上传失败'); });
      return r.json();
    }).then(function(data) { showToast(data.message, 'success'); loadFiles(); })
    .catch(function(e) { showToast(e.message || '上传失败', 'error'); });
  }

  function loadFiles() {
    var generation = ++loadGeneration;
    var revision = window.appDataRevision || 0;
    return fetch(API).then(function(r) { return r.json(); }).then(function(files) {
      if (generation !== loadGeneration || revision !== (window.appDataRevision || 0)) return;
      renderFiles(files);
    }).catch(function() { showToast('加载失败', 'error'); });
  }

  function renderFiles(files) {
    var list = document.getElementById('docFileList');
    var empty = document.getElementById('docEmptyState');
    var count = document.getElementById('docFileCount');
    count.textContent = files.length;
    if (files.length === 0) { list.innerHTML = ''; empty.style.display = 'block'; return; }
    empty.style.display = 'none';
    list.innerHTML = files.map(function(f) {
      var icon = getFileIcon(f.name);
      var ext = f.name.split('.').pop().toLowerCase();
      var canView = ['docx', 'txt', 'md'].indexOf(ext) !== -1;
      var sn = encodeURIComponent(f.name);
      return '<div class="file-card"><span class="file-icon">' + icon + '</span><div class="file-info"><div class="file-name">' + esc(f.name) + '</div><div class="file-meta">' + (f.size_display || '') + ' · ' + (f.modified || '') + '</div></div><div class="file-actions">' +
        (canView ? '<button class="btn-action" onclick="VM.documents.openViewer(\'' + sn + '\')">查看</button>' : '') +
        // ⚠️ 下载必须走 JS：App 内页面从 file:// 加载，<a href="/api/files/x" download>
        // 会把相对路径解析成 file:///api/files/x（不存在）→ 直接报「网页无法打开」。
        '<button class="btn-action" onclick="VM.documents.downloadFile(\'' + sn + '\')">下载</button>' +
        '<button class="btn-action danger" onclick="VM.documents.openDeleteModal(\'' + sn + '\')">删除</button></div></div>';
    }).join('');
  }

  function getFileIcon(name) {
    var ext = name.split('.').pop().toLowerCase();
    var map = { docx: '📝', doc: '📝', pdf: '📕', txt: '📄', md: '📋' };
    return map[ext] || '📎';
  }

  function openDeleteModal(en) {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('docDeleteOverlay', function () { return openDeleteModal(en); });
    deleteTarget = en;
    document.getElementById('docDeleteName').textContent = decodeURIComponent(en);
    document.getElementById('docDeleteOverlay').classList.add('active');
  }
  function closeDeleteModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('docDeleteOverlay'); document.getElementById('docDeleteOverlay').classList.remove('active'); deleteTarget = null; }
  function confirmDelete() {
    if (!deleteTarget) return;
    fetch(API + '/' + deleteTarget, { method: 'DELETE' }).then(function() {
      if (currentViewFile === deleteTarget) closeViewer();
      closeDeleteModal(); markAppDataChanged(); loadFiles(); showToast('已移入回收站', 'success');
    }).catch(function() { showToast('删除失败', 'error'); });
  }

  function openViewer(en) {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('docViewerOverlay', function () { return openViewer(en); });
    var generation = ++viewerGeneration;
    var fn = decodeURIComponent(en);
    currentViewFile = en;
    releaseDocxSession();          // 换文档前先放掉上一份（83 MB 的原始 buffer 才能回收）
    var body = document.getElementById('docViewerBody');
    document.getElementById('docViewerTitle').textContent = fn;
    var ext = fn.split('.').pop().toLowerCase();
    document.getElementById('docViewerTag').textContent = ext.toUpperCase();
    // 下载按钮不预置 href：统一由 downloadFile(currentViewFile) 处理
    // （App 内从 file:// 加载，<a href="/api/files/x"> 会被当成不存在的本地路径）
    body.innerHTML = '<div class="viewer-loading"><div class="spinner"></div><div>加载中…</div></div>';
    document.getElementById('docViewerOverlay').classList.add('active');
    return fetch(API + '/' + en + '/view').then(function(r) {
      if (!r.ok) return r.json().then(function(e) { throw new Error(e.detail || '加载失败'); });
      return r.json();
    }).then(function(data) {
      if (generation !== viewerGeneration) return;
      renderViewerContent(data);
    }).catch(function(e) {
      if (generation !== viewerGeneration) return;
      body.innerHTML = '<div class="viewer-loading" style="color:var(--danger);"><p style="font-size:1.5rem;margin-bottom:8px;">⚠️</p><p>' + esc(e.message || '加载失败') + '</p></div>';
    });
  }

  function renderViewerContent(data) {
    var body = document.getElementById('docViewerBody');
    if (data.type === 'docx') {
      var content = data.content;
      var cacheKey = data.cache_key || '';
      if (typeof content === 'string' && !cacheKey) {
        body.innerHTML = content ? '<div class="doc-paragraph docx-html">' + content + '</div>' : '<div class="viewer-loading">文档为空</div>';
        // 图多的 docx 走的是「文字先出、图片懒加载」：占位块滚到附近才解压那一张
        if (data.docx_sid) {
          currentDocxSid = data.docx_sid;
          mountDocxLazyImages(body, data.docx_sid);
        }
        return;
      }
      var html = '';
      var isNewFormat = Array.isArray(content) && content.length > 0 && content[0].type !== undefined;
      if (Array.isArray(content)) {
        for (var i = 0; i < content.length; i++) {
          var item = content[i];
          if (isNewFormat && item.type === 'image') {
            var imgUrl = cacheKey ? '/api/files/images/' + encodeURIComponent(cacheKey) + '/' + encodeURIComponent(item.src) : '';
            var safeDocImage = safeImageSrc(imgUrl);
            html += '<div class="doc-image">' + (safeDocImage ? '<img src="' + safeDocImage + '" alt="' + esc(item.caption || '') + '" loading="lazy" onerror="this.style.display=\'none\'">' : imageRepairHint()) + (item.caption ? '<div class="doc-image-caption">' + esc(item.caption) + '</div>' : '') + '</div>';
          } else if (isNewFormat && item.type === 'text') {
            if (!item.text.trim()) html += '<div class="doc-empty"></div>';
            else if (item.is_heading) html += '<div class="doc-heading">' + esc(item.text) + '</div>';
            else html += '<div class="doc-paragraph">' + esc(item.text) + '</div>';
          } else if (typeof item === 'string') {
            if (!item.trim()) html += '<div class="doc-empty"></div>';
            else html += '<div class="doc-paragraph">' + esc(item) + '</div>';
          }
        }
      } else {
        html = '<div class="doc-paragraph">' + esc(content || '') + '</div>';
      }
      body.innerHTML = html || '<div class="viewer-loading">文档为空</div>';
    } else {
      var text = typeof data.content === 'string' ? data.content : '';
      body.innerHTML = text ? '<div class="doc-paragraph">' + esc(text) + '</div>' : '<div class="viewer-loading">文档为空</div>';
    }
  }

  // 把 blob 另存到设备（App 内）。有原生桥走系统「另存为」；
  // 没有桥（浏览器直接打开本地 html 调试）返回 false 交给调用方兜底。
  function saveBlobToDevice(blob, fileName, msg) {
    if (typeof Android !== 'undefined' && Android.saveFile) {
      var reader = new FileReader();
      reader.onloadend = function() { Android.saveFile(reader.result, fileName); };
      reader.readAsDataURL(blob);
      showToast(msg || '请选择保存位置', 'success');
      return true;
    }
    return false;
  }

  // 下载文档。⚠️ 不能用 <a href="API + '/' + name" download>：
  // App 内页面从 file:///android_asset/web/index.html 加载，相对路径 /api/files/x
  // 会解析成 file:///api/files/x —— 这个文件不存在，WebView 就弹「网页无法打开」。
  // 而 WebView 也没有 setDownloadListener，blob: 链接同样不会有反应。
  // 所以离线态一律从 IndexedDB 取 blob → 交原生桥另存为。
  function downloadFile(en) {
    var fn = decodeURIComponent(en);
    if (location.protocol !== 'file:' || typeof docDB === 'undefined') {
      // 在线态（免打包调试用的 mobile-dev-server / 真后端）：/api/files/{name} 是真实地址
      var a = document.createElement('a');
      a.href = API + '/' + en;
      a.download = fn;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      return;
    }
    docDB.get(fn).then(function(doc) {
      if (!doc || !doc.blob) { showToast('文件不存在', 'error'); return; }
      if (saveBlobToDevice(doc.blob, fn, '请选择保存位置')) return;
      // 无原生桥：退回浏览器 blob 下载
      var url = URL.createObjectURL(doc.blob);
      var a = document.createElement('a');
      a.href = url; a.download = fn;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function() { URL.revokeObjectURL(url); }, 4000);
      showToast('已下载 ' + fn, 'success');
    }).catch(function() { showToast('下载失败', 'error'); });
  }

  function downloadCurrent() {
    if (currentViewFile) downloadFile(currentViewFile);
  }

  function closeViewer() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('docViewerOverlay');
    ++viewerGeneration;
    releaseDocxSession();
    document.getElementById('docViewerOverlay').classList.remove('active');
    document.getElementById('docViewerBody').innerHTML = '';
    currentViewFile = '';
  }

  // ---- docx 图片懒加载 ----
  // 占位块进入视口前后 600px 才去解压对应图片（api-shim 的 docxLoadImage），
  // 这样 25 张图的大文档不必在打开时一次性解压 83 MB。
  // ⚠️ 这里不用 IntersectionObserver：在 .modal-overlay 这种「fixed 全屏 + 内部滚动」
  //    的容器里，以 #docViewerBody 作 root 时回调不触发（实测 openViewer 后 8 秒仍无反应）。
  //    改成「首帧先扫一遍 + scroll 时用 rAF 节流再扫」，行为可预期。
  var docxLazyCleanup = null;

  function releaseDocxSession() {
    if (docxLazyCleanup) { try { docxLazyCleanup(); } catch (e) {} docxLazyCleanup = null; }
    if (currentDocxSid && window.docxCloseSession) {
      try { window.docxCloseSession(currentDocxSid); } catch (e) {}
    }
    currentDocxSid = '';
  }

  function mountDocxLazyImages(host, sid) {
    var slots = Array.prototype.slice.call(host.querySelectorAll('.doc-img-lazy[data-doc-img]'));
    if (!slots.length) return;
    var bodyEl = document.getElementById('docViewerBody');
    var scroller = bodyEl || window;

    function box() {
      if (scroller === window) return { top: 0, bottom: window.innerHeight };
      var r = bodyEl.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    }
    function check() {
      var b = box();
      for (var i = 0; i < slots.length; i++) {
        var slot = slots[i];
        if (slot.__docxLoaded) continue;
        var r = slot.getBoundingClientRect();
        // 上下各留 600px 预加载余量：滚到附近就先解压，滚到位时图已经出来了
        if (r.bottom > b.top - 600 && r.top < b.bottom + 600) {
          slot.__docxLoaded = true;
          fillDocxImage(slot, sid);
        }
      }
    }
    var raf = 0;
    function onScroll() {
      if (raf) return;
      raf = requestAnimationFrame(function () { raf = 0; check(); });
    }
    scroller.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    docxLazyCleanup = function () {
      if (scroller !== window) scroller.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    check();   // 打开时屏幕上已有的图立即开始加载
  }

  function fillDocxImage(slot, sid) {
    var idx = Number(slot.getAttribute('data-doc-img'));
    slot.innerHTML = '<div class="doc-img-pending">图片 ' + (idx + 1) + ' · 加载中…</div>';
    // 加载成功后要把 .doc-img-lazy 摘掉：它的 min-height:84px 是给占位用的，
    // 图真出来以后留着会让容器比图片高、段落间多出一道空白；也免得外部脚本
    // 用「还有几个 .doc-img-lazy」判断进度时永远得总数。
    function done() {
      slot.classList.remove('doc-img-lazy');
      slot.classList.add('doc-img-done');
      slot.setAttribute('data-doc-img-loaded', '1');
    }
    Promise.resolve(window.docxLoadImage(sid, idx)).then(function (url) {
      if (!url) {
        slot.innerHTML = '<div class="doc-img-pending error">图片 ' + (idx + 1) + ' 无法显示</div>';
        return;
      }
      var img = document.createElement('img');
      img.alt = '图片 ' + (idx + 1);
      img.style.cssText = 'max-width:100%;height:auto;border-radius:6px;display:block;margin:0 auto;';
      img.onerror = function () {
        slot.innerHTML = '<div class="doc-img-pending error">图片 ' + (idx + 1) + ' 解码失败</div>';
        done();
      };
      img.onload = done;
      img.src = url;
      slot.innerHTML = '';
      slot.appendChild(img);
    });
  }

  document.getElementById('docDeleteOverlay').addEventListener('click', function(ev) { if (ev.target === this) closeDeleteModal(); });
  document.getElementById('docViewerOverlay').addEventListener('click', function(ev) { if (ev.target === this) closeViewer(); });

  function init() { return loadFiles(); }

  AppNavigation.register('docViewerOverlay', { capture: function () { return currentViewFile; }, restore: openViewer, dispose: closeViewer });
  AppNavigation.register('docDeleteOverlay', { dispose: closeDeleteModal });
  return {
    init: init, refresh: loadFiles,
    onFileSelect: onFileSelect,
    openDeleteModal: openDeleteModal, closeDeleteModal: closeDeleteModal, confirmDelete: confirmDelete,
    openViewer: openViewer, closeViewer: closeViewer,
    downloadFile: downloadFile, downloadCurrent: downloadCurrent
  };
})();

// ======================== 关系网 ========================
VM.relations = (function() {
  var API_REL = '/api/relations';
  var API_CHAR = '/api/characters';
  var allRelations = [];
  var allCharacters = [];
  var deleteTargetId = null;
  var selectedFromCharId = null;
  var infoCharId = null;
  var activeType = '全部';
  var exportMode = false;
  var selectedIds = new Set();
  var editBaseline = "";
  var navigationLoad = null;
  var REL_TYPES = ['CP', '单箭头', '继承记忆', '参与组建', '师生', '朋友', '冤家', '亲属'];
  // 全局搜索跳转：待定位的关系 id。数据异步加载完毕后由 renderRelList 消费。
  var _pendingFocusRelId = null;
  var familyEditMap = {};

  var _tdEnabled = false, _tdEl = null, _tdGhost = null, _tdIdx = -1;
  var _tdStartY = 0, _tdStartX = 0, _tdCurY = 0, _tdTimer = null, _tdListEl = null;

  var FAMILY_COLORS = ['#e74c3c','#3498db','#2ecc71','#f39c12','#9b59b6','#1abc9c','#e67e22','#2980b9','#27ae60','#8e44ad','#e91e63','#00bcd4','#ff5722','#607d8b','#cddc39'];
  var gFamilyColorMap = {};
  var gCanvas, gCtx, gW, gH, gDpr;
  var gNodes = [];
  var gEdges = [];
  var gScale = 1, gOffsetX = 0, gOffsetY = 0;
  var gDragNode = null, gDragging = false;

  // 关系图节点半径：随画布尺寸自适应。
  // 手机画布窄而矮（约 340×280），r=16 已经合适；平板上画布大得多，
  // 沿用 16 会让节点显得又小又空，因此按画布宽度分档放大。
  // 绘制（节点圆/头像裁剪）、关系线端点内缩、命中检测三处必须用同一个值，
  // 否则会出现「点得中但画的位置不对」。
  function gNodeR() {
    var base = Math.min(gW, gH);
    if (base >= 460) return 26;   // 横屏平板 / 大画布
    if (base >= 340) return 20;   // 竖屏平板
    return 16;                    // 手机
  }
  var gLastTouchDist = 0, gPanning = false, gLastX = 0, gLastY = 0;
  var gLastTapTime = 0, gLastTapNodeId = null, gLastTapX = 0, gLastTapY = 0;
  var gTouchStartX = 0, gTouchStartY = 0, gTouchClientX = 0, gTouchClientY = 0, gTouchMoved = false;
  // G_DBL_TAP_MOVE_TOL：一次按压之内的移动容差，超过了就算「拖动」不算「点击」。
  // G_DBL_TAP_SLOP：两下之间手指位置的容差。必须给得比命中半径宽 —— 原因见 onTouchEnd。
  var G_DBL_TAP_DELAY = 300, G_DBL_TAP_MOVE_TOL = 10, G_DBL_TAP_SLOP = 40;
  // 鼠标路径（平板接鼠标/桌面模式）判断"这算点击还是拖动"用的基准
  var gMouseDownNodeX = 0, gMouseDownNodeY = 0, gMousePanMoved = false;
  // 聚焦高亮：单击/点按某个节点后，把 ta 的家族成员与关系对象拎出来、
  // 其余节点和连线压暗；再点空白处取消。与桌面版 relations.html 同语义。
  // 注意：只影响绘制，不动坐标，也不影响拖拽/平移。
  var gFocusId = null;
  // 聚焦时「无关元素」的压暗透明度（与桌面版一致）
  var G_FOCUS_DIM = 0.16;
  var loadGeneration = 0;
  var loadedRevision = -1;    // 已加载完成的数据版本（同版本返回不再查询/重绘）
  var loadingRevision = -1;
  var gNodeIndex = new Map();       // id → node：替代每步线性 find
  var gNodeFams = new Map();        // id → 家族数组：替代每步重复拆分字符串
  var gLayout = { epoch: 0, timer: null, step: 0, total: 300, budgetMs: 8, running: false, paused: false };
  // 节点头像缓存：id → { img: HTMLImageElement }（已按 face_crop 裁好的圆形画布）
  // 或 id → null（该角色没有可用头像，避免反复重试）。key 里带 crop 签名，
  // 取脸参数变了会自动重新裁。
  var gAvatarCache = new Map();
  var gAvatarSig = new Map();       // id → 当前缓存的 key（ref+crop 签名）

  function splitFamilies(s) { return (s || '').split(/[、,，]/).map(function(x) { return x.trim(); }).filter(Boolean); }

  // ---- 聚焦高亮 ----
  // 与 ta 有关的节点集合：本人 + 同家族的人 + 有直接关系的人。
  // 同家族「算有关」是刻意的——家族在图里以聚类圈呈现，聚焦时应一起亮起来。
  function computeGFocusSet(charId) {
    var set = new Set();
    if (charId == null) return set;
    set.add(charId);
    gEdges.forEach(function(e) {
      if (e.from === charId) set.add(e.to);
      else if (e.to === charId) set.add(e.from);
    });
    var me = gNodeIndex.get(charId);
    if (me) {
      var myFams = new Set(splitFamilies(me.family || ''));
      if (myFams.size > 0) {
        gNodes.forEach(function(n) {
          if (set.has(n.id)) return;
          var fams = splitFamilies(n.family || '');
          for (var i = 0; i < fams.length; i++) {
            if (myFams.has(fams[i])) { set.add(n.id); return; }
          }
        });
      }
    }
    return set;
  }

  function setGFocus(charId, opts) {
    gFocusId = (charId == null) ? null : charId;
    renderGFocusBanner();
    graphDraw();
    // 从别处（统计页榜单）跳进来时把画布滚进视野，免得看不到高亮
    if (opts && opts.scrollToGraph) {
      var wrap = document.getElementById('canvasWrap');
      if (wrap && wrap.scrollIntoView) wrap.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  function clearGFocus() {
    if (gFocusId == null) return;
    gFocusId = null;
    renderGFocusBanner();
    graphDraw();
  }

  function toggleGFocus(charId) {
    if (gFocusId === charId) clearGFocus();
    else setGFocus(charId);
  }

  // 画布上方那行「已高亮 XX · 家族 … | 家人 N · 关系对象 M」+ 可点的人物 chip。
  function renderGFocusBanner() {
    var banner = document.getElementById('gFocusBanner');
    var btn = document.getElementById('gFocusClearBtn');
    if (!banner) return;
    if (gFocusId == null) {
      banner.style.display = 'none'; banner.innerHTML = '';
      if (btn) btn.style.display = 'none';
      return;
    }
    var me = gNodeIndex.get(gFocusId);
    var set = computeGFocusSet(gFocusId);
    var myFams = me ? new Set(splitFamilies(me.family || '')) : new Set();
    var famMembers = [], relMembers = [];
    set.forEach(function(id) {
      if (id === gFocusId) return;
      var n = gNodeIndex.get(id);
      if (!n) return;
      var fams = splitFamilies(n.family || '');
      var sameFam = myFams.size > 0 && fams.some(function(f) { return myFams.has(f); });
      (sameFam ? famMembers : relMembers).push(n);
    });

    var html = '🎯 已高亮 <b>' + esc(me ? me.name : ('#' + gFocusId)) + '</b>';
    if (myFams.size) html += ' · 家族 ' + esc(Array.from(myFams).join('、'));
    html += '<span class="g-focus-stat">｜家人 ' + famMembers.length + ' · 关系对象 ' + relMembers.length + '</span>';

    var others = famMembers.concat(relMembers);
    if (others.length) {
      html += '<div class="g-focus-chips">' +
        others.slice(0, 12).map(function(n) {
          return '<span class="g-focus-chip" onclick="VM.relations.setGFocus(' + n.id + ')">' + esc(n.name) + '</span>';
        }).join('') +
        (others.length > 12 ? '<span class="g-focus-more">…共 ' + others.length + ' 位</span>' : '') +
        '</div>';
    } else {
      html += ' <span class="g-focus-stat">（暂无家人或关系对象）</span>';
    }

    banner.innerHTML = html;
    banner.style.display = 'flex';
    if (btn) btn.style.display = '';
  }

  function buildFamilyColors() {
    gFamilyColorMap = {}; var idx = 0;
    allCharacters.forEach(function(c) {
      splitFamilies(c.family).forEach(function(fam) {
        if (fam && !(fam in gFamilyColorMap)) { gFamilyColorMap[fam] = FAMILY_COLORS[idx % FAMILY_COLORS.length]; idx++; }
      });
    });
  }
  function nodeFamilyColor(n) {
    var fams = splitFamilies(n.family);
    return fams.length > 0 ? (gFamilyColorMap[fams[0]] || '#8b5e3c') : '#8b5e3c';
  }
  function nodeFamilies(n) { return gNodeFams.get(n.id) || splitFamilies(n.family); }

  function loadData(force) {
    var revision = window.appDataRevision || 0;
    // 未变更返回：同版本数据已加载过，沿用内存数据与现有 DOM，并恢复被隐藏页暂停的布局。
    if (!force && loadedRevision === revision) {
      document.getElementById('relLoadingState').style.display = 'none';
      resumeLayout();
      return;
    }
    if (!force && loadingRevision === revision) return navigationLoad;
    loadingRevision = revision;
    var generation = ++loadGeneration;
    // 角色数据优先复用其它视图（如角色页）已加载的内存快照，不重复查询。
    // P06：关系名补全只需要 id/name/学校/家族 —— 请求 names 投影（list 投影同样满足）。
    var sharedChars = _getSharedCharacters(revision, 'names');
    var charsPromise = sharedChars ? Promise.resolve(sharedChars.slice()) : fetch(API_CHAR + '?projection=names').then(function(r) { return r.json(); });
    return navigationLoad = Promise.all([fetch(API_REL).then(function(r) { return r.json(); }), charsPromise]).then(function(arr) {
      if (generation !== loadGeneration || revision !== (window.appDataRevision || 0)) return;
      loadingRevision = -1;
      allRelations = arr[0]; allCharacters = arr[1];
      if (!sharedChars) _putSharedCharacters(allCharacters, revision, 'names');
      loadedRevision = revision;
      var ci = new Set(); allRelations.forEach(function(r) { ci.add(r.id); });
      selectedIds.forEach(function(id) { if (!ci.has(id)) selectedIds.delete(id); });
      if (exportMode) updateExportButtons();
      document.getElementById('relLoadingState').style.display = 'none';
      buildTypeTabs(); renderRelList(); graphInit();
    }).catch(function() {
      if (generation !== loadGeneration || revision !== (window.appDataRevision || 0)) return;
      loadingRevision = -1;
      document.getElementById('relLoadingState').style.display = 'none';
      if (loadedRevision !== revision) showToast('加载失败', 'error');
    });
  }

  function relCardHTML(r, gi) {
    var fn = r.from_name || '角色#' + r.from_char_id;
    var tn = r.to_name || '角色#' + r.to_char_id;
    var tc = r.relation_type === 'CP' ? 'cp' : r.relation_type === '师生' ? '师生' : '';
    var th = r.relation_type ? '<span class="rel-type ' + tc + '">' + esc(r.relation_type) + '</span>' : '';
    var ar = ['CP', '朋友', '冤家', '亲属'].indexOf(r.relation_type) !== -1 ? '⇄' : '→';
    return '<div class="rel-card' + (selectedIds.has(r.id) ? ' selected' : '') + '" data-drag-id="' + r.id + '" data-drag-idx="' + gi + '" data-rel-id="' + r.id + '">' +
      '<input type="checkbox" class="rel-check" ' + (selectedIds.has(r.id) ? 'checked' : '') + ' onchange="VM.relations.toggleCardSelect(' + r.id + ',this.checked)" onclick="event.stopPropagation()">' +
      '<div class="rel-names" onclick="' + (exportMode ? 'VM.relations.toggleCardClick(' + r.id + ')' : 'VM.relations.openEditModal(' + r.id + ')') + '">' +
      '<button class="sort-btn" title="上移" onclick="event.stopPropagation();VM.relations.moveRelUp(' + r.id + ');return false;">↑</button>' +
      '<button class="sort-btn" title="下移" onclick="event.stopPropagation();VM.relations.moveRelDown(' + r.id + ');return false;">↓</button>' +
      '<span class="rel-name">' + esc(fn) + '</span>' +
      '<span class="rel-arrow">' + ar + '</span>' +
      '<span class="rel-name">' + esc(tn) + '</span>' + th +
      '</div>' +
      (r.description ? '<div class="rel-desc">' + esc(r.description) + '</div>' : '') +
      '<div class="card-actions"><button class="btn-action" onclick="event.stopPropagation();VM.relations.openEditModal(' + r.id + ')">编辑</button><button class="btn-action danger" onclick="event.stopPropagation();VM.relations.openDeleteModal(' + r.id + ',\'' + esc(fn) + ' ' + ar + ' ' + esc(tn) + '\')">删除</button></div></div>';
  }

  // 关系卡签名：覆盖展示字段、序号与选择/导出状态。
  function relSig(r, gi) {
    return [r.id, gi, r.from_name, r.to_name, r.relation_type, r.description,
      exportMode ? 'exp' : '', (selectedIds.has(r.id) ? 'sel' : '')].join('\u0001');
  }

  function renderRelList() {
    var list = document.getElementById('relList');
    var empty = document.getElementById('relEmptyState');
    var noResult = document.getElementById('relNoResult');
    var count = document.getElementById('relCount');
    var sv = (document.getElementById('relSearchInput').value || '').trim().toLowerCase();
    var f = allRelations;
    if (activeType !== '全部') f = f.filter(function(r) { return r.relation_type === activeType; });
    if (sv) f = f.filter(function(r) {
      var fn = (r.from_name || '').toLowerCase(), tn = (r.to_name || '').toLowerCase();
      return fn.indexOf(sv) !== -1 || tn.indexOf(sv) !== -1;
    });
    count.textContent = (sv || activeType !== '全部') ? f.length + '/' + allRelations.length : allRelations.length;
    if (allRelations.length === 0) { renderKeyedList(list, []); empty.style.display = 'block'; noResult.style.display = 'none'; return; }
    empty.style.display = 'none';
    if (f.length === 0 && (sv || activeType !== '全部')) { renderKeyedList(list, []); noResult.style.display = 'block'; return; }
    noResult.style.display = 'none';
    var idxMap = {};
    for (var i = 0; i < allRelations.length; i++) idxMap[allRelations[i].id] = i;
    var items = f.map(function(r) {
      var gi = idxMap[r.id];
      return { key: 'r:' + r.id, sig: relSig(r, gi), html: (function(r, gi) { return function() { return relCardHTML(r, gi); }; })(r, gi) };
    });
    renderKeyedList(list, items);
    if (exportMode) updateExportButtons();
    if (_pendingFocusRelId != null) {
      var target = list.querySelector('.rel-card[data-rel-id="' + _pendingFocusRelId + '"]');
      if (target) applyRelFocus(target);
    }
  }

  // 滚动到目标关系卡并短暂高亮（全局搜索跳转用）
  function applyRelFocus(el) {
    _pendingFocusRelId = null;
    try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); }
    el.classList.add('rel-focus');
    setTimeout(function() { el.classList.remove('rel-focus'); }, 2600);
  }

  // 供全局搜索调用：记录待定位关系 id；若列表已渲染则立即定位
  function focusRelation(id) {
    _pendingFocusRelId = id;
    var el = document.querySelector('#relList .rel-card[data-rel-id="' + id + '"]');
    if (el) applyRelFocus(el);
  }

  var searchTimer = null;
  function onSearch() {
    var v = document.getElementById('relSearchInput').value.trim();
    document.getElementById('relSearchWrap').classList.toggle('has-value', v.length > 0);
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function() { searchTimer = null; renderRelList(); }, 120);   // 输入防抖
  }
  function clearSearch() {
    document.getElementById('relSearchInput').value = '';
    document.getElementById('relSearchWrap').classList.remove('has-value');
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
    renderRelList();
  }

  function populateCharSelects() {
    var fromSel = document.getElementById('relFromChar');
    var toSel = document.getElementById('relToChar');
    var opts = allCharacters.map(function(c) { return '<option value="' + c.id + '">' + esc(c.name) + (c.university ? ' (' + esc(c.university) + ')' : '') + '</option>'; }).join('');
    fromSel.innerHTML = '<option value="">请选择</option>' + opts;
    toSel.innerHTML = '<option value="">请选择</option>' + opts;
  }

  function openCreateModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('relModalOverlay', function () { return openCreateModal(); });
    if (typeCombo) typeCombo.close();
    populateCharSelects();
    document.getElementById('relModalTitle').textContent = '添加关系';
    document.getElementById('relSubmitBtn').textContent = '确认添加';
    document.getElementById('relEditId').value = '';
    document.getElementById('relForm').reset();
    if (selectedFromCharId) { document.getElementById('relFromChar').value = selectedFromCharId; selectedFromCharId = null; }
    document.getElementById('relModalOverlay').classList.add('active');
    editBaseline = formNavigationSignature('relForm');
  }

  function openEditModal(id) {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('relModalOverlay', function () { return openEditModal(id); });
    var r = allRelations.find(function(rel) { return rel.id === id; });
    if (!r) { showToast('未找到关系数据', 'error'); return; }
    if (typeCombo) typeCombo.close();
    populateCharSelects();
    document.getElementById('relModalTitle').textContent = '编辑关系';
    document.getElementById('relSubmitBtn').textContent = '保存修改';
    document.getElementById('relEditId').value = r.id;
    document.getElementById('relFromChar').value = r.from_char_id;
    document.getElementById('relToChar').value = r.to_char_id;
    document.getElementById('relType').value = r.relation_type || '';
    document.getElementById('relDesc').value = r.description || '';
    document.getElementById('relModalOverlay').classList.add('active');
    editBaseline = formNavigationSignature('relForm');
  }

  function submitForm(e) {
    e.preventDefault();
    return AppNavigation.save(function () {
      var form = document.getElementById('relForm');
      if (!form.checkValidity()) { form.reportValidity(); return; }
      var editId = document.getElementById('relEditId').value;
      var fromId = parseInt(document.getElementById('relFromChar').value);
      var toId = parseInt(document.getElementById('relToChar').value);
      if (fromId === toId) { showToast('不能选择同一个角色', 'error'); return; }
      var data = {
        from_char_id: fromId, to_char_id: toId,
        relation_type: document.getElementById('relType').value.trim(),
        description: document.getElementById('relDesc').value.trim()
      };
      var url = editId ? API_REL + '/' + editId : API_REL;
      var method = editId ? 'PUT' : 'POST';
      return fetch(url, { method: method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).then(function(r) {
        if (!r.ok) return r.json().then(function(e) { throw new Error(e.detail || '操作失败'); });
        markAppDataChanged(); showToast(editId ? '已更新' : '已创建', 'success');
        return closeModal();
      });
    });
  }

  function openDeleteModal(id, info) {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('relDeleteOverlay', function () { return openDeleteModal(id, info); });
    deleteTargetId = id;
    document.getElementById('relDeleteInfo').textContent = info;
    document.getElementById('relDeleteOverlay').classList.add('active');
  }
  function closeDeleteModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('relDeleteOverlay'); document.getElementById('relDeleteOverlay').classList.remove('active'); deleteTargetId = null; }
  function confirmDelete() {
    if (!deleteTargetId) return;
    fetch(API_REL + '/' + deleteTargetId, { method: 'DELETE' }).then(function() {
      closeDeleteModal(); markAppDataChanged(); loadData(); showToast('已移入回收站', 'success');
    }).catch(function() { showToast('删除失败', 'error'); });
  }
  function closeModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('relModalOverlay');
    document.getElementById('relModalOverlay').classList.remove('active');
  }

  function closeModalAutoSave() {
    if (AppNavigation.isBusy()) return;
    if (formNavigationSignature('relForm') === editBaseline) return closeModal();
    return submitForm({ preventDefault: function () {} });
  }

  function cancelEdit() { if (!AppNavigation.isBusy()) return closeModal();
  }
  window.cancelEditRel = cancelEdit;
  window.closeModalAutoSaveRel = closeModalAutoSave;

  function infoRow(l, v) {
    if (!v) return '';
    return '<div class="oc-kv" style="display:flex;padding:7px 0;border-bottom:1px solid var(--border);gap:8px;"><span style="flex:0 0 84px;color:var(--text-light);font-size:.82rem;">' + esc(l) + '</span><span style="flex:1;font-size:.88rem;white-space:pre-wrap;line-height:1.5;word-break:break-word;">' + v + '</span></div>';
  }
  function showCharInfo(charId) {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('relInfoOverlay', function () { return showCharInfo(charId); });
    infoCharId = charId;
    var token = AppNavigation.token();
    return fetch(API_CHAR + '/' + charId).then(function(r) { if (!r.ok) throw new Error("角色不存在"); return r.json(); }).then(function(c) {
      if (!AppNavigation.isCurrent(token)) return;
      document.getElementById('relInfoName').textContent = c.name;
      var body = '<div style="padding:4px 0;">';
      body += infoRow('代表高校', esc(c.university));
      body += infoRow('地区', esc(c.region));
      body += infoRow('诞生地', esc(c.birthplace));
      body += infoRow('性别', esc(c.gender));
      body += infoRow('身高', esc(c.height));
      body += infoRow('生日', esc(c.birthday));
      body += infoRow('诞生时间', esc(c.birth_time));
      body += infoRow('身份存在时间', esc(c.identity_period));
      body += infoRow('存在状态', esc(c.status));
      body += infoRow('取名依据', esc(c.naming_rationale));
      body += infoRow('外貌', esc(c.appearance));
      if (c.family) {
        var fams = splitFamilies(c.family);
        body += infoRow('家族', fams.map(function(f) {
          var fc = gFamilyColorMap[f] || '#8b5e3c';
          return '<span style="display:inline-flex;align-items:center;gap:4px;margin-right:8px;"><span style="display:inline-block;background:' + fc + ';width:10px;height:10px;border-radius:50%;"></span>' + esc(f) + '</span>';
        }).join(''));
      }
      if (c.setting) body += infoRow('设定', esc(c.setting));
      body += '</div>';
      document.getElementById('relInfoBody').innerHTML = body || '<p style="color:var(--text-light);text-align:center;">暂无详细信息</p>';
      document.getElementById('relInfoOverlay').classList.add('active');
    });
  }
  function startRelationFromInfo() {
    var id = infoCharId;
    if (id) return AppNavigation.enter('relModalOverlay', function () {
      selectedFromCharId = id;
      document.getElementById('relInfoOverlay').classList.remove('active');
      return openCreateModal();
    });
  }
  function closeInfoModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('relInfoOverlay'); document.getElementById('relInfoOverlay').classList.remove('active'); infoCharId = null; }

  function openFamilyModal() {
    if (!AppNavigation.isInternal()) return AppNavigation.enter('relFamilyOverlay', function () { return openFamilyModal(); });
    familyEditMap = {};
    allCharacters.forEach(function(c) { familyEditMap[c.id] = c.family || ''; });
    var af = new Set();
    allCharacters.forEach(function(c) { splitFamilies(c.family).forEach(function(f) { af.add(f); }); });
    var doo = ''; af.forEach(function(f) { doo += '<option value="' + esc(f) + '">'; });
    var body = document.getElementById('relFamilyBody');
    if (allCharacters.length === 0) {
      body.innerHTML = '<p style="text-align:center;color:var(--text-light);padding:20px;">先添加角色才能管理家族</p>';
    } else {
      body.innerHTML = allCharacters.map(function(c) {
        var fams = splitFamilies(c.family);
        var dots = fams.map(function(f) { return '<span class="fam-dot" style="background:' + (gFamilyColorMap[f] || '#ccc') + '" title="' + esc(f) + '"></span>'; }).join('');
        return '<div class="fam-row"><span class="fam-row-name">' + esc(c.name) + '</span><input type="text" class="fam-row-input" data-char-id="' + c.id + '" value="' + esc(c.family || '') + '" placeholder="多个用、分隔" list="famS_' + c.id + '"><datalist id="famS_' + c.id + '">' + doo + '</datalist><span class="fam-dots">' + dots + '</span></div>';
      }).join('');
      body.querySelectorAll('.fam-row-input').forEach(function(inp) {
        inp.addEventListener('input', function() { familyEditMap[parseInt(this.dataset.charId)] = this.value.trim(); });
      });
    }
    document.getElementById('relFamilyOverlay').classList.add('active');
  }
  function closeFamilyModal(discard) {
    if (!AppNavigation.isInternal()) {
      if (AppNavigation.isBusy()) return;
      return discard ? AppNavigation.close('relFamilyOverlay') : saveFamilies();
    }
    document.getElementById('relFamilyOverlay').classList.remove('active');
  }
  function saveFamilies() {
    return AppNavigation.save(async function () {
        var changes = Object.keys(familyEditMap).map(function (cid) {
          var character = allCharacters.find(function (item) { return item.id === Number(cid); });
          return { character: character, family: familyEditMap[cid].trim() };
        }).filter(function (item) { return item.character && (item.character.family || '').trim() !== item.family; });
        var results = await Promise.all(changes.map(async function (item) {
          try {
            var response = await fetch(API_CHAR + '/' + item.character.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ family: item.family }) });
            if (!response.ok) return false;
            item.character.family = item.family;
            return true;
          } catch (error) { return false; }
        }));
        if (results.some(Boolean)) markAppDataChanged();
        if (results.some(function (ok) { return !ok; })) throw new Error('部分家族保存失败，输入已保留，请重试');
        if (changes.length) showToast('家族已保存', 'success');
        return AppNavigation.close('relFamilyOverlay');
    });
  }

  function buildTypeTabs() {
    var ct = document.getElementById('typeTabs');
    if (!ct) return;
    var counts = {};
    REL_TYPES.forEach(function(t) { counts[t] = 0; });
    allRelations.forEach(function(r) { if (r.relation_type && counts[r.relation_type] !== undefined) counts[r.relation_type]++; });
    var h = '<button class="type-tab' + (activeType === '全部' ? ' active' : '') + '" onclick="VM.relations.selectType(\'全部\')">全部<span class="tab-count">' + allRelations.length + '</span></button>';
    REL_TYPES.filter(function(t) { return counts[t] > 0; }).sort(function(a, b) { return counts[b] - counts[a]; }).forEach(function(t) {
      h += '<button class="type-tab' + (activeType === t ? ' active' : '') + '" onclick="VM.relations.selectType(\'' + t + '\')">' + t + '<span class="tab-count">' + counts[t] + '</span></button>';
    });
    ct.innerHTML = h;
  }
  function selectType(type) {
    activeType = type;
    document.querySelectorAll('#view-relations .type-tab').forEach(function(t) { t.classList.remove('active'); });
    var tab = document.querySelector('#view-relations .type-tab[onclick="VM.relations.selectType(\'' + type + '\')"]');
    if (tab) tab.classList.add('active');
    renderRelList();
  }

  function enterExportMode() { if (!AppNavigation.isInternal()) return AppNavigation.enter('relExportMode', enterExportMode); exportMode = true; selectedIds.clear(); document.body.classList.add('export-mode'); renderRelList(); }
  function cancelExport() { if (!AppNavigation.isInternal()) return AppNavigation.close('relExportMode'); exportMode = false; selectedIds.clear(); document.body.classList.remove('export-mode'); renderRelList(); }
  function toggleCardClick(id) {
    var cb = document.querySelector('.rel-card[data-rel-id="' + id + '"] .rel-check');
    if (cb) { cb.checked = !cb.checked; toggleCardSelect(id, cb.checked); }
  }
  function toggleCardSelect(id, checked) {
    if (checked) selectedIds.add(id); else selectedIds.delete(id);
    var card = document.querySelector('.rel-card[data-rel-id="' + id + '"]');
    if (card) card.classList.toggle('selected', checked);
    updateExportButtons();
  }
  // 只把勾选态刷到已有 DOM 上，不整表重建：全选时重建整页会明显卡顿。
  function syncSelectionToDom() {
    document.querySelectorAll('#relList .rel-card[data-rel-id]').forEach(function(card) {
      var on = selectedIds.has(parseInt(card.dataset.relId, 10));
      card.classList.toggle('selected', on);
      var cb = card.querySelector('.rel-check'); if (cb) cb.checked = on;
    });
    updateExportButtons();
  }
  function toggleSelectAll() {
    var cards = document.querySelectorAll('#relList .rel-card[data-rel-id]');
    if (cards.length === 0) return;
    var vi = []; cards.forEach(function(c) { vi.push(parseInt(c.dataset.relId, 10)); });
    var as = vi.every(function(id) { return selectedIds.has(id); });
    if (as) vi.forEach(function(id) { selectedIds.delete(id); });
    else vi.forEach(function(id) { selectedIds.add(id); });
    syncSelectionToDom();
  }
  function updateExportButtons() {
    var btn = document.getElementById('relConfirmExportBtn');
    if (!btn) return;
    btn.disabled = selectedIds.size === 0;
    btn.textContent = selectedIds.size > 0 ? '确认导出 (' + selectedIds.size + ')' : '确认导出';
  }
  function confirmExport() {
    if (selectedIds.size === 0) return;
    var sel = allRelations.filter(function(r) { return selectedIds.has(r.id); });
    var ed = sel.map(mapRelExport);
    var js = JSON.stringify(ed, null, 2);
    var fn = '关系网_' + sel.length + '条关系_' + new Date().toISOString().slice(0, 10) + '.json';
    saveExportFile(js, fn, '已导出 ' + sel.length + ' 条关系');
    cancelExport();
  }

  function moveRelUp(id) {
    var idx = allRelations.findIndex(function(r) { return r.id === id; });
    if (idx <= 0) return;
    var t = allRelations[idx - 1]; allRelations[idx - 1] = allRelations[idx]; allRelations[idx] = t;
    saveRelOrder(); renderRelList();
  }
  function moveRelDown(id) {
    var idx = allRelations.findIndex(function(r) { return r.id === id; });
    if (idx < 0 || idx >= allRelations.length - 1) return;
    var t = allRelations[idx + 1]; allRelations[idx + 1] = allRelations[idx]; allRelations[idx] = t;
    saveRelOrder(); renderRelList();
  }

  function _tdGetItems() { return [].slice.call(_tdListEl.querySelectorAll('[data-drag-id]:not(.dragging)')); }
  function _tdFindTargetIdx(y) {
    var bi = _tdIdx, bd = Infinity;
    _tdGetItems().forEach(function(item) {
      var r = item.getBoundingClientRect(), mid = r.top + r.height / 2, d = Math.abs(y - mid);
      if (d < bd) { bd = d; bi = parseInt(item.dataset.dragIdx); }
    });
    return bd < 40 ? bi : _tdIdx;
  }
  function _tdCreateGhost() {
    if (!_tdEl) return;
    var r = _tdEl.getBoundingClientRect();
    _tdGhost = _tdEl.cloneNode(true);
    _tdGhost.style.cssText = 'position:fixed;z-index:9999;width:' + r.width + 'px;left:' + r.left + 'px;top:' + (_tdCurY - r.height / 2) + 'px;opacity:0.94;transform:scale(1.03);box-shadow:0 8px 28px rgba(0,0,0,.2);pointer-events:none;transition:none;border-radius:12px;background:#fffef9;';
    document.body.appendChild(_tdGhost);
    _tdEl.classList.add('dragging');
  }
  function _tdSwap(a, b) { if (a === b) return; var i = allRelations.splice(a, 1)[0]; allRelations.splice(b, 0, i); }
  function initTouchDrag() {
    _tdListEl = document.getElementById('relList');
    if (!_tdListEl) return;
    _tdListEl.addEventListener('touchstart', function(ev) {
      var h = ev.target.closest('.drag-handle'); if (!h) return;
      var c = h.closest('[data-drag-id]'); if (!c) return;
      _tdEl = c; _tdIdx = parseInt(c.dataset.dragIdx);
      _tdStartX = ev.touches[0].clientX; _tdStartY = ev.touches[0].clientY; _tdCurY = _tdStartY;
      _tdTimer = setTimeout(function() { _tdEnabled = true; _tdCreateGhost(); if (navigator.vibrate) navigator.vibrate(10); }, 400);
    }, { passive: false });
    _tdListEl.addEventListener('touchmove', function(ev) {
      if (!_tdEnabled) {
        if (_tdTimer && (Math.abs(ev.touches[0].clientY - _tdStartY) > 8 || Math.abs(ev.touches[0].clientX - _tdStartX) > 8)) { clearTimeout(_tdTimer); _tdTimer = null; _tdEl = null; _tdIdx = -1; }
        return;
      }
      ev.preventDefault();
      _tdCurY = ev.touches[0].clientY;
      if (_tdGhost) _tdGhost.style.top = (_tdCurY - _tdGhost.offsetHeight / 2) + 'px';
      var edge = 70;
      if (_tdCurY < edge) window.scrollBy(0, -6);
      else if (_tdCurY > window.innerHeight - edge) window.scrollBy(0, 6);
      var ni = _tdFindTargetIdx(_tdCurY);
      if (ni !== _tdIdx) { _tdSwap(_tdIdx, ni); _tdIdx = ni; renderRelList();
        var nc = _tdListEl.querySelector('[data-drag-idx="' + _tdIdx + '"]');
        if (nc) { _tdEl = nc; _tdEl.classList.add('dragging'); }
        if (_tdGhost) { _tdGhost.remove(); _tdCreateGhost(); }
      }
    }, { passive: false });
    _tdListEl.addEventListener('touchend', _tdEndDrag); _tdListEl.addEventListener('touchcancel', _tdEndDrag);
  }
  function _tdEndDrag() {
    clearTimeout(_tdTimer); _tdTimer = null;
    if (_tdEnabled) { _tdEnabled = false; if (_tdGhost) { _tdGhost.remove(); _tdGhost = null; } if (_tdEl) { _tdEl.classList.remove('dragging'); _tdEl = null; } saveRelOrder(); renderRelList(); }
    _tdEl = null; _tdIdx = -1;
  }
  function saveRelOrder() {
    fetch(API_REL + '/reorder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: allRelations.map(function(r, i) { return { id: r.id, sort_order: i }; }) }) }).catch(function() {});
    markAppDataChanged();   // 顺序已变：其它视图下次进入时重新取数据
  }

  // ====== Graph ======
  // 预先建立节点/家族索引：布局每步不再做线性 find，也不再重复拆分家族字符串。
  function indexGraphNodes() {
    gNodeIndex = new Map();
    gNodeFams = new Map();
    for (var i = 0; i < gNodes.length; i++) {
      var n = gNodes[i];
      gNodeIndex.set(n.id, n);
      gNodeFams.set(n.id, splitFamilies(n.family));
    }
  }

  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

  function layoutVisible() {
    var view = document.getElementById('view-relations');
    return !view || view.style.display !== 'none';   // 隐藏页不持续布局
  }

  function cancelLayout() {
    gLayout.epoch++;
    gLayout.running = false;
    gLayout.paused = false;
    if (gLayout.timer !== null) { clearTimeout(gLayout.timer); gLayout.timer = null; }
  }

  // 每块约 8ms，然后让出事件循环，避免长时间阻塞主线程；epoch 变化即取消旧布局。
  function layoutTick(epoch) {
    if (epoch !== gLayout.epoch || !gLayout.running) return;
    gLayout.timer = null;
    if (!layoutVisible()) { gLayout.paused = true; return; }
    var started = nowMs();
    while (gLayout.step < gLayout.total) {
      gSimulateStep(1 - gLayout.step / gLayout.total);
      gLayout.step++;
      if (nowMs() - started >= gLayout.budgetMs) break;
    }
    if (gLayout.step >= gLayout.total) {
      gLayout.running = false;
      graphDraw();
      return;
    }
    gLayout.timer = setTimeout(function() { layoutTick(epoch); }, 0);
  }

  function startLayout() {
    cancelLayout();
    gLayout.running = true;
    gLayout.step = 0;
    layoutTick(gLayout.epoch);
  }

  // 重新进入页面时恢复被暂停的布局（进度保留）。
  function resumeLayout() {
    if (!gLayout.running || !gLayout.paused) return;
    gLayout.paused = false;
    var epoch = gLayout.epoch;
    gLayout.timer = setTimeout(function() { layoutTick(epoch); }, 0);
  }

  function gSimulateStep(cooling) {
    var k = 110, repulsion = 6000, spring = 0.015, cg = 0.001;
    for (var i = 0; i < gNodes.length; i++) {
      for (var j = i + 1; j < gNodes.length; j++) {
        var dx = gNodes[j].x - gNodes[i].x, dy = gNodes[j].y - gNodes[i].y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 0.1;
        dist = Math.max(dist, 15);
        var force = repulsion / (dist * dist), fx = (dx / dist) * force * cooling, fy = (dy / dist) * force * cooling;
        if (!gNodes[i].fixed) { gNodes[i].vx -= fx; gNodes[i].vy -= fy; }
        if (!gNodes[j].fixed) { gNodes[j].vx += fx; gNodes[j].vy += fy; }
      }
    }
    gEdges.forEach(function(e) {
      var a = gNodeIndex.get(e.from);
      var b = gNodeIndex.get(e.to);
      if (!a || !b) return;
      var dx = b.x - a.x, dy = b.y - a.y, dist = Math.sqrt(dx * dx + dy * dy) || 0.1;
      var force = (dist - k) * spring * cooling, fx = (dx / dist) * force, fy = (dy / dist) * force;
      if (!a.fixed) { a.vx += fx; a.vy += fy; }
      if (!b.fixed) { b.vx -= fx; b.vy -= fy; }
    });
    var famK = 70, famSpring = 0.02;
    for (var i = 0; i < gNodes.length; i++) {
      for (var j = i + 1; j < gNodes.length; j++) {
        var a = gNodes[i], b = gNodes[j];
        var aFams = gNodeFams.get(a.id) || [], bFams = gNodeFams.get(b.id) || [];
        var linked = false;
        for (var fa = 0; fa < aFams.length && !linked; fa++) {
          if (bFams.indexOf(aFams[fa]) !== -1) linked = true;
        }
        if (!linked) continue;
        var dx = b.x - a.x, dy = b.y - a.y, dist = Math.sqrt(dx * dx + dy * dy) || 0.1;
        var force = (dist - famK) * famSpring * cooling, fx = (dx / dist) * force, fy = (dy / dist) * force;
        if (!a.fixed) { a.vx += fx; a.vy += fy; }
        if (!b.fixed) { b.vx -= fx; b.vy -= fy; }
      }
    }
    gNodes.forEach(function(n) {
      if (n.fixed) return;
      n.vx += (gW / 2 - n.x) * cg * cooling; n.vy += (gH / 2 - n.y) * cg * cooling;
      n.vx *= 0.82; n.vy *= 0.82;
      n.x += n.vx * cooling; n.y += n.vy * cooling;
    });
  }

  function gCross(o, a, b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); }
  function gConvexHull(pts) {
    if (pts.length <= 2) return pts;
    var sorted = pts.slice().sort(function(a, b) { return a.x - b.x || a.y - b.y; });
    var lower = [];
    sorted.forEach(function(p) { while (lower.length >= 2 && gCross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); });
    var upper = [];
    for (var i = sorted.length - 1; i >= 0; i--) { var p = sorted[i]; while (upper.length >= 2 && gCross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  function computeLabelOffsets(edgeArr) {
    var key = function(f, t) { return f < t ? f + '-' + t : t + '-' + f; };
    var groups = {};
    edgeArr.forEach(function(e, i) { var k = key(e.from, e.to); if (!groups[k]) groups[k] = []; groups[k].push(i); });
    var offsets = new Array(edgeArr.length).fill(0);
    for (var k in groups) { var indices = groups[k], n = indices.length; if (n <= 1) continue; indices.forEach(function(idx, ki) { offsets[idx] = (ki - (n - 1) / 2) * 2; }); }
    return offsets;
  }

  function drawFamilyClusters() {
    var fp = {};
    gNodes.forEach(function(n) { nodeFamilies(n).forEach(function(fam) { if (!fp[fam]) fp[fam] = []; fp[fam].push({ x: n.x, y: n.y }); }); });
    var pad = 18, nr = 16;
    for (var fam in fp) {
      var pts = fp[fam], color = gFamilyColorMap[fam] || '#8b5e3c';
      if (pts.length < 1) continue;
      if (pts.length === 1) {
        var r = nr + pad;
        gCtx.beginPath(); gCtx.arc(pts[0].x, pts[0].y, r, 0, Math.PI * 2);
        gCtx.fillStyle = color + '14'; gCtx.fill();
        gCtx.strokeStyle = color + '66'; gCtx.lineWidth = 1.5; gCtx.setLineDash([5, 3]); gCtx.stroke(); gCtx.setLineDash([]);
        gCtx.fillStyle = color; gCtx.font = '10px "PingFang SC","Microsoft YaHei",sans-serif'; gCtx.textAlign = 'center'; gCtx.textBaseline = 'bottom';
        gCtx.fillText(fam, pts[0].x, pts[0].y - r - 4);
        continue;
      }
      var periPts = [], samples = 8;
      pts.forEach(function(p) { for (var i = 0; i < samples; i++) { var a = (2 * Math.PI * i) / samples; periPts.push({ x: p.x + (nr + pad) * Math.cos(a), y: p.y + (nr + pad) * Math.sin(a) }); } });
      var hull = gConvexHull(periPts);
      if (hull.length < 3) {
        if (hull.length === 2) { gCtx.beginPath(); gCtx.moveTo(hull[0].x, hull[0].y); gCtx.lineTo(hull[1].x, hull[1].y); gCtx.strokeStyle = color + '66'; gCtx.lineWidth = (nr + pad) * 2; gCtx.lineCap = 'round'; gCtx.globalAlpha = 0.5; gCtx.stroke(); gCtx.globalAlpha = 1; gCtx.lineCap = 'butt'; }
        continue;
      }
      gCtx.beginPath(); gCtx.moveTo(hull[0].x, hull[0].y);
      for (var i = 1; i < hull.length; i++) gCtx.lineTo(hull[i].x, hull[i].y);
      gCtx.closePath();
      gCtx.fillStyle = color + '0F'; gCtx.fill();
      gCtx.strokeStyle = color + '66'; gCtx.lineWidth = 1.5; gCtx.setLineDash([5, 3]); gCtx.stroke(); gCtx.setLineDash([]);
      var cx = 0, cy = 0, topY = Infinity;
      hull.forEach(function(p) { cx += p.x; cy += p.y; topY = Math.min(topY, p.y); });
      cx /= hull.length; cy /= hull.length;
      gCtx.fillStyle = color; gCtx.font = '10px "PingFang SC","Microsoft YaHei",sans-serif'; gCtx.textAlign = 'center'; gCtx.textBaseline = 'bottom';
      gCtx.fillText(fam, cx, topY - 4);
    }
  }

  function graphDraw() {
    if (!gCtx) return;
    gCtx.clearRect(0, 0, gW, gH);
    gCtx.save(); gCtx.translate(gOffsetX, gOffsetY); gCtx.scale(gScale, gScale);
    drawFamilyClusters();
    // 聚焦集合：边和节点共用一份，避免重复计算
    var gFocusSet = gFocusId != null ? computeGFocusSet(gFocusId) : null;
    var lo = computeLabelOffsets(gEdges);
    gEdges.forEach(function(e, i) {
      var a = gNodeIndex.get(e.from), b = gNodeIndex.get(e.to);
      if (!a || !b) return;
      // 聚焦时：不连着选中角色的边压暗，让关系走向一眼可见
      var edgeRelevant = !gFocusSet || gFocusSet.has(e.from) || gFocusSet.has(e.to);
      var edgeAlpha = edgeRelevant ? 1 : G_FOCUS_DIM;
      var isB = ['CP', '朋友', '冤家', '亲属'].indexOf(e.type) !== -1, isT = e.type === '师生';
      var color = isB ? '#c2185b' : isT ? '#1565c0' : '#8b5e3c';
      var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
      var ux = dx / len, uy = dy / len, nr = gNodeR(), as_ = 7;
      var sx = a.x + ux * nr, sy = a.y + uy * nr, ex = b.x - ux * nr, ey = b.y - uy * nr;
      gCtx.strokeStyle = color; gCtx.globalAlpha = 0.7 * edgeAlpha; gCtx.lineWidth = isB ? 2.5 : 1.8;
      if (isT) gCtx.setLineDash([6, 4]);
      gCtx.beginPath(); gCtx.moveTo(sx, sy); gCtx.lineTo(ex, ey); gCtx.stroke(); gCtx.setLineDash([]);
      gCtx.globalAlpha = 0.9 * edgeAlpha; gCtx.fillStyle = color;
      gCtx.beginPath(); gCtx.moveTo(ex, ey);
      gCtx.lineTo(ex - ux * as_ - uy * as_ * 0.6, ey - uy * as_ + ux * as_ * 0.6);
      gCtx.lineTo(ex - ux * as_ + uy * as_ * 0.6, ey - uy * as_ - ux * as_ * 0.6);
      gCtx.closePath(); gCtx.fill();
      if (isB) { gCtx.beginPath(); gCtx.moveTo(sx, sy); gCtx.lineTo(sx + ux * as_ - uy * as_ * 0.6, sy + uy * as_ + ux * as_ * 0.6); gCtx.lineTo(sx + ux * as_ + uy * as_ * 0.6, sy + uy * as_ - ux * as_ * 0.6); gCtx.closePath(); gCtx.fill(); }
      if (e.type) {
        var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, px_ = -uy, py_ = ux;
        var off = (lo[i] || 0) * 12, lx = mx + px_ * off, ly = my + py_ * off;
        gCtx.globalAlpha = 0.9 * edgeAlpha; gCtx.font = '10px "PingFang SC","Microsoft YaHei",sans-serif';
        var tw = gCtx.measureText(e.type).width;
        gCtx.fillStyle = themeVar('--canvas-label-bg','#fffef9'); gCtx.fillRect(lx - tw / 2 - 3, ly - 7, tw + 6, 14);
        gCtx.fillStyle = color; gCtx.textAlign = 'center'; gCtx.textBaseline = 'middle'; gCtx.fillText(e.type, lx, ly);
      }
      gCtx.globalAlpha = 1;
    });
    gNodes.forEach(function(n) {
      var fc = nodeFamilyColor(n);
      var av = gAvatarCache.get(n.id);
      var r = gNodeR();
      // 聚焦时：与选中角色无关的节点整体压暗
      var relevant = !gFocusSet || gFocusSet.has(n.id);
      gCtx.globalAlpha = relevant ? 1 : G_FOCUS_DIM;
      // 底圆：无头像时是家族色圆；有头像时也先铺一层，防止图片未就绪时透出画布。
      gCtx.beginPath(); gCtx.arc(n.x, n.y, r, 0, Math.PI * 2);
      gCtx.fillStyle = n === gDragNode ? '#c49a6c' : fc; gCtx.fill();
      if (av) {
        // 头像按圆形裁进节点圆内（图片本身已是圆形画布，直接缩放贴入即可）
        gCtx.save();
        gCtx.beginPath(); gCtx.arc(n.x, n.y, r, 0, Math.PI * 2); gCtx.clip();
        gCtx.drawImage(av, n.x - r, n.y - r, r * 2, r * 2);
        gCtx.restore();
      }
      // 家族色描边（有头像时也保留，用于区分家族）
      gCtx.beginPath(); gCtx.arc(n.x, n.y, r, 0, Math.PI * 2);
      gCtx.strokeStyle = themeVar('--stroke-ring','#fffef9'); gCtx.lineWidth = 2; gCtx.stroke();
      // 聚焦态：选中的本人再加一圈醒目虚线环，和「相关的人」区分开
      if (gFocusId != null && n.id === gFocusId) {
        gCtx.beginPath(); gCtx.arc(n.x, n.y, r + 6, 0, Math.PI * 2);
        gCtx.strokeStyle = themeVar('--accent', '#8b5e3c'); gCtx.lineWidth = 2.5;
        gCtx.setLineDash([5, 3]); gCtx.stroke(); gCtx.setLineDash([]);
      }
      // 节点名称画在彩色圆外，取主题正文色：浅色主题深字、深色主题浅字，避免与画布同色看不见
      // 字号与偏移随节点半径缩放，否则大屏上标签会贴着大圆、显得过小
      gCtx.fillStyle = themeVar('--text','#3d2b1f'); gCtx.font = Math.round(r * 0.69) + 'px "PingFang SC","Microsoft YaHei",sans-serif'; gCtx.textAlign = 'center'; gCtx.textBaseline = 'top';
      var label = n.name || ('#' + n.id); if (label.length > 5) label = label.slice(0, 4) + '…';
      gCtx.fillText(label, n.x, n.y + r + 4);
      gCtx.globalAlpha = 1;   // 每个节点画完复位
    });
    gCtx.restore();
  }

  function screenToCanvas(x, y) { return { x: (x - gOffsetX) / gScale, y: (y - gOffsetY) / gScale }; }
  function nodeAt(x, y) { var tol = gNodeR() + 6; for (var i = gNodes.length - 1; i >= 0; i--) { var n = gNodes[i], dx = x - n.x, dy = y - n.y; if (dx * dx + dy * dy <= tol * tol) return n; } return null; }

  function onTouchStart(e) {
    e.preventDefault();
    if (e.touches.length === 1) {
      var rect = gCanvas.getBoundingClientRect(), x = e.touches[0].clientX - rect.left, y = e.touches[0].clientY - rect.top;
      gTouchStartX = x; gTouchStartY = y; gTouchMoved = false;
      // 屏幕坐标另存一份：双击的「两下是否挨着」必须用屏幕坐标判断。
      // 画布相对坐标会被 #gFocusBanner 顶动，第一下之后立刻偏 66px。
      gTouchClientX = e.touches[0].clientX; gTouchClientY = e.touches[0].clientY;
      var p = screenToCanvas(x, y), node = nodeAt(p.x, p.y);
      if (node) { gDragNode = node; node.fixed = true; }
      else { gPanning = true; gLastX = x; gLastY = y; }
    } else if (e.touches.length === 2) {
      var dx = e.touches[0].clientX - e.touches[1].clientX, dy = e.touches[0].clientY - e.touches[1].clientY;
      gLastTouchDist = Math.sqrt(dx * dx + dy * dy); gDragNode = null; gPanning = false;
    }
  }
  function onTouchMove(e) {
    e.preventDefault();
    if (e.touches.length === 1) {
      var rect = gCanvas.getBoundingClientRect(), x = e.touches[0].clientX - rect.left, y = e.touches[0].clientY - rect.top;
      var dx = x - gTouchStartX, dy = y - gTouchStartY;
      if (dx * dx + dy * dy > G_DBL_TAP_MOVE_TOL * G_DBL_TAP_MOVE_TOL) gTouchMoved = true;
      if (gDragNode) { var p = screenToCanvas(x, y); gDragNode.x = p.x; gDragNode.y = p.y; gDragNode.vx = 0; gDragNode.vy = 0; graphDraw(); }
      else if (gPanning) { gOffsetX += x - gLastX; gOffsetY += y - gLastY; gLastX = x; gLastY = y; graphDraw(); }
    } else if (e.touches.length === 2) {
      gTouchMoved = true;
      var dx = e.touches[0].clientX - e.touches[1].clientX, dy = e.touches[0].clientY - e.touches[1].clientY;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (gLastTouchDist > 0) { gScale = Math.max(0.3, Math.min(3, gScale * (dist / gLastTouchDist))); graphDraw(); }
      gLastTouchDist = dist;
    }
  }
  function onTouchEnd(e) {
    if (e.touches.length === 0) {
      if (!gTouchMoved) {
        var now = Date.now();
        // 双击判定**只看「两下手指落点是否挨着 + 是否够快」**，第二下不再重新做命中检测。
        // 为什么不能重新命中：第一下点中节点后 setGFocus 会显示 #gFocusBanner，
        // 它是 canvas 上方的正常流元素，一带人物 chip 就有 66px 高（实测 390×844），
        // 一出现就把 canvas 往下顶 66px。手指还停在同一块屏幕上，换算到画布坐标却已经
        // 偏了 66px，而命中半径只有 gNodeR()+6=22px —— 第二下必然落空，
        // 还会被当成「点空白」把刚点亮的聚焦清掉，表现就是「双击永远打不开详情」。
        var nearLast = (now - gLastTapTime) < G_DBL_TAP_DELAY &&
          Math.abs(gTouchClientX - gLastTapX) < G_DBL_TAP_SLOP &&
          Math.abs(gTouchClientY - gLastTapY) < G_DBL_TAP_SLOP;
        if (gLastTapNodeId != null && nearLast) {
          // 双击 = 查看角色信息（恒定行为，不加别的分叉）+ 顺手聚焦
          var id = gLastTapNodeId;
          gLastTapTime = 0; gLastTapNodeId = null;
          gLastTapX = gLastTapY = 0;
          showCharInfo(id);
          setGFocus(id);
        } else {
          var p = screenToCanvas(gTouchStartX, gTouchStartY), node = nodeAt(p.x, p.y);
          if (node) {
            // 单击 = 聚焦高亮（与桌面版语义一致）
            toggleGFocus(node.id);
            gLastTapTime = now; gLastTapNodeId = node.id;
            gLastTapX = gTouchClientX; gLastTapY = gTouchClientY;
          } else {
            // 点空白 = 取消聚焦
            clearGFocus();
            gLastTapTime = 0; gLastTapNodeId = null;
            gLastTapX = gLastTapY = 0;
          }
        }
      }
      if (gDragNode) { gDragNode.fixed = false; gDragNode = null; }
      gPanning = false; gLastTouchDist = 0;
    }
  }
  function onMouseDown(e) {
    var rect = gCanvas.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
    var p = screenToCanvas(x, y), node = nodeAt(p.x, p.y);
    gMousePanMoved = false;
    if (node) {
      gDragNode = node; node.fixed = true; gDragging = true;
      gMouseDownNodeX = node.x; gMouseDownNodeY = node.y;   // 判断是否算"拖动"的基准
    } else { gPanning = true; gLastX = x; gLastY = y; }
  }
  function onMouseMove(e) {
    if (!gDragging && !gPanning) return;
    var rect = gCanvas.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
    if (gDragNode) { var p = screenToCanvas(x, y); gDragNode.x = p.x; gDragNode.y = p.y; graphDraw(); }
    else if (gPanning) {
      if (Math.abs(x - gLastX) > 3 || Math.abs(y - gLastY) > 3) gMousePanMoved = true;
      gOffsetX += x - gLastX; gOffsetY += y - gLastY; gLastX = x; gLastY = y; graphDraw();
    }
  }
  function onMouseUp() {
    if (gDragNode) {
      // 拖动过半个身位才算"拖"，否则按点击处理（避免想点却因手抖变成拖动、
      // 结果既没聚焦又挪了位置）。
      var moved = Math.abs(gDragNode.x - gMouseDownNodeX) > 3 || Math.abs(gDragNode.y - gMouseDownNodeY) > 3;
      if (!moved) {
        // 鼠标也补一套双击（页面在电脑浏览器里打开时，「双击查看」的提示才不算骗人）。
        // 不用原生 dblclick：那会先触发两次 mouseup → toggleGFocus 开了又关，
        // 再叠一次 showCharInfo，高亮状态会闪。
        var mid = gDragNode.id, nowMs = Date.now();
        if (gLastTapNodeId === mid && (nowMs - gLastTapTime) < G_DBL_TAP_DELAY) {
          gLastTapTime = 0; gLastTapNodeId = null;
          showCharInfo(mid);
          setGFocus(mid);
        } else {
          toggleGFocus(mid);
          gLastTapTime = nowMs; gLastTapNodeId = mid;
          gLastTapX = gLastTapY = 0;
        }
      }
      gDragNode.fixed = false; gDragNode = null;
    } else if (gPanning && !gMousePanMoved) {
      clearGFocus();   // 点空白取消聚焦
    }
    gDragging = false; gPanning = false; gMousePanMoved = false;
  }
  function onWheel(e) { e.preventDefault(); gScale = Math.max(0.3, Math.min(3, gScale * (e.deltaY < 0 ? 1.1 : 0.9))); graphDraw(); }

  // ---- 节点头像：把 face_crop.img 指定的那张图按 face_crop 裁成圆形画布并缓存 ----
  // 返回缓存里的 Image（含已裁好的圆形内容）或 null（无图/无取脸/加载失败）。
  // drawAvatar 只读缓存、绝不同步发起加载，避免拖拽重绘时反复卡顿。
  // 取脸图引用优先用 faceRef（names 投影带出的、face_crop.img 指向的那张），
  // 完整记录没有 faceRef 时退回首图 firstRef —— 与 face_crop.img 同源，语义一致。
  function avatarRefOf(c) {
    return (c && (c.faceRef || c.firstRef)) || '';
  }
  function avatarKey(c) {
    var ref = avatarRefOf(c);
    if (!c || !c.face_crop || !ref) return '';
    return ref + '|' + c.face_crop;
  }

  function loadAvatars() {
    if (!window.FaceCrop) return;
    allCharacters.forEach(function(c) {
      var key = avatarKey(c);
      if (!key) { gAvatarCache.delete(c.id); gAvatarSig.delete(c.id); return; }
      if (gAvatarSig.get(c.id) === key) return;   // 已加载/在途：不重复
      gAvatarSig.set(c.id, key);
      var crop = FaceCrop.parse(c.face_crop);
      var src = safeImageSrc(avatarRefOf(c));
      if (!crop || !src) { gAvatarCache.set(c.id, null); return; }
      var im = new Image();
      im.onload = function() {
        FaceCrop.cropToCanvas(im, crop, 96).then(function(cv) {
          // 直接把圆形画布存进缓存（不走 toDataURL）：Android 端图片来自
          // appassets.androidplatform.net，对 file:// 页面而言是跨域，toDataURL 会因
          // canvas 被污染而抛错；canvas 本身可直接被 drawImage 使用。
          gAvatarCache.set(c.id, cv || null);
          if (gNodes.length) graphDraw();
        });
      };
      im.onerror = function() { gAvatarCache.set(c.id, null); };
      im.src = src;
    });
  }

  function graphInit() {
    gCanvas = document.getElementById('graphCanvas');
    var wrap = document.getElementById('canvasWrap'), empty = document.getElementById('graphEmpty');
    if (!gCanvas || !wrap) return;
    buildFamilyColors();
    if (allCharacters.length === 0) { empty.style.display = 'flex'; empty.textContent = '先添加角色'; if (gCtx) gCtx.clearRect(0, 0, gW, gH); return; }
    empty.style.display = 'none';
    gW = wrap.clientWidth; gH = wrap.clientHeight;
    gDpr = window.devicePixelRatio || 1;
    gCanvas.width = gW * gDpr; gCanvas.height = gH * gDpr;
    gCanvas.style.width = gW + 'px'; gCanvas.style.height = gH + 'px';
    gCtx = gCanvas.getContext('2d'); gCtx.setTransform(gDpr, 0, 0, gDpr, 0, 0);
    // 本轮 edges 先设置好，初次布局才会用到本轮关系。
    gEdges = allRelations.map(function(r) { return { from: r.from_char_id, to: r.to_char_id, type: r.relation_type || '' }; });
    var existingIds = new Set(gNodes.map(function(n) { return n.id; }));
    var currentIds = new Set(allCharacters.map(function(c) { return c.id; }));
    var needRelayout = existingIds.size !== currentIds.size;
    if (!needRelayout) currentIds.forEach(function(id) { if (!existingIds.has(id)) needRelayout = true; });
    if (needRelayout || gNodes.length === 0) {
      var bigW = gW * 2, bigH = gH * 2;
      var families = []; for (var k in gFamilyColorMap) families.push(k);
      var famCenters = {};
      families.forEach(function(fam, i) { var a = (i / Math.max(families.length, 1)) * Math.PI * 2; var r = Math.min(bigW, bigH) * 0.35; famCenters[fam] = { x: gW / 2 + r * Math.cos(a), y: gH / 2 + r * Math.sin(a) }; });
      gNodes = allCharacters.map(function(c) {
        var fams = splitFamilies(c.family), x, y;
        if (fams.length > 0 && famCenters[fams[0]]) { var center = famCenters[fams[0]]; x = center.x + (Math.random() - 0.5) * 80; y = center.y + (Math.random() - 0.5) * 80; }
        else { x = (gW - bigW) / 2 + Math.random() * bigW; y = (gH - bigH) / 2 + Math.random() * bigH; }
        return { id: c.id, name: c.name, family: c.family || '', x: x, y: y, vx: 0, vy: 0, fixed: false };
      });
      indexGraphNodes();
      loadAvatars();
      startLayout();   // 300 步按时间预算分块执行，期间让出事件循环
    } else {
      allCharacters.forEach(function(c) { var n = gNodeIndex.get(c.id) || gNodes.find(function(n) { return n.id === c.id; }); if (n) { n.name = c.name; n.family = c.family || ''; } });
      indexGraphNodes();
      loadAvatars();
      if (gLayout.running) resumeLayout(); else graphDraw();
    }
    if (!gCanvas._bound) {
      gCanvas.addEventListener('touchstart', onTouchStart, { passive: false });
      gCanvas.addEventListener('touchmove', onTouchMove, { passive: false });
      gCanvas.addEventListener('touchend', onTouchEnd);
      gCanvas.addEventListener('mousedown', onMouseDown); gCanvas.addEventListener('mousemove', onMouseMove);
      gCanvas.addEventListener('mouseup', onMouseUp); gCanvas.addEventListener('mouseleave', onMouseUp);
      gCanvas.addEventListener('wheel', onWheel, { passive: false });
      gCanvas._bound = true;
    }
    graphDraw();
  }

  function graphZoom(f) { gScale = Math.max(0.3, Math.min(3, gScale * f)); graphDraw(); }
  function graphReset() {
    gScale = 1; gOffsetX = 0; gOffsetY = 0; buildFamilyColors();
    var bigW = gW * 2, bigH = gH * 2;
    var families = []; for (var k in gFamilyColorMap) families.push(k);
    var famCenters = {};
    families.forEach(function(fam, i) { var a = (i / Math.max(families.length, 1)) * Math.PI * 2; var r = Math.min(bigW, bigH) * 0.35; famCenters[fam] = { x: gW / 2 + r * Math.cos(a), y: gH / 2 + r * Math.sin(a) }; });
    gNodes = allCharacters.map(function(c) {
      var fams = splitFamilies(c.family), x, y;
      if (fams.length > 0 && famCenters[fams[0]]) { var center = famCenters[fams[0]]; x = center.x + (Math.random() - 0.5) * 80; y = center.y + (Math.random() - 0.5) * 80; }
      else { x = (gW - bigW) / 2 + Math.random() * bigW; y = (gH - bigH) / 2 + Math.random() * bigH; }
      return { id: c.id, name: c.name, family: c.family || '', x: x, y: y, vx: 0, vy: 0, fixed: false };
    });
    gEdges = allRelations.map(function(r) { return { from: r.from_char_id, to: r.to_char_id, type: r.relation_type || '' }; });
    indexGraphNodes();
    startLayout();   // 重置：取消旧 generation，按 300 步重新分块布局
  }

  window.addEventListener('resize', function() {
    if (gCanvas && allCharacters.length > 0) {
      var wrap = document.getElementById('canvasWrap');
      var prevR = gNodeR();          // 必须在更新 gW/gH 之前取：这是旧尺寸对应的半径
      gW = wrap.clientWidth; gH = wrap.clientHeight;
      gCanvas.width = gW * gDpr; gCanvas.height = gH * gDpr;
      gCanvas.style.width = gW + 'px'; gCanvas.style.height = gH + 'px';
      gCtx.setTransform(gDpr, 0, 0, gDpr, 0, 0);
      // 半径档位跨档（手机↔平板，旋转/分屏都可能触发）：旧坐标是按旧半径排布的，
      // 直接换半径会让节点互相压住。这里保持各节点相对位置做一次等比缩放即可，
      // 不重新随机布局（否则用户拖过的位置会被打乱）。
      var newR = gNodeR();
      if (newR !== prevR && prevR > 0 && gNodes.length > 0) {
        var k = newR / prevR;
        gNodes.forEach(function(n) {
          // 以画布中心为原点做线性缩放，让节点间距随半径同步放大/缩小
          n.x = gW / 2 + (n.x - gW / 2) * k;
          n.y = gH / 2 + (n.y - gH / 2) * k;
        });
      }
      graphDraw();
    }
  });

  document.getElementById('relFamilyOverlay').addEventListener('click', function(ev) { if (ev.target === this) closeFamilyModal(); });
  document.getElementById('relInfoOverlay').addEventListener('click', function(ev) { if (ev.target === this) closeInfoModal(); });
  document.getElementById('relDeleteOverlay').addEventListener('click', function(ev) { if (ev.target === this) closeDeleteModal(); });

  // 关系类型挂可点的下拉：预设类型 + 数据里已经用过的类型（原来 datalist 点不动）
  var REL_TYPE_PRESET = ['朋友', 'CP', '单箭头', '师生', '冤家', '继承记忆', '参与组建', '亲属'];
  var typeCombo = null;
  function initTypeCombo() {
    if (typeCombo) return;
    typeCombo = attachComboPicker('relType', function () {
      var list = REL_TYPE_PRESET.slice();
      for (var i = 0; i < allRelations.length; i++) {
        var t = (allRelations[i].relation_type || '').trim();
        if (t && list.indexOf(t) === -1) list.push(t);
      }
      return list;
    });
  }

  function init() { initTouchDrag(); initTypeCombo(); return loadData(); }

  AppNavigation.register('relModalOverlay', { dispose: closeModal, back: closeModalAutoSave });
  AppNavigation.register('relDeleteOverlay', { dispose: closeDeleteModal });
  AppNavigation.register('relInfoOverlay', { capture: function () { return infoCharId; }, restore: showCharInfo, dispose: closeInfoModal });
  AppNavigation.register('relFamilyOverlay', { dispose: closeFamilyModal, back: closeFamilyModal });
  AppNavigation.register('relExportMode', { isOpen: function () { return currentView === 'relations' && exportMode; }, dispose: cancelExport });
  function captureNavigation() {
    return { type: activeType, search: document.getElementById('relSearchInput').value, exporting: exportMode, selected: Array.from(selectedIds), scale: gScale, x: gOffsetX, y: gOffsetY, focus: gFocusId };
  }
  function restoreNavigation(state) {
    if (state) { activeType = state.type; document.getElementById('relSearchInput').value = state.search; exportMode = state.exporting; selectedIds = new Set(state.selected); }
    return Promise.resolve(loadData()).then(function () {
      if (state) { gScale = state.scale; gOffsetX = state.x; gOffsetY = state.y; setGFocus(state.focus); }
      selectType(activeType); onSearch(); graphDraw();
      document.body.classList.toggle('export-mode', exportMode);
    });
  }
  return {
    captureNavigation: captureNavigation, restoreNavigation: restoreNavigation,
    init: init, refresh: loadData,
    onSearch: onSearch, clearSearch: clearSearch,
    openCreateModal: openCreateModal, openEditModal: openEditModal, submitForm: submitForm,
    openDeleteModal: openDeleteModal, closeDeleteModal: closeDeleteModal, confirmDelete: confirmDelete,
    closeModal: closeModal, closeInfoModal: closeInfoModal, startRelationFromInfo: startRelationFromInfo,
    openFamilyModal: openFamilyModal, closeFamilyModal: closeFamilyModal, saveFamilies: saveFamilies,
    selectType: selectType,
    enterExportMode: enterExportMode, cancelExport: cancelExport,
    toggleCardClick: toggleCardClick, toggleCardSelect: toggleCardSelect, toggleSelectAll: toggleSelectAll, confirmExport: confirmExport,
    moveRelUp: moveRelUp, moveRelDown: moveRelDown,
    focusRelation: focusRelation,
    graphZoom: graphZoom, graphReset: graphReset,
    graphRedraw: graphDraw,
    setGFocus: setGFocus, clearGFocus: clearGFocus
  };
})();

// Each shortcut is one logical destination, with the originating screen in history.
function openCharDetailFromStats(id) {
  return AppNavigation.enter('indexDetailOverlay', function () {
    navigateTo('index');
    return VM.index.openDetailModal(id);
  });
}
function openRelationFocusFromStats(id) {
  return AppNavigation.enter('view:relations', function () {
    var ready = navigateTo('relations');
    VM.relations.setGFocus(id, { scrollToGraph: true });
    return ready;
  });
}
function openWorldDetailFromStats(id) {
  return AppNavigation.enter('worldDetailOverlay', function () {
    navigateTo('worldview');
    return VM.worldview.openDetailModal(id);
  });
}

// ======================== 全量字数排行（统计页「查看全部」）========================
// 「设定最厚」「最长的世界观条目」两个榜单只给 Top N，「查看全部」拉全量。
// 数据走 /api/stats/ranks：Android 端由 api-shim 直接聚合 IndexedDB，桌面端由后端算，
// 前端一律**不做字数计算**，避免 CHAR_TEXT_FIELDS 在三处各写一遍。
var STATS_RANK_META = {
  chars:  { icon: '📝', title: '设定最厚' },
  worlds: { icon: '🌍', title: '最长的世界观条目' }
};
var statsRankCache = null;   // {characters, worlds} —— 一次渲染周期内复用

// 面板头右侧的「全部 N 条」。手机屏窄，文案要短 —— 早前用「查看全部 83 位角色」，
// 与 note 并排时把「最长的世界观条目」标题挤成两行、按钮还溢出到面板外。
function moreBtn(kind, total, noun) {
  var n = Number(total) || 0;
  if (!n) return '';
  return '<button class="stats-panel-more" onclick="openStatsRank(\'' + kind + '\')">全部 ' +
    n + ' ' + (noun || '条') + ' ›</button>';
}

function openStatsRank(kind) {
  var meta = STATS_RANK_META[kind];
  if (!meta) return Promise.resolve(false);
  return AppNavigation.enter('statsRankOverlay', function () {
    document.getElementById('statsRankTitle').textContent = meta.icon + ' ' + meta.title;
    document.getElementById('statsRankSub').textContent = '';
    document.getElementById('statsRankOverlay').classList.add('active');
    return paintStatsRank(kind);
  });
}

function paintStatsRank(kind) {
  var body = document.getElementById('statsRankBody');
  if (statsRankCache) { renderStatsRank(kind, statsRankCache); return Promise.resolve(); }
  body.innerHTML = '<div class="stats-note" style="padding:26px 0;text-align:center;">正在统计…</div>';
  return fetch('/api/stats/ranks').then(function(r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function(d) {
    statsRankCache = d;
    renderStatsRank(kind, d);
  }).catch(function(e) {
    body.innerHTML = '<div class="stats-note" style="padding:26px 0;text-align:center;">加载失败：' +
      esc(e.message) + '</div>';
  });
}

function renderStatsRank(kind, d) {
  var isChar = (kind === 'chars');
  var rows = (isChar ? d.characters : d.worlds) || [];
  document.getElementById('statsRankSub').textContent =
    (isChar ? '全字段字数' : '正文内容字数') + ' · 共 ' + rows.length + ' 条 · 按字数降序';

  var body = document.getElementById('statsRankBody');
  if (!rows.length) {
    body.innerHTML = '<div class="stats-note" style="padding:26px 0;text-align:center;">暂无数据</div>';
    return;
  }
  body.innerHTML = '<div class="stats-rank-list">' + rows.map(function(it, i) {
    var name = isChar ? (it.name || '') : (it.title || '');
    var val  = isChar ? it.value : it.chars;
    var sub  = isChar
      ? [it.university, it.region].filter(Boolean).join(' · ')
      : [it.main_category, it.category].filter(Boolean).join(' · ');
    var clickable = (it.id != null);
    var oc = clickable ? ' onclick="openStatsRankRow(\'' + kind + '\',' + it.id + ')"' : '';
    return '<div class="stats-rank-row' + (clickable ? ' tappable' : '') + '"' + oc + '>' +
      '<span class="stats-rank-no">' + (i + 1) + '</span>' +
      '<span class="stats-rank-main">' +
        '<span class="stats-rank-name" title="' + esc(name) + '">' + esc(name) + '</span>' +
        (sub ? '<span class="stats-rank-sub">' + esc(sub) + '</span>' : '') +
      '</span>' +
      '<span class="stats-rank-val">' + (Number(val) || 0).toLocaleString() +
        '<small> 字</small></span>' +
      (clickable ? '<span class="stats-rank-go">›</span>' : '') +
    '</div>';
  }).join('') + '</div>';
}

// 从排行点进详情：先让排行层退出屏幕（capture 已把它记进历史），
// 返回时导航栈会原样恢复排行列表和滚动位置。
function openStatsRankRow(kind, id) {
  var isChar = (kind === 'chars');
  return AppNavigation.enter(isChar ? 'indexDetailOverlay' : 'worldDetailOverlay', function () {
    var rankEl = document.getElementById('statsRankOverlay');
    if (rankEl) rankEl.classList.remove('active');
    if (isChar) {
      navigateTo('index');
      return VM.index.openDetailModal(id);
    }
    navigateTo('worldview');
    return VM.worldview.openDetailModal(id);
  });
}

function closeStatsRank() {
  return AppNavigation.close('statsRankOverlay');
}

AppNavigation.register('statsRankOverlay', {
  dispose: function () {
    var el = document.getElementById('statsRankOverlay');
    if (el) el.classList.remove('active');
  }
});

// ======================== 总览统计 ========================
// 数据来自 fetch('/api/stats')：Android 端由 api-shim.js 直接聚合 IndexedDB，
// 口径与 server/backend.py 的 /api/stats 保持一致（改口径要三处同改）。
VM.stats = (function() {
  var API = '/api/stats';
  var loadedRevision = -1;
  var loading = false;

  var PALETTE = ['c1','c2','c3','c4','c5','c6','c7','c8'];
  function pickColor(i) { return PALETTE[i % PALETTE.length]; }
  function num(v) { return typeof v === 'number' ? v : 0; }

  // 横向条形图
  // 横向条形图。
  //   maxRows —— 超出则截断
  //   opts    —— { pct:false, unit:'字' }：不显示百分比，条尾显示原值 + 单位
  function barChart(items, total, maxRows, opts) {
    items = items || [];
    if (!items.length) return '<div class="stats-note">暂无数据</div>';
    opts = opts || {};
    var showPct = opts.pct !== false;      // 默认显示百分比
    var unit = opts.unit || '%';
    if (maxRows && items.length > maxRows) items = items.slice(0, maxRows);
    var sum = total || items.reduce(function(a, b) { return a + num(b.count); }, 0) || 1;
    var max = items.reduce(function(a, b) { return Math.max(a, num(b.count)); }, 0) || 1;
    return items.map(function(it, i) {
      var w = Math.max(2, Math.round(num(it.count) / max * 100));
      var suffix;
      if (showPct) {
        var pct = num(it.count) / sum * 100;
        suffix = (pct >= 10 ? pct.toFixed(0) : pct.toFixed(1)) + '%';
      } else {
        suffix = unit;
      }
      return '<div class="stats-bar-row">' +
        '<div class="stats-bar-meta">' +
          '<span class="stats-bar-name" title="' + esc(it.name) + '">' + esc(it.name) + '</span>' +
          '<span class="stats-bar-count">' + num(it.count) + '<span class="stats-bar-pct">' + suffix + '</span></span>' +
        '</div>' +
        '<div class="stats-bar-track"><div class="stats-bar-fill ' + pickColor(i) + '" style="width:' + w + '%"></div></div>' +
      '</div>';
    }).join('');
  }

  function pillGroup(items, total) {
    items = items || [];
    if (!items.length) return '<div class="stats-note">暂无数据</div>';
    var sum = total || items.reduce(function(a, b) { return a + num(b.count); }, 0) || 1;
    return '<div class="stats-pill-group">' + items.map(function(it, i) {
      var pct = num(it.count) / sum * 100;
      return '<span class="stats-pill">' +
        '<span class="stats-pill-dot" style="background:var(--' + pickColor(i) + ')"></span>' +
        esc(it.name) + ' <span class="stats-pill-count">' + num(it.count) + '</span>' +
        '<span class="stats-pill-pct">' + pct.toFixed(0) + '%</span>' +
      '</span>';
    }).join('') + '</div>';
  }

  function facts(list) {
    return '<div class="stats-facts">' + list.map(function(f) {
      return '<div class="stats-fact"><div class="stats-fact-label">' + f[0] + '</div>' +
        '<div class="stats-fact-value">' + esc(f[1]) + (f[2] ? '<small>' + f[2] + '</small>' : '') + '</div></div>';
    }).join('') + '</div>';
  }

  // action —— 可选：面板头右侧的额外按钮 HTML（如「查看全部 83 位」）
  function panel(title, note, body, action) {
    var right = (note || action)
      ? '<span class="stats-panel-head-right">' +
          (note ? '<span class="stats-panel-note">' + note + '</span>' : '') +
          (action || '') +
        '</span>'
      : '';
    return '<div class="stats-panel"><div class="stats-panel-head">' +
      '<span class="stats-panel-title">' + title + '</span>' + right +
      '</div>' + body + '</div>';
  }

  function hexToRgb(hex) {
    var h = (hex || '').replace('#', '');
    if (h.length !== 6) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }

  // 地区关系矩阵：与桌面版 stats.html 的 buildMatrix 同口径。
  // cross = [{from, to, count}]（含同地区自环与跨地区对），regions 用于限定表头地区范围。
  function matrixHTML(cross, regions) {
    if (!cross || !cross.length) return '<div class="stats-note">暂无跨地区关系数据</div>';
    var freq = {};
    cross.forEach(function(r) { freq[r.from] = (freq[r.from] || 0) + r.count; freq[r.to] = (freq[r.to] || 0) + r.count; });
    var list = (regions && regions.length ? regions.map(function(r) { return r.name; }) : Object.keys(freq))
      .filter(function(n) { return freq[n] != null; })
      .sort(function(a, b) { return freq[b] - freq[a]; })
      .slice(0, 14);
    if (!list.length) return '<div class="stats-note">暂无跨地区关系数据</div>';
    var idx = {};
    list.forEach(function(n, i) { idx[n] = i; });
    var m = list.map(function() { return list.map(function() { return 0; }); });
    var max = 0;
    cross.forEach(function(r) {
      var a = idx[r.from], b = idx[r.to];
      if (a == null || b == null) return;
      m[a][b] += r.count;
      if (a !== b) m[b][a] += r.count;
      if (m[a][b] > max) max = m[a][b];
    });
    var base = (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '').trim() || '#8b5e3c';
    var rgb = hexToRgb(base) || { r: 139, g: 94, b: 60 };
    var html = '<div class="matrix-wrap"><table class="matrix"><thead><tr><th></th>';
    list.forEach(function(n) { html += '<th>' + esc(n) + '</th>'; });
    html += '</tr></thead><tbody>';
    m.forEach(function(row, i) {
      html += '<tr><th>' + esc(list[i]) + '</th>';
      row.forEach(function(v) {
        if (!v) { html += '<td class="zero">·</td>'; return; }
        var t = max ? v / max : 0;
        var alpha = 0.18 + t * 0.82;
        var cls = t > 0.55 ? ' class="hot"' : '';
        html += '<td' + cls + ' style="background:rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + alpha.toFixed(2) + ')">' + v + '</td>';
      });
      html += '</tr>';
    });
    html += '</tbody></table></div>';
    return html;
  }

  function heroCard(label, value, unit, sub) {
    var v = String(value);
    return '<div class="stats-hero-card">' +
      '<div class="stats-hero-label">' + label + '</div>' +
      '<div class="stats-hero-value' + (v.length > 6 ? ' small' : '') + '">' + esc(v) +
        (unit ? '<small>' + unit + '</small>' : '') + '</div>' +
      '<div class="stats-hero-sub">' + (sub || '') + '</div>' +
    '</div>';
  }

  // 家族规模卡
  function famCards(list) {
    if (!list || !list.length) return '<div class="stats-note">还没有家族划分</div>';
    return '<div class="stats-fam-cards">' + list.map(function(f) {
      return '<div class="stats-fam-card">' +
        '<div class="stats-fam-name" title="' + esc(f.name) + '">' + esc(f.name) + '</div>' +
        '<div class="stats-fam-count">' + num(f.count) + '<small>人</small></div>' +
      '</div>';
    }).join('') + '</div>';
  }

  // 完整度体检
  function completenessView(comp) {
    comp = comp || {};
    var fields = comp.fields || [];
    if (!fields.length) return '<div class="stats-note">暂无数据</div>';
    var avg = num(comp.avg_pct);

    var html = '<div class="stats-gap-meter">' +
      '<div class="stats-gap-score">' + avg + '<small>%</small></div>' +
      '<div class="stats-gap-meter-body">' +
        '<div class="stats-gap-label">整体填写率（' + fields.length + ' 个字段的平均值）</div>' +
        '<div class="stats-gap-track"><div class="stats-gap-fill" style="width:' + avg + '%"></div></div>' +
      '</div></div>';

    html += fields.map(function(f) {
      var pct = num(f.pct);
      var cls = pct >= 90 ? 'ok' : pct >= 70 ? 'mid' : pct >= 40 ? 'low' : 'bad';
      return '<div class="stats-gap-row" title="' + esc(f.label) + '：已填 ' + num(f.filled) + ' / 缺 ' + num(f.missing) + '">' +
        '<span class="stats-gap-row-label">' + esc(f.label) + '</span>' +
        '<span class="stats-gap-row-track"><span class="stats-gap-row-fill ' + cls + '" style="width:' + pct + '%"></span></span>' +
        '<span class="stats-gap-row-num"><b>' + pct + '%</b> 缺 ' + num(f.missing) + '</span>' +
      '</div>';
    }).join('');

    // 待补充清单：只列缺失 >= 3 人的字段
    var missing = comp.missing || {};
    var labels = comp.label_map || {};
    var gaps = Object.keys(missing)
      .filter(function(k) { return (missing[k] || []).length >= 3; })
      .map(function(k) { return { key: k, label: labels[k] || k, names: missing[k] || [] }; });

    if (gaps.length) {
      html += '<div class="stats-gap-missing"><div class="stats-gap-missing-title">📌 待补充（仅列缺失最多的前 10 位）</div>' +
        gaps.map(function(g) {
          return '<div class="stats-gap-missing-item"><b>' + esc(g.label) + '</b>' +
            g.names.map(function(n) { return esc(n); }).join('、') + '</div>';
        }).join('') +
      '</div>';
    }

    return html;
  }

  // 角色之最列表：每行可点，直达该角色的卡片详情（VM.index 的详情弹窗）
  // items 每条都带 id（后端/离线版一致）；缺 id 时退化为不可点，避免生成坏链接
  // opts.focusRelations 为真时改为「切到关系网并聚焦该角色」（高亮 ta 的家族与关系圈）——
  // 用于"关系类型最丰富""家族羁绊最多"这两个本质是"关系"的榜，与关系度排行同语义。
  function crownList(items, unit, opts) {
    if (!items || !items.length) return '<div class="stats-note">' + esc((opts && opts.placeholder) || '暂无数据') + '</div>';
    var toRelations = !!(opts && opts.focusRelations);
    var handler = toRelations ? 'openRelationFocusFromStats' : 'openCharDetailFromStats';
    return '<div class="stats-crown-list">' + items.map(function(it, i) {
      var v = (typeof it.value === 'number') ? it.value.toLocaleString() : esc(it.value);
      var sub = [it.university, it.region].filter(Boolean).join(' · ');
      var clickable = (it.id != null);
      var oc = clickable ? ' onclick="' + handler + '(' + it.id + ')"' : '';
      return '<div class="stats-crown-row' + (clickable ? ' tappable' : '') + '"' + oc + '>' +
        '<span class="stats-crown-badge">' + (i === 0 ? '👑' : (i + 1)) + '</span>' +
        '<span class="stats-crown-body">' +
          '<span class="stats-crown-name">' + esc(it.name) + '</span>' +
          (sub ? '<span class="stats-crown-sub">' + esc(sub) + '</span>' : '') +
        '</span>' +
        '<span class="stats-crown-val">' + v + '<small>' + unit + '</small></span>' +
        (clickable ? '<span class="stats-crown-go">›</span>' : '') +
      '</div>';
    }).join('') + '</div>';
  }

  function render(d) {
    statsRankCache = null;   // 每次重新统计都让「查看全部」重拉，避免同步后读到陈旧排行
    var C = d.characters || {}, W = d.worldview || {}, R = d.relations || {}, D = d.documents || {}, I = d.images || {};
    var REG = d.regions || [], COMP = d.completeness || {}, FAM = d.families || {}, HL = d.highlights || {};
    var regionTop = (C.region || []).filter(function(r) { return r.name !== '未填写'; });
    var regionBlank = (C.region || []).filter(function(r) { return r.name === '未填写'; })[0];
    // 人均关系 = 去重对数 * 2 / 角色数（含同家族自动关系）
    var avgRel = num(C.total) ? (num(R.unique_pairs) * 2 / num(C.total)) : 0;

    var html = '';

    // ---------- 概览 ----------
    html += '<div class="stats-hero">' +
      heroCard('角色总数', num(C.total), '位', regionTop.length ? '覆盖 ' + regionTop.length + ' 个地区' : '尚未填写地区') +
      heroCard('世界观条目', num(W.total), '条', (W.main_category || []).map(function(m) { return m.name + ' ' + m.count; }).join(' · ')) +
      heroCard('关系总数', num(R.total), '条', num(R.unique_pairs) + ' 对角色 · ' + (R.types || []).length + ' 种类型') +
      heroCard('文档 / 图片', num(D.total) + ' / ' + num(I.files), '', (D.size_display || '0 B') + ' 文档' + (I.size_display ? ' · ' + I.size_display + ' 图片' : '')) +
    '</div>';

    // ---------- 设定完整度体检 ----------
    // 板块顺序：先"体检"（一眼看整体填写情况）再看"分布"。
    html += '<div class="stats-section-title">设定完整度体检<span class="stats-section-hint">' + num(COMP.avg_pct) + '% · 平均填写率</span></div>';
    html += '<div class="stats-panel">' + completenessView(COMP) + '</div>';

    // ---------- 角色分布 ----------
    html += '<div class="stats-section-title">角色分布<span class="stats-section-hint">共 ' + num(C.total) + ' 位角色</span></div>';
    html += panel('📍 地区分布', 'Top ' + regionTop.length + (regionBlank ? ' · 未填写 ' + regionBlank.count : ''), barChart(regionTop, num(C.total), 12));
    html += panel('⚧ 性别构成', num(C.total) + ' 位', pillGroup(C.gender, num(C.total)));
    html += panel('🌗 存在状态', '按 status 字段', barChart(C.status, num(C.total)));
    // （「🏛 家族规模」已移到「关系网络」——家族是关系的来源，和家族羁绊放一起更顺）

    // ---------- 角色之最 ----------
    html += '<div class="stats-section-title">角色之最<span class="stats-section-hint">全字段 ' +
      num(HL.total_setting_chars).toLocaleString() + ' 字 · 平均 ' +
      (num(C.total) ? Math.round(num(HL.total_setting_chars) / num(C.total)) : 0) + ' 字/人</span></div>';
    html += panel('📝 设定最厚', '全字段字数', crownList(HL.items && HL.items.longest_setting, '字'),
      moreBtn('chars', C.total, '位角色'));
    html += panel('🖼 图片最多', '张数', crownList(HL.items && HL.items.most_images, '张'));
    html += panel('📊 设定篇幅分布', '共 ' + num(C.total) + ' 位', barChart(HL.setting_distribution, num(C.total)));

    // ---------- 世界观与内容 ----------
    // 板块顺序：紧跟在「角色之最」之后（角色最厚 → 世界观最厚，读起来连贯），
    // 内容全部收在这一块里（大类分布 / 内容体量 / 最长的世界观条目），不要再拆出去。
    html += '<div class="stats-section-title">世界观与内容<span class="stats-section-hint">共 ' + num(W.total) + ' 条设定</span></div>';
    html += panel('📚 大类分布', num(W.total) + ' 条', barChart(W.main_category, num(W.total)));
    // 「内容体量」只放世界观自身的两个量：正文合计 + 条均（⚠️ 不硬凑第三个，用户明确要求）。
    //    不放角色的量（世界观块归世界观）；不放「最长条目」（下面榜单的「榜首 N 字」已有）；
    //    不放「标题字数」（用户认为没用）。
    html += panel('✍️ 内容体量', '字数统计', facts([
      ['世界观字数', num(W.content_chars).toLocaleString(), ' 字'],
      ['平均每条', num(W.total) ? Math.round(num(W.content_chars) / num(W.total)).toLocaleString() : 0, ' 字']
    ]));

    // 最长的世界观条目：Top N（兼容只返回单条的旧数据）
    var worldRank = (HL.world_longest_list && HL.world_longest_list.length)
      ? HL.world_longest_list
      : (HL.world_longest ? [HL.world_longest] : []);
    if (worldRank.length) {
      html += panel('🌍 最长的世界观条目',
        'Top ' + worldRank.length + ' · 榜首 ' + num(worldRank[0].chars).toLocaleString() + ' 字',
        '<div class="stats-rank-list">' + worldRank.map(function(w, i) {
          var clickable = (w.id != null);
          var oc = clickable ? ' onclick="openWorldDetailFromStats(' + w.id + ')"' : '';
          return '<div class="stats-rank-row' + (clickable ? ' tappable' : '') + '"' + oc + '>' +
            '<span class="stats-rank-no">' + (i + 1) + '</span>' +
            '<span class="stats-rank-name">' + esc(w.title) + '</span>' +
            '<span class="stats-rank-val">' + num(w.chars).toLocaleString() + '</span>' +
            (clickable ? '<span class="stats-rank-go">›</span>' : '') +
          '</div>';
        }).join('') + '</div>',
        moreBtn('worlds', W.total, '条设定'));
    }

    // ---------- 关系网络 ----------
    var famPairs = num(R.family_new_pairs);
    html += '<div class="stats-section-title">关系网络<span class="stats-section-hint">手写 ' + num(R.total) +
      ' 条' + (famPairs ? ' + 同家族自动 ' + famPairs + ' 条' : '') +
      ' · 去重 ' + num(R.unique_pairs) + ' 对 · 涉及 ' + num(R.connected_characters) +
      ' 位角色 · 人均 ' + avgRel.toFixed(2) + ' 条</span></div>';
    html += panel('📐 关系明细',
      '手写 ' + num(R.total) + ' 条' + (famPairs ? ' + 同家族自动 ' + famPairs + ' 条' : '') +
      ' · 去重 ' + num(R.unique_pairs) + ' 对',
      facts([
        ['手写关系', num(R.total)],
        ['去重对数', num(R.unique_pairs)],
        ['同家族关系', famPairs],
        ['孤立角色', num(R.isolated_characters)],
        ['双向互惠', num(R.mutual_pairs)],
        ['重复关系', num(R.dup_pairs)],
        ['未标类型', num(R.no_type)],
        ['自环关系', num(R.self_loop)],
        ['人均关系', avgRel.toFixed(2)]
      ]));

    // 显示格式与其余榜单完全统一（crownList）：徽章 + 姓名 + 学校·地区 + 数值。
    // top_degree 数据项是 {id, name, degree, university, region}，只有数值字段名不同
    // （degree → value），故做一层映射后交给 crownList 渲染。
    html += panel('⭐ 关系度排行', '含同家族 · 两端计次',
      crownList((R.top_degree || []).map(function(it) {
        return {
          id: it.id, name: it.name, value: it.degree,
          university: it.university, region: it.region
        };
      }), '条', { focusRelations: true, placeholder: '还没有建立任何关系' }));

    // 这两个榜从「角色之最」移来（本质是"关系"指标）；点击切关系网并聚焦该角色。
    html += panel('🎭 关系类型最丰富', '不同类型数', crownList(HL.items && HL.items.richest_types, '种', { focusRelations: true }));
    html += panel('👪 家族羁绊最多', '所属家族数', crownList(HL.items && HL.items.most_family, '个', { focusRelations: true }));
    // 从「角色分布」移来：家族归属本身就是一种关系（同家族自动计入关系数）。
    html += panel('🏛 家族规模', num(FAM.families) + ' 个家族 · ' + num(FAM.with_family) + ' 人有归属', famCards(FAM.list));

    if ((R.isolated || []).length) {
      html += panel('🔌 孤立角色', '尚无任何关系 · Top ' + R.isolated.length,
        '<div class="stats-pill-group">' + R.isolated.map(function(it) {
          return '<span class="stats-pill">' + esc(it.name) +
            (it.region ? ' <span class="stats-pill-pct">' + esc(it.region) + '</span>' : '') + '</span>';
        }).join('') + '</div>');
    }

    // ---------- 地区圈子 ----------
    html += '<div class="stats-section-title">地区圈子<span class="stats-section-hint">凝聚力＝同地区内部关系占比 · 设定厚度＝人均全字段字数</span></div>';
    html += panel('🤝 地区凝聚力', REG.length ? REG.length + ' 个活跃地区 · 内部关系占比' : '',
      REG.length ? barChart(REG.map(function(r) {
        return { name: r.name + '（' + r.inside + '/' + r.total + '）', count: num(r.cohesion) };
      }), 100)
      : '<div class="stats-note">关系数据不足（每个地区至少需 3 条关系）</div>');

    html += panel('✍️ 设定厚度', '人均全字段字数',
      REG.length
        ? barChart(REG.slice().sort(function(a, b) { return num(b.avg_setting) - num(a.avg_setting); })
            .map(function(r) { return { name: r.name, count: num(r.avg_setting) }; }), 0, 0, { pct: false, unit: '字' })
        : '<div class="stats-note">数据不足</div>');

    html += panel('🕸 地区关系矩阵', '越深关系越多', matrixHTML(R.cross_region, regionTop));

    // ---------- 素材与文档 ----------
    html += '<div class="stats-section-title">素材与文档</div>';
    html += '<div class="stats-panel"><div class="stats-facts">' +
      '<div class="stats-fact"><div class="stats-fact-label">角色图片</div><div class="stats-fact-value">' + num(C.with_image) + '<small> 位有图</small></div></div>' +
      '<div class="stats-fact"><div class="stats-fact-label">图片总数</div><div class="stats-fact-value">' + num(C.image_total) + '<small> 张</small></div></div>' +
      '<div class="stats-fact"><div class="stats-fact-label">无图角色</div><div class="stats-fact-value">' + num(C.no_image) + '<small> 位</small></div></div>' +
      '<div class="stats-fact"><div class="stats-fact-label">已取脸</div><div class="stats-fact-value">' + num(C.with_face_crop) + '<small> 位</small></div></div>' +
      '<div class="stats-fact"><div class="stats-fact-label">文档数量</div><div class="stats-fact-value">' + num(D.total) + '<small> 个</small></div></div>' +
      '<div class="stats-fact"><div class="stats-fact-label">文档占用</div><div class="stats-fact-value">' + esc(D.size_display || '—') + '</div></div>' +
    '</div></div>';

    html += '<div class="stats-generated">统计于 ' + esc(d.generated_at || '') + '</div>';

    document.getElementById('statsBody').innerHTML = html;
    document.getElementById('statsBody').style.display = '';
    document.getElementById('statsLoadingState').style.display = 'none';
    document.getElementById('statsErrorState').style.display = 'none';
  }

  var navigationLoad = null;
  function load(force) {
    var revision = window.appDataRevision || 0;
    if (!force && loadedRevision === revision) {
      document.getElementById('statsLoadingState').style.display = 'none';
      return;
    }
    if (loading) return navigationLoad;
    loading = true;
    document.getElementById('statsErrorState').style.display = 'none';
    if (loadedRevision < 0) document.getElementById('statsLoadingState').style.display = '';

    return navigationLoad = fetch(API).then(function(r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function(d) {
      loading = false;
      loadedRevision = window.appDataRevision || 0;
      render(d);
    }).catch(function(e) {
      loading = false;
      document.getElementById('statsLoadingState').style.display = 'none';
      document.getElementById('statsErrorText').textContent = '统计失败：' + e.message;
      document.getElementById('statsErrorState').style.display = '';
    });
  }

  function init() { return load(true); }

  return { init: init, refresh: function() { return load(); } };
})();


// ======================== 软键盘：把正在编辑的输入框滚回可见区 ========================
// 键盘弹出时原生侧会把 IME inset 做成 WebView 的下边距（见 MainActivity），视口因此变矮，
// 原本在屏幕下半部分的输入框可能落到新视口之外 —— 用户看到的就是「输入法挡住了下面」，
// 连光标在哪都看不见。这里在视口高度真的变化之后，把焦点元素轻轻滚回可见区。
// 只处理「有可编辑元素处于焦点」的情况，不干扰正常浏览。
(function () {
  var lastH = window.innerHeight;
  function isEditable(el) {
    if (!el) return false;
    var tag = (el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable === true;
  }
  window.addEventListener('resize', function () {
    var h = window.innerHeight;
    // 键盘弹出/收起会差一两百 px；地址栏之类的微小变化不处理（也不该抢滚动）
    if (Math.abs(h - lastH) < 40) return;
    lastH = h;
    var el = document.activeElement;
    if (!isEditable(el) || typeof el.scrollIntoView !== 'function') return;
    // 等一帧再滚：resize 回调里拿到的还是变化前的布局位置
    requestAnimationFrame(function () {
      try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 老引擎不支持对象参数就放弃 */ }
    });
  }, { passive: true });
})();

/* ======================== 回收站 ======================== */
// 语义与电脑版 /trash 的「回收站」栏一致：删除只是打个标记，这里可以还原或彻底删除。
// 还原沿用原 id，所以挂在它身上的关系会自动重新接上。
// 手机版没有「编辑历史」（保存编辑是直接覆盖，不留快照），因此这里只有回收站一栏。
VM.trash = (function () {
  var API = '/api/trash';
  var items = [];
  var confirmState = null;      // { mode: 'purge', key, label } | { mode: 'empty' }
  var listBound = false;

  function init() {
    if (!listBound) {
      listBound = true;
      var box = document.getElementById('trashList');
      if (box) box.addEventListener('click', onListClick);
    }
    return load();
  }
  function refresh() { return load(); }

  function load() {
    return fetch(API).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      items = (d && d.deleted) || [];
      render();
    }).catch(function (e) {
      showToast('回收站加载失败：' + e.message, 'error');
    });
  }

  function render() {
    var list = document.getElementById('trashList');
    var blank = document.getElementById('trashEmptyState');
    var cnt = document.getElementById('trashCount');
    var emptyBtn = document.getElementById('trashEmptyBtn');
    if (!list) return;
    if (cnt) cnt.textContent = items.length;
    if (emptyBtn) emptyBtn.style.display = items.length ? '' : 'none';
    if (!items.length) { list.innerHTML = ''; if (blank) blank.style.display = ''; return; }
    if (blank) blank.style.display = 'none';
    list.innerHTML = items.map(function (it) {
      return '<div class="trash-item">' +
        '<span class="trash-item-icon">' + (it.icon || '❔') + '</span>' +
        '<div class="trash-item-main">' +
          '<div class="trash-item-name">' + esc(it.label) + '</div>' +
          '<div class="trash-item-meta">' +
            '<span class="trash-tag">' + esc(it.entity_label) + '</span>' +
            '<span>' + esc(it.created_at) + ' 删除</span>' +
          '</div>' +
          (it.desc ? '<div class="trash-item-desc">' + esc(it.desc) + '</div>' : '') +
        '</div>' +
        '<div class="trash-item-actions">' +
          '<button class="trash-btn restore" data-act="restore" data-key="' + esc(it.id) + '">还原</button>' +
          '<button class="trash-btn purge" data-act="purge" data-key="' + esc(it.id) + '" data-label="' + esc(it.label) + '">彻底删除</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function onListClick(ev) {
    var btn = ev.target.closest ? ev.target.closest('.trash-btn') : null;
    if (!btn) return;
    var key = btn.getAttribute('data-key');
    if (btn.getAttribute('data-act') === 'restore') restoreItem(key);
    else confirmPurge(key, btn.getAttribute('data-label') || '');
  }

  function restoreItem(key) {
    if (!key) return;
    return fetch(API + '/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rev_id: key }),
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function () {
      markAppDataChanged();          // 让角色/世界观/关系/统计下次进入时重拉
      showToast('已还原', 'success');
      return load();
    }).catch(function (e) {
      showToast('还原失败：' + e.message, 'error');
    });
  }

  function purgeItem(key) {
    if (!key) return Promise.resolve();
    return fetch(API + '/' + encodeURIComponent(key), { method: 'DELETE' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function () {
      showToast('已彻底删除', 'success');
      return load();
    }).catch(function (e) {
      showToast('删除失败：' + e.message, 'error');
    });
  }

  function emptyAll() {
    return fetch(API, { method: 'DELETE' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function () {
      showToast('回收站已清空', 'success');
      return load();
    }).catch(function (e) {
      showToast('清空失败：' + e.message, 'error');
    });
  }

  // ---- 确认框（彻底删除 / 清空都要问一次，和电脑版一致）----
  function openConfirm(title, msg, okText) {
    if (!AppNavigation.isInternal()) {
      return AppNavigation.enter('trashConfirmOverlay', function () { return openConfirm(title, msg, okText); });
    }
    document.getElementById('trashConfirmTitle').textContent = title;
    document.getElementById('trashConfirmMsg').textContent = msg;
    document.getElementById('trashConfirmOk').textContent = okText || '确定';
    document.getElementById('trashConfirmOverlay').classList.add('active');
  }
  function closeConfirm() {
    if (!AppNavigation.isInternal()) return AppNavigation.close('trashConfirmOverlay');
    document.getElementById('trashConfirmOverlay').classList.remove('active');
    confirmState = null;
  }
  function confirmPurge(key, label) {
    confirmState = { mode: 'purge', key: key };
    openConfirm('彻底删除', '「' + label + '」将被彻底删除，之后无法恢复。', '彻底删除');
  }
  function confirmEmpty() {
    confirmState = { mode: 'empty' };
    openConfirm('清空回收站', '回收站里的 ' + items.length + ' 项记录都会被彻底删除，无法恢复。', '清空');
  }
  function doConfirm() {
    var st = confirmState;
    if (!st) return closeConfirm();
    closeConfirm();
    if (st.mode === 'purge') return purgeItem(st.key);
    if (st.mode === 'empty') return emptyAll();
  }

  AppNavigation.register('trashConfirmOverlay', {
    capture: function () { return confirmState; },
    restore: function (s) { confirmState = s || null; },
    dispose: function () {
      var el = document.getElementById('trashConfirmOverlay');
      if (el) el.classList.remove('active');
      confirmState = null;
    },
  });

  return { init: init, refresh: refresh, confirmEmpty: confirmEmpty, closeConfirm: closeConfirm, doConfirm: doConfirm };
})();
