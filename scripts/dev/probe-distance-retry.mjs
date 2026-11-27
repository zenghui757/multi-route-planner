/**
 * 距离矩阵接口单请求重试测试
 *
 * 前面的探测显示 INVALID_PARAMS 与 CUQPS_HAS_EXCEEDED_THE_LIMIT 交替出现，
 * 怀疑是免费版 QPS 限制极严导致的。这里改为「单次请求 + 失败退避重试」验证。
 */

import { requireWebKey } from '../lib/amapKey.mjs';
const KEY = requireWebKey();
const BASE = 'https://restapi.amap.com';

const P1 = '116.378517,39.865246'; // 北京南站
const P2 = '116.397499,39.908722'; // 天安门
const P3 = '116.316529,39.984725'; // 中关村

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function singleRequest(attempt) {
  const url = `${BASE}/v3/distance?key=${KEY}&origins=${P1}&destination=${P1}|${P2}|${P3}&type=1&output=JSON`;
  const res = await fetch(url);
  const data = await res.json();
  console.log(
    `  尝试 ${attempt}: status=${data.status} info=${data.info} infocode=${data.infocode || '-'} results=${(data.results || []).length}`
  );
  return data;
}

(async () => {
  console.log('=== 单次请求 + 退避重试（最多 6 次，间隔递增）===\n');

  let success = null;

  for (let i = 1; i <= 6; i++) {
    const data = await singleRequest(i);

    if (data.status === '1') {
      success = data;
      break;
    }

    // 失败：等待后重试，间隔递增 1s 2s 3s...
    if (i < 6) {
      const wait = i * 1000;
      console.log(`  → 等待 ${wait}ms 后重试\n`);
      await sleep(wait);
    }
  }

  console.log('\n=== 结果 ===');
  if (success) {
    console.log('✅ 距离矩阵接口可用！');
    console.log('\n响应全文：');
    console.log(JSON.stringify(success, null, 2));
    console.log('\n关键验证：');
    const r = success.results;
    console.log(`  results 长度 = ${r.length}（目的地点数 3）→ ${r.length === 3 ? '一致 ✅' : '不一致 ❌'}`);
    console.log(`  第1条(自己到自己): distance=${r[0].distance} duration=${r[0].duration}`);
    console.log(`  第2条(→天安门): distance=${r[1].distance} 米, duration=${r[1].duration} 秒`);
    console.log(`  第3条(→中关村): distance=${r[2].distance} 米, duration=${r[2].duration} 秒`);
  } else {
    console.log('❌ 6 次重试全部失败');
    console.log('结论：该 Key 的「距离矩阵」服务可能未开通，或 QPS 限制过低无法使用。');
    console.log('建议：改用 /v3/direction/driving（已验证可用）逐对获取距离。');
  }
})();
