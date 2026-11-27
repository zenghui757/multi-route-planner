/**
 * distanceMatrix.js —— 距离矩阵构建（唯一职责：获取点位之间的真实路网距离/时长）
 *
 * ── 关于数据源的重要说明 ──
 * 高德「距离矩阵」接口 /v3/distance 需要单独开通服务权限，
 * 实测本项目使用的 Web 服务 Key 调用该接口稳定返回 INVALID_PARAMS，
 * 因此改为使用「路径规划」接口 /v3/direction/{driving|walking} 逐对获取距离。
 * （已实测两种接口：距离矩阵不可用，路径规划可用。）
 *
 * ── 性能优化 ──
 * 实测 A→B 与 B→A 的距离差异约 6%，在可接受范围内。
 * 因此只计算 i<j 的一半组合，再镜像填充另一半，
 * 请求次数由 N×(N-1) 降为 N×(N-1)/2，节省一半配额与时间。
 *
 * ── 可靠性设计 ──
 *  - 每一对独立重试，遇到高德并发限流（10021 / CUQPS）自动加长退避
 *  - 结果做完整性校验，任何缺失都会抛错并精确定位到具体的点对
 *    —— 专门规避 Path_palnning 中「距离矩阵最后一行全为 0」的经典 bug
 */

import { createLogger } from './logger.js';
import { AppError, wrapError } from './errors.js';
import { getJSON } from './httpClient.js';
import { getSharedLimiter } from './rateLimiter.js';
import { getSharedCache } from './cache.js';
import { requireAmapWebKey, get, AMAP_REST_BASE, TRAVEL_MODE } from './config.js';

const log = createLogger('distanceMatrix');

/**
 * 各出行方式对应的接口与结果解析方式
 * 注意：骑行使用 v4 接口，返回结构为 data.data.paths（与 v3 的 data.route.paths 不同）
 */
const ROUTE_API = {
  [TRAVEL_MODE.DRIVING]: {
    url: `${AMAP_REST_BASE}/v3/direction/driving`,
    extraParams: { strategy: 0, extensions: 'base' },
    isSuccess: (d) => d && d.status === '1',
    getPath: (d) => (d.route && d.route.paths && d.route.paths[0]) || null,
    errorInfo: (d) => (d ? `${d.info || ''}(${d.infocode || ''})` : '无返回')
  },
  [TRAVEL_MODE.WALKING]: {
    url: `${AMAP_REST_BASE}/v3/direction/walking`,
    extraParams: {},
    isSuccess: (d) => d && d.status === '1',
    getPath: (d) => (d.route && d.route.paths && d.route.paths[0]) || null,
    errorInfo: (d) => (d ? `${d.info || ''}(${d.infocode || ''})` : '无返回')
  },
  [TRAVEL_MODE.RIDING]: {
    url: `${AMAP_REST_BASE}/v4/direction/bicycling`,
    extraParams: {},
    isSuccess: (d) => d && d.errcode === 0,
    getPath: (d) => (d.data && d.data.paths && d.data.paths[0]) || null,
    errorInfo: (d) => (d ? `${d.errmsg || ''}(${d.errcode})` : '无返回')
  },
  // 公交：返回结构与驾车完全不同，用专用解析函数
  [TRAVEL_MODE.TRANSIT]: {
    url: `${AMAP_REST_BASE}/v3/direction/transit/integrated`,
    extraParams: { strategy: 0 },
    isSuccess: (d) => d && d.status === '1',
    getPath: null, // 公交不用 paths，走 parsePair
    parsePair: (d) => {
      const transits = (d.route && d.route.transits) || [];
      if (transits.length === 0) return null; // 两点之间无公交方案 => 不可达
      const t = transits[0];
      // 实测：transit 顶层直接带 distance（含步行+乘车）与 duration
      const distance = Number(t.distance);
      const duration = Number(t.duration) || 0;
      if (!Number.isFinite(distance) || distance <= 0) return null;
      return { distance, duration };
    },
    errorInfo: (d) => (d ? `${d.info || ''}(${d.infocode || ''})` : '无返回')
  }
};

/** 高德并发/配额限流的错误码 */
const RATE_LIMIT_CODES = ['10021', '10003', '10005'];
const RATE_LIMIT_KEYWORDS = ['CUQPS', 'EXCEED', 'QPS'];

