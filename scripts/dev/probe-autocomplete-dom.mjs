/**
 * 探针：打开高德 AutoComplete 下拉，查看下拉框 DOM 类名
 */
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });
try {
  await page.goto('http://localhost:5173/', { waitUntil: 'load' });
} catch (e) {
  console.log('页面加载失败，dev server 可能未启动:', e.message);
  await browser.close();
  process.exit(1);
}
await page.waitForTimeout(9000);

// 确保夜间模式
const cls = await page.evaluate(() => document.documentElement.className);
console.log('htmlClass =', cls);

// 在搜索框输入文字触发 AutoComplete
const input = await page.locator('aside input').first();
await input.fill('上海');
await page.waitForTimeout(1500);

// 获取下拉框相关 DOM 信息
const info = await page.evaluate(() => {
  // 高德下拉框常见容器
  const container = document.querySelector('.amap-sug-result') || document.querySelector('.amap-sug-list') || document.querySelector('[class*="sug"]');
  const html = container ? container.outerHTML.slice(0, 2000) : 'not found';
  const allSug = [...document.querySelectorAll('*')]
    .filter((el) => el.className && typeof el.className === 'string' && /sug/i.test(el.className))
    .map((el) => ({ tag: el.tagName, classes: el.className, count: el.children.length }));
  return { html, allSug };
});

console.log('\n下拉框容器 outerHTML 片段:\n', info.html);
console.log('\n所有含 sug 类名的元素:', JSON.stringify(info.allSug, null, 2));
await browser.close();
