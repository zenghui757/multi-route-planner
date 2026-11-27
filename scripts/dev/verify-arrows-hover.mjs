/**
 * 验证：路线方向箭头 + 悬停高亮与气泡
 * 运行：node scripts/verify-arrows-hover.mjs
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
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(800);
await page.getByRole('button', { name: /开始规划/ }).click();

for (let i = 0; i < 20; i++) {
  await page.waitForTimeout(3000);
  const t = await page.getByRole('button', { name: /规划中…|开始规划/ }).first().innerText().catch(() => '');
  if (t.includes('开始规划') && !t.includes('规划中')) { console.log(`  规划完成（${(i+1)*3}s）`); break; }
}
await page.waitForTimeout(4000); // 等自绘完成

// 1) 路线已画（overlays 里有 Polyline 且 showDir 开启）
const lineInfo = await page.evaluate(() => {
  const r = window.__mapRenderer;
  if (!r) return { hook: false };
  const lines = r.overlays.filter((o) => o.getOptions && o.getOptions().showDir === true);
  const first = lines[0];
  return {
    hook: true,
    lineCount: lines.length,
    showDir: first ? first.getOptions().showDir : null,
    mid: first && first.getPath && first.getPath().length
      ? (() => { const pt = first.getPath()[Math.floor(first.getPath().length / 2)]; return [pt.lng || pt.getLng(), pt.lat || pt.getLat()]; })()
      : null
  };
});
check('调试钩子可用（dev）', lineInfo.hook === true);
check('路线线条已绘制（带 showDir）', lineInfo.lineCount > 0, `共 ${lineInfo.lineCount} 条`);
await page.screenshot({ path: SHOT + '/17-arrows.png' });

// 2) 悬停：触发 mouseover
if (lineInfo.hook && lineInfo.lineCount > 0) {
  await page.evaluate(() => {
    const r = window.__mapRenderer;
    const line = r.overlays.find((o) => o.getOptions && o.getOptions().showDir === true);
    const path = line.getPath();
    const mid = path[Math.floor(path.length / 2)];
    const lng = mid.lng || mid.getLng();
    const lat = mid.lat || mid.getLat();
    line.emit('mouseover', { lnglat: new window.AMap.LngLat(lng, lat) });
  });
  await page.waitForTimeout(600);

  const hover = await page.evaluate(() => {
    const r = window.__mapRenderer;
    const line = r.overlays.find((o) => o.getOptions && o.getOptions().showDir === true);
    const opt = line.getOptions();
    const tipOpen = !!(r.infoWindow && r.infoWindow.getIsOpen && r.infoWindow.getIsOpen());
    return { weight: opt.strokeWeight, opacity: opt.strokeOpacity, tipOpen, tipContent: r.infoWindow && r.infoWindow.dom ? r.infoWindow.dom.innerText.slice(0, 60) : '' };
  });
  check('悬停加粗（5→9px）', hover.weight === 9, `weight=${hover.weight}`);
  check('悬停提亮（opacity=1）', hover.opacity === 1);
  check('气泡提示显示', hover.tipOpen === true, hover.tipContent);
  await page.screenshot({ path: SHOT + '/18-hover.png' });

  // 3) 移出恢复
  await page.evaluate(() => {
    const r = window.__mapRenderer;
    const line = r.overlays.find((o) => o.getOptions && o.getOptions().showDir === true);
    line.emit('mouseout', {});
  });
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => {
    const r = window.__mapRenderer;
    const line = r.overlays.find((o) => o.getOptions && o.getOptions().showDir === true);
    return { weight: line.getOptions().strokeWeight, tipOpen: r.infoWindow.getIsOpen ? r.infoWindow.getIsOpen() : false };
  });
  check('移出后恢复粗细', after.weight === 5, `weight=${after.weight}`);
}

// 4) 控制台错误
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
check('无业务 JS 错误', real.length === 0);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);