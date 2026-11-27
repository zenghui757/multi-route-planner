/**
 * shot-map-styles-compare.mjs —— 逐个截图高德内置底图样式，用于人工比对选型
 *
 * 用法：先起 dev server，再 node scripts/shot-map-styles-compare.mjs
 * Key 来源：脚本会用环境变量 AMAP_* 或下方 KEYS 常量注入 localStorage
 *          （与设置面板存的是同一个 key：mrp_settings_v1）
 * 产物：screenshots/style-<样式名>.png
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe';
const DEV_URL = process.env.DEV_URL || 'http://localhost:5211/';
const SHOT = 'screenshots';
mkdirSync(SHOT, { recursive: true });

const STYLES = [
  { value: 'amap://styles/normal', name: '标准(normal)' },
  { value: 'amap://styles/dark', name: '幻影黑(dark)' },
  { value: 'amap://styles/darkblue', name: '极夜蓝(darkblue)' },
  { value: 'amap://styles/blue', name: '靛青蓝(blue)' }
];

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(m.text()));

// 抓 key：从真实 Chrome profile 取不到，改由用户已打开页面注入
// 这里先从 dev 页面读取现有 localStorage（若之前浏览器填过则复用）
await page.goto(DEV_URL, { waitUntil: 'load' });
await page.waitForTimeout(4000);

let settings = await page.evaluate(() => {
  const raw = localStorage.getItem('mrp_settings_v1');
  return raw ? JSON.parse(raw) : null;
});

// 若页面里没有 key，尝试环境变量注入
if (!settings || !settings.amapWebKey) {
  const js = process.env.AMAP_JS_KEY || '';
  const sec = process.env.AMAP_SECURITY_CODE || '';
  const web = process.env.AMAP_WEB_KEY || '';
  if (web || js) {
    settings = Object.assign({}, settings, {
      amapJsKey: js || (settings && settings.amapJsKey) || '',
      amapSecurityCode: sec || (settings && settings.amapSecurityCode) || '',
      amapWebKey: web || (settings && settings.amapWebKey) || ''
    });
    await page.evaluate((s) => localStorage.setItem('mrp_settings_v1', JSON.stringify(s)), settings);
    console.log('已通过环境变量注入 Key');
  }
}

console.log('JS Key:', settings && settings.amapJsKey ? settings.amapJsKey.slice(0, 6) + '****' : '(空)');
console.log('Web Key:', settings && settings.amapWebKey ? settings.amapWebKey.slice(0, 6) + '****' : '(空)');

if (!settings || !settings.amapJsKey) {
  console.log('\n❌ 没有可用的 JS Key，无法渲染地图。');
  console.log('   请先在页面的「设置」面板填好 Key，或用环境变量 AMAP_JS_KEY 传入。');
  await browser.close();
  process.exit(2);
}

// 重载让配置生效
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(10000);

const ready = await page.evaluate(() => !!(window.__mapRenderer && window.__mapRenderer.map));
console.log('地图实例就绪:', ready);
if (!ready) {
  console.log('❌ 地图未初始化（可能 Key 无效或白名单未包含 localhost）');
  await page.screenshot({ path: `${SHOT}/style-FAILED.png` });
  await browser.close();
  process.exit(3);
}

for (const s of STYLES) {
  await page.evaluate((v) => {
    const r = window.__mapRenderer;
    if (r) r.setMapStyle(v, false); // 不持久化，避免污染用户选择
  }, s.value);
  await page.waitForTimeout(4500);
  const file = `${SHOT}/style-${s.name.replace(/[()]/g, '').replace(/[^\w\u4e00-\u9fa5-]/g, '')}.png`;
  await page.screenshot({ path: file });
  console.log(`已截图: ${file}`);
}

console.log('\n完成。请打开 screenshots/ 目录比对，选定后告诉我样式名。');
await browser.close();
