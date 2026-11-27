/**
 * 探测高德 v5 驾车接口：多备选路线结构
 * 运行：node scripts/probe-v5-driving.mjs
 */
import { readFileSync } from 'node:fs';

// 从 .env.local 读 Web Key（不入库）
const env = readFileSync(new URL('../../.env.local', import.meta.url), 'utf-8');
const key = (env.match(/VITE_AMAP_WEB_KEY=([^\s]+)/) || [])[1];
if (!key) { console.error('未找到 VITE_AMAP_WEB_KEY'); process.exit(1); }

const ORIGIN = '116.378517,39.865246'; // 北京南站
const DEST = '116.478086,39.996348';   // 望京SOHO

async function probe(label, params) {
  const qs = new URLSearchParams({ key, origin: ORIGIN, destination: DEST, ...params });
  const url = `https://restapi.amap.com/v5/direction/driving?${qs}`;
  const t0 = Date.now();
  const res = await fetch(url);
  const data = await res.json();
  console.log(`\n===== ${label}（${Date.now() - t0}ms）=====`);
  console.log('status:', data.status, 'infocode:', data.infocode, 'info:', data.info);
  if (data.status !== '1') return;
  const route = data.route || {};
  const paths = (route.paths || []);
  console.log('paths 数量:', paths.length);
  paths.forEach((p, i) => {
    const steps = p.steps || [];
    const polylineSample = steps[0] && steps[0].polyline ? steps[0].polyline.slice(0, 40) : '(无)';
    console.log(
      `path[${i}]: distance=${p.distance} duration=${p.duration} ` +
      `cost=${JSON.stringify(p.cost || null)} strategy=${p.strategy} ` +
      `steps=${steps.length} step0.polyline=${polylineSample}...`
    );
  });
  console.log('route 顶层字段:', Object.keys(route).join(','));
  if (paths[0]) console.log('path[0] 字段:', Object.keys(paths[0]).join(','));
  if (paths[0] && paths[0].steps && paths[0].steps[0]) {
    console.log('step[0] 字段:', Object.keys(paths[0].steps[0]).join(','));
  }
}

await probe('strategy=32 + alternative_route=3', {
  strategy: '32',
  alternative_route: '3',
  show_fields: 'cost,polyline,steps,tmcs'
});

await probe('strategy=32 默认参数', { strategy: '32' });

await probe('strategy=10（v3 兼容多策略?）', { strategy: '10', show_fields: 'cost,polyline,steps' });
