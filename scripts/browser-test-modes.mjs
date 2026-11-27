/**
 * 浏览器验证：开路模式 + AI 助手（含无 Key 时的优雅报错）
 *
 * 与 browser-test.mjs（环路）/ browser-test-extended.mjs（星型）互补，
 * 至此三种规划模式与 AI 交互入口全部覆盖。
 *
 * 运行：node scripts/browser-test-modes.mjs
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
  (e.includes('Failed to load resource') && e.includes('404')) ||
  // 本测试场景就是"未配置大模型 Key"，LLM_001 是预期的结构化错误而非 bug
  e.includes('LLM_001');

try {
  console.log('\n=== 1. 开路模式 ===\n');
  await page.goto(BASE, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(8000);
  await page.getByRole('button', { name: '示例' }).click();
  await page.waitForTimeout(1500);

  await page.getByRole('button', { name: '开路' }).click();
  await page.waitForTimeout(500);

  const bodyOpen = await page.locator('body').innerText();
  check('终点下拉出现（开路模式）', bodyOpen.includes('终点（可选）'));

  // 指定望京SOHO为终点（第5个点位）
  const selects = page.locator('select');
  const count = await selects.count();
  console.log(`  下拉框数量: ${count}`);
  // select[0]=起点 [1]=终点 [2]=出行方式？布局：点位面板起点/终点 + 顶部星型方向/出行方式
  // 起点在下拉、终点在下拉。用 label 定位更稳：遍历选项
  await page.waitForTimeout(300);

  // 找"不指定"的 select（终点下拉）
  const endIdx = await page.evaluate(() => {
    const selects = Array.from(document.querySelectorAll('select'));
    for (let i = 0; i < selects.length; i++) {
      const opts = Array.from(selects[i].options || []);
      if (opts.some((o) => o.text.includes('不指定'))) return i;
    }
    return -1;
  });
  console.log(`  终点下拉 index: ${endIdx}`);
  if (endIdx >= 0) {
    const handle = page.locator('select').nth(endIdx);
    // 选中 望京SOHO
    await handle.selectOption({ label: '5. 望京SOHO' }).catch(async () => {
      // 若 label 不匹配，选最后一个含望京的 option
      const labels = await page.evaluate((idx) => {
        const sel = document.querySelectorAll('select')[idx];
        return Array.from(sel.options).map((o) => o.text);
      }, endIdx);
      console.log('  终点选项:', labels);
      for (const lb of labels) {
        if (lb.includes('望京')) {
          await handle.selectOption({ label: lb });
          break;
        }
      }
    });
    await page.waitForTimeout(400);
  }

  await page.getByRole('button', { name: /开始规划/ }).click();

  let completed = false;
  for (let i = 0; i < 25; i++) {
    await page.waitForTimeout(3000);
    const btnText = await page
      .getByRole('button', { name: /规划中…|开始规划/ })
      .first()
      .innerText()
      .catch(() => '');
    if (btnText.includes('开始规划') && !btnText.includes('规划中')) {
      completed = true;
      console.log(`  开路规划完成（等待 ${(i + 1) * 3} 秒）`);
      break;
    }
  }
  check('开路规划流程结束', completed);

  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOT_DIR}/8-open.png` });

  const bodyResult = await page.locator('body').innerText();
  check('开路结果：总距离', bodyResult.includes('总距离'));
  check('开路结果：最优顺序', bodyResult.includes('最优顺序'));
  // 开路不应有"返回起点"
  check('开路无返回起点段', !bodyResult.includes('返回起点'));

  console.log('\n=== 2. AI 助手（无 Key 时应优雅提示）===\n');
  await page.getByRole('button', { name: 'AI 助手' }).click();
  await page.waitForTimeout(800);

  const aiBody = await page.locator('body').innerText();
  check('AI 助手抽屉打开', aiBody.includes('AI 路径规划助手'));

  // 发送一条消息
  const ta = page.locator('textarea[placeholder*="规划需求"]').first();
  await ta.fill('帮我规划一条从北京南站出发经过天安门到望京的路线');
  await page.getByRole('button', { name: '发送' }).click();
  await page.waitForTimeout(4000);

  const aiResult = await page.locator('body').innerText();
  const hasError = aiResult.includes('出错了') || aiResult.includes('LLM_001') || aiResult.includes('未配置大模型');
  check('未配置 Key 时给出明确错误', hasError, '');
  if (hasError) {
    const m = aiResult.match(/出错了：[^\n]{0,80}/);
    if (m) console.log(`  提示内容: ${m[0]}`);
  }
  await page.screenshot({ path: `${SHOT_DIR}/9-ai-nokey.png` });

  console.log('\n=== 3. 打开日志面板检查错误记录 ===\n');
  await page.getByRole('button', { name: /显示日志|日志/ }).first().click().catch(() => {});
  await page.waitForTimeout(600);
  const logBody = await page.locator('body').innerText();
  check('错误面板可访问（错误页签）', logBody.includes('错误'));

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
console.log(`模式与 AI 验证：通过 ${passed} 项，失败 ${failed} 项`);
console.log('────────────────────────────────\n');
process.exit(failed > 0 ? 1 : 0);
