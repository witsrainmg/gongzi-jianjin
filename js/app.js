/**
 * app.js — 主应用逻辑
 */

// ============================================================
// 全局状态
// ============================================================
const state = {
  table1File: null,
  table2File: null,
  t1People: [],
  t2People: [],
  matchResult: null,
  resolvedFuzzy: {},
  resolvedAdd: {},
  finalRows: []
};

// ============================================================
// 初始化
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  console.log('🚀 发奖金流程工具 初始化');

  // 检查XLSX
  if (typeof XLSX === 'undefined') {
    console.error('❌ SheetJS (XLSX) 未加载！请检查CDN');
    alert('Excel库加载失败，请检查网络连接后刷新页面');
    return;
  }
  console.log('✅ SheetJS 版本:', XLSX.version);

  setupUpload('file-input-1', 'drop-zone-1', 'status-1', 'status-text-1', 'table1');
  setupUpload('file-input-2', 'drop-zone-2', 'status-2', 'status-text-2', 'table2');
  setupNavigation();
  setupWarnTabs();

  document.getElementById('btn-analyze').addEventListener('click', runAnalysis);
  document.getElementById('btn-export').addEventListener('click', doExport);
});

// ============================================================
// 文件上传
// ============================================================
function setupUpload(inputId, dropZoneId, statusId, statusTextId, which) {
  const input = document.getElementById(inputId);
  const dropZone = document.getElementById(dropZoneId);
  const statusEl = document.getElementById(statusId);
  const statusText = document.getElementById(statusTextId);
  const card = statusEl.parentElement;

  input.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (file) await loadFile(file, which, card, statusEl, statusText);
  });

  dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.style.borderColor = '#1a73e8'; });
  dropZone.addEventListener('dragleave', () => { dropZone.style.borderColor = '#d0d0d0'; });
  dropZone.addEventListener('drop', async (e) => {
    e.preventDefault();
    dropZone.style.borderColor = '#d0d0d0';
    const file = e.dataTransfer.files[0];
    if (file) await loadFile(file, which, card, statusEl, statusText);
  });
}

async function loadFile(file, which, card, statusEl, statusText) {
  try {
    if (which === 'table1') {
      state.table1File = file;
      const { sheetInfo, people } = await parseTable1(file);
      state.t1People = people;
      statusText.textContent = file.name + ' — ' + sheetInfo.filter(s => s.type !== 'skip').length + '个数据Sheet, 提取' + people.length + '人';
      console.log('📄 表1:', people.length + '人');
    } else {
      state.table2File = file;
      state.t2People = await parseTable2(file);
      statusText.textContent = file.name + ' — ' + state.t2People.length + '人';
      console.log('📄 表2:', state.t2People.length + '人');
    }
    statusEl.classList.remove('hidden');
    card.querySelector('.upload-zone').style.display = 'none';
    card.classList.add('loaded');
    checkReady();
  } catch (err) {
    alert('解析 ' + file.name + ' 失败: ' + err.message);
    console.error(err);
  }
}

function clearFile1() { clearFile('table1', 'status-1', document.getElementById('status-1').parentElement); }
function clearFile2() { clearFile('table2', 'status-2', document.getElementById('status-2').parentElement); }

function clearFile(which, statusId, card) {
  state[which === 'table1' ? 'table1File' : 'table2File'] = null;
  state[which === 'table1' ? 't1People' : 't2People'] = [];
  state.matchResult = null;
  state.finalRows = [];
  document.getElementById(statusId).classList.add('hidden');
  card.querySelector('.upload-zone').style.display = '';
  card.classList.remove('loaded');
  checkReady();
  renderAll();
}

function checkReady() {
  const btn = document.getElementById('btn-analyze');
  const hint = document.getElementById('hint-analyze');
  if (state.table1File && state.table2File) {
    btn.disabled = false;
    hint.textContent = '文件已就绪，点击开始匹配';
  } else {
    btn.disabled = true;
    hint.textContent = '请先上传表1和表2';
  }
}

// ============================================================
// 导航
// ============================================================
function setupNavigation() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const section = item.dataset.section;
      document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
      item.classList.add('active');
      document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
      const target = document.getElementById('section-' + section);
      if (target) target.classList.add('active');
    });
  });
}

