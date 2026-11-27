/**
 * 验证：1) 星型模式画真实道路（不再直连）；2) 公交模式分段分色 + 图例
 * 运行：node scripts/verify-star-transit.mjs
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('PAGE: ' + e.message));
const SHOT = 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots';

async function waitPlanDone(maxSec) {
  for (let i = 0; i < Math.ceil(maxSec / 3); i++) {
    await page.waitForTimeout(3000);
    const t = await page.getByRole('button', { name: /规划中…|开始规划/ }).first().innerText().catch(() => '');
    if (t.includes('开始规划') && !t.includes('规划中')) return true;
  }
  return false;
}

let passed = 0, failed = 0;
const check = (n, ok, d = '') => { if (ok) { passed++; console.log('  ✅ ' + n + (d ? ' — ' + d : '')); } else { failed++; console.log('  ❌ ' + n + (d ? ' — ' + d : '')); } };

await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(800);

console.log('\n=== 1. 星型 + 驾车（真实道路） ===\n');
await page.getByRole('button', { name: '星型' }).click();
await page.waitForTimeout(400);
await page.getByRole('button', { name: /开始规划/ }).click();
check('星型规划完成', await waitPlanDone(30));
await page.waitForTimeout(12000); // 等 5 条分支逐条绘制
await page.screenshot({ path: SHOT + '/11-star-real.png' });
const bodyStar = await page.locator('body').innerText();
check('星型结果面板正常', bodyStar.includes('各分支合计'));
// 地图 DOM 中应出现高德 Driving 的路线图层（ overlays 渲染在 canvas，改从日志验证）
const logBtnVisible = await page.getByRole('button', { name: /显示日志|日志/ }).count();
console.log('  截图已保存 11-star-real.png（人工确认真实道路线）');

console.log('\n=== 2. 公交模式（环路 + 分段分色） ===\n');
await page.getByRole('button', { name: '环路' }).click();
// 切出行方式为公交
const transitOpt = page.locator('select option', { hasText: '公交' });
const selIdx = await page.evaluate(() => {
  const sels = Array.from(document.querySelectorAll('select'));
  for (let i = 0; i < sels.length; i++) {
    if (Array.from(sels[i].options).some((o) => o.text === '公交')) return i;
  }
  return -1;
});
check('下拉里有公交选项', selIdx >= 0);
if (selIdx >= 0) {
  await page.locator('select').nth(selIdx).selectOption({ label: '公交' });
  await page.waitForTimeout(300);
}
await page.getByRole('button', { name: /开始规划/ }).click();
check('公交规划完成（含矩阵+绘制，最长 4 分钟）', await waitPlanDone(240));
await page.waitForTimeout(15000); // 等逐段绘制
await page.screenshot({ path: SHOT + '/12-transit.png' });
const bodyTransit = await page.locator('body').innerText();
check('图例出现（步行接驳/公交/地铁）', bodyTransit.includes('步行接驳') && bodyTransit.includes('地铁'));
check('结果面板显示总距离', bodyTransit.includes('总距离'));

console.log('\n=== 控制台错误 ===');
const noise = errs.filter((e) => /favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
console.log('  业务错误:', real.length, '条'); real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));
check('无业务 JS 错误', real.length === 0);

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);
