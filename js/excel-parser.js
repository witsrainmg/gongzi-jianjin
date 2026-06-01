/**
 * excel-parser.js — 表1、表2 解析模块（自适应版）
 * 依赖: SheetJS (XLSX) 全局变量
 */

// ============================================================
// 表2 解析
// ============================================================
async function parseTable2(file) {
  const wb = await readWorkbook(file);
  const sh = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sh, { header: 1, defval: '' });

  const headerRow = findHeaderRow(rows, '姓名');
  if (headerRow < 0) throw new Error('表2: 未找到"姓名"列');

  const headers = rows[headerRow].map(function(h) { return String(h).trim(); });
  const nameCol = headers.findIndex(function(h) { return h === '姓名'; });
  const dept1Col = findColumn(headers, ['所属部门', '部门']);
  const dept2Col = findColumn(headers, ['部门'], dept1Col >= 0 ? dept1Col + 1 : -1);
  const bankCol = findColumn(headers, ['银行卡号', '卡号', '银行账号', '账号']);

  var result = [];
  for (var r = headerRow + 1; r < rows.length; r++) {
    var name = String(rows[r][nameCol] || '').trim();
    if (!name || name === '姓名') continue;
    result.push({
      姓名: name,
      所属部门: String(rows[r][dept1Col >= 0 ? dept1Col : 0] || '').trim(),
      部门: String(rows[r][dept2Col >= 0 ? dept2Col : 0] || '').trim(),
      银行卡号: String(rows[r][bankCol >= 0 ? bankCol : 0] || '').trim()
    });
  }
  return result;
}

// ============================================================
// 表1 解析 — 自适应所有Sheet
// ============================================================

/**
 * 解析表1 — 扫描全部Sheet，自动识别含"姓名"+"实发金额"的子表并提取
 */
async function parseTable1(file) {
  var wb = await readWorkbook(file);
  var allPeople = [];
  var sheetInfo = [];

  for (var i = 0; i < wb.SheetNames.length; i++) {
    var sheetName = wb.SheetNames[i];
    var sh = wb.Sheets[sheetName];
    var rows = XLSX.utils.sheet_to_json(sh, { header: 1, defval: '' });

    if (rows.length === 0) {
      sheetInfo.push({ index: i, name: sheetName, type: 'skip', reason: '空表', count: 0, rowCount: 0 });
      continue;
    }

    // 检查这个Sheet是否包含任何个人数据（姓名 + 金额）
    var hasPeople = false;
    for (var r = 0; r < rows.length; r++) {
      if (isSubTableHeader(rows[r])) { hasPeople = true; break; }
    }

    if (!hasPeople) {
      // 尝试更宽松的检测：是否有"姓名"列
      var hasName = false;
      for (var r2 = 0; r2 < Math.min(rows.length, 5); r2++) {
        var rowStr = rows[r2].map(function(c) { return String(c || '').trim(); });
        if (rowStr.some(function(c) { return c === '姓名' || c.includes('姓名'); })) {
          hasName = true; break;
        }
      }
      if (!hasName) {
        sheetInfo.push({ index: i, name: sheetName, type: 'skip', reason: '无姓名列，可能是汇总表', count: 0, rowCount: rows.length });
        continue;
      }
    }

    // 提取
    var people = extractPeople(rows, sheetName);
    if (people.length === 0) {
      sheetInfo.push({ index: i, name: sheetName, type: 'skip', reason: '未提取到人员数据', count: 0, rowCount: rows.length });
    } else {
      sheetInfo.push({ index: i, name: sheetName, type: 'data', count: people.length, rowCount: rows.length });
      allPeople.push.apply(allPeople, people);
    }
  }

  return { sheetInfo: sheetInfo, people: allPeople };
}

// ============================================================
// 通用人员提取 — 扫描所有子表
// ============================================================

/**
 * 从一个Sheet中提取所有人员(姓名, 实发金额)
 * 自动识别子表表头，跳过汇总行
 */