// ============================================================
// 匹配分析
// ============================================================
function runAnalysis() {
  if (!state.t1People.length || !state.t2People.length) {
    alert('请先上传表1和表2');
    return;
  }

  state.matchResult = matchNames(state.t1People, state.t2People);
  state.resolvedFuzzy = {};
  state.resolvedAdd = {};
  console.log('🔗 匹配结果:', {
    精确: state.matchResult.exactMatches.length,
    模糊: state.matchResult.fuzzyMatches.length,
    缺金额: state.matchResult.missingAmount.length,
    自动补加: state.matchResult.autoAdd.length
  });
  renderAll();
  document.querySelector('.nav-item[data-section="overview"]').click();
}

// ============================================================
// 渲染主入口
// ============================================================
function renderAll() {
  renderOverview();
  renderWarnings();
  renderPreview();
  renderExport();
  updateBadges();
}

// ============================================================
// 概览
// ============================================================
function renderOverview() {
  if (!state.matchResult) return;
  const mr = state.matchResult;
  document.getElementById('stat-t1-people').textContent = state.t1People.length;
  document.getElementById('stat-t2-people').textContent = state.t2People.length;
  document.getElementById('stat-exact').textContent = mr.exactMatches.length;
  document.getElementById('stat-fuzzy').textContent = mr.fuzzyMatches.length;
  document.getElementById('stat-missing').textContent = mr.missingAmount.length;
  document.getElementById('stat-add').textContent = mr.autoAdd.length;
}

// ============================================================
// 预警面板
// ============================================================
function renderWarnings() {
  const container = document.getElementById('warn-content');
  if (!state.matchResult) {
    container.innerHTML = '<p class="empty-hint">请先完成匹配分析</p>';
    return;
  }
  const mr = state.matchResult;
  const activeTab = document.querySelector('.warn-tab.active').dataset.tab;

  let html = '';
  if (activeTab === 'fuzzy') {
    html = renderFuzzyCards(mr.fuzzyMatches);
  } else if (activeTab === 'missing') {
    html = renderMissingCards(mr.missingAmount);
  } else if (activeTab === 'add') {
    html = renderAddCards(mr.autoAdd);
  }

  container.innerHTML = html || '<p class="empty-hint">✅ 无预警项</p>';
}

function renderFuzzyCards(items) {
  if (!items.length) return '';
  return items.map(item =>
    '<div class="warn-card fuzzy">'
    + '<div class="warn-header"><span class="warn-name">🟡 ' + esc(item.表2行.姓名) + '</span>'
    + '<span>' + item.reason + '</span></div>'
    + '<div class="warn-info">'
    + '表2: ' + esc(item.表2行.所属部门) + ' / ' + esc(item.表2行.部门) + ' / ' + esc(item.表2行.银行卡号) + '<br>'
    + '表1候选: ' + item.候选.map(c => esc(c.姓名) + '(实发=' + c.实发金额 + ', ' + esc(c.来源) + ')').join('、')
    + '</div>'
    + '<div>→ 金额暂时留空，请在预览表格中手动填入</div>'
    + '</div>'
  ).join('');
}

function renderMissingCards(items) {
  if (!items.length) return '';
  return items.map(item =>
    '<div class="warn-card missing">'
    + '<div class="warn-header"><span class="warn-name">🔴 ' + esc(item.表2行.姓名) + '</span>'
    + '<span>' + item.reason + '</span></div>'
    + '<div class="warn-info">所属部门: ' + esc(item.表2行.所属部门) + ' | 部门: ' + esc(item.表2行.部门) + ' | 银行卡: ' + (item.表2行.银行卡号 || '无') + '</div>'
    + '<div>→ 金额留 <strong>None</strong></div>'
    + '</div>'
  ).join('');
}

function renderAddCards(items) {
  if (!items.length) return '';
  return items.map(item =>
    '<div class="warn-card add-card">'
    + '<div class="warn-header"><span class="warn-name">🔵 ' + esc(item.表1项.姓名) + '</span>'
    + '<span>' + item.reason + ' — 已自动加入表2</span></div>'
    + '<div class="warn-info">金额: <strong>' + item.表1项.实发金额 + '</strong> (' + esc(item.表1项.来源) + ')</div>'
    + '<div>→ 请先在预览表格中找到此人，补填部门和银行卡信息，再导出</div>'
    + '</div>'
  ).join('');
}

