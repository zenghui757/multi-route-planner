/**
 * 验证：API Key 剔除后的启动提醒闭环
 * ① 无 Key 启动 → 顶部强提醒横幅出现
 * ② 横幅「去配置」→ 打开设置面板
 * ③ 面板中真实填写三个 Key 并保存 → 横幅实时消失（updateSettings 事件联动）
 * ④ 刷新 → localStorage 持久化，横幅不再出现
 * ⑤ 清空 Key → 横幅重现
 * 运行：node scripts/verify-key-banner.mjs（需先 npm run dev，且工程内无 .env.local）
 * 注：无 Key / 假 Key 场景下控制台出现 CFG_001 与高德鉴权错误属预期，已过滤。
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('PAGE: ' + e.message));

let passed = 0, failed = 0;
const check = (n, ok, d = '') => { if (ok) { passed++; console.log('  ✅ ' + n + (d ? ' — ' + d : '')); } else { failed++; console.log('  ❌ ' + n + (d ? ' — ' + d : '')); } };

const banner = page.locator('text=尚未配置高德 API Key');

await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.evaluate(() => localStorage.removeItem('mrp_settings_v1')); // 确保无 Key
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(9000);

console.log('\n=== 1. 无 Key 启动 → 提醒横幅 ===\n');
check('提醒横幅出现', (await banner.count()) >= 1);
check('横幅含两种配置方式说明', (await page.locator('body').innerText()).includes('.env.example') && (await page.locator('body').innerText()).includes('去配置'));
await page.screenshot({ path: 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots/33-key-banner.png' });

console.log('\n=== 2. 「去配置」打开设置面板 ===\n');
await page.getByRole('button', { name: '去配置' }).click();
await page.waitForTimeout(500);
const webKeyInput = page.getByPlaceholder('用于获取真实路网距离');
check('设置面板已打开（含 Web 服务 Key 输入框）', (await webKeyInput.count()) === 1);

console.log('\n=== 3. 面板填写三个 Key 并保存 → 横幅实时消失 ===\n');
await page.getByPlaceholder('用于地图渲染与地理编码').fill('test-js-key-1234');
await page.getByPlaceholder('JS API 绑定的安全密钥').fill('test-code-5678');
await webKeyInput.fill('test-web-key-9012');
await page.getByRole('button', { name: '保存', exact: true }).click();
await page.waitForTimeout(800);
check('保存后横幅实时消失（事件联动）', (await banner.count()) === 0);
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('mrp_settings_v1') || '{}'));
check('Key 已持久化到 localStorage', stored.amapJsKey === 'test-js-key-1234' && stored.amapWebKey === 'test-web-key-9012', JSON.stringify({ js: stored.amapJsKey, web: stored.amapWebKey }));

console.log('\n=== 4. 刷新 → localStorage 生效，横幅不再出现 ===\n');
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(9000);
check('刷新后横幅保持消失', (await banner.count()) === 0);
await page.screenshot({ path: 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots/35-key-configured.png' });

console.log('\n=== 5. 清空 Key → 横幅重现 ===\n');
await page.evaluate(() => localStorage.removeItem('mrp_settings_v1'));
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(9000);
check('清空后横幅重新出现', (await banner.count()) >= 1);

console.log('\n=== 控制台错误 ===');
// 无 Key / 假 Key 场景下，CFG_001、SDK 加载失败（AMAP_001）与高德鉴权错误均属预期
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404|CFG_001|AMAP_001|window\.AMap 不存在|INVALID|USERKEY|防盗链|UAAP/.test(e));
check('无业务 JS 错误（CFG_001 与鉴权错误属预期）', real.length === 0);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);
