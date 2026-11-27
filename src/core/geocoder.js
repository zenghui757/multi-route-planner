/**
 * geocoder.js —— 地理编码（唯一职责：地址 <-> 经纬度互转）
 *
 * 使用高德 JS API 的 AMap.Geocoder，好处是不用 Web 服务 Key、无跨域问题。
 * 自带缓存与限流：同一地址重复解析直接命中缓存。
 */

import { createLogger } from './logger.js';
import { AppError, wrapError } from './errors.js';
import { getAMap } from './amapLoader.js';
import { getSharedLimiter } from './rateLimiter.js';
import { get } from './config.js';

const log = createLogger('geocoder');

const geocodeCache = new Map();

/**
 * 单个地址转坐标
 * @param {string} address
 * @param {string} [city] 限定城市，可提高准确度
 * @returns {Promise<{lng:number, lat:number, formattedAddress:string, city:string}>}
 * @throws {AppError} GEO_001 空地址 / GEO_002 请求失败 / GEO_003 未找到
 */
export async function geocode(address, city = '') {
  if (!address || !String(address).trim()) {
    throw new AppError('GEO_001', {
      module: 'geocoder',
      func: 'geocode',
      context: { address }
    });
  }

  const key = `${city}|${address}`.trim();
  if (geocodeCache.has(key)) {
    log.debug(`地理编码命中缓存: ${address}`);
    return geocodeCache.get(key);
  }

  const AMap = await getAMap();
  const limiter = getSharedLimiter(get('requestIntervalMs'));

  return limiter.execute(() => doGeocode(AMap, address, city, key));
}

function doGeocode(AMap, address, city, cacheKey) {
  return new Promise((resolve, reject) => {
    const geocoder = new AMap.Geocoder({
      city: city || '全国',
      radius: 1000
    });

    log.debug(`发起地理编码: ${address}`, { city });

    geocoder.getLocation(address, (status, result) => {
      if (status !== 'complete' || result.info !== 'OK') {
        const msg = (result && result.info) || status;
        log.warn(`地理编码失败: ${address} -> ${msg}`);
        reject(
          new AppError('GEO_003', {
            module: 'geocoder',
            func: 'geocode',
            context: { address, city, status, info: msg }
          })
        );
        return;
      }

      const geocodes = result.geocodes || [];
      if (geocodes.length === 0) {
        log.warn(`地理编码无结果: ${address}`);
        reject(
          new AppError('GEO_003', {
            module: 'geocoder',
            func: 'geocode',
            context: { address, city }
          })
        );
        return;
      }

      const g = geocodes[0];
      const parsed = {
        lng: g.location.lng,
        lat: g.location.lat,
        formattedAddress: g.formattedAddress || address,
        city: g.city || city || ''
      };

      geocodeCache.set(cacheKey, parsed);
      log.info(`地理编码成功: ${address} -> (${parsed.lng}, ${parsed.lat})`);
      resolve(parsed);
    });
  }).catch((err) => {
    throw wrapError(err, {
      module: 'geocoder',
      func: 'geocode',
      context: { address, city }
    });
  });
}

/**
 * 批量地理编码
 * 单个失败不会中断整体，失败项在结果的 failed 数组中返回
 *
 * @param {string[]} addresses
 * @param {object} [options]
 * @param {string} [options.city]
 * @param {(done:number, total:number)=>void} [options.onProgress]
 * @returns {Promise<{success:Array, failed:Array<{address:string, error:string}>}>}
 */
export async function batchGeocode(addresses, options = {}) {
  const { city = '', onProgress } = options;
  const list = (addresses || []).filter((a) => a && String(a).trim());
  const total = list.length;

  log.info(`开始批量地理编码，共 ${total} 个地址`);

  const success = [];
  const failed = [];

  for (let i = 0; i < total; i++) {
    const address = list[i];
    try {
      const geo = await geocode(address, city);
      success.push({ address, ...geo });
    } catch (err) {
      const appErr = wrapError(err, {
        module: 'geocoder',
        func: 'batchGeocode',
        context: { address, index: i }
      });
      failed.push({ address, error: appErr.getUserMessage(), code: appErr.code });
    }
    if (onProgress) onProgress(i + 1, total);
  }

  log.info(`批量地理编码完成：成功 ${success.length}，失败 ${failed.length}`);
  if (failed.length > 0) {
    log.warn('部分地址解析失败', failed);
  }

  return { success, failed };
}

/**
 * 逆地理编码：坐标转地址
 * @param {number} lng
 * @param {number} lat
 * @returns {Promise<string>} 格式化地址
 */
export async function reverseGeocode(lng, lat) {
  const AMap = await getAMap();
  const limiter = getSharedLimiter(get('requestIntervalMs'));

  return limiter.execute(
    () =>
      new Promise((resolve, reject) => {
        const geocoder = new AMap.Geocoder();
        const lnglat = [lng, lat];
        log.debug(`发起逆地理编码: (${lng}, ${lat})`);

        geocoder.getAddress(lnglat, (status, result) => {
          if (status !== 'complete' || result.info !== 'OK') {
            log.warn(`逆地理编码失败: (${lng}, ${lat})`);
            reject(
              new AppError('GEO_002', {
                module: 'geocoder',
                func: 'reverseGeocode',
                context: { lng, lat, status, info: result && result.info }
              })
            );
            return;
          }
          const address = result.regeocode && result.regeocode.formattedAddress;
          log.info(`逆地理编码成功: (${lng}, ${lat}) -> ${address}`);
          resolve(address || '');
        });
      })
  );
}

/** 清空地理编码缓存 */
export function clearGeocodeCache() {
  const size = geocodeCache.size;
  geocodeCache.clear();
  log.info(`地理编码缓存已清空（原 ${size} 条）`);
}