function setupWarnTabs() {
  document.querySelectorAll('.warn-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.warn-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      renderWarnings();
    });
  });
}

// ============================================================
// 预览表格
// ============================================================
function renderPreview() {
  if (!state.matchResult) {
    document.getElementById('preview-tbody').innerHTML = '';
    document.getElementById('preview-count').textContent = '';
    return;
  }

  const rows = buildFinalRows();
  state.finalRows = rows;
  document.getElementById('preview-count').textContent = '共 ' + rows.length + ' 人';

  const tbody = document.getElementById('preview-tbody');
  tbody.innerHTML = rows.map((r, i) => {
    let rowClass = '';
    if (r.来源 === 'none') rowClass = 'row-none';
    else if (r.来源 === 'auto-add') rowClass = 'row-add';

    let sourceTag = '';
    switch (r.来源) {
      case 'none': sourceTag = '<span class="source-tag none">未匹配</span>'; break;
      case 'auto-add': sourceTag = '<span class="source-tag manual">自动补加</span>'; break;
      case 'pending-fuzzy': sourceTag = '<span class="source-tag manual">待确认</span>'; break;
      case '明细': sourceTag = '<span class="source-tag sheet0">明细</span>'; break;
      case '中层': sourceTag = '<span class="source-tag sheet2">中层</span>'; break;
      default: sourceTag = r.来源 || '';
    }

    return '<tr class="' + rowClass + '">'
      + '<td>' + (i + 1) + '</td>'
      + '<td>' + esc(r.姓名) + '</td>'
      + '<td>' + esc(r.所属部门) + '</td>'
      + '<td>' + esc(r.部门) + '</td>'
      + '<td>' + esc(r.银行卡号) + '</td>'
      + '<td class="amount-cell">' + (r.实发金额 !== null && r.实发金额 !== undefined ? r.实发金额 : 'None') + '</td>'
      + '<td>' + sourceTag + '</td>'
      + '</tr>';
  }).join('');
}

function buildFinalRows() {
  const mr = state.matchResult;
  const rows = [];

  for (const m of mr.exactMatches) {
    rows.push({
      姓名: m.表2行.姓名,
      所属部门: m.表2行.所属部门,
      部门: m.表2行.部门,
      银行卡号: m.表2行.银行卡号,
      实发金额: m.实发金额,
      来源: m.来源 || '明细'
    });
  }

  for (const m of mr.fuzzyMatches) {
    const resolved = state.resolvedFuzzy[m.表2行.姓名];
    rows.push({
      姓名: m.表2行.姓名,
      所属部门: m.表2行.所属部门,
      部门: m.表2行.部门,
      银行卡号: m.表2行.银行卡号,
      实发金额: resolved ? resolved.实发金额 : null,
      来源: resolved ? resolved.来源 : 'pending-fuzzy'
    });
  }

  for (const m of mr.missingAmount) {
    rows.push({
      姓名: m.表2行.姓名,
      所属部门: m.表2行.所属部门,
      部门: m.表2行.部门,
      银行卡号: m.表2行.银行卡号,
      实发金额: null,
      来源: 'none'
    });
  }

  for (const m of mr.autoAdd) {
    const filled = state.resolvedAdd[m.表1项.姓名] || {};
    rows.push({
      姓名: m.表1项.姓名,
      所属部门: filled.所属部门 || '',
      部门: filled.部门 || '',
      银行卡号: filled.银行卡号 || '',
      实发金额: m.表1项.实发金额,
      来源: 'auto-add'
    });
  }

  return rows;
}

function filterTable() {
  const query = document.getElementById('search-box').value.toLowerCase();
  document.querySelectorAll('#preview-tbody tr').forEach(row => {
    const name = row.cells[1].textContent.toLowerCase();
    row.style.display = name.includes(query) ? '' : 'none';
  });
}

// ============================================================
// 导出
// ============================================================
function renderExport() {
  const statusText = document.getElementById('export-status-text');

  if (!state.matchResult) {
    if (statusText) statusText.innerHTML = '请先完成匹配分析';
    return;
  }

  const mr = state.matchResult;
  const total = mr.fuzzyMatches.length + mr.missingAmount.length + mr.autoAdd.length;
  if (statusText) {
    statusText.innerHTML = total > 0
      ? '⚠️ 有 <strong>' + total + '</strong> 条预警（仅提醒）<br>可直接导出'
      : '✅ 无预警项，可以导出';
  }
  console.log('📥 导出就绪: 预警=' + total);
}

