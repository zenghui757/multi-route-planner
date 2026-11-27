/**
 * 截图：夜间模式下「地点管理」面板，肉眼确认搜索框/点位底色
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(1500);

// 确保是夜间（默认即夜间；若在浅色则切回）
const cls = await page.evaluate(() => document.documentElement.className);
if (cls.includes('light')) {
  await page.getByRole('button', { name: /模式/ }).first().click();
  await page.waitForTimeout(600);
}
const cls2 = await page.evaluate(() => document.documentElement.className);
console.log('htmlClass =', cls2);

// 截图整个地点管理面板
const aside = await page.$('aside');
await aside.screenshot({ path: 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots/_tmp_pointpanel_dark.png' });
console.log('saved screenshot');
await browser.close();
