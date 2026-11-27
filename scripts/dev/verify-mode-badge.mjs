/**
 * 验证：①模式切换后点位徽标不残留（开路→中心辐射 时 起/终 上色应消失）
 *      ②模式名称改为 中心辐射/闭环路线/单程路线
 * 运行：node scripts/verify-mode-badge.mjs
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

/** 读取左侧点位列表的徽标文字 */
const badges = () =>
  page.evaluate(() => {
    const aside = document.querySelector('aside'); // 第一个 aside = PointPanel
    const list = aside.querySelectorAll('.flex-1.overflow-y-auto .w-4.h-4');
    return Array.from(list).map((el) => el.textContent.trim());
  });

await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(800);

console.log('\n=== 1. 模式名称改为日常术语 ===\n');
check('按钮「中心辐射」存在', (await page.getByRole('button', { name: '中心辐射' }).count()) === 1);
check('按钮「闭环路线」存在', (await page.getByRole('button', { name: '闭环路线' }).count()) === 1);
check('按钮「单程路线」存在', (await page.getByRole('button', { name: '单程路线' }).count()) === 1);
check('旧名「星型」已消失', (await page.getByRole('button', { name: '星型' }).count()) === 0);

console.log('\n=== 2. 开路模式设置终点 ===\n');
await page.getByRole('button', { name: '单程路线' }).click();
await page.waitForTimeout(400);
// DOM 中的 select：0=头部出行方式 1=起点 2=终点（仅开路）
await page.locator('select').nth(2).selectOption({ label: '6. 鸟巢' });
await page.waitForTimeout(400);
let b = await badges();
check('开路：起/终 徽标正确', b[0] === '起' && b[5] === '终', b.join(','));

console.log('\n=== 3. 切回中心辐射：徽标应不残留 ===\n');
await page.getByRole('button', { name: '中心辐射' }).click();
await page.waitForTimeout(400);
b = await badges();
check('中心辐射：中心点显示「心」', b[0] === '心', b.join(','));
check('中心辐射：无「起」「终」残留', !b.includes('起') && !b.includes('终'), b.join(','));
check('中心辐射：其余点显示序号', b.slice(1).join(',') === '2,3,4,5,6');
await page.screenshot({ path: SHOT + '/22-star-badge-fixed.png' });

console.log('\n=== 4. 闭环路线：只有起点 ===\n');
await page.getByRole('button', { name: '闭环路线' }).click();
await page.waitForTimeout(400);
b = await badges();
check('闭环路线：起点「起」+ 无「终」', b[0] === '起' && !b.includes('终'), b.join(','));

console.log('\n=== 5. 切回单程路线：终点选择保留 ===\n');
await page.getByRole('button', { name: '单程路线' }).click();
await page.waitForTimeout(400);
b = await badges();
check('单程路线：起/终 恢复', b[0] === '起' && b[5] === '终', b.join(','));
await page.screenshot({ path: SHOT + '/23-open-badge.png' });

console.log('\n=== 控制台错误 ===');
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
check('无业务 JS 错误', real.length === 0);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);
