/**
 * 算法回归测试脚本（Node 环境直接运行，不依赖浏览器）
 *
 * 运行：node scripts/test-solver.mjs
 *
 * 目的：在接入界面之前，先确认 TSP / 星型算法的计算结果正确，
 * 避免把算法 bug 混进界面问题里难以定位。
 */

import { solveTSP } from '../../src/core/solver/tsp.js';
import { solveStar } from '../../src/core/solver/star.js';
import { calcRoute } from '../../src/core/solver/matrixUtils.js';
import { setLogLevel } from '../../src/core/logger.js';

// 测试时只看关键信息
setLogLevel('WARN');

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

/** 由二维坐标生成欧氏距离矩阵（单位：米，1 坐标单位 = 1000 米） */
function buildMatrixFromCoords(coords) {
  const n = coords.length;
  const m = [];
  for (let i = 0; i < n; i++) {
    const row = [];
    for (let j = 0; j < n; j++) {
      const dx = coords[i][0] - coords[j][0];
      const dy = coords[i][1] - coords[j][1];
      row.push(Math.round(Math.sqrt(dx * dx + dy * dy) * 1000));
    }
    m.push(row);
  }
  return m;
}

console.log('\n=== 用例 1：直线排列 5 点，环路 TSP ===');
{
  // 5 个点排成一条直线，间距 1
  const coords = [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 0]
  ];
  const matrix = buildMatrixFromCoords(coords);
  const names = ['A', 'B', 'C', 'D', 'E'];

  const res = solveTSP(matrix, {
    mode: 'closed',
    startIndex: 0,
    pointNames: names
  });

  console.log(`  顺序: ${res.order.map((i) => names[i]).join(' -> ')} -> ${names[res.order[0]]}`);
  console.log(`  总距离: ${(res.totalDistance / 1000).toFixed(2)} km（初始解 ${(res.initialDistance / 1000).toFixed(2)} km，${res.iterations} 轮）`);

  check('环路包含全部 5 个点且无重复', res.order.length === 5 && new Set(res.order).size === 5);
  check('起点固定在首位', res.order[0] === 0);
  check('优化结果不差于初始解', res.totalDistance <= res.initialDistance);
  // 直线 5 点闭环最优 = 4（走过去）+ 4（直接回起点）= 8 km
  check('总距离等于理论最优 8km', Math.abs(res.totalDistance - 8000) < 1, `实际 ${res.totalDistance} 米`);
  check('分段数等于点数（闭环末段为返回）', res.segments.length === 5);
  check('末段标记为返回起点', res.segments[4].isReturn === true);
}

console.log('\n=== 用例 2：直线排列 5 点，开路 TSP（不回起点）===');
{
  const coords = [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 0]
  ];
  const matrix = buildMatrixFromCoords(coords);
  const names = ['A', 'B', 'C', 'D', 'E'];

  const res = solveTSP(matrix, {
    mode: 'open',
    startIndex: 0,
    pointNames: names
  });

  console.log(`  顺序: ${res.order.map((i) => names[i]).join(' -> ')}`);
  console.log(`  总距离: ${(res.totalDistance / 1000).toFixed(2)} km`);

  check('开路包含全部 5 个点', res.order.length === 5 && new Set(res.order).size === 5);
  check('起点固定在首位', res.order[0] === 0);
  check('分段数为 4（点数-1，无返回段）', res.segments.length === 4);
  // 直线开路最优 = 依次走完 = 4 km
  check('总距离等于理论最优 4km', Math.abs(res.totalDistance - 4000) < 1, `实际 ${res.totalDistance} 米`);
}

console.log('\n=== 用例 3：开路指定终点 ===');
{
  const coords = [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 0]
  ];
  const matrix = buildMatrixFromCoords(coords);
  const names = ['A', 'B', 'C', 'D', 'E'];

  const res = solveTSP(matrix, {
    mode: 'open',
    startIndex: 0,
    endIndex: 4,
    pointNames: names
  });

  console.log(`  顺序: ${res.order.map((i) => names[i]).join(' -> ')}`);

  check('起点固定在首位', res.order[0] === 0);
  check('终点固定在末位', res.order[res.order.length - 1] === 4);
  check('总距离等于理论最优 4km', Math.abs(res.totalDistance - 4000) < 1, `实际 ${res.totalDistance} 米`);
}

