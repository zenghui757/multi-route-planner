/**
 * retake-doc-shots.mjs —— 文档截图全套重拍（真实 Key 已配置、底图正常加载）
 *
 * Key 来源（运行时读取，绝不写入项目文件）：项目根 .env.local → 参考文件夹私人备份
 *
 * 产出（screenshots/）：
 *   01-hero-main.png              主界面全景（闭环路线 + 卡片 + 地图显示控制条）
 *   02-alt-hover.png              备选下拉悬停 → 橙色高亮预览
 *   03-alt-selected.png           选中方案 2 → 卡片与地图同步
 *   04-traffic-on.png             实时路况图层
 *   05-edit-mode.png              编辑选点模式
 *   06-star-mode.png              中心辐射模式全景
 *   07-history-panel.png          规划历史面板
 *   08-history-restored.png       历史恢复后（闭环重绘）
 *   09-settings-hints.png         设置面板指引（Key 打码）
 *   10-settings-persist-note.png  设置面板"关于保存"说明
 *   11-key-banner.png             未配置提醒横幅（特意清除 Key 的场景）
 */
import { readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

// ---- Key 读取（仅注入浏览器 localStorage，不落项目文件） ----
const SOURCES = [
  'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/.env.local',
  'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具参考文件/api-keys-私人备份-勿外传.env.local'
];
function readKeys() {
  for (const p of SOURCES) {
    if (!existsSync(p)) continue;
    const lines = readFileSync(p, 'utf-8').split(/\r?\n/);
    const pick = (name) => {
      const l = lines.find((x) => x.trim().startsWith(name + '='));
      if (!l) return '';
      const v = l.split('=').slice(1).join('=').trim();
      return v.startsWith('在这里填入') ? '' : v;
    };
    const keys = {
      js: pick('VITE_AMAP_JS_KEY'),
      code: pick('VITE_AMAP_SECURITY_CODE'),
      web: pick('VITE_AMAP_WEB_KEY')
    };
    if (keys.js && keys.code && keys.web) return { keys, from: p };
  }
  return null;
}

const found = readKeys();
if (!found) {
  console.error('未找到可用的 Key（检查根目录 .env.local 或参考文件夹备份）。');
  process.exit(1);
}
console.log(`Key 来源：${found.from.includes('参考文件') ? '参考文件夹备份' : '项目根目录'}（值不打印）`);
const settingsJson = JSON.stringify({
  amapJsKey: found.keys.js,
  amapSecurityCode: found.keys.code,
  amapWebKey: found.keys.web
});

const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
const SHOT = 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots';

let passed = 0, failed = 0;
const check = (n, ok, d = '') => { if (ok) { passed++; console.log('  ✅ ' + n + (d ? ' — ' + d : '')); } else { failed++; console.log('  ❌ ' + n + (d ? ' — ' + d : '')); } };
const shot = (name) => console.log(`  📷 ${name}`);

// 在页面任何脚本执行前注入 localStorage（等效于用户在设置面板填好）
await page.addInitScript((v) => localStorage.setItem('mrp_settings_v1', v), settingsJson);

await page.goto('http://localhost:5173/', { waitUntil: 'load' });

// 等待底图加载完成（tileComplete），最多 40 秒
let tileOk = false;
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(1000);
  tileOk = await page.evaluate(() => !!(window.__mapRenderer && window.__mapRenderer.tileComplete));
  if (tileOk) break;
}
check('底图加载完成（tileComplete）', tileOk);
check('未出现未配置提醒横幅（Key 已生效）', (await page.locator('text=尚未配置高德 API Key').count()) === 0);

async function waitPlanDone(maxSec) {
  for (let i = 0; i < Math.ceil(maxSec / 3); i++) {
    await page.waitForTimeout(3000);
    const t = await page.getByRole('button', { name: /规划中…|开始规划/ }).first().innerText().catch(() => '');
    if (t.includes('开始规划') && !t.includes('规划中')) return true;
  }
  return false;
}

console.log('\n=== 01. 闭环路线主界面全景 ===\n');
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(800);
await page.getByRole('button', { name: /开始规划/ }).click();
check('闭环规划完成', await waitPlanDone(60));
await page.waitForTimeout(12000);
await page.screenshot({ path: SHOT + '/01-hero-main.png' });
shot('01-hero-main.png');

