/**
 * verify-theme-mapstyle.mjs —— 验证「日间 normal / 夜间 dark」是否真正生效
 * 判据：切到日间后 map.getOptions().mapStyle === amap://styles/normal
 *       切到夜间后 === amap://styles/dark
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe';
const DEV_URL = process.env.DEV_URL || 'http://localhost:5211/';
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

// 注入 Key + 强制日间主题 + 清掉可能残留的手动样式
await page.addInitScript(
  ({ k }) => {
    localStorage.setItem('mrp_settings_v1', JSON.stringify(k));
    localStorage.setItem('mrp_theme', 'light');
    localStorage.removeItem('mrp_map_style'); // 确保走"跟随主题"分支
  },
  { k: KEYS }
);

await page.goto(DEV_URL, { waitUntil: 'load' });
await page.waitForTimeout(10000);

/*
 * 注意：高德 AMap.Map 没有 getMapStyle()，且 getOptions() 不回传 mapStyle，
 * 因此**不能**用读实例属性的方式断言，只能用业务日志（这是可靠证据）。
 * 日志形如：[mapRenderer] 底图样式已应用 {mapStyle: amap://styles/normal, manual: false}
 *          [mapRenderer] 底图样式已切换 {mapStyle: amap://styles/dark, persisted: true}
 */
const lastAppliedStyle = () => {
  const hit = logs.filter((l) => /底图样式已应用|底图样式已切换/.test(l));
  if (!hit.length) return '(无日志)';
  const m = hit[hit.length - 1].match(/mapStyle:\s*(amap:\/\/styles\/\w+)/);
  return m ? m[1] : '(解析失败)';
};

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  ✅ ${name}${detail ? ' — ' + detail : ''}`); }
  else { fail++; console.log(`  ❌ ${name}${detail ? ' — ' + detail : ''}`); }
};

console.log('\n=== 1. 日间主题 ===');
const lightStyle = lastAppliedStyle();
console.log('   日志报告样式:', lightStyle);
check('日间底图为 normal', lightStyle === 'amap://styles/normal', lightStyle);
await page.screenshot({ path: `${SHOT}/21-theme-light.png` });

console.log('\n=== 2. 切到夜间主题 ===');
await page.getByRole('button', { name: /夜间模式|日间模式/ }).first().click();
await page.waitForTimeout(5000);
const darkStyle = lastAppliedStyle();
console.log('   日志报告样式:', darkStyle);
check('夜间底图为 dark（幻影黑）', darkStyle === 'amap://styles/dark', darkStyle);
check('夜间底图不再是 darkblue', darkStyle !== 'amap://styles/darkblue', darkStyle);
await page.screenshot({ path: `${SHOT}/22-theme-dark.png` });

console.log('\n=== 3. 工具栏样式下拉是否可用 ===');
const optCount = await page.locator('select option').filter({ hasText: '地图：' }).count();
check('存在底图样式下拉项', optCount > 0, `${optCount} 项`);

console.log(`\n结果：通过 ${pass}，失败 ${fail}`);
console.log('截图: screenshots/21-theme-light.png / 22-theme-dark.png');
console.log('\n相关日志:');
logs.filter((l) => /底图样式/.test(l)).slice(-4).forEach((l) => console.log('  ', l));

await browser.close();
process.exit(fail > 0 ? 1 : 0);
