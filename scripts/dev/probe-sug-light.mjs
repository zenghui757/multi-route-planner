/**
 * 探针3：日间模式下 sug 下拉应为浅色（跟随 html.light 变量）
 */
import { readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const SOURCES = [
  'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/.env.local',
  'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具参考文件/api-keys-私人备份-勿外传.env.local'
];
function readKeys() {
  for (const p of SOURCES) {
    if (!existsSync(p)) continue;
    const lines = readFileSync(p, 'utf-8').split(/\r?\n/);
    const pick = (name) => {
      const l = lines.find((x) => x.trim().startsWith(name + '='));
      if (!l) return '';
      const v = l.split('=').slice(1).join('=').trim();
      return v.startsWith('在这里填入') ? '' : v;
    };
    const keys = { js: pick('VITE_AMAP_JS_KEY'), code: pick('VITE_AMAP_SECURITY_CODE'), web: pick('VITE_AMAP_WEB_KEY') };
    if (keys.js && keys.code && keys.web) return keys;
  }
  return null;
}
const keys = readKeys();
if (!keys) { console.error('未找到 Key'); process.exit(1); }
const settingsJson = JSON.stringify({ amapJsKey: keys.js, amapSecurityCode: keys.code, amapWebKey: keys.web });

const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
await page.addInitScript((v) => localStorage.setItem('mrp_settings_v1', v), settingsJson);
await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);

// 切到日间（夜间状态下按钮文案是「日间模式」）
await page.getByRole('button', { name: '日间模式' }).click();
await page.waitForTimeout(700);

const input = page.locator('aside input').first();
await input.click();
await input.fill('上海南站');
await page.waitForTimeout(4000);

const r = await page.evaluate(() => {
  const sug = document.querySelector('.amap-sug-result');
  if (!sug) return { found: false };
  const cs = getComputedStyle(sug);
  return { found: true, html: document.documentElement.className, bg: cs.backgroundColor, color: cs.color };
});
console.log('日间模式:', JSON.stringify(r, null, 2));
await browser.close();