function doExport() {
  if (!state.finalRows || !state.finalRows.length) {
    alert('无数据可导出，请先完成匹配');
    return;
  }
  if (typeof XLSX === 'undefined') {
    alert('Excel库未加载，请检查网络连接');
    return;
  }

  try {
    // 构建导出数据
    var exportData = state.finalRows.map(function(r) {
      return {
        姓名: r.姓名,
        所属部门: r.所属部门,
        部门: r.部门,
        银行卡号: r.银行卡号,
        实发金额: (r.实发金额 != null) ? r.实发金额 : ''
      };
    });

    // 生成 Excel 工作表
    var ws = XLSX.utils.json_to_sheet(exportData);
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');

    // 输出为 ArrayBuffer
    var wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });

    // 创建 Blob 和 URL
    var blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var url = URL.createObjectURL(blob);

    // 触发下载
    var a = document.createElement('a');
    a.href = url;
    a.download = '表2_已填充.xlsx';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    console.log('✅ 导出成功, 行数:', exportData.length);
  } catch (err) {
    alert('导出失败: ' + err.message);
    console.error(err);
  }
}

// ============================================================
// 徽章更新
// ============================================================
function updateBadges() {
  if (!state.matchResult) {
    document.getElementById('warn-badge').classList.add('hidden');
    return;
  }

  const mr = state.matchResult;
  const total = mr.fuzzyMatches.length + mr.missingAmount.length + mr.autoAdd.length;

  const warnBadge = document.getElementById('warn-badge');
  if (total > 0) {
    warnBadge.textContent = total;
    warnBadge.classList.remove('hidden');
  } else {
    warnBadge.classList.add('hidden');
  }

  // Tab计数
  document.getElementById('tab-count-fuzzy').textContent = mr.fuzzyMatches.length;
  document.getElementById('tab-count-missing').textContent = mr.missingAmount.length;
  document.getElementById('tab-count-add').textContent = mr.autoAdd.length;
}

// ============================================================
// 工具函数
// ============================================================
function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ============================================================
// 示例文件下载
// ============================================================

// 脱敏后的示例数据
var DEMO_COMPANY = '星辰科技有限公司';
var DEMO_MONTH = '2025年6月';

// 创建带加粗列的Sheet（姓名列 + 实发金额列标记为 **文字** 以示强调）
// 注：SheetJS社区版不支持Excel字体样式，用星号标记替代
function createBoldSheet(rows, boldCols) {
  var maxCols = 0;
  for (var r = 0; r < rows.length; r++) {
    if (rows[r].length > maxCols) maxCols = rows[r].length;
  }
  // 补齐每行到相同列数
  var padded = rows.map(function(row) {
    var arr = row.slice();
    while (arr.length < maxCols) arr.push('');
    return arr;
  });
  return XLSX.utils.aoa_to_sheet(padded);
}

