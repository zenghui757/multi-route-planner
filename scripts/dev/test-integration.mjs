/**
 * 端到端集成测试（真实调用高德接口）
 *
 * 验证链路：真实路径规划接口 → 距离矩阵 → TSP/星型求解 → 结果校验
 *
 * Node 环境缺少 localStorage 与 Vite 注入的常量，这里先做最小模拟再动态导入模块。
 *
 * 运行：node scripts/test-integration.mjs
 */

// 模拟浏览器环境（必须在导入业务模块之前）
globalThis.localStorage = {
  _data: {},
  getItem(k) {
    return this._data[k] ?? null;
  },
  setItem(k, v) {
    this._data[k] = v;
  }
};
globalThis.__AMAP_WEB_KEY__ = requireWebKey();
import { requireWebKey } from '../lib/amapKey.mjs';

const { buildDistanceMatrix } = await import('../../src/core/distanceMatrix.js');
const { solveTSP } = await import('../../src/core/solver/tsp.js');
const { solveStar } = await import('../../src/core/solver/star.js');
const { setLogLevel } = await import('../../src/core/logger.js');

setLogLevel('WARN'); // 只看关键输出

let passed = 0;
let failed = 0;

function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const POINTS = [
  { name: '北京南站', lng: 116.378517, lat: 39.865246 },
  { name: '天安门', lng: 116.397499, lat: 39.908722 },
  { name: '中关村', lng: 116.316529, lat: 39.984725 },
  { name: '五道口', lng: 116.337594, lat: 39.992806 }
];

const names = POINTS.map((p) => p.name);

async function main() {
  console.log('\n=== 步骤 1：真实调用高德接口构建距离矩阵 ===\n');
  console.log('点位：' + names.join('、'));
  console.log('预计需要 6 次请求，请稍候…\n');

  const start = Date.now();
  const dm = await buildDistanceMatrix(POINTS, 'driving', {
    onProgress: (done, total) => {
      process.stdout.write(`\r  进度: ${done}/${total}   `);
    }
  });
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);

  console.log(`\n\n  构建完成，耗时 ${elapsed} 秒，实际请求 ${dm.requestCount} 次\n`);

  // 打印矩阵
  console.log('  距离矩阵（公里）：');
  console.log('           ' + names.map((n) => n.padStart(8)).join(''));
  dm.matrix.forEach((row, i) => {
    const cells = row.map((v) => (v === null ? '  —  ' : (v / 1000).toFixed(2)).padStart(8)).join('');
    console.log(`  ${names[i].padEnd(9)}${cells}`);
  });

  console.log('\n--- 矩阵校验 ---');
  const n = POINTS.length;
  check('矩阵为 4×4 方阵', dm.matrix.length === n && dm.matrix.every((r) => r.length === n));
  check(
    '对角线为 0',
    dm.matrix.every((r, i) => r[i] === 0)
  );
  check(
    '矩阵对称（镜像填充生效）',
    dm.matrix.every((r, i) => r.every((v, j) => v === dm.matrix[j][i]))
  );
  check(
    '所有非对角线元素均为正数',
    dm.matrix.every((r, i) => r.every((v, j) => i === j || (typeof v === 'number' && v > 0))),
    '（无"末行全 0"问题）'
  );
  check('请求次数等于组合数 6', dm.requestCount === 6, `实际 ${dm.requestCount}`);
  check('无不可达点对', dm.unreachable.length === 0);

  console.log('\n\n=== 步骤 2：环路 TSP（回到起点）===\n');
  const closed = solveTSP(dm.matrix, {
    durationMatrix: dm.durationMatrix,
    mode: 'closed',
    startIndex: 0,
    pointNames: names
  });
  console.log(`  最优顺序: ${closed.order.map((i) => names[i]).join(' → ')} → ${names[closed.order[0]]}`);
  console.log(
    `  总距离: ${(closed.totalDistance / 1000).toFixed(2)} 公里，预计 ${Math.round(closed.totalDuration / 60)} 分钟`
  );
  console.log(`  迭代 ${closed.iterations} 轮，初始解 ${(closed.initialDistance / 1000).toFixed(2)} 公里`);

  check('包含全部 4 个点', closed.order.length === 4 && new Set(closed.order).size === 4);
  check('起点固定为北京南站', closed.order[0] === 0);
  check('结果不差于初始解', closed.totalDistance <= closed.initialDistance);
  check('分段数为 4（含返回段）', closed.segments.length === 4);

  console.log('\n\n=== 步骤 3：开路 TSP（不回起点）===\n');
  const open = solveTSP(dm.matrix, {
    durationMatrix: dm.durationMatrix,
    mode: 'open',
    startIndex: 0,
    pointNames: names
  });
  console.log(`  最优顺序: ${open.order.map((i) => names[i]).join(' → ')}`);
  console.log(`  总距离: ${(open.totalDistance / 1000).toFixed(2)} 公里`);

  check('分段数为 3（无返回段）', open.segments.length === 3);
  check('开路总距离小于环路', open.totalDistance < closed.totalDistance, `${(open.totalDistance / 1000).toFixed(2)} < ${(closed.totalDistance / 1000).toFixed(2)} km`);

  console.log('\n\n=== 步骤 4：星型路径 ===\n');
  const star = solveStar(dm.matrix, {
    durationMatrix: dm.durationMatrix,
    hubIndex: 0,
    direction: 'oneToMany',
    pointNames: names
  });
  star.items.forEach((it) => {
    console.log(`  ${it.name}: ${(it.distance / 1000).toFixed(2)} 公里，约 ${Math.round(it.duration / 60)} 分钟`);
  });

  check('目标点数量为 3', star.items.length === 3);
  check('按距离升序', star.items.every((it, k) => k === 0 || star.items[k - 1].distance <= it.distance));
  check(
    '星型距离与矩阵一致',
    star.items.every((it) => it.distance === dm.matrix[0][it.index])
  );

  console.log('\n\n=== 步骤 5：缓存命中验证 ===\n');
  const t1 = Date.now();
  const dm2 = await buildDistanceMatrix(POINTS, 'driving');
  const elapsed2 = Date.now() - t1;
  console.log(`  第二次构建耗时 ${elapsed2}ms，fromCache=${dm2.fromCache}`);
  check('第二次命中缓存', dm2.fromCache === true);
  check('缓存构建极快（<200ms）', elapsed2 < 200, `${elapsed2}ms`);

  console.log('\n────────────────────────────────');
  console.log(`集成测试结果：通过 ${passed} 项，失败 ${failed} 项`);
  console.log('────────────────────────────────\n');

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('\n测试异常:', err.code ? `[${err.code}] ${err.message}` : err.message);
  if (err.location) console.error('定位:', err.location);
  if (err.context) console.error('上下文:', JSON.stringify(err.context));
  process.exit(1);
});
