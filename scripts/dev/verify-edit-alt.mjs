/**
 * 验证：本轮八项改动
 * ①编辑模式门禁（未开启点地图不加 点） ②编辑模式点图加点 ③点标记删点
 * ④单程不指定终点自动优选（总用时最短） ⑤结果卡片显示每段用时 ⑥驾车备选下拉（悬停高亮预览）
 * ⑦选中备选后卡片显示对应距离/用时 ⑧路况图层开关；主控复选框回归
 * 运行：node scripts/verify-edit-alt.mjs（需先 npm run dev）
 *
 * Key 来源（运行时读取，不写入项目文件）：项目根 .env.local → 参考文件夹私人备份。
 * 地图必须真实加载（点图加点/标记事件/备选预览都依赖底图与路线服务）。
 */
import { chromium } from 'playwright-core';
import { readFileSync, existsSync } from 'node:fs';

// ---- 读取 Key（与 retake-doc-shots.mjs 同逻辑） ----
const KEY_SOURCES = [
  'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/.env.local',
  'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具参考文件/api-keys-私人备份-勿外传.env.local'
];
function readKeys() {
  for (const p of KEY_SOURCES) {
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
    if (keys.js && keys.code && keys.web) return keys;
  }
  return null;
}
const foundKeys = readKeys();
if (!foundKeys) {
  console.error('[Key 缺失] 本验证需要地图真实加载。请按「api-key-config/填写说明.md」配置 .env.local 后重试。');
  process.exit(1);
}

const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('PAGE: ' + e.message));

// Key 注入浏览器 localStorage（等效于用户在设置面板填写）
await page.addInitScript(
  (v) => localStorage.setItem('mrp_settings_v1', v),
  JSON.stringify({ amapJsKey: foundKeys.js, amapSecurityCode: foundKeys.code, amapWebKey: foundKeys.web })
);
const SHOT = 'C:/Users/李增辉的电脑/Desktop/一对多地图导航路线获取工具最终版/screenshots';

let passed = 0, failed = 0;
const check = (n, ok, d = '') => { if (ok) { passed++; console.log('  ✅ ' + n + (d ? ' — ' + d : '')); } else { failed++; console.log('  ❌ ' + n + (d ? ' — ' + d : '')); } };

async function pointCount() {
  const m = await page.locator('body').innerText();
  const match = m.match(/(\d+)\s*个点位/);
  return match ? +match[1] : -1;
}
async function waitPlanDone(maxSec) {
  for (let i = 0; i < Math.ceil(maxSec / 3); i++) {
    await page.waitForTimeout(3000);
    const t = await page.getByRole('button', { name: /规划中…|开始规划/ }).first().innerText().catch(() => '');
    if (t.includes('开始规划') && !t.includes('规划中')) return true;
  }
  return false;
}

await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(800);

console.log('\n=== 1. 编辑模式门禁：未开启时点地图不加点 ===\n');
const before = await pointCount();
check('初始 6 个点位', before === 6, `${before} 个`);
await page.mouse.click(600, 430); // 地图中部空白处
await page.waitForTimeout(4000);  // 若误放行，逆地理后会增加
const afterGate = await pointCount();
check('编辑模式关闭：点击地图不加点（防误触）', afterGate === 6, `${afterGate} 个`);

console.log('\n=== 2. 编辑模式：点图加点 / 点标记删点 ===\n');
const editBtn = page.getByRole('button', { name: /编辑选点|编辑中/ });
await editBtn.click();
await page.waitForTimeout(300);
check('按钮进入编辑态', (await editBtn.innerText()).includes('编辑中'));
await page.mouse.click(600, 430);
await page.waitForTimeout(6000); // 逆地理编码
const afterAdd = await pointCount();
check('编辑模式点击地图新增点位', afterAdd === 7, `${afterAdd} 个`);
await page.screenshot({ path: SHOT + '/32-edit-mode-add.png' });