// 示例-表1 数据
function getSampleTable1Data() {
  // Sheet0 "明细" — 类似原表结构，多个子表
  var sheet0Headers = ['序号', '姓名', '部门', '岗位', '分配总额', '系数', '应分配', '二次分配扣款', '二次分配奖励', '实发金额', '签收', '备注'];

  // 子表1: 综合管理部 — 保卫组
  var group1 = [
    ['1', '赵建国', '综合管理部', '保卫', 3150, 1.0, 630, 0, 72, 702, '', ''],
    ['2', '钱学军', '综合管理部', '保卫', 3150, 1.0, 630, 0, 72, 702, '', ''],
    ['3', '孙文博', '综合管理部', '保卫', 3150, 1.0, 630, 0, 72, 702, '', ''],
    ['4', '李国栋', '综合管理部', '保卫', 3150, 1.0, 630, 378, 90, 342, '', '事假2天'],
  ];

  // 子表2: 综合管理部 — 后勤组
  var group2 = [
    ['1', '周海燕', '综合管理部', '保洁', 2520, 1.0, 630, 630, 340, 340, '', '休假15天'],
    ['2', '吴秀英', '综合管理部', '食堂', 2520, 1.0, 630, 50, 195, 775, '', ''],
    ['3', '郑美玲', '综合管理部', '保洁', 2520, 1.0, 630, 0, 0, 630, '', ''],
  ];

  // 子表3: 质量管理部
  var group3 = [
    ['1', '王建国', '质量管理部', '工段长', 6300, 1.4, 900, 50, 190, 1040, '', ''],
    ['2', '冯志强', '质量管理部', '质检员', 6300, 1.1, 900, 100, 30, 830, '', ''],
    ['3', '陈丽华', '质量管理部', '质检员', 6300, 1.1, 900, 10, 0, 890, '', ''],
    ['4', '褚晓明', '质量管理部', '质检员', 6300, 1.1, 900, 100, 65, 865, '', ''],
  ];

  // 子表4: 生产管理部
  var group4 = [
    ['1', '卫中华', '生产管理部', '工段长', 28800, 1.3, 900, 0, 250, 1150, '', ''],
    ['2', '蒋志远', '生产管理部', '操作工', 28800, 1.0, 900, 90, 0, 810, '', ''],
    ['3', '沈国良', '生产管理部', '操作工', 28800, 1.3, 900, 0, 250, 1150, '', ''],
    ['4', '韩晓东', '生产管理部', '操作工', 28800, 1.3, 900, 0, 250, 1150, '', ''],
    ['5', '杨志明', '生产管理部', '操作工', 28800, 1.0, 900, 270, 0, 630, '', ''],
    ['6', '朱学成', '生产管理部', '操作工', 28800, 1.0, 900, 0, 0, 900, '', ''],
    ['7', '秦永刚', '生产管理部', '操作工', 28800, 1.0, 900, 90, 0, 810, '', ''],
    ['8', '张伟', '生产管理部', '操作工', 28800, 1.0, 900, 0, 0, 900, '', ''],
  ];

  // Sheet2 "中层" — 管理人员
  var middleHeaders = ['序号', '姓名', '部门', '出勤天数', '应发金额', '实发金额', '备注'];
  var middleGroup1 = [
    ['1', '何振华', '财务管理部', '30', 1800, 1800, '正职待遇'],
    ['2', '吕雪梅', '财务管理部', '30', 1620, 1620, ''],
    ['3', '施瑞华', '综合管理部', '30', 1620, 1620, ''],
    ['4', '许志强', '生产管理部', '19', 1620, 0, '事假11天'],
  ];
  var middleGroup2 = [
    ['1', '尤志明', '公司办', '30', 1800, 1800, ''],
    ['2', '何国平', '公司办', '30', 1620, 1620, ''],
    ['3', '吕建新', '公司办', '30', 1620, 1620, ''],
    ['4', '田小芳', '公司办', '30', 1440, 1440, ''],
  ];

  // 构建 Sheet0
  var sheet0Rows = [
    [DEMO_COMPANY + DEMO_MONTH + '加班补助明细表'],
    sheet0Headers
  ];
  // 添加各子表
  function addGroup(rows, group) {
    rows.push(sheet0Headers.slice());
    for (var i = 0; i < group.length; i++) {
      rows.push(group[i].slice());
    }
    rows.push(['', '合计', group.length, '', '', '', '', '', '', group.reduce(function(s,r){return s+(parseFloat(r[9])||0);},0), '', '']);
    rows.push([]);
  }
  addGroup(sheet0Rows, group1);
  addGroup(sheet0Rows, group2);
  addGroup(sheet0Rows, group3);
  addGroup(sheet0Rows, group4);

  // 构建 Sheet2
  var sheet2Rows = [
    [DEMO_COMPANY + DEMO_MONTH + '加班补助明细表（管理人员）'],
    middleHeaders
  ];
  sheet2Rows.push(middleHeaders.slice());
  for (var j = 0; j < middleGroup1.length; j++) {
    sheet2Rows.push(middleGroup1[j].slice());
  }
  sheet2Rows.push(['', '合计', middleGroup1.length, '', '', middleGroup1.reduce(function(s,r){return s+(parseFloat(r[5])||0);},0), '']);
  sheet2Rows.push([]);
  sheet2Rows.push(middleHeaders.slice());
  for (var k = 0; k < middleGroup2.length; k++) {
    sheet2Rows.push(middleGroup2[k].slice());
  }
  sheet2Rows.push(['', '合计', middleGroup2.length, '', '', middleGroup2.reduce(function(s,r){return s+(parseFloat(r[5])||0);},0), '']);

  return { sheet0: sheet0Rows, sheet2: sheet2Rows, totalPeople: group1.length+group2.length+group3.length+group4.length+middleGroup1.length+middleGroup2.length };
}

