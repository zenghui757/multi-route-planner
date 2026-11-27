/**
 * 浏览器自动化验证脚本（playwright-core + 已下载的 Chrome）
 *
 * 完整走一遍用户流程：加载页面 → 载入示例点位 → 开始规划 → 检查结果
 *
 * 运行：node scripts/browser-test.mjs
 */

import { chromium } from 'playwright-core';
import fs from 'fs';

const CHROME_PATH = 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe';
const BASE = 'http://localhost:5173/';
const SHOT_DIR = 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots';

let passed = 0;
let failed = 0;

function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

if (!fs.existsSync(SHOT_DIR)) fs.mkdirSync(SHOT_DIR, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });

const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(`PAGEERROR: ${err.message}`));

try {
  console.log('\n=== 1. 加载页面 ===\n');
  await page.goto(BASE, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(9000); // 等待 Vue 渲染与高德 SDK

  const title = await page.title();
  console.log(`  页面标题: ${title}`);
  check('页面标题正确', title.includes('路径规划'));

  // 顶部按钮应该存在
  const hasStartBtn = await page.getByRole('button', { name: /开始规划/ }).count();
  const hasDemoBtn = await page.getByRole('button', { name: '示例' }).count();
  check('工具栏按钮渲染', hasStartBtn > 0 && hasDemoBtn > 0, `开始规划=${hasStartBtn} 示例=${hasDemoBtn}`);

  const bodyText = await page.locator('body').innerText();
  check('空状态提示存在', bodyText.includes('尚未添加点位'));
  check('设置按钮存在', bodyText.includes('设置'));

  await page.screenshot({ path: `${SHOT_DIR}/1-initial.png` });
  console.log('  → 截图 1-initial.png');

  console.log('\n=== 2. 载入示例点位 ===\n');
  await page.getByRole('button', { name: '示例' }).click();
  await page.waitForTimeout(2500);

  const bodyAfterDemo = await page.locator('body').innerText();
  check('示例点位加载（北京南站）', bodyAfterDemo.includes('北京南站'));
  check('示例点位加载（望京SOHO）', bodyAfterDemo.includes('望京SOHO'));
  check('起点下拉存在', bodyAfterDemo.includes('起点'));

  await page.screenshot({ path: `${SHOT_DIR}/2-demo.png` });
  console.log('  → 截图 2-demo.png');

  console.log('\n=== 3. 开始规划（环路模式，真实调用高德）===\n');
  await page.getByRole('button', { name: /开始规划/ }).click();

  // 等待距离矩阵 + 求解完成：6 个点 → 15 次请求。轮询检查按钮状态恢复
  let completed = false;
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(3000);
    const btnText = await page.getByRole('button', { name: /规划中…|开始规划/ }).first().innerText().catch(() => '');
    if (btnText.includes('开始规划') && !btnText.includes('规划中')) {
      completed = true;
      console.log(`  规划完成（等待 ${(i + 1) * 3} 秒）`);
      break;
    }
  }
  check('规划流程结束', completed);

  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOT_DIR}/3-result.png` });
  console.log('  → 截图 3-result.png');

  const bodyResult = await page.locator('body').innerText();
  check('结果面板出现"总距离"', bodyResult.includes('总距离'));
  check('结果面板出现"预计总时长"', bodyResult.includes('预计总时长'));
  check('结果含"公里"单位', bodyResult.includes('公里'));
  check('顺序明细出现"最优顺序"', bodyResult.includes('最优顺序'));

  console.log('\n=== 4. 打开日志面板 ===\n');
  const logBtn = page.getByRole('button', { name: /显示日志|日志/ }).first();
  await logBtn.click().catch(() => {});
  await page.waitForTimeout(1000);
  const bodyWithLog = await page.locator('body').innerText();
  check('日志面板显示内容', bodyWithLog.includes('应用启动') || bodyWithLog.includes('INFO') || bodyWithLog.includes('DEBUG'));
  await page.screenshot({ path: `${SHOT_DIR}/4-log.png` });
  console.log('  → 截图 4-log.png');

  console.log('\n=== 5. 打开设置 ===\n');
  const settingsBtn = page.getByRole('button', { name: /^设置$/ }).first();
  await settingsBtn.click().catch(() => {});
  await page.waitForTimeout(800);
  const bodySettings = await page.locator('body').innerText();
  check('设置弹窗出现', bodySettings.includes('大模型') || bodySettings.includes('JS API Key'));
  await page.screenshot({ path: `${SHOT_DIR}/5-settings.png` });
  console.log('  → 截图 5-settings.png');

  // 关闭设置
  await page.keyboard.press('Escape').catch(() => {});

  console.log('\n=== 控制台错误 ===\n');
  const isThirdPartyNoise = (e) =>
    e.includes('favicon') ||
    e.includes('net::') ||
    e.includes('FlyDataAuthTask') || // 高德 SDK 内部统计脚本
    e.includes('Script error.') || // 跨域脚本错误（高德等第三方）
    e.includes('Unimplemented type: 3') || // 高德 Driving 边界情况
    (e.includes('Failed to load resource') && e.includes('404')); // favicon 等浏览器自动请求
  const realErrors = consoleErrors.filter((e) => !isThirdPartyNoise(e));
  const networkErrors = consoleErrors.filter((e) => e.includes('net::'));
  const noiseCount = consoleErrors.length - realErrors.length;
  console.log(`  业务错误: ${realErrors.length} 条`);
  realErrors.slice(0, 10).forEach((e) => console.log(`    ✗ ${e.slice(0, 200)}`));
  console.log(`  第三方噪音(高德 SDK / 网络): ${noiseCount} 条`);
  console.log(`  网络错误(可能是地图资源): ${networkErrors.length} 条`);
  check('无业务 JS 错误', realErrors.length === 0);
} finally {
  await browser.close();
}

console.log('\n────────────────────────────────');
console.log(`浏览器验证：通过 ${passed} 项，失败 ${failed} 项`);
console.log('────────────────────────────────\n');
process.exit(failed > 0 ? 1 : 0);
