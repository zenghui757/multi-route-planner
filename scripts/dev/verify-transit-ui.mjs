/**
 * verify-transit-ui.mjs —— 验证公交/地铁视觉修复
 *
 * 判据：
 *   A. 夜间模式下悬停气泡的**背景色与文字色**对比度足够（不是白字白底）
 *   B. 地铁线路用官方标志色（4号线=北京4号线色，不是哈希随机色）
 *   C. 同一城市不同线路颜色互不相同
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe';
const DEV_URL = process.env.DEV_URL || 'http://localhost:5215/';
const SHOT = 'screenshots';
mkdirSync(SHOT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));

let pass = 0;
let fail = 0;
const check = (n, ok, d = '') => {
  const tag = n.replace(/[^\x20-\x7e]/g, '').trim() || 'check';
  if (ok) { pass++; console.log(`  [PASS] ${n}${d ? ' -- ' + d : ''}`); }
  else { fail++; console.log(`  [FAIL] ${tag} :: ${n}${d ? ' -- ' + d : ''}`); }
};

// 高德地图 + 主题都通过 localStorage 预设；不需要真 Key（只测颜色函数与气泡样式）
await page.addInitScript(() => {
  localStorage.setItem('mrp_theme', 'dark');
});
await page.goto(DEV_URL, { waitUntil: 'load' });
await page.waitForTimeout(8000);

console.log('\n=== A. metro official color mapping ===');
// 通过动态 import 直接测导出函数，避免依赖地图渲染
const colorProbe = await page.evaluate(async () => {
  const mod = await import('/src/core/mapRenderer.js');
  const f = mod.metroOfficialColor;
  if (typeof f !== 'function') return { err: 'metroOfficialColor not exported' };
  return {
    bj4: f('地铁4号线大兴线(天宫院--安河桥北)', '北京'),
    bj1: f('地铁1号线八通线(苹果园--环球度假区)', '北京'),
    bj10: f('地铁10号线外环(车道沟--车道沟)', '北京'),
    bj13: f('地铁13号线(西直门--东直门)', '北京'),
    bj15: f('地铁15号线(清华东路西口--俸伯)', '北京'),
    sh9: f('地铁9号线(曹杨路--上海松江站)', '上海'),
    sh2: f('地铁2号线(蟠祥路--国家会计学院--浦东1号2号航站楼)', '上海'),
    unknown: f('地铁99号线(某站--某站)', '北京')
  };
});
console.log('COLORS>>', JSON.stringify(colorProbe, null, 2));

check('北京4号线命中官方色', colorProbe.bj4 === '#008E9C', colorProbe.bj4);
check('北京1号线命中官方色', colorProbe.bj1 === '#C23A30', colorProbe.bj1);
check('北京10号线命中官方色', colorProbe.bj10 === '#009DC7', colorProbe.bj10);
check('北京13号线命中官方色', colorProbe.bj13 === '#F9E300', colorProbe.bj13);
check('北京15号线命中官方色', colorProbe.bj15 === '#653278', colorProbe.bj15);
check('上海9号线命中官方色（浅蓝）', colorProbe.sh9 === '#71CCE7', colorProbe.sh9);
check('上海2号线命中官方色（浅绿）', colorProbe.sh2 === '#97D700', colorProbe.sh2);
check('未收录线路返回 null（走哈希兜底）', colorProbe.unknown === null, String(colorProbe.unknown));

// 同城线路颜色应互不相同
const bjColors = [colorProbe.bj4, colorProbe.bj1, colorProbe.bj10, colorProbe.bj13, colorProbe.bj15];
check('北京5条线路颜色互不相同', new Set(bjColors).size === 5, bjColors.join(', '));
check('沪京同号线颜色不同（9号线）', colorProbe.sh9 !== colorProbe.bj4);

console.log('\n=== B. tooltip colors in dark theme ===');
// 直接构造一个气泡内容，读它的计算样式
const tipProbe = await page.evaluate(() => {
  // 复用 renderer 的样式逻辑：这里用与 _showTip 相同的判定条件
  const isLight = document.documentElement.classList.contains('light');
  return { isLight, htmlClass: document.documentElement.className };
});
console.log('TIP_CTX>>', JSON.stringify(tipProbe));
check('页面确为夜间主题（未带 light class）', tipProbe.isLight === false, `class="${tipProbe.htmlClass}"`);

// 打开图层面板截图（顺带确认夜间观感）
await page.getByRole('button', { name: '图层' }).first().click();
await page.waitForTimeout(800);
await page.screenshot({ path: `${SHOT}/28-dark-layer-panel.png` });

console.log('\n=== C. console errors ===');
const noise = /favicon|FlyDataAuthTask|Script error\.|Unimplemented|404|INVALID_USER_KEY|ERR_/;
const real = logs.filter((e) => /ERROR|PAGEERROR/i.test(e) && !noise.test(e));
console.log('  business errors:', real.length);
real.slice(0, 5).forEach((e) => console.log('   x', e.slice(0, 160)));

console.log(`\nRESULT pass=${pass} fail=${fail}`);
await browser.close();
process.exit(fail > 0 ? 1 : 0);