// 编辑模式点击标记 → 删除该点（通过 renderer 触发标记 click）
await page.evaluate(() => { window.__mapRenderer.markers[2].emit('click', {}); });
await page.waitForTimeout(800);
const afterRemove = await pointCount();
check('编辑模式点击标记删除点位', afterRemove === 6, `${afterRemove} 个`);
await page.getByRole('button', { name: /编辑选点|编辑中/ }).click(); // 关闭编辑
await page.waitForTimeout(300);
check('按钮退出编辑态', (await page.getByRole('button', { name: /编辑选点|编辑中/ }).innerText()).includes('编辑选点'));

console.log('\n=== 3. 单程路线：不指定终点自动优选（总用时最短）===\n');
await page.getByRole('button', { name: '单程路线' }).click();
await page.waitForTimeout(400);
const endSel = page.locator('select').nth(2);
const endBefore = await endSel.evaluate((el) => el.options[el.selectedIndex] && el.options[el.selectedIndex].text).catch(() => '(无下拉)');
check('规划前终点为「不指定」', String(endBefore).includes('不指定'), String(endBefore));
await page.getByRole('button', { name: /开始规划/ }).click();
check('单程规划完成', await waitPlanDone(60));
await page.waitForTimeout(12000); // 5 段绘制（v5 多备选）
const endAfter = await endSel.evaluate((el) => el.options[el.selectedIndex] && el.options[el.selectedIndex].text);
check('规划后终点自动选中（非「不指定」）', !endAfter.includes('不指定'), endAfter);
check('自动选中的终点不是起点', !endAfter.includes('北京南站'), endAfter);
const bodyAuto = await page.locator('body').innerText();
check('结果面板注明自动优选依据', bodyAuto.includes('已自动选择总用时最短'), '');

console.log('\n=== 4. 结果卡片：每段显示距离 + 用时 ===\n');
const body1 = await page.locator('body').innerText();
check('卡片含用时（分钟/小时）', /分钟|小时/.test(body1));
check('返回起点标记存在', body1.includes('返回起点') || body1.includes('终点'));
await page.screenshot({ path: SHOT + '/28-card-duration.png' });

console.log('\n=== 5. 驾车备选路线：下拉 / 悬停高亮 / 选中切换 ===\n');
const altBtns = page.locator('button[title="选择走哪条路线（驾车多方案）"]');
const altCount = await altBtns.count();
check('驾车段出现备选下拉', altCount >= 4, `${altCount} 个下拉`);

// 打开第一段的下拉
await altBtns.first().click();
await page.waitForTimeout(400);
const optText = await page.locator('body').innerText();
check('下拉含「高德推荐」与备选方案', optText.includes('高德推荐') && optText.includes('方案 2'), '');

// 悬停方案 1（当前选中项）→ 也应橙色高亮预览
const opt1 = page.locator('div.absolute.left-0.right-0.top-full > div').nth(0);
await opt1.hover();
await page.waitForTimeout(500);
const previewCur = await page.evaluate(() => {
  const r = window.__mapRenderer;
  const alt = r.segmentAlts.get(1);
  if (!r._previewLine || !alt) return null;
  return {
    color: r._previewLine.getOptions().strokeColor,
    isCurrent: alt.lines[alt.active] === r._previewLine
  };
});
check('悬停当前选中路线 → 同样高亮预览', !!previewCur && previewCur.color === '#f97316' && previewCur.isCurrent, JSON.stringify(previewCur));

// 悬停方案 2 → 地图应出现橙色预览线
const opt2 = page.locator('div.absolute.left-0.right-0.top-full > div').nth(1);
await opt2.hover();
await page.waitForTimeout(500);
const preview = await page.evaluate(() => {
  const r = window.__mapRenderer;
  const alt = r.segmentAlts.get(1);
  if (!r._previewLine || !alt) return null;
  return {
    color: r._previewLine.getOptions().strokeColor,
    isAlt2: alt.lines[1] === r._previewLine
  };
});
check('悬停备选 → 地图出现高亮预览线', !!preview && preview.color === '#f97316' && preview.isAlt2, JSON.stringify(preview));
await page.screenshot({ path: SHOT + '/29-alt-hover.png' });

