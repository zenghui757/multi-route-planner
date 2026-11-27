/**
 * amapLoader.js —— 高德 JS SDK 加载器（唯一职责：加载并缓存高德 JS API v2.0）
 *
 * 注意点：
 *  - 安全密钥必须通过 window._AMapSecurityConfig 在 SDK 脚本加载【之前】设置，否则 Key 校验失败
 *  - 采用单例 Promise，避免重复注入脚本
 *  - v1.3 已废弃（Path_palnning 就踩了这个坑），本项目统一用 v2.0
 */

import { createLogger } from './logger.js';
import { AppError, wrapError } from './errors.js';
import { requireAmapJsKey, get } from './config.js';

const log = createLogger('amapLoader');

/** 需要加载的插件 */
const PLUGINS = [
  'AMap.Geocoder', // 地理编码：地址 <-> 坐标
  'AMap.AutoComplete', // 输入提示
  'AMap.PlaceSearch', // 关键字搜索
  'AMap.Driving', // 驾车路线（用于绘制）
  'AMap.Walking', // 步行路线
  'AMap.Riding', // 骑行路线
  'AMap.TileLayer.Satellite', // 卫星图层
  'AMap.TileLayer.RoadNet' // 路网图层（卫星图上叠路名）
  // 注意：JS API 2.0 **没有** AMap.Subway 这个类。
  // 官方图层清单为：TileLayer(标准) / DistrictLayer / TileLayer.Satellite /
  // TileLayer.RoadNet / TileLayer.Traffic / Buildings / IndoorMap / WMS / WMTS / XYZ。
  // 高德的地铁图是**独立的另一个 JS SDK**（https://webapi.amap.com/subway），
  // 它渲染的是"线路示意图"而非叠加在地图瓦片上的图层，无法与本项目的地图实例叠加。
  // 因此底图用「卫星 + 路网」方案，地铁需求见 MapView 的说明。
];

let loadPromise = null;

/**
 * 加载高德 JS SDK
 * @returns {Promise<object>} window.AMap
 * @throws {AppError} AMAP_001 加载失败 / CFG_001 缺 Key
 */
export function loadAMap() {
  if (loadPromise) {
    log.debug('SDK 已加载或正在加载，复用同一个 Promise');
    return loadPromise;
  }

  const key = requireAmapJsKey();
  const securityCode = get('amapSecurityCode');

  loadPromise = new Promise((resolve, reject) => {
    try {
      // 安全密钥必须在 SDK 加载前设置
      if (securityCode) {
        window._AMapSecurityConfig = { securityJsCode: securityCode };
        log.debug('安全密钥已配置');
      } else {
        log.warn('未配置安全密钥，若 Key 绑定了安全密钥将校验失败');
      }

      const script = document.createElement('script');
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${key}&plugin=${PLUGINS.join(',')}`;
      script.async = true;

      const timeout = 15000;
      const timer = setTimeout(() => {
        cleanup();
        log.error('SDK 加载超时');
        reject(
          new AppError('AMAP_001', {
            module: 'amapLoader',
            func: 'loadAMap',
            context: { timeout },
            message: `高德 SDK 加载超时（${timeout}ms）`
          })
        );
      }, timeout);

      function cleanup() {
        clearTimeout(timer);
        script.onload = null;
        script.onerror = null;
      }

      script.onload = () => {
        cleanup();
        if (!window.AMap) {
          loadPromise = null;
          log.error('SDK 脚本已加载但 window.AMap 不存在');
          reject(
            new AppError('AMAP_001', {
              module: 'amapLoader',
              func: 'loadAMap',
              context: { reason: 'window.AMap 未定义' }
            })
          );
          return;
        }
        log.info('高德 SDK v2.0 加载成功', { plugins: PLUGINS.length });
        resolve(window.AMap);
      };

      script.onerror = () => {
        cleanup();
        loadPromise = null;
        log.error('SDK 脚本加载失败（网络或 Key 问题）');
        reject(
          new AppError('AMAP_001', {
            module: 'amapLoader',
            func: 'loadAMap',
            context: { reason: 'script onerror' }
          })
        );
      };

      document.head.appendChild(script);
      log.debug('开始加载高德 SDK', { version: '2.0' });
    } catch (err) {
      loadPromise = null;
      reject(
        wrapError(err, {
          code: 'AMAP_001',
          module: 'amapLoader',
          func: 'loadAMap'
        })
      );
    }
  });

  return loadPromise;
}

/**
 * 获取已加载的 AMap（未加载则先加载）
 * @returns {Promise<object>}
 */
export async function getAMap() {
  if (window.AMap) return window.AMap;
  return loadAMap();
}

/** 判断 SDK 是否就绪 */
export function isAMapReady() {
  return !!window.AMap;
}
