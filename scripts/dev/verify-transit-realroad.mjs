/**
 * verify-transit-realroad.mjs —— 验证公交模式乘车段是否按真实道路绘制（不再是站点直连）
 *
 * 判据：
 *   1) 日志中不得出现「乘车段无 polyline，退化为站点连直线」；
 *   2) 公交图例出现（步行接驳）；
 *   3) 结果面板出现总距离。
 *
 * 用法：先起 dev server，设好 AMAP_* 环境变量，再 node scripts/verify-transit-realroad.mjs
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe';
const DEV_URL = process.env.DEV_URL || 'http://localhost:5211/';
const SHOT_DIR = 'screenshots';
mkdirSync(SHOT_DIR, { recursive: true });

const KEYS = {
  amapJsKey: process.env.AMAP_JS_KEY || '',
  amapSecurityCode: process.env.AMAP_SECURITY_CODE || '',
  amapWebKey: process.env.AMAP_WEB_KEY || '',
  transitCity: '上海',
  maxPoints: 10
};

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const logs = [];
page.on('console', (m) => logs.push(m.text()));
page.on('pageerror', (e) => logs.push('PAGEERROR: ' + e.message));

// 注入 Key + 日间主题（便于看清线）
await page.addInitScript(
  ({ k }) => {
    localStorage.setItem('mrp_settings_v1', JSON.stringify(k));
    localStorage.setItem('mrp_theme', 'light');
  },
  { k: KEYS }
);

await page.goto(DEV_URL, { waitUntil: 'load' });
await page.waitForTimeout(10000);

let pass = 0;
let fail = 0;
const check = (n, ok, d = '') => {
  if (ok) { pass++; console.log(`  ✅ ${n}${d ? ' — ' + d : ''}`); }
  else { fail++; console.log(`  ❌ ${n}${d ? ' — ' + d : ''}`); }
};

// 填示例点位
const exampleBtn = page.getByRole('button', { name: '示例' });
if (await exampleBtn.count()) {
  await exampleBtn.click();
  await page.waitForTimeout(1000);
}

// 切出行方式为公交
const selIdx = await page.evaluate(() => {
  const sels = Array.from(document.querySelectorAll('select'));
  for (let i = 0; i < sels.length; i++) {
    if (Array.from(sels[i].options).some((o) => o.text === '公交')) return i;
  }
  return -1;
});
console.log('公交下拉索引:', selIdx);
if (selIdx >= 0) {
  await page.locator('select').nth(selIdx).selectOption({ label: '公交' });
  await page.waitForTimeout(500);
}

// 环路
const loopBtn = page.getByRole('button', { name: '环路' });
if (await loopBtn.count()) { await loopBtn.click(); await page.waitForTimeout(500); }

// 开始规划（公交矩阵较慢）
await page.getByRole('button', { name: /开始规划/ }).click();
let done = false;
for (let i = 0; i < 100; i++) {
  await page.waitForTimeout(3000);
  const t = await page.getByRole('button', { name: /规划中…|开始规划/ }).first().innerText().catch(() => '');
  if (t.includes('开始规划') && !t.includes('规划中')) { done = true; break; }
}
console.log('规划完成:', done);
await page.waitForTimeout(20000); // 等逐段绘制

await page.screenshot({ path: `${SHOT_DIR}/23-transit-realroad.png` });

const degrade = logs.filter((l) => /乘车段无 polyline/.test(l));
const body = await page.locator('body').innerText();

console.log('\n===== 验证结果 =====');
check('无「乘车段无 polyline」退化警告', degrade.length === 0, `${degrade.length} 条`);
degrade.slice(0, 5).forEach((d) => console.log('     ⚠', d));
check('公交图例出现（含步行接驳）', body.includes('步行接驳'));
check('结果面板显示总距离', body.includes('总距离'));

// 统计公交绘制日志
const drawLogs = logs.filter((l) => /公交模式逐段绘制|公交绘制完成/.test(l));
console.log('\n绘制日志:');
drawLogs.slice(-3).forEach((l) => console.log('  ', l.replace(/%c\[[^\]]+\]\[\w+\]\[\w+\] color:[^;]+;\s*/, '')));

console.log(`\n结果：通过 ${pass}，失败 ${fail}`);
console.log('截图: screenshots/23-transit-realroad.png');
await browser.close();
process.exit(fail > 0 ? 1 : 0);