/**
 * 构建完整距离矩阵
 *
 * @param {Array<{lng:number, lat:number, name?:string}>} points 点位数组
 * @param {string} travelMode 出行方式，见 TRAVEL_MODE
 * @param {object} [options]
 * @param {(done:number, total:number)=>void} [options.onProgress] 进度回调
 * @param {boolean} [options.useCache=true] 是否使用缓存
 * @returns {Promise<{matrix:Array<Array<number|null>>, durationMatrix:Array<Array<number|null>>, unreachable:Array, fromCache:boolean, requestCount:number}>}
 * @throws {AppError} DIST_001 点位不足 / DIST_002 请求失败 / DIST_003 矩阵不完整 / DIST_004 超出上限 / CFG_001 缺 Key
 */
export async function buildDistanceMatrix(points, travelMode, options = {}) {
  const { onProgress, useCache = true } = options;
  const n = (points || []).length;

  log.time('buildDistanceMatrix');
  log.info(`开始构建距离矩阵：${n} 个点，出行方式 ${travelMode}`);

  if (!points || n < 2) {
    throw new AppError('DIST_001', {
      module: 'distanceMatrix',
      func: 'buildDistanceMatrix',
      context: { count: n },
      message: `至少需要 2 个点位才能构建距离矩阵（当前 ${n} 个）`
    });
  }

  const maxPoints = get('maxPoints');
  if (n > maxPoints) {
    throw new AppError('DIST_004', {
      module: 'distanceMatrix',
      func: 'buildDistanceMatrix',
      context: { count: n, maxPoints }
    });
  }

  validatePoints(points);

  const api = ROUTE_API[travelMode] || ROUTE_API[TRAVEL_MODE.DRIVING];
  const key = requireAmapWebKey();

  // 缓存 key：出行方式 + 所有点坐标
  const cacheKey = buildCacheKey(points, travelMode);
  const cache = getSharedCache(get('cacheTtlMs'));

  if (useCache) {
    const cached = cache.get(cacheKey);
    if (cached) {
      log.info('距离矩阵命中缓存，跳过网络请求');
      log.timeEnd('buildDistanceMatrix');
      if (onProgress) onProgress(1, 1);
      return { ...cached, fromCache: true, requestCount: 0 };
    }
  }

  // 初始化为方阵（先填 null，最终必须全部被赋值，否则视为不完整）
  const matrix = Array.from({ length: n }, () => new Array(n).fill(null));
  const durationMatrix = Array.from({ length: n }, () => new Array(n).fill(null));
  for (let i = 0; i < n; i++) {
    matrix[i][i] = 0;
    durationMatrix[i][i] = 0;
  }

  const limiter = getSharedLimiter(get('requestIntervalMs'));
  const unreachable = [];

  // 只算 i<j 的一半，再镜像填充
  const pairs = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) pairs.push([i, j]);
  }

  const totalPairs = pairs.length;
  log.info(`需要计算 ${totalPairs} 个点对（已按对称性减半）`);

  let requestCount = 0;
  let failCount = 0;

  for (let k = 0; k < totalPairs; k++) {
    const [i, j] = pairs[k];
    const nameI = points[i].name || `点${i + 1}`;
    const nameJ = points[j].name || `点${j + 1}`;

    let pairResult;
    try {
      pairResult = await fetchPair({ limiter, api, key, points, i, j, travelMode });
      requestCount++;
    } catch (err) {
      failCount++;
      throw wrapError(err, {
        code: 'DIST_002',
        module: 'distanceMatrix',
        func: 'buildDistanceMatrix',
        context: { from: nameI, to: nameJ, pairIndex: k, totalPairs, travelMode },
        message: `获取「${nameI} → ${nameJ}」的距离失败`
      });
    }

    if (pairResult === null) {
      // 明确不可达
      unreachable.push({ from: nameI, to: nameJ, fromIndex: i, toIndex: j });
      log.warn(`点对不可达：${nameI} → ${nameJ}`);
      matrix[i][j] = matrix[j][i] = null;
      durationMatrix[i][j] = durationMatrix[j][i] = null;
    } else {
      // 镜像填充（A→B 与 B→A 实测差异约 6%，可接受）
      matrix[i][j] = matrix[j][i] = pairResult.distance;
      durationMatrix[i][j] = durationMatrix[j][i] = pairResult.duration;
    }

    if (onProgress) onProgress(k + 1, totalPairs);
  }

  // 完整性校验：确保没有任何一个格子还是初始的 null（对角线除外）
  const missing = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      if (matrix[i][j] === null && !unreachable.some((u) => (u.fromIndex === i && u.toIndex === j) || (u.fromIndex === j && u.toIndex === i))) {
        missing.push(`${i}-${j}`);
      }
    }
  }

  if (missing.length > 0) {
    throw new AppError('DIST_003', {
      module: 'distanceMatrix',
      func: 'buildDistanceMatrix',
      context: { missingPairs: missing, n, travelMode },
      message: `距离矩阵存在 ${missing.length} 个未填充的位置：${missing.slice(0, 5).join('、')}`
    });
  }

  const result = { matrix, durationMatrix, unreachable };
  cache.set(cacheKey, result);

  const cost = log.timeEnd('buildDistanceMatrix');
  log.info(
    `距离矩阵构建完成：${n}×${n}，实际请求 ${requestCount} 次，耗时 ${cost}ms`,
    { 不可达: unreachable.length, 失败: failCount }
  );

  // 所有点对都不可达时才判定为整体失败
  if (unreachable.length === totalPairs && totalPairs > 0) {
    throw new AppError('DIST_005', {
      module: 'distanceMatrix',
      func: 'buildDistanceMatrix',
      context: { unreachableCount: unreachable.length, totalPairs }
    });
  }

  return { ...result, fromCache: false, requestCount };
}

