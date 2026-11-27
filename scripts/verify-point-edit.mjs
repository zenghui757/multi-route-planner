/**
 * 验证：地点管理单个地点修改（✎ 按钮 → 内联编辑 → 保存）
 * 运行：node scripts/verify-point-edit.mjs
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGE: ' + e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);

let passed = 0, failed = 0;
const check = (n, ok, d = '') => { if (ok) { passed++; console.log('  ✅ ' + n + (d ? ' — ' + d : '')); } else { failed++; console.log('  ❌ ' + n + (d ? ' — ' + d : '')); } };

// 载入示例
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(1200);

const rows = page.locator('aside .overflow-y-auto > div');
const rowCount = await rows.count();
check('示例载入后有地点行', rowCount >= 2, 'rows=' + rowCount);

const firstRow = rows.first();
const originalName = (await firstRow.locator('span').nth(1).textContent()).trim();
console.log('  原名称:', originalName);

// 第 0 行没有修改按钮？统计每行的按钮数（待解析/修改/删除）
const btnCount = await firstRow.locator('button').count();
check('地点行含修改按钮(✎)', btnCount >= 2, 'buttons=' + btnCount);

// 点击修改按钮（✎，第二个按钮位置，第一个可能是待解析无按钮；这里取最后一个按钮前的铅笔）
// 直接按 title 定位更稳
const editBtn = firstRow.getByTitle('修改');
check('找到「修改」按钮', (await editBtn.count()) > 0);

await editBtn.click();
await page.waitForTimeout(300);

// 进入编辑态：行内出现 input
const editInput = firstRow.locator('input');
check('点击后出现内联输入框', (await editInput.count()) > 0);

// 清空并输入新名字
await editInput.fill('测试改名地点XYZ');
await editInput.press('Enter');
await page.waitForTimeout(800);

const newName = (await rows.first().locator('span').nth(1).textContent()).trim();
check('保存后名称已更新', newName === '测试改名地点XYZ', 'now=' + newName);

// 验证取消：再改一次但按 Esc 取消
await rows.first().getByTitle('修改').click();
await page.waitForTimeout(200);
const input2 = rows.first().locator('input');
await input2.fill('不应生效的名字');
await input2.press('Escape');
await page.waitForTimeout(300);
const afterCancel = (await rows.first().locator('span').nth(1).textContent()).trim();
check('Esc 取消后名称不变', afterCancel === '测试改名地点XYZ', 'now=' + afterCancel);

// 业务错误检查
const real = errs.filter((e) => !/FlyDataAuthTask|Script error|Unimplemented|404|favicon/.test(e));
check('无业务 JS 错误', real.length === 0, real.slice(0, 3).join(' | '));

console.log('\n结果：通过', passed, '失败', failed);
await browser.close();
process.exit(failed > 0 ? 1 : 0);
