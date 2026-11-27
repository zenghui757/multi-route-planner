/**
 * 地图加载诊断脚本
 * 检查：SDK 是否加载、地图容器状态、瓦片数量、高德返回的具体错误
 * 运行：node scripts/diagnose-map.mjs
 */

import { chromium } from 'playwright-core';

const CHROME_PATH = 'C:/Users/李增辉的电脑/.agent-browser/browsers/chrome-152.0.7977.82/chrome.exe';
const BASE = 'http://localhost:5173/';

const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
const page = await browser.newPage({ viewport: { width: 1360, height: 850 } });

const allMessages = [];
page.on('console', (msg) => {
  allMessages.push(`[${msg.type()}] ${msg.text()}`);
});
page.on('pageerror', (err) => allMessages.push(`[pageerror] ${err.message}`));
page.on('requestfailed', (req) => {
  allMessages.push(`[requestfailed] ${req.url().slice(0, 120)} -> ${req.failure()?.errorText}`);
});

await page.goto(BASE, { waitUntil: 'load', timeout: 30000 });
await page.waitForTimeout(12000);

const diag = await page.evaluate(() => {
  const result = {
    hasAMap: typeof window.AMap !== 'undefined',
    aMapVersion: window.AMap && window.AMap.version ? window.AMap.version : 'unknown',
    securityConfig: !!(window._AMapSecurityConfig && window._AMapSecurityConfig.securityJsCode),
    mapContainer: null,
    containerSize: null,
    canvasCount: 0,
    tileImgCount: 0,
    tileSrcSample: ''
  };

  const mapEl = document.querySelector('#app .relative > div');
  const allDivs = Array.from(document.querySelectorAll('div'));
  const mapDiv = allDivs.find((d) => d.className && String(d.className).includes('amap-container'));

  if (mapDiv) {
    result.mapContainer = 'found (.amap-container)';
    const rect = mapDiv.getBoundingClientRect();
    result.containerSize = `${Math.round(rect.width)}x${Math.round(rect.height)}`;
    result.canvasCount = mapDiv.querySelectorAll('canvas').length;
  } else {
    result.mapContainer = 'NOT FOUND (地图实例未创建)';
  }

  // 高德瓦片一般是 webapi 之外的域名图片
  const imgs = Array.from(document.querySelectorAll('img'));
  const tileImgs = imgs.filter((i) => /amap|autonavi/i.test(i.src));
  result.tileImgCount = tileImgs.length;
  if (tileImgs[0]) result.tileSrcSample = tileImgs[0].src.slice(0, 100);

  return result;
});

console.log('=== 页面状态 ===');
console.log(JSON.stringify(diag, null, 2));

console.log('\n=== 控制台消息（高德/错误相关）===');
const relevant = allMessages.filter(
  (m) =>
    /amap|AMap|INVALID|USERKEY|USER_DAILY|CUQPS|error|Error|failed|Failed/i.test(m) &&
    !m.includes('favicon')
);
relevant.slice(0, 20).forEach((m) => console.log('  ' + m.slice(0, 220)));
console.log(`（共 ${relevant.length} 条相关消息）`);

await browser.close();
