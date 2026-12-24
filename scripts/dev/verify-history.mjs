/**
 * 验证：规划历史功能（sessionStorage：使用时记录、刷新保留、关网页清零）
 * ①两次规划（闭环→中心辐射）后历史面板有 2 条记录
 * ②恢复较早的闭环记录 → 点位/模式/结果还原，地图重新绘制
 * ③刷新页面 → 历史仍在（sessionStorage）
 * ④清空历史 → 面板为空
 * 运行：node scripts/verify-history.mjs（需先 npm run dev；Key 运行时注入，不写项目文件）
 */
import { chromium } from 'playwright-core';
import { readFileSync, existsSync } from 'node:fs';

const KEY_SOURCES = [
  'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/.env.local',
  'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具参考文件/api-keys-私人备份-勿外传.env.local'
];
function readKeys() {
  for (const p of KEY_SOURCES) {
    if (!existsSync(p)) continue;
    const lines = readFileSync(p, 'utf-8').split(/\r?\n/);
    const pick = (name) => {
      const l = lines.find((x) => x.trim().startsWith(name + '='));
      if (!l) return '';
      const v = l.split('=').slice(1).join('=').trim();
      return v.startsWith('在这里填入') ? '' : v;
    };
    const keys = {
      js: pick('VITE_AMAP_JS_KEY'),
      code: pick('VITE_AMAP_SECURITY_CODE'),
      web: pick('VITE_AMAP_WEB_KEY')
    };
    if (keys.js && keys.code && keys.web) return keys;
  }
  return null;
}
const foundKeys = readKeys();
if (!foundKeys) {
  console.error('[Key 缺失] 请按「api-key-config/填写说明.md」配置 .env.local 后重试。');
  process.exit(1);
}

const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('PAGE: ' + e.message));
const SHOT = 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots';

await page.addInitScript(
  (v) => localStorage.setItem('mrp_settings_v1', v),
  JSON.stringify({ amapJsKey: foundKeys.js, amapSecurityCode: foundKeys.code, amapWebKey: foundKeys.web })
);

let passed = 0, failed = 0;
const check = (n, ok, d = '') => { if (ok) { passed++; console.log('  ✅ ' + n + (d ? ' — ' + d : '')); } else { failed++; console.log('  ❌ ' + n + (d ? ' — ' + d : '')); } };

async function waitPlanDone(maxSec) {
  for (let i = 0; i < Math.ceil(maxSec / 3); i++) {
    await page.waitForTimeout(3000);
    const t = await page.getByRole('button', { name: /规划中…|开始规划/ }).first().innerText().catch(() => '');
    if (t.includes('开始规划') && !t.includes('规划中')) return true;
  }
  return false;
}

await page.goto('http://localhost:5173/', { waitUntil: 'load' });
// 确保历史从零开始
await page.evaluate(() => sessionStorage.removeItem('mrp_plan_history_v1'));
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(9000);

console.log('\n=== 1. 两次规划（闭环 → 中心辐射）===\n');
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(800);
await page.getByRole('button', { name: /开始规划/ }).click();
check('闭环规划完成', await waitPlanDone(60));
await page.waitForTimeout(10000);
await page.getByRole('button', { name: '中心辐射' }).click();
await page.waitForTimeout(400);
await page.getByRole('button', { name: /开始规划/ }).click();
check('中心辐射规划完成', await waitPlanDone(90));
await page.waitForTimeout(15000);

console.log('\n=== 2. 历史面板：2 条记录 ===\n');
await page.getByRole('button', { name: '历史', exact: true }).click();
await page.waitForTimeout(600);
const items = page.locator('div.rounded-lg.border.border-edge.bg-base.p-2\\.5');
const cnt = await items.count();
check('历史面板出现 2 条记录', cnt === 2, `${cnt} 条`);
const body = await page.locator('body').innerText();
check('记录含模式与统计信息', body.includes('闭环路线') && body.includes('中心辐射') && body.includes('个点'), '');
await page.screenshot({ path: SHOT + '/48-history.png' });

console.log('\n=== 3. 恢复较早的闭环记录 ===\n');
await items.nth(1).getByRole('button', { name: '恢复' }).click();
await page.waitForTimeout(800);
const modeActive = await page.evaluate(() => {
  const btns = Array.from(document.querySelectorAll('button'));
  const b = btns.find((x) => x.textContent.trim() === '闭环路线');
  return b ? b.className.includes('bg-blue-600') : false;
});
check('恢复后模式回到闭环路线', modeActive);
check('恢复后结果面板显示闭环汇总', (await page.locator('body').innerText()).includes('总距离'));
await page.waitForTimeout(12000); // 地图重绘
const segCount = await page.evaluate(() => {
  const r = window.__mapRenderer;
  return r && r.segmentLines ? r.segmentLines.size : -1;
});
check('地图按历史结果重新绘制', segCount >= 6, `${segCount} 段`);
await page.screenshot({ path: SHOT + '/49-history-restored.png' });

console.log('\n=== 4. 刷新页面 → 历史保留 ===\n');
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(9000);
await page.getByRole('button', { name: '历史', exact: true }).click();
await page.waitForTimeout(600);
const cntAfterReload = await page.locator('div.rounded-lg.border.border-edge.bg-base.p-2\\.5').count();
check('刷新后历史仍为 2 条', cntAfterReload === 2, `${cntAfterReload} 条`);

console.log('\n=== 5. 清空历史（面板保持打开）===\n');
await page.getByRole('button', { name: '清空历史' }).click();
await page.waitForTimeout(500);
check('清空后面板为空', (await page.locator('body').innerText()).includes('暂无历史记录'));
await page.screenshot({ path: SHOT + '/50-history-cleared.png' });

console.log('\n=== 控制台错误 ===');
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
check('无业务 JS 错误', real.length === 0);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);