function downloadSample1() {
  if (typeof XLSX === 'undefined') { alert('Excel库加载中，请稍后再试'); return; }
  var data = getSampleTable1Data();
  var wb = XLSX.utils.book_new();

  var ws0 = createBoldSheet(data.sheet0, [1, 9]);  // 姓名=col1, 实发金额=col9
  XLSX.utils.book_append_sheet(wb, ws0, '明细');

  var ws1 = XLSX.utils.aoa_to_sheet([['汇总表（此Sheet无个人数据，系统会自动跳过）']]);
  XLSX.utils.book_append_sheet(wb, ws1, '汇总');

  var ws2 = createBoldSheet(data.sheet2, [1, 5]);  // 姓名=col1, 实发金额=col5
  XLSX.utils.book_append_sheet(wb, ws2, '中层');

  XLSX.writeFile(wb, '示例-表1.xlsx');
}

// 示例-表2 数据
function getSampleTable2Data() {
  var headers = ['姓名', '所属部门', '部门', '银行卡号', '实发金额'];
  var people = [
    // 综合管理部 — 对应表1的保卫组+后勤组
    ['赵建国', '综合管理部', '保卫组', '6229****1231', ''],
    ['钱学军', '综合管理部', '保卫组', '6229****1232', ''],
    ['孙文博', '综合管理部', '保卫组', '6229****1233', ''],
    ['李国栋', '综合管理部', '保卫组', '6229****1234', ''],
    ['周海燕', '综合管理部', '后勤组', '6229****1235', ''],
    ['吴秀英', '综合管理部', '后勤组', '6229****1236', ''],
    ['郑美玲', '综合管理部', '后勤组', '6229****1237', ''],
    // 质量管理部
    ['王建国', '质量管理部', '化验室', '6229****2231', ''],
    ['冯志强', '质量管理部', '化验室', '6229****2232', ''],
    ['陈丽华', '质量管理部', '化验室', '6229****2233', ''],
    ['褚晓明', '质量管理部', '化验室', '6229****2234', ''],
    // 生产管理部
    ['卫中华', '生产管理部', '一组', '6229****3231', ''],
    ['蒋志远', '生产管理部', '一组', '6229****3232', ''],
    ['沈国良', '生产管理部', '二组', '6229****3233', ''],
    ['韩晓东', '生产管理部', '二组', '6229****3234', ''],
    ['杨志明', '生产管理部', '二组', '6229****3235', ''],
    ['朱学成', '生产管理部', '三组', '6229****3236', ''],
    ['秦永刚', '生产管理部', '三组', '6229****3237', ''],
    // ⚠️ 模糊匹配演示：表1是"张伟"，表2分成了"张伟-A组"和"张伟-B组"
    ['张伟-A组', '生产管理部', 'A组', '6229****3238', ''],
    ['张伟-B组', '生产管理部', 'B组', '6229****3239', ''],
    // 财务管理部（中层）
    ['何振华', '财务管理部', '财务部', '6229****4231', ''],
    ['吕雪梅', '财务管理部', '财务部', '6229****4232', ''],
    // 综合管理部（中层）
    ['施瑞华', '综合管理部', '行政部', '6229****5231', ''],
    // 生产管理部（中层）
    ['许志强', '生产管理部', '设备部', '6229****6231', ''],
    // 公司办（中层）
    ['尤志明', '公司办', '公司办', '6229****7231', ''],
    ['何国平', '公司办', '公司办', '6229****7232', ''],
    ['吕建新', '公司办', '公司办', '6229****7233', ''],
    // ⚠️ 表1无此人 → 缺金额预警
    ['马天宇', '技术部', '研发组', '6229****8231', ''],
  ];
  return { headers: headers, people: people, total: people.length };
}

function downloadSample2() {
  if (typeof XLSX === 'undefined') { alert('Excel库加载中，请稍后再试'); return; }
  var data = getSampleTable2Data();
  var rows = [data.headers];
  for (var i = 0; i < data.people.length; i++) {
    rows.push(data.people[i]);
  }
  var ws = createBoldSheet(rows, [0, 4]);  // 姓名=col0, 实发金额=col4
  var wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  XLSX.writeFile(wb, '示例-表2.xlsx');
}
