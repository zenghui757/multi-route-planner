/**
 * 浏览器验证：批量粘贴多分隔符解析
 * 运行：node scripts/verify-paste.mjs
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe',
  headless: true
});
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGE: ' + e.message));

let passed = 0, failed = 0;
const check = (n, ok, d = '') => { if (ok) { passed++; console.log('  ✅ ' + n + (d ? ' — ' + d : '')); } else { failed++; console.log('  ❌ ' + n + (d ? ' — ' + d : '')); } };

/** 读取点位列表名称 */
const pointNames = () =>
  page.evaluate(() => {
    const aside = document.querySelector('aside');
    return Array.from(aside.querySelectorAll('.flex-1.overflow-y-auto .truncate')).map((el) =>
      el.textContent.trim()
    );
  });

await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);

// 打开批量粘贴
await page.getByRole('button', { name: '批量粘贴' }).click();
await page.waitForTimeout(300);
const ta = page.locator('textarea');

console.log('\n=== 1. 顿号+全角分号+竖线+换行+Tab 混用 ===\n');
await ta.fill('北京南站、天安门；中关村|五道口\n鸟巢\t望京SOHO');
await page.getByRole('button', { name: '批量添加' }).click();
await page.waitForTimeout(500);
let names = await pointNames();
check('解析出 6 个点位', names.length === 6, names.join('|'));

console.log('\n=== 2. 追加粘贴：序号前缀 + 重复项 ===\n');
await page.getByRole('button', { name: '批量粘贴' }).click();
await ta.fill('1. 西单\n2、西单\n3)前门');
await page.getByRole('button', { name: '批量添加' }).click();
await page.waitForTimeout(500);
names = await pointNames();
check('序号清理 + 去重后共 8 个点位（6+2）', names.length === 8, names.join('|'));
check('「西单」只加入一次', names.filter((n) => n === '西单').length === 1);

console.log('\n=== 控制台错误 ===');
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
check('无业务 JS 错误', real.length === 0);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);
