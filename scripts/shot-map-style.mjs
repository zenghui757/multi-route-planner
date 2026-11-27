/**
 * shot-map-style.mjs —— 验证底图样式是否已切换为官网同款（日间 normal / 夜间 darkblue）
 * 判据：控制台日志出现「底图样式已应用」且 mapStyle 为 amap://styles/normal（日间）；
 *       切换主题后出现「底图样式随主题切换」且为 darkblue。
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const CHROME = 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe';
const DEV_URL = process.env.DEV_URL || 'http://localhost:5210/';
const SHOT = 'screenshots';
mkdirSync(SHOT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(m.text()));

// 强制日间主题，先看 normal 样式
await page.addInitScript(() => localStorage.setItem('mrp_theme', 'light'));
await page.goto(DEV_URL, { waitUntil: 'load' });
await page.waitForTimeout(9000);
await page.screenshot({ path: `${SHOT}/19-style-light.png` });

const applied = logs.filter((l) => /底图样式已应用/.test(l));
console.log('--- 日间 ---');
console.log('「底图样式已应用」日志:', applied.length ? applied[applied.length - 1] : '(无)');

// 从渲染器实例读真实 mapStyle（高德无 getMapStyle，改读内部 options）
const readStyle = () =>
  page.evaluate(() => {
    const r = window.__mapRenderer;
    if (!r) return 'renderer未初始化';
    if (!r.map) return 'map未创建（多半是缺 Key）';
    try {
      const opt = r.map.getOptions ? r.map.getOptions() : null;
      return (opt && opt.mapStyle) || '读取不到';
    } catch (e) {
      return 'ERR:' + e.message;
    }
  });

const styleLight = await readStyle();
console.log('日间主题下地图实际样式:', styleLight);

// 切到夜间
await page.getByRole('button', { name: /夜间模式|日间模式/ }).first().click();
await page.waitForTimeout(4000);
await page.screenshot({ path: `${SHOT}/20-style-dark.png` });

const switched = logs.filter((l) => /底图样式随主题切换/.test(l));
console.log('\n--- 夜间 ---');
console.log('「底图样式随主题切换」日志:', switched.length ? switched[switched.length - 1] : '(无)');

const styleDark = await readStyle();
console.log('夜间主题下地图实际样式:', styleDark);

console.log('\n截图: screenshots/19-style-light.png / 20-style-dark.png');
await browser.close();
