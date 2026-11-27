/**
 * 验证提示条关闭功能：拦截高德瓦片请求模拟"底图加载失败"
 * 运行：node scripts/verify-hint-close.mjs
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 850 } });
const page = await ctx.newPage();

// 拦截瓦片域名（模拟鉴权失败时的无底图状态），SDK 主脚本放行
await ctx.route(/is\.autonavi\.com|vdata\.amap\.com|wprd|webst/, (route) => route.abort());

await page.goto('http://localhost:5173/?debug_tile_hint=1', { waitUntil: 'load' });
await page.waitForTimeout(4000);

let passed = 0, failed = 0;
const check = (n, ok) => { if (ok) { passed++; console.log('  ✅ ' + n); } else { failed++; console.log('  ❌ ' + n); } };

const hint = await page.locator('text=底图瓦片未加载').count();
check('拦截瓦片后提示条出现', hint > 0);

const closeBtn = page.locator('button[title*="关闭提示"]');
check('关闭按钮（×）存在', (await closeBtn.count()) > 0);

await page.screenshot({ path: 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots/13-hint-close.png' });

if (hint > 0) {
  await closeBtn.click();
  await page.waitForTimeout(400);
  check('点击 × 后提示条消失', (await page.locator('text=底图瓦片未加载').count()) === 0);

  // 刷新（同一标签页 sessionStorage 保留）→ 不应再弹
  await page.reload();
  await page.waitForTimeout(11000);
  check('同一标签页刷新后不再弹出（sessionStorage）', (await page.locator('text=底图瓦片未加载').count()) === 0);
}

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);