console.log('\n=== 用例 4：正方形四角 + 中心，环路 TSP ===');
{
  // 单位正方形四角与中心点
  const coords = [
    [0, 0], // 0 起点：左下
    [1, 0], // 1 右下
    [1, 1], // 2 右上
    [0, 1], // 3 左上
    [0.5, 0.5] // 4 中心
  ];
  const matrix = buildMatrixFromCoords(coords);
  const names = ['左下', '右下', '右上', '左上', '中心'];

  const res = solveTSP(matrix, {
    mode: 'closed',
    startIndex: 0,
    pointNames: names
  });

  console.log(`  顺序: ${res.order.map((i) => names[i]).join(' -> ')} -> ${names[res.order[0]]}`);
  console.log(`  总距离: ${(res.totalDistance / 1000).toFixed(3)} km（初始解 ${(res.initialDistance / 1000).toFixed(3)} km）`);

  check('包含全部 5 个点', res.order.length === 5 && new Set(res.order).size === 5);
  check('优化结果不差于初始解', res.totalDistance <= res.initialDistance);
  // 左下→右下→右上→左上→左下 = 4，插入中心最优方案约 3.82（绕行中心）
  check('总距离在合理范围 (3.5~4.5 km)', res.totalDistance > 3500 && res.totalDistance < 4500, `实际 ${(res.totalDistance / 1000).toFixed(3)} km`);
}

console.log('\n=== 用例 5：星型路径（同起点多终点）===');
{
  const coords = [
    [0, 0],
    [1, 0],
    [3, 0],
    [2, 0],
    [5, 0]
  ];
  const matrix = buildMatrixFromCoords(coords);
  const names = ['中心', 'B', 'C', 'D', 'E'];

  const res = solveStar(matrix, {
    hubIndex: 0,
    direction: 'oneToMany',
    pointNames: names
  });

  console.log(`  排序结果: ${res.items.map((i) => `${i.name}(${(i.distance / 1000).toFixed(1)}km)`).join(', ')}`);

  check('目标点数量为 4（排除中心点）', res.items.length === 4);
  check('按距离升序排列', res.items.every((it, k) => k === 0 || res.items[k - 1].distance <= it.distance));
  check('最远点距离为 5km', Math.abs(res.maxDistance - 5000) < 1);
  check('最近点距离为 1km', Math.abs(res.items[0].distance - 1000) < 1);
}

console.log('\n=== 用例 6：星型路径（多起点同终点，读列）===');
{
  // 构造非对称矩阵，验证方向切换确实读了列
  const matrix = [
    [0, 1000, 2000],
    [5000, 0, 3000],
    [6000, 7000, 0]
  ];
  const names = ['A', 'B', 'C'];

  const res = solveStar(matrix, {
    hubIndex: 0,
    direction: 'manyToOne',
    pointNames: names
  });

  console.log(`  B->A: ${res.items.find((i) => i.index === 1).distance} 米（应为 5000）`);
  console.log(`  C->A: ${res.items.find((i) => i.index === 2).distance} 米（应为 6000）`);

  check('多对一读取列数据：B->A = 5000', res.items.find((i) => i.index === 1).distance === 5000);
  check('多对一读取列数据：C->A = 6000', res.items.find((i) => i.index === 2).distance === 6000);
}

console.log('\n=== 用例 7：不可达点位处理 ===');
{
  // 点 2 与外界不连通
  const matrix = [
    [0, 1000, null, 1000],
    [1000, 0, null, 1000],
    [null, null, 0, null],
    [1000, 1000, null, 0]
  ];
  const names = ['A', 'B', 'C', 'D'];

  const res = solveStar(matrix, {
    hubIndex: 0,
    direction: 'oneToMany',
    pointNames: names
  });

  const c = res.items.find((i) => i.index === 2);
  check('不可达点被识别', c && c.reachable === false && c.distance === null);
  check('不可达点排在最后', res.items[res.items.length - 1].index === 2);
  check('不可达清单包含该点', res.unreachable.some((u) => u.index === 2));
}

console.log('\n=== 用例 8：错误处理（点数不足应抛出可读错误）===');
{
  let caught = null;
  try {
    solveTSP([[0]], { mode: 'closed', startIndex: 0 });
  } catch (e) {
    caught = e;
  }
  check('点数不足时抛出异常', caught !== null);
  check('异常带定位信息', caught && caught.location && caught.location !== 'unknown.unknown', caught && caught.toString());
}

console.log('\n=== 用例 9：矩阵非法（非方阵）应被拦截 ===');
{
  let caught = null;
  try {
    solveTSP([[0, 1], [1, 0], [1, 1]], { mode: 'closed', startIndex: 0 });
  } catch (e) {
    caught = e;
  }
  const ok = caught && caught.code === 'ALG_002';
  check('非方阵抛出 ALG_002', ok, caught && caught.toString());
}

