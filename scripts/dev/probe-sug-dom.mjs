/**
 * 探针：让高德 AutoComplete 真正工作，抓取下拉框真实 DOM / 类名 / 样式 / 是否 iframe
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

// 触发 AutoComplete
const input = page.locator('aside input').first();
await input.click();
await input.fill('上海');
await page.waitForTimeout(2500);

const info = await page.evaluate(() => {
  const out = { iframes: [], sugNodes: [], guessContainers: [] };
  // 1) 是否有 iframe（下拉可能在 iframe 里）
  document.querySelectorAll('iframe').forEach((f) => out.iframes.push({ src: (f.src || '').slice(0, 120), cls: f.className }));
  // 2) 全文档扫含 sug / autocomplet / panle(panel) 的元素
  document.querySelectorAll('body *').forEach((el) => {
    const c = (typeof el.className === 'string' ? el.className : '');
    if (/sug|autocomp/i.test(c)) {
      out.sugNodes.push({ tag: el.tagName, cls: c, parent: el.parentElement ? el.parentElement.className : '' });
    }
  });
  // 3) 找 input 的兄弟/相邻层（高德可能直接插在 input 后面）
  const input = document.querySelector('aside input');
  if (input && input.parentElement) {
    const sibs = [...input.parentElement.children].map((el) => ({ tag: el.tagName, cls: String(el.className).slice(0, 80), id: el.id }));
    out.inputSiblings = sibs;
  }
  // 4) 全部 body 直接子元素（挂载在 body 顶层的高德节点）
  out.bodyChildren = [...document.body.children].map((el) => ({ tag: el.tagName, cls: String(el.className).slice(0, 100), id: el.id }));
  return out;
});

console.log('== iframes:', JSON.stringify(info.iframes, null, 2));
console.log('== sug 类名节点:', JSON.stringify(info.sugNodes, null, 2));
console.log('== input 兄弟节点:', JSON.stringify(info.inputSiblings, null, 2));
console.log('== body 直接子元素:', JSON.stringify(info.bodyChildren, null, 2));

// 截图整体页面（含下拉）
await page.screenshot({ path: 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots/_tmp_sug_full.png' });
console.log('saved _tmp_sug_full.png');
await browser.close();
