/**
 * 高德距离矩阵接口连通性测试
 *
 * 目的：确认 /v3/distance 的实际返回结构，验证 distanceMatrix.js 中的假设：
 *   1. origins 传单个点时，results 长度等于 destinations 数量
 *   2. results 中每项含 distance（米）与 duration（秒）
 *   3. 自己到自己时 distance 为 0
 *
 * 运行：node scripts/test-amap-api.mjs
 */

import { requireWebKey } from '../lib/amapKey.mjs';
const KEY = requireWebKey();
const BASE = 'https://restapi.amap.com';

// 三个北京点位
const POINTS = [
  { name: '北京南站', lng: 116.378517, lat: 39.865246 },
  { name: '天安门', lng: 116.397499, lat: 39.908722 },
  { name: '中关村', lng: 116.316529, lat: 39.984725 }
];

async function testDistanceMatrix() {
  const origin = `${POINTS[0].lng},${POINTS[0].lat}`;
  const destination = POINTS.map((p) => `${p.lng},${p.lat}`).join('|');

  const url = `${BASE}/v3/distance?key=${KEY}&origins=${origin}&destination=${destination}&type=1&output=JSON`;

  console.log('请求 URL:');
  console.log(url.replace(KEY, '***'));
  console.log('\n--- 响应 ---');

  const res = await fetch(url);
  const data = await res.json();

  console.log(JSON.stringify(data, null, 2));

  console.log('\n--- 断言 ---');
  const results = data.results || [];
  const checks = [
    ['status 为 1', data.status === '1', `实际 ${data.status}`],
    ['results 长度等于目的地点数（3）', results.length === POINTS.length, `实际 ${results.length}`],
    ['每项含 distance 字段', results.every((r) => 'distance' in r), ''],
    ['每项含 duration 字段', results.every((r) => 'duration' in r), ''],
    ['自己到自己距离为 0', results[0].distance === '0', `实际 ${results[0].distance}`]
  ];

  let failed = 0;
  checks.forEach(([name, ok, detail]) => {
    console.log(`  ${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!ok) failed++;
  });

  if (data.status === '1' && results.length > 1) {
    console.log(
      `\n示例：北京南站 → 天安门 = ${results[1].distance} 米，预计 ${results[1].duration} 秒`
    );
  }

  return failed;
}

async function testGeocodeApi() {
  console.log('\n\n=== 地理编码接口（Web 服务）===');
  const url = `${BASE}/v3/geocode/geo?key=${KEY}&address=${encodeURIComponent('北京南站')}&output=JSON`;
  const res = await fetch(url);
  const data = await res.json();
  console.log(JSON.stringify(data, null, 2));
  return data.status === '1' ? 0 : 1;
}

(async () => {
  try {
    let failed = await testDistanceMatrix();
    failed += await testGeocodeApi();
    console.log(`\n结果：${failed === 0 ? '全部通过' : `${failed} 项失败`}`);
    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('测试异常:', err.message);
    console.error('提示：若网络不通，请检查代理设置');
    process.exit(1);
  }
})();