function extractPeople(rows, sheetName) {
  var result = [];

  for (var r = 0; r < rows.length; r++) {
    var row = rows[r];

    // 检测子表表头行：同时包含"姓名"和金额相关列
    if (!isSubTableHeader(row)) continue;

    var headers = row.map(function(h) { return String(h || '').trim(); });
    var nameCol = headers.findIndex(function(h) { return h === '姓名' || h === '名字' || h === '员工姓名'; });
    var amountCol = findAmountColumn(headers);

    if (nameCol < 0 || amountCol < 0) {
      // 列定位失败，跳过这个子表
      continue;
    }

    // 从这个表头下面提取数据，直到遇到下一个子表表头或空行区
    for (var r2 = r + 1; r2 < rows.length; r2++) {
      var dataRow = rows[r2];

      // 遇到下一个子表表头 → 停止
      if (isSubTableHeader(dataRow)) break;

      var name = String(dataRow[nameCol] || '').trim();

      // 跳过空行
      if (!name) continue;

      // 跳过汇总关键词
      if (isSkipName(name)) continue;

      var amount = parseFloat(dataRow[amountCol]);
      if (isNaN(amount)) amount = 0;

      result.push({
        姓名: name,
        实发金额: amount,
        来源: sheetName
      });
    }
  }

  return result;
}

// ============================================================
// 工具函数
// ============================================================

function readWorkbook(file) {
  return file.arrayBuffer().then(function(data) {
    return XLSX.read(data, { type: 'array' });
  });
}

function findHeaderRow(rows, target) {
  for (var r = 0; r < Math.min(rows.length, 15); r++) {
    var str = rows[r].map(function(c) { return String(c || '').trim(); });
    if (str.some(function(c) { return c === target; })) return r;
  }
  return -1;
}

/** 在headers中找到匹配的目标列，从startIdx开始搜索 */
function findColumn(headers, targets, startIdx) {
  if (!startIdx || startIdx < 0) startIdx = 0;
  for (var i = startIdx; i < headers.length; i++) {
    var h = headers[i];
    for (var j = 0; j < targets.length; j++) {
      if (h === targets[j]) return i;
    }
  }
  return -1;
}

/** 检测是否为子表表头：含"姓名"且含金额关键词 */
function isSubTableHeader(row) {
  var str = row.map(function(c) { return String(c || '').trim(); });
  var hasName = str.some(function(c) { return c === '姓名' || c === '名字'; });
  var hasAmount = str.some(function(c) {
    return c.includes('实发') || c.includes('金额') || c.includes('应发');
  });
  return hasName && hasAmount;
}

/** 在表头中定位金额列 */
function findAmountColumn(headers) {
  // 1. 精确匹配"实发金额"
  var idx = headers.findIndex(function(h) { return h === '实发金额'; });
  if (idx >= 0) return idx;

  // 2. "实发"相关（实发工资、实发合计等）
  idx = headers.findIndex(function(h) { return h.includes('实发') && h.includes('金额'); });
  if (idx >= 0) return idx;

  // 3. 仅含"实发"
  idx = headers.findIndex(function(h) { return h === '实发' || h.startsWith('实发'); });
  if (idx >= 0) return idx;

  // 4. "应发金额"
  idx = headers.findIndex(function(h) { return h === '应发金额'; });
  if (idx >= 0) return idx;

  // 5. 兜底：任何含"实发"的列
  idx = headers.findIndex(function(h) { return h.includes('实发'); });
  if (idx >= 0) return idx;

  // 6. 最后兜底：任何含"金额"的列（排除"分配总额"等）
  idx = headers.findIndex(function(h) {
    return h.includes('金额') && !h.includes('分配') && !h.includes('总额');
  });
  return idx;
}

/** 需要跳过的行名 */
function isSkipName(name) {
  var skipList = ['合计', '总计', '小计', '姓名', '序号', '序号.', 'No.', '编号'];
  return skipList.indexOf(name) >= 0;
}

// ============================================================
// Node.js 测试导出
// ============================================================
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseTable2, parseTable1, extractPeople };
}