// 直接点击悬停中的方案 2 → 选中（同时清除预览并收起下拉）
await opt2.click();
await page.waitForTimeout(700);
const previewCleared = await page.evaluate(() => !window.__mapRenderer._previewLine);
check('选中后预览清除', previewCleared);
const altState = await page.evaluate(() => {
  const r = window.__mapRenderer;
  const alt = r.segmentAlts.get(1);
  if (!alt) return null;
  const activeLine = alt.lines[alt.active];
  const first = alt.lines[0];
  return {
    active: alt.active,
    altCount: alt.lines.length,
    activeVisible: !!(activeLine.getMap && activeLine.getMap()),
    firstHidden: !(first.getMap && first.getMap())
  };
});
check('选中方案 2 → 该段切换到备选折线', !!altState && altState.active === 1 && altState.activeVisible && altState.firstHidden, JSON.stringify(altState));
check('备选方案共 3 条（v5 多路径）', !!altState && altState.altCount === 3, altState ? `${altState.altCount} 条` : '无');
const cardText = await page.locator('body').innerText();
check('卡片显示选中方案的距离/用时', cardText.includes('方案 2 ·'), '');
await page.screenshot({ path: SHOT + '/30-alt-selected.png' });

// 再次打开下拉，点击空白遮罩 → 下拉收起
await altBtns.nth(1).click();
await page.waitForTimeout(400);
await page.locator('div.fixed.inset-0.cursor-default').first().click({ position: { x: 20, y: 20 } });
await page.waitForTimeout(400);
const overlayGone = (await page.locator('div.fixed.inset-0.cursor-default').count()) === 0;
check('点击空白处关闭下拉', overlayGone);

console.log('\n=== 6. 主控复选框回归（无全选/全不选按钮） ===\n');
check('全选按钮已删除', (await page.getByRole('button', { name: '全选', exact: true }).count()) === 0);
check('全不选按钮已删除', (await page.getByRole('button', { name: '全不选', exact: true }).count()) === 0);
const master = page.locator('label:has-text("地图显示") input[type="checkbox"]');
await master.click();
await page.waitForTimeout(500);
const hidden = await page.evaluate(() => {
  const r = window.__mapRenderer;
  let v = 0;
  r.segmentLines.forEach((entry) => {
    const list = Array.isArray(entry) ? entry : [entry];
    v += list.filter((o) => o.getMap && o.getMap()).length;
  });
  return v;
});
check('主控取消 → 地图线路全部隐藏', hidden === 0, `剩余 ${hidden}`);
await master.click();
await page.waitForTimeout(500);
const restored = await page.evaluate(() => {
  const r = window.__mapRenderer;
  let v = 0;
  r.segmentLines.forEach((entry) => {
    const list = Array.isArray(entry) ? entry : [entry];
    v += list.filter((o) => o.getMap && o.getMap()).length;
  });
  return v;
});
check('主控勾选 → 线路恢复（含切换后的备选线）', restored >= 5, `${restored} 段`);

console.log('\n=== 7. 路况图层开关 ===\n');
await page.getByRole('button', { name: /^路况关$/ }).click();
await page.waitForTimeout(800);
const trafficOn = await page.evaluate(() => {
  const r = window.__mapRenderer;
  return !!(r.trafficLayer && r.trafficLayer.getMap && r.trafficLayer.getMap());
});
check('开启路况 → 交通路况图层已挂载', trafficOn);
await page.screenshot({ path: SHOT + '/31-traffic-on.png' });
await page.getByRole('button', { name: /^路况开$/ }).click();
await page.waitForTimeout(500);
const trafficOff = await page.evaluate(() => {
  const r = window.__mapRenderer;
  return !(r.trafficLayer && r.trafficLayer.getMap && r.trafficLayer.getMap());
});
check('关闭路况 → 图层已移除', trafficOff);

console.log('\n=== 控制台错误 ===');
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
check('无业务 JS 错误', real.length === 0);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);
