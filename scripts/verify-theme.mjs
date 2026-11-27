/**
 * 验证：日/夜主题切换（按钮、持久化、两态视觉）
 * 运行：node scripts/verify-theme.mjs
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

await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);

// 1) 默认夜间
const cls0 = await page.evaluate(() => document.documentElement.className);
const bodyBg0 = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
check('默认夜间模式（html.dark）', cls0.includes('dark'), cls0);
check('夜间底色为深色', bodyBg0 === 'rgb(15, 23, 42)', bodyBg0);
await page.screenshot({ path: SHOT + '/14-theme-dark.png' });

// 2) 载入示例（有内容的界面）再截图对比
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(1200);

// 3) 切换到日间
await page.getByRole('button', { name: '日间模式' }).click();
await page.waitForTimeout(600);
const cls1 = await page.evaluate(() => document.documentElement.className);
const bodyBg1 = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const stored = await page.evaluate(() => localStorage.getItem('mrp_theme'));
check('切换后 html.light', cls1.includes('light'), cls1);
check('日间底色为浅色', bodyBg1 === 'rgb(248, 250, 252)', bodyBg1);
check('localStorage 已记录', stored === 'light', stored);
check('按钮文案变为夜间模式', (await page.getByRole('button', { name: '夜间模式' }).count()) > 0);
await page.screenshot({ path: SHOT + '/15-theme-light.png' });

// 4) 刷新持久化
await page.reload();
await page.waitForTimeout(8000);
const cls2 = await page.evaluate(() => document.documentElement.className);
check('刷新后仍是日间', cls2.includes('light'), cls2);

// 5) 面板文字对比度抽查：面板底应为白色
const panelBg = await page.evaluate(() => {
  const el = document.querySelector('aside');
  return el ? getComputedStyle(el).backgroundColor : 'none';
});
check('日间面板底为白色', panelBg === 'rgb(255, 255, 255)', panelBg);

// 6) 切回夜间
await page.getByRole('button', { name: '夜间模式' }).click();
await page.waitForTimeout(600);
const cls3 = await page.evaluate(() => document.documentElement.className);
check('切回夜间', cls3.includes('dark'), cls3);
await page.screenshot({ path: SHOT + '/16-theme-back-dark.png' });

// 7) 控制台错误
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
check('无业务 JS 错误', real.length === 0);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);