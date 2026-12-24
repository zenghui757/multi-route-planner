/**
 * map/routeApi.js —— 高德路线接口请求（共享限流器 + 退避重试）与折线坐标解析
 */
import { createLogger } from '../logger.js';
import { getJSON } from '../httpClient.js';
import { getSharedLimiter } from '../rateLimiter.js';
import { get } from '../config.js';

const log = createLogger('mapRenderer.route');

/** 高德限流关键字（用于识别是否需要加长退避） */
const RATE_LIMIT_PATTERN = /CUQPS|EXCEED|QPS|10021|10003|10005/;

/**
 * 带限流与退避重试的路线接口请求
 *
 * 绘制阶段每段路线都要单独调一次接口，如果直接连续请求会稳定触发高德 QPS 限制
 * （infocode=10021 / CUQPS），失败后只能退化为两点直连——这正是之前星型路线
 * 出现直线的根因。这里复用全局限流器，并对限流错误做加长退避重试。
 *
 * @param {object} o
 * @param {string} o.url
 * @param {object} o.params
 * @param {(data:any)=>boolean} o.isOk 成功判定（v3 看 status，v4 看 errcode）
 * @param {(data:any)=>string} [o.errorInfo] 错误信息提取
 * @param {string} o.label 日志标签
 * @returns {Promise<object|null>} 成功返回数据，最终失败返回 null
 */
export async function requestRoute({ url, params, isOk, errorInfo, label }) {
  const limiter = getSharedLimiter(get('requestIntervalMs'));
  const maxRetry = Math.max(2, Number(get('maxRetry')) || 2);
  let lastInfo = '';

  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    let data = null;
    try {
      data = await limiter.execute(() => getJSON(url, params, { label, retry: 0 }));
    } catch (err) {
      lastInfo = (err && err.message) || String(err);
      log.warn(`${label} 请求异常：${lastInfo}`);
    }

    if (data && isOk(data)) return data;

    if (data) lastInfo = errorInfo ? errorInfo(data) : '无有效数据';

    if (attempt < maxRetry) {
      const isRateLimit = RATE_LIMIT_PATTERN.test(
        String(lastInfo) + String((data && (data.infocode || data.errcode)) || '')
      );
      const wait = isRateLimit ? 900 * (attempt + 1) : 400 * (attempt + 1);
      log.warn(`${label} 请求失败（${lastInfo}），${wait}ms 后重试 ${attempt + 1}/${maxRetry}`);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }

  log.error(`${label} 请求最终失败：${lastInfo}`);
  return null;
}

/**
 * 解析单个 step 的折线字段
 * v2.0 JS API 返回 LngLat 对象数组；字符串（"lng,lat;..."）也兼容（REST 格式）
 */
export function parseStepPath(st) {
  const raw = st && (st.path || st.polyline);
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((pt) => {
        if (Array.isArray(pt)) return [Number(pt[0]), Number(pt[1])];
        if (pt && typeof pt.getLng === 'function') return [pt.getLng(), pt.getLat()];
        return [Number(pt.lng), Number(pt.lat)];
      })
      .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat));
  }
  return parsePolyline(raw);
}

/** 把 "lng,lat;lng,lat;..." 解析为 [[lng,lat],...] */
export function parsePolyline(text) {
  return String(text || '')
    .split(';')
    .filter(Boolean)
    .map((pair) => {
      const [lng, lat] = pair.split(',').map(Number);
      return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null;
    })
    .filter(Boolean);
}
