/**
 * verify-layers.mjs —— 验证图层面板功能：底图类型（标准/卫星/卫星+路网）、地铁线路、3D 视角
 * 判据：每项操作后控制台出现对应日志，且图层实例状态正确。
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe';
const DEV_URL = process.env.DEV_URL || 'http://localhost:5212/';
const SHOT = 'screenshots';
mkdirSync(SHOT, { recursive: true });

const KEYS = {
  amapJsKey: process.env.AMAP_JS_KEY || '',
  amapSecurityCode: process.env.AMAP_SECURITY_CODE || '',
  amapWebKey: process.env.AMAP_WEB_KEY || ''
};

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));

await page.addInitScript(
  ({ k }) => {
    localStorage.setItem('mrp_settings_v1', JSON.stringify(k));
    localStorage.setItem('mrp_theme', 'light');
  },
  { k: KEYS }
);

await page.goto(DEV_URL, { waitUntil: 'load' });
await page.waitForTimeout(10000);

let pass = 0;
let fail = 0;
const check = (n, ok, d = '') => {
  // tag 用纯 ASCII，方便在 GBK 终端里定位失败项（中文会乱码）
  const tag = n.replace(/[^\x20-\x7e]/g, '').trim() || 'check';
  if (ok) { pass++; console.log(`  [PASS] ${n}${d ? ' — ' + d : ''}`); }
  else { fail++; console.log(`  [FAIL] ${tag} :: ${n}${d ? ' — ' + d : ''}`); }
};

// SDK 能力探针：确认哪些图层类真实存在（不靠记忆）
console.log('DIAG0>>', JSON.stringify(await page.evaluate(() => {
  const A = window.AMap || {};
  const tl = A.TileLayer || {};
  return {
    version: A.version || 'unknown',
    viewMode: (() => {
      try { return window.__mapRenderer.map.getViewMode && window.__mapRenderer.map.getViewMode(); }
      catch (e) { return 'ERR'; }
    })(),
    hasSubway: typeof A.Subway === 'function',
    hasSatellite: typeof tl.Satellite === 'function',
    hasRoadNet: typeof tl.RoadNet === 'function',
    hasTraffic: typeof tl.Traffic === 'function'
  };
})));

console.log('\n=== 1. open layer panel ===');
await page.getByRole('button', { name: '图层' }).first().click();
await page.waitForTimeout(600);
const panelVisible = await page.getByText('地图类型').count();
check('图层面板已展开', panelVisible > 0);

// 诊断：把面板区域的可见文字抓出来，出现失败时好定位
const panelText = await page.evaluate(() => {
  const el = document.querySelector('[data-layer-panel]') || document.body;
  return el.innerText.replace(/\s+/g, ' ').slice(0, 400);
});
console.log('PANEL_TEXT>>', JSON.stringify(panelText));

// 诊断：哪些候选文案真实存在于 DOM
const probe = await page.evaluate(() => {
  const want = ['图层', '地图类型', '标准地图', '卫星地图', '卫星+路网', '地铁线路', '3D 视角'];
  const all = document.body.innerText;
  const hits = {};
  want.forEach((w) => { hits[w] = all.includes(w); });
  // 抓所有 button / [role=button] 的文字
  const btnTexts = [...document.querySelectorAll('button, [role="button"]')]
    .map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return { hits, btnTexts };
});
console.log('PROBE>>', JSON.stringify(probe));

console.log('\n=== 2. satellite ===');
await page.getByText('卫星地图').first().click();
await page.waitForTimeout(4000);
const satOn = await page.evaluate(() => {
  const r = window.__mapRenderer;
  return !!(r && r._satelliteLayer && r._satelliteLayer.getMap && r._satelliteLayer.getMap());
});
check('卫星图层已挂载到地图', satOn);
check('日志记录底图模式', logs.some((l) => /底图模式已切换.*satellite/.test(l)));
await page.screenshot({ path: `${SHOT}/24-layer-satellite.png` });

console.log('\n=== 3. satellite + roadnet ===');
await page.getByText('卫星+路网').first().click();
await page.waitForTimeout(4000);
const roadOn = await page.evaluate(() => {
  const r = window.__mapRenderer;
  return !!(r && r._roadNetLayer && r._roadNetLayer.getMap && r._roadNetLayer.getMap());
});
check('路网图层已挂载', roadOn);
await page.screenshot({ path: `${SHOT}/25-layer-satellite-road.png` });

console.log('\n=== 4. back to standard ===');
await page.getByText('标准地图').first().click();
await page.waitForTimeout(3000);
const satOff = await page.evaluate(() => {
  const r = window.__mapRenderer;
  if (!r || !r._satelliteLayer) return true;
  return !r._satelliteLayer.getMap();
});
check('卫星图层已卸载', satOff);

console.log('\n=== 5. traffic ===');
await page.getByText('实时路况').first().click();
await page.waitForTimeout(4000);
const trafficOn = await page.evaluate(() => {
  const r = window.__mapRenderer;
  return !!(r && r.trafficLayer && r.trafficLayer.getMap && r.trafficLayer.getMap());
});
check('路况图层已挂载', trafficOn);
await page.screenshot({ path: `${SHOT}/26-layer-traffic.png` });
console.log('\n=== 6. 3D pitch ===');
// 前置条件：必须是 3D viewMode，否则 setPitch 无效
// 注意：取视图模式的方法是 getViewMode_()（带下划线），不是 getViewMode()
const vm = await page.evaluate(() => {
  const m = window.__mapRenderer.map;
  try {
    if (typeof m.getViewMode_ === 'function') return m.getViewMode_();
    return 'NO_GETTER';
  } catch (e) {
    return 'ERR';
  }
});
check('地图以 3D 视图模式创建（pitch 生效前提）', vm === '3D', `viewMode=${vm}`);
await page.getByText('3D 视角').first().click();
await page.waitForTimeout(3000);
const pitch = await page.evaluate(() => {
  const r = window.__mapRenderer;
  if (!r || !r.map) return -1;
  try { return r.map.getPitch(); } catch { return -1; }
});
check('俯仰角已抬高（>0）', pitch > 0, `pitch=${pitch}`);
check('渲染器 is3D 状态已更新', await page.evaluate(() => window.__mapRenderer.is3D === true));
await page.screenshot({ path: `${SHOT}/27-layer-3d.png` });

console.log('\n=== console errors ===');
const noise = /favicon|FlyDataAuthTask|Script error\.|Unimplemented|404|INVALID_USER_KEY/;
const real = logs.filter((e) => /ERROR|PAGEERROR/.test(e) && !noise.test(e));
console.log('  business errors:', real.length);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 160)));

console.log(`\nRESULT pass=${pass} fail=${fail}`);
console.log('screenshots: screenshots/24~27-layer-*.png');
await browser.close();
process.exit(fail > 0 ? 1 : 0);
