/**
 * 探针2：抓取有搜索结果时的 sug 下拉完整 DOM + 计算样式 + 我的规则是否已加载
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

// 监听 AutoComplete 相关请求
const reqs = [];
page.on('response', (r) => { if (/sug|autocomp|place/i.test(r.url())) reqs.push(r.status() + ' ' + r.url().slice(0, 110)); });

await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);

const input = page.locator('aside input').first();
await input.click();
await input.fill('上海南站');
await page.waitForTimeout(5000);

const info = await page.evaluate(() => {
  const out = {};
  const sug = document.querySelector('.amap-sug-result');
  if (!sug) { out.found = false; return out; }
  out.found = true;
  out.outerHTML = sug.outerHTML.slice(0, 2500);
  out.inlineStyle = sug.getAttribute('style') || '(none)';
  const cs = getComputedStyle(sug);
  out.computed = {
    backgroundColor: cs.backgroundColor,
    color: cs.color,
    border: cs.border,
    zIndex: cs.zIndex,
    position: cs.position
  };
  // 检查项目样式表里是否有 amap-sug-result 规则
  let ruleFound = [];
  for (const sheet of document.styleSheets) {
    try {
      for (const r of sheet.cssRules) {
        if (r.selectorText && /amap-sug/.test(r.selectorText)) ruleFound.push(r.selectorText);
      }
    } catch (e) { /* 跨域样式表跳过 */ }
  }
  out.myRules = ruleFound;
  return out;
});

console.log('找到下拉框:', info.found);
console.log('\n== outerHTML ==\n', info.outerHTML || '(空)');
console.log('\n== inline style ==', info.inlineStyle);
console.log('\n== computed ==', JSON.stringify(info.computed, null, 2));
console.log('\n== 项目里已加载的 amap-sug 规则 ==', JSON.stringify(info.myRules, null, 2));
console.log('\n== AutoComplete 相关请求 ==');
reqs.slice(0, 8).forEach((r) => console.log('  ', r));

await page.screenshot({ path: 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots/_tmp_sug_full2.png' });
console.log('saved _tmp_sug_full2.png');
await browser.close();