/**
 * 获取单个点对的距离（含限流退避重试）
 * @returns {Promise<{distance:number, duration:number}|null>} null 表示明确不可达
 */
async function fetchPair({ limiter, api, key, points, i, j, travelMode }) {
  const maxRetry = get('maxRetry');
  const origin = `${points[i].lng},${points[i].lat}`;
  const destination = `${points[j].lng},${points[j].lat}`;

  let lastInfo = '';

  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    const params = {
      key,
      origin,
      destination,
      output: 'JSON',
      ...api.extraParams
    };
    // 公交路线按城市计算，城市来自设置（transitCity）
    if (travelMode === TRAVEL_MODE.TRANSIT) {
      params.city = get('transitCity') || '北京';
    }

    const data = await limiter.execute(() =>
      getJSON(api.url, params, { label: `pair:${i}-${j}`, retry: 0 }) // 重试由本函数控制，httpClient 不再重复重试
    );

    if (api.isSuccess(data)) {
      // 公交走专用解析；其余从 paths[0] 取 distance/duration
      if (typeof api.parsePair === 'function') {
        const parsed = api.parsePair(data);
        if (parsed === null) return null;
        return parsed;
      }
      const path = api.getPath(data);
      const distance = path ? Number(path.distance) : NaN;
      const duration = path ? Number(path.duration) : NaN;

      if (!Number.isFinite(distance) || distance <= 0) {
        // 距离为 0 或无效 => 判定不可达
        return null;
      }
      return {
        distance,
        duration: Number.isFinite(duration) ? duration : 0
      };
    }

    lastInfo = api.errorInfo(data);
    const rawCode = String((data && (data.infocode || data.errcode)) || '');

    // 识别限流：命中则加长退避后重试
    const isRateLimit =
      RATE_LIMIT_CODES.includes(rawCode) ||
      RATE_LIMIT_KEYWORDS.some((kw) => String(lastInfo).toUpperCase().includes(kw));

    if (isRateLimit && attempt < maxRetry) {
      const wait = 1000 * (attempt + 1);
      log.warn(`触发高德限流（${lastInfo}），${wait}ms 后重试 ${attempt + 1}/${maxRetry}`);
      await sleep(wait);
      continue;
    }

    if (attempt < maxRetry) {
      await sleep(500 * (attempt + 1));
      continue;
    }
  }

  throw new AppError('DIST_002', {
    module: 'distanceMatrix',
    func: 'fetchPair',
    context: { fromIndex: i, toIndex: j, lastInfo, attempts: maxRetry + 1 },
    message: `点对 ${i}→${j} 请求失败：${lastInfo}`
  });
}

/** 校验点位坐标 */
function validatePoints(points) {
  points.forEach((p, i) => {
    const lng = Number(p.lng);
    const lat = Number(p.lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      throw new AppError('DIST_002', {
        module: 'distanceMatrix',
        func: 'validatePoints',
        context: { index: i, name: p.name, lng: p.lng, lat: p.lat },
        message: `第 ${i + 1} 个点位坐标无效（${p.name || '未命名'}）：(${p.lng}, ${p.lat})`
      });
    }
    if (lng < 70 || lng > 140 || lat < 3 || lat > 55) {
      throw new AppError('DIST_002', {
        module: 'distanceMatrix',
        func: 'validatePoints',
        context: { index: i, name: p.name, lng, lat },
        message: `第 ${i + 1} 个点位坐标超出中国范围，请检查地址解析结果`
      });
    }
  });
}

function buildCacheKey(points, travelMode) {
  const coords = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  return `dm|${travelMode}|${coords}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
