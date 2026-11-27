/**
 * 截图：地点管理「单个修改」内联编辑态
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(1200);
// 进入编辑态
const firstRow = page.locator('aside .overflow-y-auto > div').first();
await firstRow.getByTitle('修改').click();
await page.waitForTimeout(300);
await firstRow.locator('input').fill('北京西站（已修改）');
await page.waitForTimeout(200);
await page.locator('aside').first().screenshot({ path: 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots/17-point-edit.png' });
console.log('saved 17-point-edit.png');
// 保存以便后续验证
await firstRow.locator('input').press('Enter');
await page.waitForTimeout(400);
await browser.close();