console.log('\n=== 02/03. 备选路线：悬停高亮 → 选中 ===\n');
await page.locator('button[title="选择走哪条路线（驾车多方案）"]').first().click();
await page.waitForTimeout(400);
await page.locator('div.absolute.left-0.right-0.top-full > div').nth(1).hover();
await page.waitForTimeout(500);
const pv = await page.evaluate(() => {
  const r = window.__mapRenderer;
  return r && r._previewLine ? r._previewLine.getOptions().strokeColor : null;
});
check('悬停橙色预览生效', pv === '#f97316');
await page.screenshot({ path: SHOT + '/02-alt-hover.png' });
shot('02-alt-hover.png');
await page.locator('div.absolute.left-0.right-0.top-full > div').nth(1).click();
await page.waitForTimeout(700);
await page.screenshot({ path: SHOT + '/03-alt-selected.png' });
shot('03-alt-selected.png');

console.log('\n=== 04. 实时路况图层 ===\n');
await page.getByRole('button', { name: /^路况关$/ }).click();
await page.waitForTimeout(1200);
await page.screenshot({ path: SHOT + '/04-traffic-on.png' });
shot('04-traffic-on.png');
await page.getByRole('button', { name: /^路况开$/ }).click();
await page.waitForTimeout(400);

console.log('\n=== 05. 编辑选点模式 ===\n');
await page.getByRole('button', { name: /编辑选点/ }).click();
await page.waitForTimeout(500);
await page.screenshot({ path: SHOT + '/05-edit-mode.png' });
shot('05-edit-mode.png');
await page.getByRole('button', { name: /编辑中/ }).click();
await page.waitForTimeout(300);

console.log('\n=== 06. 中心辐射模式 ===\n');
await page.getByRole('button', { name: '中心辐射' }).click();
await page.waitForTimeout(400);
await page.getByRole('button', { name: /开始规划/ }).click();
check('中心辐射规划完成', await waitPlanDone(90));
await page.waitForTimeout(15000);
await page.screenshot({ path: SHOT + '/06-star-mode.png' });
shot('06-star-mode.png');

console.log('\n=== 07/08. 规划历史：面板 → 恢复闭环 ===\n');
await page.getByRole('button', { name: '历史', exact: true }).click();
await page.waitForTimeout(600);
const items = page.locator('div.rounded-lg.border.border-edge.bg-base.p-2\\.5');
check('历史面板有 2 条记录', (await items.count()) === 2, `${await items.count()} 条`);
await page.screenshot({ path: SHOT + '/07-history-panel.png' });
shot('07-history-panel.png');
await items.nth(1).getByRole('button', { name: '恢复' }).click(); // 恢复较早的闭环记录
await page.waitForTimeout(800);
const modeActive = await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((x) => x.textContent.trim() === '闭环路线');
  return b ? b.className.includes('bg-blue-600') : false;
});
check('恢复后模式回到闭环路线', modeActive);
await page.waitForTimeout(12000);
await page.screenshot({ path: SHOT + '/08-history-restored.png' });
shot('08-history-restored.png');

console.log('\n=== 09/10. 设置面板（Key 打码）===\n');
await page.getByRole('button', { name: '设置', exact: true }).click();
await page.waitForTimeout(600);
for (const ph of ['用于地图渲染与地理编码', 'JS API 绑定的安全密钥', '用于获取真实路网距离']) {
  await page.getByPlaceholder(ph).fill('••••••••••••（已配置）').catch(() => {});
}
await page.waitForTimeout(300);
await page.screenshot({ path: SHOT + '/09-settings-hints.png' });
shot('09-settings-hints.png');
await page.locator('text=关于保存').scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await page.screenshot({ path: SHOT + '/10-settings-persist-note.png' });
shot('10-settings-persist-note.png');
await browser.close();

console.log('\n=== 11. 未配置提醒横幅（特意清除 Key 的场景）===\n');
const browser2 = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page2 = await browser2.newPage({ viewport: { width: 1360, height: 850 } });
await page2.goto('http://localhost:5173/', { waitUntil: 'load' });
await page2.evaluate(() => localStorage.removeItem('mrp_settings_v1'));
await page2.reload({ waitUntil: 'load' });
await page2.waitForTimeout(9000);
const banner = await page2.locator('text=尚未配置高德 API Key').count();
check('未配置提醒横幅出现（无 Key 场景，底图空白属预期）', banner >= 1);
await page2.screenshot({ path: SHOT + '/11-key-banner.png' });
shot('11-key-banner.png');
await browser2.close();

console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);
