/**
 * 浏览器验证：增量交互（星型模式 + 输入地址加点）
 *
 * 与 browser-test.mjs 互补：本脚本专注于 M1-M2 中
 * 「星型模式」与「搜索/输入地址加点」两条尚未覆盖的路径。
 *
 * 运行：node scripts/browser-test-extended.mjs
 */

import { chromium } from 'playwright-core';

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

const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });

const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(`PAGEERROR: ${err.message}`));

const isThirdPartyNoise = (e) =>
  e.includes('favicon') ||
  e.includes('FlyDataAuthTask') ||
  e.includes('Script error.') ||
  e.includes('Unimplemented type: 3') ||
  (e.includes('Failed to load resource') && e.includes('404'));

try {
  console.log('\n=== 1. 加载 + 载入示例 ===\n');
  await page.goto(BASE, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(8000);
  await page.getByRole('button', { name: '示例' }).click();
  await page.waitForTimeout(1500);

  // 输入框应存在
  const inputCount = await page.locator('input[placeholder*="地址"]').count();
  check('输入框已渲染', inputCount >= 1, `数量=${inputCount}`);

  // AMap.AutoComplete 应已绑定（日志中会有"搜索自动补全已启用"）
  // 通过日志面板确认（先展开）
  await page.getByRole('button', { name: /显示日志|日志/ }).first().click().catch(() => {});
  await page.waitForTimeout(800);
  const logText = await page.locator('body').innerText();
  check(
    'AutoComplete 已启用（看日志）',
    logText.includes('搜索自动补全已启用') || logText.includes('AutoComplete')
  );

  console.log('\n=== 2. 切换到星型模式 → 开始规划 ===\n');
  // 顶部"星型"按钮
  await page.getByRole('button', { name: '星型' }).click();
  await page.waitForTimeout(500);

  const starModeSelected = await page.locator('text=同起点 → 多终点').count();
  check('星型方向选项出现', starModeSelected > 0);

  await page.getByRole('button', { name: /开始规划/ }).click();

  // 星型模式只需 N-1 次路径规划（约 6 个点 = 5 次 ≈ 2 秒）
  let completed = false;
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(2000);
    const btnText = await page.getByRole('button', { name: /规划中…|开始规划/ })
      .first()
      .innerText()
      .catch(() => '');
    if (btnText.includes('开始规划') && !btnText.includes('规划中')) {
      completed = true;
      console.log(`  星型规划完成（等待 ${(i + 1) * 2} 秒）`);
      break;
    }
  }
  check('星型规划流程结束', completed);

  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOT_DIR}/6-star.png` });

  const bodyStar = await page.locator('body').innerText();
  check('星型结果：各分支合计', bodyStar.includes('各分支合计'));
  check('星型结果：最远分支', bodyStar.includes('最远分支'));
  check('星型结果：按距离排序', bodyStar.includes('按距离排序'));

  console.log('\n=== 3. 输入地址加点 ===\n');
  // 清空当前点位以便观察新加
  await page.getByRole('button', { name: '清空全部' }).click().catch(() => {});
  await page.waitForTimeout(500);

  // 切回环路模式（更适合看顺序）—— 不需要，此测试聚焦加点功能
  await page.getByRole('button', { name: '环路' }).click();
  await page.waitForTimeout(300);

  // 输入一个明确地址
  const input = page.locator('input[placeholder*="地址后回车"]').first();
  await input.fill('北京西站');
  await input.press('Enter');
  await page.waitForTimeout(3000); // 等待地理编码 + 高德返回

  const bodyAfterAdd = await page.locator('body').innerText();
  check('输入地址添加点位：北京西站', bodyAfterAdd.includes('北京西站'));

  // 再次添加一个验证可重复
  await input.fill('上海外滩');
  await input.press('Enter');
  await page.waitForTimeout(3500);

  const bodyAfterAdd2 = await page.locator('body').innerText();
  check('输入第二个地址：外滩出现', bodyAfterAdd2.includes('外滩'));

  await page.screenshot({ path: `${SHOT_DIR}/7-input-add.png` });

  console.log('\n=== 4. 验证日�\"地图点击\"能力 ===\n');
  // 检查 MapView 是否暴露了 onClick：日志中应有"地图被点击"或 mapRenderer 注册日志
  // 这里只检查"地图被点击"日志条数（不是直接测点击本身，因为模拟 AMap click 事件较复杂）
  // 我们通过代码层断言：直接调用 window 上挂载的测试钩子？最简单的方式——通过日志验证 onClick 注册成功
  // 注册成功的日志在 mapRenderer 里没有明确打点，所以这里只确认按钮/输入路径完整即可
  const finalBody = await page.locator('body').innerText();
  check('已添加 2 个新点位', finalBody.includes('北京西站') && finalBody.includes('外滩'));

  console.log('\n=== 控制台错误 ===\n');
  const realErrors = consoleErrors.filter((e) => !isThirdPartyNoise(e));
  const noise = consoleErrors.length - realErrors.length;
  console.log(`  业务错误: ${realErrors.length} 条`);
  realErrors.slice(0, 8).forEach((e) => console.log(`    ✗ ${e.slice(0, 200)}`));
  console.log(`  第三方噪音: ${noise} 条`);
  check('无业务 JS 错误', realErrors.length === 0);
} finally {
  await browser.close();
}

console.log('\n────────────────────────────────');
console.log(`增量验证：通过 ${passed} 项，失败 ${failed} 项`);
console.log('────────────────────────────────\n');
process.exit(failed > 0 ? 1 : 0);