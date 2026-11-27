/**
 * 驾车路径规划接口测试（作为距离矩阵的数据来源）
 *
 * 目的：
 *  1. 确认 /v3/direction/driving 的返回结构（distance / duration 在哪个字段）
 *  2. 测试连续调用的稳定性（QPS 容忍度），为限流参数提供依据
 *  3. 验证距离对称性（A→B 与 B→A 是否接近）
 */

import { requireWebKey } from '../lib/amapKey.mjs';
const KEY = requireWebKey();
const BASE = 'https://restapi.amap.com';

const POINTS = {
  A: { name: '北京南站', loc: '116.378517,39.865246' },
  B: { name: '天安门', loc: '116.397499,39.908722' },
  C: { name: '中关村', loc: '116.316529,39.984725' },
  D: { name: '五道口', loc: '116.337594,39.992806' }
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function driving(originLoc, destLoc) {
  const url = `${BASE}/v3/direction/driving?key=${KEY}&origin=${originLoc}&destination=${destLoc}&strategy=0&extensions=base&output=JSON`;
  const res = await fetch(url);
  return res.json();
}

(async () => {
  console.log('=== 1. 单次调用返回结构 ===\n');
  const data = await driving(POINTS.A.loc, POINTS.B.loc);

  if (data.status !== '1') {
    console.log('❌ 调用失败:', data.info, data.infocode);
    return;
  }

  const path = data.route.paths[0];
  console.log('status:', data.status);
  console.log('route.paths 数量:', data.route.paths.length);
  console.log('distance:', path.distance, '(米)');
  console.log('duration:', path.duration, '(秒)');
  console.log('strategy:', path.strategy);
  console.log('tolls:', path.tolls, ' traffic_lights:', path.traffic_lights);
  console.log('\n字段路径确认: data.route.paths[0].distance / .duration');

  console.log('\n\n=== 2. 连续调用稳定性（间隔 250ms，共 6 次）===\n');

  const pairs = [
    ['A', 'B'],
    ['A', 'C'],
    ['A', 'D'],
    ['B', 'C'],
    ['B', 'D'],
    ['C', 'D']
  ];

  let failCount = 0;
  const results = [];

  for (const [from, to] of pairs) {
    const d = await driving(POINTS[from].loc, POINTS[to].loc);
    if (d.status === '1') {
      const p = d.route.paths[0];
      console.log(
        `  ✅ ${from}→${to}: ${(p.distance / 1000).toFixed(2)} km, ${Math.round(p.duration / 60)} 分钟`
      );
      results.push({ from, to, distance: p.distance, duration: p.duration });
    } else {
      console.log(`  ❌ ${from}→${to}: ${d.info} (${d.infocode})`);
      failCount++;
    }
    await sleep(250);
  }

  console.log(`\n结论：6 次连续调用，成功 ${6 - failCount} 次，失败 ${failCount} 次`);

  console.log('\n\n=== 3. 对称性检查（A→B 与 B→A）===\n');
  await sleep(500);
  const ab = await driving(POINTS.A.loc, POINTS.B.loc);
  await sleep(500);
  const ba = await driving(POINTS.B.loc, POINTS.A.loc);

  if (ab.status === '1' && ba.status === '1') {
    const d1 = ab.route.paths[0].distance;
    const d2 = ba.route.paths[0].distance;
    const diff = Math.abs(d1 - d2);
    const ratio = (diff / Math.max(d1, d2)) * 100;
    console.log(`  A→B: ${d1} 米`);
    console.log(`  B→A: ${d2} 米`);
    console.log(`  差异: ${diff} 米 (${ratio.toFixed(1)}%)`);
    console.log(
      `  结论：${ratio < 15 ? '基本对称，可只算一半（i<j）后镜像填充，节省一半请求' : '差异较大，建议分别计算'}`
    );
  }

  console.log('\n\n=== 4. 建议的限流参数 ===');
  console.log('  若上述 250ms 间隔全部成功，可将 requestIntervalMs 设为 250~300；');
  console.log('  若出现失败，建议在 httpClient 中针对限流错误做更长退避。');
})();
