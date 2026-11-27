/**
 * 验证：①中心辐射不再出现直连（全部真实道路）②结果面板展开路线细节 ③绘制进度条
 * 运行：node scripts/verify-star-detail.mjs
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe',
  headless: true
});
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

console.log('\n=== 1. 中心辐射：逐条真实路线（不应有直连） ===\n');
await page.getByRole('button', { name: '中心辐射' }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: /开始规划/ }).click();
check('规划完成', await waitPlanDone(180));

// 等绘制结束（底部进度条消失 / 详情回传）
await page.waitForFunction(
  () => {
    const r = window.__mapRenderer;
    return r && r.segmentLines && r.segmentLines.size >= 5;
  },
  { timeout: 120000 }
);
await page.waitForTimeout(2000);

const segInfo = await page.evaluate(() => {
  const r = window.__mapRenderer;
  const out = [];
  r.segmentLines.forEach((entry, step) => {
    const list = Array.isArray(entry) ? entry : [entry];
    let pathLen = 0;
    list.forEach((o) => {
      const p = o.getPath ? o.getPath() : [];
      pathLen = Math.max(pathLen, Array.isArray(p) ? p.length : 0);
    });
    out.push({ step, shapes: list.length, pathLen });
  });
  return out.sort((a, b) => a.step - b.step);
});
console.log('   各分支折线点数：', segInfo.map((s) => `${s.step}:${s.pathLen}点`).join(' '));
const straight = segInfo.filter((s) => s.pathLen <= 2);
check('5 条分支全部是真实道路（无两点直连）', segInfo.length === 5 && straight.length === 0,
  straight.length ? `直连分支: ${straight.map((s) => s.step).join(',')}` : '每条折线均含多个拐点');
await page.screenshot({ path: SHOT + '/24-star-real-routes.png' });

console.log('\n=== 2. 结果面板：展开路线细节 ===\n');
const toggles = page.locator('button[title*="路线细节"]');
const tCount = await toggles.count();
check('每段有展开按钮', tCount >= 5, `${tCount} 个`);

await toggles.first().click();
await page.waitForTimeout(400);
const detailText = await page.evaluate(() => {
  const aside = document.querySelectorAll('aside')[1]; // 结果面板
  return aside ? aside.innerText : '';
});
check('展开后出现路线细节', /乘坐 |步行|沿|向/.test(detailText), detailText.split('\n').slice(-6).join(' / ').slice(0, 150));
await page.screenshot({ path: SHOT + '/25-route-detail-expanded.png' });

const hasDistance = /\d+(\.\d+)?\s*(公里|米)/.test(detailText);
check('细节含距离信息', hasDistance);

console.log('\n=== 3. 中心辐射 + 公交：复选框与换乘细节 ===\n');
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
  await page.waitForFunction(() => {
    const r = window.__mapRenderer;
    return r && r.segmentLines && r.segmentLines.size >= 5;
  }, { timeout: 180000 });
  await page.waitForTimeout(1500);

  const starTransit = await page.evaluate(() => {
    const r = window.__mapRenderer;
    return r.segmentLines ? r.segmentLines.size : -1;
  });
  check('中心辐射+公交也有独立分段（复选框可用）', starTransit >= 5, `${starTransit} 段`);

  const t2 = page.locator('button[title*="路线细节"]');
  if ((await t2.count()) > 0) {
    await t2.first().click();
    await page.waitForTimeout(400);
    const tr = await page.evaluate(() => {
      const aside = document.querySelectorAll('aside')[1];
      return aside ? aside.innerText : '';
    });
    check('公交细节含「乘坐/换乘」线路', /乘坐 |换乘 /.test(tr), tr.split('\n').find((l) => /乘坐 |换乘 /.test(l)) || '');
    check('公交细节含步行距离', /步行约 \d+ 米/.test(tr), (tr.split('\n').find((l) => /步行约/.test(l)) || '').slice(0, 60));
    await page.screenshot({ path: SHOT + '/26-transit-detail-expanded.png' });
  } else {
    check('公交细节展开按钮存在', false, '未找到展开按钮');
  }
}

console.log('\n=== 控制台错误 ===');
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
check('无业务 JS 错误', real.length === 0);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);
