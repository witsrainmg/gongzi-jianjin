/**
 * matcher.js — 姓名匹配引擎
 * 将表1清单与表2清单匹配，输出4类结果
 */

/**
 * @param {Array} t1People -- 表1提取的 [{姓名, 实发金额, 来源}]
 * @param {Array} t2People -- 表2读取的 [{姓名, 所属部门, 部门, 银行卡号}]
 * @returns {{
 *   exactMatches: Array,
 *   fuzzyMatches: Array,
 *   missingAmount: Array,
 *   autoAdd: Array
 * }}
 */
function matchNames(t1People, t2People) {
  // 按姓名索引表1（注意：表1可能有同名多项）
  const t1ByName = {};
  for (const p of t1People) {
    if (!t1ByName[p.姓名]) t1ByName[p.姓名] = [];
    t1ByName[p.姓名].push(p);
  }

  const t1Names = new Set(t1People.map(p => p.姓名));
  const t2Names = new Set(t2People.map(p => p.姓名));

  const exactMatches = [];
  const fuzzyMatches = [];
  const missingAmount = [];
  const usedT1Names = new Set();

  for (const t2 of t2People) {
    // ① 精确匹配
    if (t1ByName[t2.姓名]) {
      const entries = t1ByName[t2.姓名];
      if (entries.length === 1) {
        // 唯一匹配
        exactMatches.push({
          表2行: t2,
          表1姓名: entries[0].姓名,
          实发金额: entries[0].实发金额,
          来源: entries[0].来源
        });
        usedT1Names.add(t2.姓名);
        continue;
      } else {
        // 表1中同名多次出现，需要人工选择
        fuzzyMatches.push({
          表2行: t2,
          候选: entries,
          reason: '表1中"' + t2.姓名 + '"出现' + entries.length + '次，金额不同'
        });
        usedT1Names.add(t2.姓名);
        continue;
      }
    }

    // ② 前缀模糊匹配：表1.姓名 是 表2.姓名 的前缀
    // 如: 表1"次旺仁增" 是 表2"次旺仁增1"的前缀
    const candidates = [];
    for (const t1Name of t1Names) {
      if (t2.姓名.startsWith(t1Name) && t1Name !== t2.姓名) {
        candidates.push(...t1ByName[t1Name]);
      }
    }
    if (candidates.length > 0) {
      fuzzyMatches.push({
        表2行: t2,
        候选: candidates,
        reason: '表1"' + [...new Set(candidates.map(c => c.姓名))].join('、') + '" 可能是 "' + t2.姓名 + '" 的来源'
      });
      candidates.forEach(c => usedT1Names.add(c.姓名));
      continue;
    }

    // ③ 表2有，表1无
    missingAmount.push({
      表2行: t2,
      reason: '表1中未找到"' + t2.姓名 + '"'
    });
  }

  // ④ 表1有，表2无 → 自动补加到表2
  const autoAdd = [];
  for (const t1 of t1People) {
    if (usedT1Names.has(t1.姓名)) continue;
    // 检查是否已被精确或模糊匹配消耗
    // 未被消耗 = 表2中无对应人
    if (!t2Names.has(t1.姓名)) {
      // 也不被任何表2名前缀匹配（二次确认）
      let isFuzzySource = false;
      for (const t2Name of t2Names) {
        if (t2Name.startsWith(t1.姓名) && t1.姓名 !== t2Name) {
          isFuzzySource = true;
          break;
        }
      }
      if (!isFuzzySource) {
        autoAdd.push({
          表1项: t1,
          reason: '表1有"' + t1.姓名 + '"，表2无此人'
        });
      }
    }
  }

  return { exactMatches, fuzzyMatches, missingAmount, autoAdd };
}

// ============================================================
// 导出
// ============================================================
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { matchNames };
}
