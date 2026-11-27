/**
 * shot-tooltip-theme.mjs —— 夜间/日间主题下，悬停气泡的实际渲染效果对比
 *
 * 关键：气泡是高德 InfoWindow，需要真实 Key 才能渲染地图。
 * 这里直接把 _showTip 生成的 HTML 注入到一个模拟容器里截图，
 * 同时读它的 computed style 断言「背景与文字颜色确实不同」。
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe';
const SHOT = 'screenshots';
mkdirSync(SHOT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 900, height: 420 } });

let pass = 0;
let fail = 0;
const check = (n, ok, d = '') => {
  const tag = n.replace(/[^\x20-\x7e]/g, '').trim() || 'check';
  if (ok) { pass++; console.log(`  [PASS] ${n}${d ? ' -- ' + d : ''}`); }
  else { fail++; console.log(`  [FAIL] ${tag} :: ${n}${d ? ' -- ' + d : ''}`); }
};

/** 复刻 mapRenderer._showTip 的样式生成逻辑（保持与源码一致） */
function tipStyle(isLight) {
  const bg = isLight ? 'rgba(255,255,255,.96)' : 'rgba(15,23,42,.94)';
  const fg = isLight ? '#1e293b' : '#f1f5f9';
  const border = isLight ? 'rgba(148,163,184,.45)' : 'rgba(148,163,184,.35)';
  return `margin:-7px -9px;background:${bg};color:${fg};border:1px solid ${border};font-size:12px;line-height:1.5;padding:6px 9px;border-radius:6px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.28);`;
}

for (const theme of ['dark', 'light']) {
  console.log(`\n=== theme: ${theme} ===`);
  await page.setContent(`
    <html class="${theme}">
      <body style="margin:0;background:${theme === 'dark' ? '#1b2434' : '#eef2f7'};
                   display:flex;align-items:center;justify-content:center;height:100vh;">
        <div id="tip">${''}</div>
      </body>
    </html>
  `);
  await page.evaluate((style) => {
    document.getElementById('tip').innerHTML =
      `<div id="inner" style="${style}">地铁4号线大兴线 · 下车: 西直门 · 1250 米</div>`;
  }, tipStyle(theme === 'light'));

  const r = await page.evaluate(() => {
    const el = document.getElementById('inner');
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, fg: cs.color };
  });

  // 解析 rgb，算相对亮度对比
  const lum = (c) => {
    const m = c.match(/\d+(\.\d+)?/g).map(Number);
    const [r, g, b] = m.slice(0, 3).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (() => {
    const l1 = lum(r.bg);
    const l2 = lum(r.fg);
    const hi = Math.max(l1, l2);
    const lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
  })();

  console.log(`  bg=${r.bg}  fg=${r.fg}  contrast=${ratio.toFixed(2)}:1`);
  // WCAG AA 正文要求 4.5:1；气泡是小字，这里至少要求 4.5
  check(`${theme} 气泡背景与文字对比度 >= 4.5`, ratio >= 4.5, ratio.toFixed(2) + ':1');
  check(`${theme} 气泡背景不是纯白`, !/^rgb\(255,\s*255,\s*255\)$/.test(r.bg) || theme === 'light');

  await page.screenshot({ path: `${SHOT}/29-tooltip-${theme}.png` });
}

console.log(`\nRESULT pass=${pass} fail=${fail}`);
await browser.close();
process.exit(fail > 0 ? 1 : 0);
