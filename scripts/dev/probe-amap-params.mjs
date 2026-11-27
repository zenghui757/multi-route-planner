/**
 * 探测高德 Web 服务接口的正确参数组合
 * 用于定位 INVALID_PARAMS 的具体原因
 */

import { requireWebKey } from '../lib/amapKey.mjs';
const KEY = requireWebKey();
const BASE = 'https://restapi.amap.com';

const P1 = '116.378517,39.865246'; // 北京南站
const P2 = '116.397499,39.908722'; // 天安门
const P3 = '116.316529,39.984725'; // 中关村

async function probe(name, url) {
  try {
    const res = await fetch(url);
    const data = await res.json();
    const ok = data.status === '1';
    console.log(`\n${ok ? '✅' : '❌'} ${name}`);
    console.log(`   status=${data.status} info=${data.info} infocode=${data.infocode || '-'}`);
    if (ok && data.results) {
      console.log(`   results 数量=${data.results.length}`);
      console.log(`   首条=${JSON.stringify(data.results[0])}`);
    }
    return ok;
  } catch (e) {
    console.log(`\n❌ ${name} — 请求异常: ${e.message}`);
    return false;
  }
}

(async () => {
  console.log('=== 第一步：确认 Key 是否有效（地理编码）===');
  await probe(
    '地理编码 /v3/geocode/geo',
    `${BASE}/v3/geocode/geo?key=${KEY}&address=${encodeURIComponent('北京南站')}&output=JSON`
  );

  console.log('\n\n=== 第二步：距离矩阵各种参数组合 ===');

  // 组合1：标准的 origins + destination + type=1
  await probe(
    'dest(sing) + destination + type=1',
    `${BASE}/v3/distance?key=${KEY}&origins=${P1}&destination=${P1}|${P2}&type=1&output=JSON`
  );

  // 组合2：不带 type
  await probe(
    'origins + destination（不带 type）',
    `${BASE}/v3/distance?key=${KEY}&origins=${P1}&destination=${P1}|${P2}&output=JSON`
  );

  // 组合3：destinations 复数
  await probe(
    'origins + destinations（复数）',
    `${BASE}/v3/distance?key=${KEY}&origins=${P1}&destinations=${P1}|${P2}&type=1&output=JSON`
  );

  // 组合4：type=0 直线距离
  await probe(
    'origins + destination + type=0（直线）',
    `${BASE}/v3/distance?key=${KEY}&origins=${P1}&destination=${P1}|${P2}&type=0&output=JSON`
  );

  // 组合5：多起点多终点
  await probe(
    '多 origins(|) + 多 destination(|)',
    `${BASE}/v3/distance?key=${KEY}&origins=${P1}|${P2}&destination=${P1}|${P2}|${P3}&type=1&output=JSON`
  );

  // 组合6：使用 v4 接口
  await probe(
    'v4/distance',
    `${BASE}/v4/distance?key=${KEY}&origins=${P1}&destination=${P2}&type=1&output=JSON`
  );

  // 组合7：驾车路径规划（验证 Key 是否有路径类权限）
  await probe(
    '驾车路径规划 /v3/direction/driving',
    `${BASE}/v3/direction/driving?key=${KEY}&origin=${P1}&destination=${P2}&output=JSON`
  );

  console.log('\n\n=== 说明 ===');
  console.log('若地理编码成功但距离矩阵全部失败，说明该 Key 未开通「距离矩阵」服务权限；');
  console.log('若驾车路径规划成功，可用它作为距离数据来源（逐对调用）。');
})();
