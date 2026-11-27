/**
 * 探针：实测日/夜模式下 PointPanel 各元素真实计算背景色（修正版）
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
await page.goto('http://localhost:5173/', { waitUntil: 'load' });
await page.waitForTimeout(9000);

await page.getByRole('button', { name: '示例' }).click();
await page.waitForTimeout(1500);

async function measure(tag) {
  const r = await page.evaluate(() => {
    const out = {};
    const html = document.documentElement;
    out.htmlClass = html.className;
    const inputs = [...document.querySelectorAll('aside input')];
    out.inputCount = inputs.length;
    out.inputTypes = inputs.map((i) => i.getAttribute('type') || '(none)');
    const input = inputs[0];
    const sel = document.querySelector('aside select');
    const row = document.querySelector('aside .overflow-y-auto > div');
    const panel = document.querySelector('aside');
    const bg = (el) => (el ? getComputedStyle(el).backgroundColor : 'NULL');
    out.input = bg(input);
    out.inputColor = input ? getComputedStyle(input).color : 'NULL';
    out.select = bg(sel);
    out.row = bg(row);
    out.panel = bg(panel);
    out.body = getComputedStyle(document.body).backgroundColor;
    return out;
  });
  console.log(`\n[${tag}] htmlClass=${r.htmlClass}`);
  console.log(`  body      = ${r.body}`);
  console.log(`  panel     = ${r.panel}`);
  console.log(`  input(${r.inputCount},types=${r.inputTypes.join(',')}) = ${r.input}  color=${r.inputColor}`);
  console.log(`  select    = ${r.select}`);
  console.log(`  first-row = ${r.row}`);
}

// 默认应为夜间（按钮显示「日间模式」=点击切到日间）
const btnName = async () => {
  const b = await page.getByRole('button', { name: /模式/ });
  return (await b.count()) ? (await b.first().textContent()) : 'NONE';
};
console.log('初始按钮文案:', await btnName());
await measure('DARK (默认)');

// 切到日间：点当前按钮（夜间态下显示「日间模式」）
await page.getByRole('button', { name: /模式/ }).first().click();
await page.waitForTimeout(700);
console.log('切日后按钮文案:', await btnName());
await measure('LIGHT');

// 切回夜间
await page.getByRole('button', { name: /模式/ }).first().click();
await page.waitForTimeout(700);
console.log('切回后按钮文案:', await btnName());
await measure('BACK TO DARK');

await browser.close();
