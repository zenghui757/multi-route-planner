/**
 * 验证：①结果复选框显隐  ②用时优化提示  ③公交线路分色+图例
 * 运行：node scripts/verify-checkbox-color.mjs
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('PAGE: ' + e.message));
const SHOT = 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots';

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
await page.waitForTimeout(9000);
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(800);

console.log('\n=== 1. 环路：逐段绘制 + 复选框 ===\n');
await page.getByRole('button', { name: /开始规划/ }).click();
check('规划完成', await waitPlanDone(60));
await page.waitForTimeout(8000); // 逐段绘制（6 段）

const body = await page.locator('body').innerText();
check('优化目标提示（按真实用时）', body.includes('已按各段真实用时优化顺序'));
check('结果出现全选按钮', (await page.getByRole('button', { name: '全选' }).count()) > 0);

const boxes = page.locator('input[type="checkbox"]');
const boxCount = await boxes.count();
check('每个结果项有复选框', boxCount >= 6, `共 ${boxCount} 个`);

const segLines = await page.evaluate(() => {
  const r = window.__mapRenderer;
  return r && r.segmentLines ? r.segmentLines.size : -1;
});
check('地图按段独立绘制', segLines >= 6, `${segLines} 段`);
await page.screenshot({ path: SHOT + '/19-segments-checkbox.png' });

// 取消勾选第 1 段 -> 该段应从地图移除（getMap 为 null）
await boxes.nth(0).uncheck();
await page.waitForTimeout(600);
const afterUncheck = await page.evaluate(() => {
  const r = window.__mapRenderer;
  const entry = r.segmentLines.get(1);
  const list = Array.isArray(entry) ? entry : [entry];
  return { hasMap: list.filter((o) => o.getMap && o.getMap()).length };
});
check('取消勾选后第1段从地图移除', afterUncheck.hasMap === 0, `仍在地图上: ${afterUncheck.hasMap}`);

// 全不选 -> 全部移除
await page.getByRole('button', { name: '全不选' }).click();
await page.waitForTimeout(600);
const afterNone = await page.evaluate(() => {
  const r = window.__mapRenderer;
  let visible = 0;
  r.segmentLines.forEach((entry) => {
    const list = Array.isArray(entry) ? entry : [entry];
    visible += list.filter((o) => o.getMap && o.getMap()).length;
  });
  return visible;
});
check('全不选后地图无线条', afterNone === 0, `剩余 ${afterNone}`);

// 重新全选
await page.getByRole('button', { name: '全选' }).first().click();
await page.waitForTimeout(600);
const afterAll = await page.evaluate(() => {
  const r = window.__mapRenderer;
  let visible = 0;
  r.segmentLines.forEach((entry) => {
    const list = Array.isArray(entry) ? entry : [entry];
    visible += list.filter((o) => o.getMap && o.getMap()).length;
  });
  return visible;
});
check('全选后线条恢复', afterAll >= 6, `${afterAll} 段`);
await page.screenshot({ path: SHOT + '/20-checkbox-restored.png' });

console.log('\n=== 3. 公交：线路分色 + 图例 ===\n');
const selIdx = await page.evaluate(() => {
  const sels = Array.from(document.querySelectorAll('select'));
  for (let i = 0; i < sels.length; i++) {
    if (Array.from(sels[i].options).some((o) => o.text === '公交')) return i;
  }
  return -1;
});
if (selIdx >= 0) {
  await page.locator('select').nth(selIdx).selectOption({ label: '公交' });
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: /开始规划/ }).click();
  check('公交规划完成', await waitPlanDone(240));
  await page.waitForTimeout(15000);
  const legend = await page.evaluate(() => {
    const r = window.__mapRenderer;
    return r && r.transitLines ? r.transitLines : [];
  });
  check('记录了线路配色', legend.length > 0, `线路: ${legend.map((l) => l.name).join(', ').slice(0, 60)}`);
  const uniqColors = new Set(legend.map((l) => l.color)).size;
  check('不同线路颜色不同', uniqColors > 1 || legend.length <= 1, `不同色 ${uniqColors}/${legend.length}`);
  await page.screenshot({ path: SHOT + '/21-transit-lines.png' });
}

console.log('\n=== 控制台错误 ===');
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
check('无业务 JS 错误', real.length === 0);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);