console.log('\n=== 用例 10：calcRoute 闭环计算校验 ===');
{
  const matrix = [
    [0, 1000, 2000],
    [1000, 0, 1500],
    [2000, 1500, 0]
  ];
  const closed = calcRoute([0, 1, 2], matrix, { closed: true });
  const open = calcRoute([0, 1, 2], matrix, { closed: false });

  // 闭环 0->1(1000) + 1->2(1500) + 2->0(2000) = 4500
  check('闭环总距离 4500', closed.distance === 4500, `实际 ${closed.distance}`);
  // 开路 0->1(1000) + 1->2(1500) = 2500
  check('开路总距离 2500', open.distance === 2500, `实际 ${open.distance}`);
}

console.log('\n=== 用例 11：Held-Karp 精确解与全排列暴力枚举交叉验证 ===');
{
  // 随机对称矩阵（含少量不可达），n=7：全排列 720 种可暴力穷举出真最优
  const n = 7;
  const rand = (seed) => {
    let s = seed;
    return () => {
      s = (s * 1103515245 + 12345) % 2147483648;
      return s / 2147483648;
    };
  };
  const rnd = rand(20260906);
  const buildMatrix = (unit) => {
    const m = Array.from({ length: n }, () => Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        m[i][j] = Math.round((300 + rnd() * 4000) / unit) * unit;
      }
    }
    m[2][5] = null; // 人为制造不可达（对称）
    m[5][2] = null;
    return m;
  };

  // 全排列暴力最优（cost 函数里把不可达视为 Infinity，使含不可达段的排列自然落选）
  const INF = Number.MAX_SAFE_INTEGER;
  const brute = (matrix, { closed, start, end }) => {
    const cost = (route) => {
      let total = 0;
      const limit = closed ? route.length : route.length - 1;
      for (let k = 0; k < limit; k++) {
        const a = route[k];
        const b = route[(k + 1) % route.length];
        const v = matrix[a][b];
        if (v === null) return INF;
        total += v;
      }
      return total;
    };
    const others = [];
    for (let i = 0; i < n; i++) if (i !== start && i !== end) others.push(i);
    let best = INF;
    const perm = (arr, l) => {
      if (l === arr.length) {
        const route = end === null ? [start, ...arr] : [start, ...arr, end];
        best = Math.min(best, cost(route));
        return;
      }
      for (let i = l; i < arr.length; i++) {
        [arr[l], arr[i]] = [arr[i], arr[l]];
        perm(arr, l + 1);
        [arr[l], arr[i]] = [arr[i], arr[l]];
      }
    };
    perm(others, 0);
    return best;
  };

  // 三种形态 × 距离/用时两个口径
  // 用时口径的正确用法：solveTSP(距离矩阵, { durationMatrix: 用时矩阵, objective: 'duration' })
  const distM = buildMatrix(1);
  const durM = buildMatrix(10); // 用时矩阵（数值口径独立）
  const cases = [
    { name: '环路（固定起点）', mode: 'closed', end: null },
    { name: '开路（固定起点+终点）', mode: 'open', end: 4 },
    { name: '开路（自由终点）', mode: 'open', end: null }
  ];
  for (const c of cases) {
    // 距离口径
    const bruteDist = brute(distM, { closed: c.mode === 'closed', start: 0, end: c.end });
    const rDist = solveTSP(distM, {
      mode: c.mode,
      startIndex: 0,
      endIndex: c.end,
      objective: 'distance'
    });
    check(
      `Held-Karp 全局最优：${c.name}[距离]`,
      Math.abs(rDist.totalDistance - bruteDist) < 1e-6,
      `DP=${Math.round(rDist.totalDistance)} vs 暴力=${Math.round(bruteDist)}`
    );
    // 用时口径
    const bruteDur = brute(durM, { closed: c.mode === 'closed', start: 0, end: c.end });
    const rDur = solveTSP(distM, {
      durationMatrix: durM,
      mode: c.mode,
      startIndex: 0,
      endIndex: c.end,
      objective: 'duration'
    });
    check(
      `Held-Karp 全局最优：${c.name}[用时]`,
      Math.abs(rDur.totalDuration - bruteDur) < 1e-6,
      `DP=${Math.round(rDur.totalDuration)} vs 暴力=${Math.round(bruteDur)}`
    );
  }
}

console.log('\n────────────────────────────────');
console.log(`测试结果：通过 ${passed} 项，失败 ${failed} 项`);
console.log('────────────────────────────────\n');

process.exit(failed > 0 ? 1 : 0);
