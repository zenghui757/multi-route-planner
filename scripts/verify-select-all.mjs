/**
 * 验证：结果面板「地图显示」主控复选框（三态）+ 全选/全不选按钮
 * ① 控制条渲染（主控框 + 计数 x/y + 两个按钮）
 * ② 主控框点击 = 全部隐藏/全部显示（地图线条联动）
 * ③ 部分勾选时主控框呈半选（indeterminate）
 * ④ 中心辐射模式同样有控制条
 * 运行：node scripts/verify-select-all.mjs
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

async function waitPlanDone(maxSec) {
  for (let i = 0; i < Math.ceil(maxSec / 3); i++) {
    await page.waitForTimeout(3000);
    const t = await page.getByRole('button', { name: /规划中…|开始规划/ }).first().innerText().catch(() => '');
    if (t.includes('开始规划') && !t.includes('规划中')) return true;
  }
  return false;
}

const master = page.locator('label:has-text("地图显示") input[type="checkbox"]');
const masterLabel = page.locator('label:has-text("地图显示")').first();

async function masterState() {
  return page.evaluate(() => {
    const label = Array.from(document.querySelectorAll('label')).find((l) => l.textContent.includes('地图显示'));
    if (!label) return null;
    const box = label.querySelector('input[type="checkbox"]');
    const m = label.textContent.match(/(\d+)\/(\d+)/);
    return { checked: box.checked, indeterminate: box.indeterminate, sel: m ? +m[1] : -1, total: m ? +m[2] : -1 };
  });
}

async function visibleLineCount() {
  return page.evaluate(() => {
    const r = window.__mapRenderer;
    if (!r || !r.segmentLines) return -1;
    let visible = 0;
    r.segmentLines.forEach((entry) => {
      const list = Array.isArray(entry) ? entry : [entry];
      visible += list.filter((o) => o.getMap && o.getMap()).length;
    });
    return visible;
  });
}

await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);
await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(800);

console.log('\n=== 1. 闭环路线：控制条渲染 ===\n');
await page.getByRole('button', { name: /开始规划/ }).click();
check('规划完成', await waitPlanDone(60));
await page.waitForTimeout(9000); // 逐段绘制（6 段）

const st1 = await masterState();
check('主控复选框存在且全选', !!st1 && st1.checked && !st1.indeterminate, JSON.stringify(st1));
check('计数 6/6', !!st1 && st1.sel === 6 && st1.total === 6);
check('全选按钮存在', (await page.getByRole('button', { name: '全选', exact: true }).count()) === 1);
check('全不选按钮存在', (await page.getByRole('button', { name: '全不选', exact: true }).count()) === 1);
const v1 = await visibleLineCount();
check('地图 6 段线条可见', v1 >= 6, `${v1} 段`);
await page.screenshot({ path: SHOT + '/24-selectall-bar.png' });

console.log('\n=== 2. 主控复选框：点击 = 全隐藏 / 再点 = 全显示 ===\n');
await master.click();
await page.waitForTimeout(600);
const st2 = await masterState();
const v2 = await visibleLineCount();
check('主控点击后全部取消（0/6）', !!st2 && !st2.checked && !st2.indeterminate && st2.sel === 0, JSON.stringify(st2));
check('地图线条全部隐藏', v2 === 0, `剩余 ${v2}`);
await page.screenshot({ path: SHOT + '/25-selectall-none.png' });

await master.click();
await page.waitForTimeout(600);
const st3 = await masterState();
const v3 = await visibleLineCount();
check('再次点击后全部显示（6/6）', !!st3 && st3.checked && st3.sel === 6, JSON.stringify(st3));
check('地图线条恢复', v3 >= 6, `${v3} 段`);

console.log('\n=== 3. 部分勾选 → 主控半选；按钮联动 ===\n');
await page.getByRole('button', { name: '全不选', exact: true }).click();
await page.waitForTimeout(500);
const st4 = await masterState();
check('按钮「全不选」生效（0/6）', !!st4 && st4.sel === 0 && !st4.checked, JSON.stringify(st4));

// 勾选回第 1 段（结果列表中主控是第 0 个 checkbox，段复选框从第 1 个开始）
const boxes = page.locator('input[type="checkbox"]');
check('复选框总数 = 1 主控 + 6 段', (await boxes.count()) === 7, `共 ${await boxes.count()} 个`);
await boxes.nth(1).check();
await page.waitForTimeout(500);
const st5 = await masterState();
const v5 = await visibleLineCount();
check('勾选 1 段后主控呈半选（indeterminate）', !!st5 && st5.indeterminate && !st5.checked && st5.sel === 1, JSON.stringify(st5));
check('地图仅第 1 段可见', v5 === 1, `可见 ${v5} 段`);

await page.getByRole('button', { name: '全选', exact: true }).click();
await page.waitForTimeout(500);
const st6 = await masterState();
const v6 = await visibleLineCount();
check('按钮「全选」生效（6/6，非半选）', !!st6 && st6.checked && !st6.indeterminate && st6.sel === 6, JSON.stringify(st6));
check('地图线条全部恢复', v6 >= 6, `${v6} 段`);
await page.screenshot({ path: SHOT + '/26-selectall-partial.png' });

console.log('\n=== 4. 中心辐射模式：控制条同样可用 ===\n');
await page.getByRole('button', { name: '中心辐射' }).click();
await page.waitForTimeout(400);
await page.getByRole('button', { name: /开始规划/ }).click();
check('中心辐射规划完成', await waitPlanDone(90));
await page.waitForTimeout(15000); // 5 条分支逐段绘制

const st7 = await masterState();
check('中心辐射控制条存在且全选（5/5）', !!st7 && st7.checked && st7.sel === 5 && st7.total === 5, JSON.stringify(st7));
await master.click();
await page.waitForTimeout(600);
const st8 = await masterState();
const v8 = await visibleLineCount();
check('主控点击后 5 条分支全部隐藏', !!st8 && st8.sel === 0 && v8 === 0, `sel=${st8 ? st8.sel : '?'} 剩余 ${v8}`);
await page.screenshot({ path: SHOT + '/27-selectall-star.png' });

console.log('\n=== 控制台错误 ===');
const real = errs.filter((e) => !/favicon|FlyDataAuthTask|Script error\.|Unimplemented|404/.test(e));
check('无业务 JS 错误', real.length === 0);
real.slice(0, 5).forEach((e) => console.log('   ✗', e.slice(0, 150)));

await browser.close();
console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);
