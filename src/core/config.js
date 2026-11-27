/**
 * config.js —— 配置管理（唯一职责：集中管理 Key、常量与可调参数）
 *
 * Key 取值优先级：localStorage 用户设置 > 编译时注入的 .env.local 常量
 * 这样既支持开箱即用，也允许用户在「设置」面板里临时更换 Key。
 */

import { createLogger } from './logger.js';
import { AppError } from './errors.js';

const log = createLogger('config');

const STORAGE_KEY = 'mrp_settings_v1';

/** 高德 Web 服务接口地址 */
export const AMAP_REST_BASE = 'https://restapi.amap.com';

/** 路径规划模式 */
export const PLANNER_MODE = {
  STAR: 'star', // 星型（同起点多终点 / 多起点同终点）
  CLOSED: 'closed', // 环路 TSP（回到起点）
  OPEN: 'open' // 开路 TSP（不回起点）
};

export const PLANNER_MODE_LABEL = {
  [PLANNER_MODE.STAR]: '中心辐射',
  [PLANNER_MODE.CLOSED]: '闭环路线',
  [PLANNER_MODE.OPEN]: '单程路线'
};

/** 星型方向 */
export const STAR_DIRECTION = {
  ONE_TO_MANY: 'oneToMany', // 同起点多终点
  MANY_TO_ONE: 'manyToOne' // 多起点同终点
};

/** 出行方式 -> 高德距离矩阵 type 参数 */
export const TRAVEL_MODE = {
  DRIVING: 'driving',
  WALKING: 'walking',
  RIDING: 'riding',
  TRANSIT: 'transit'
};

export const TRAVEL_MODE_LABEL = {
  [TRAVEL_MODE.DRIVING]: '驾车',
  [TRAVEL_MODE.WALKING]: '步行',
  [TRAVEL_MODE.RIDING]: '骑行',
  [TRAVEL_MODE.TRANSIT]: '公交'
};

/** 出行方式 -> 高德距离矩阵 API 的 type 值 */
export const TRAVEL_MODE_TYPE = {
  [TRAVEL_MODE.DRIVING]: '1',
  [TRAVEL_MODE.WALKING]: '2',
  [TRAVEL_MODE.RIDING]: '3'
};

/** 可调参数（默认值，可在设置中调整） */
export const DEFAULTS = {
  /**
   * 单次规划点位上限
   * 说明：距离数据通过「逐对调用路径规划接口」获得，点位数 N 需要 N×(N-1)/2 次请求。
   * 默认 10 个点约需 45 次请求（约 20 秒），是体验与配额的平衡点。
   */
  MAX_POINTS: 10,
  /**
   * 相邻请求最小间隔（毫秒），规避高德 QPS 限制
   * 实测 250ms 仍会偶发 CUQPS_HAS_EXCEEDED_THE_LIMIT，故默认放宽到 350ms
   */
  REQUEST_INTERVAL_MS: 350,
  /** 单个请求超时（毫秒） */
  REQUEST_TIMEOUT_MS: 10000,
  /** 失败重试次数 */
  MAX_RETRY: 3,
  /** 距离矩阵缓存有效期（毫秒），默认 30 分钟 */
  CACHE_TTL_MS: 30 * 60 * 1000,
  /** 大模型默认服务地址（DeepSeek，OpenAI 兼容） */
  LLM_BASE_URL: 'https://api.deepseek.com',
  /** 大模型默认模型名 */
  LLM_MODEL: 'deepseek-chat',
  /** 公交规划默认城市（公交路线按城市计算，可用城市名或 adcode） */
  TRANSIT_CITY: '北京',
  /** 大模型请求超时（毫秒） */
  LLM_TIMEOUT_MS: 60000
};

/** 内存中的当前设置 */
let settings = loadSettings();

function loadSettings() {
  let stored = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) stored = JSON.parse(raw) || {};
  } catch (e) {
    log.warn('读取本地设置失败，使用默认值', e && e.message);
  }

  const merged = {
    // 高德 Key：优先用户设置，其次编译时常量
    amapJsKey: stored.amapJsKey || (typeof __AMAP_JS_KEY__ !== 'undefined' ? __AMAP_JS_KEY__ : ''),
    amapSecurityCode:
      stored.amapSecurityCode ||
      (typeof __AMAP_SECURITY_CODE__ !== 'undefined' ? __AMAP_SECURITY_CODE__ : ''),
    amapWebKey: stored.amapWebKey || (typeof __AMAP_WEB_KEY__ !== 'undefined' ? __AMAP_WEB_KEY__ : ''),

    // 大模型
    llmBaseUrl: stored.llmBaseUrl || DEFAULTS.LLM_BASE_URL,
    llmApiKey: stored.llmApiKey || '',
    llmModel: stored.llmModel || DEFAULTS.LLM_MODEL,
    transitCity: stored.transitCity || DEFAULTS.TRANSIT_CITY,

    // 可调参数
    maxPoints: stored.maxPoints || DEFAULTS.MAX_POINTS,
    requestIntervalMs: stored.requestIntervalMs || DEFAULTS.REQUEST_INTERVAL_MS,
    requestTimeoutMs: stored.requestTimeoutMs || DEFAULTS.REQUEST_TIMEOUT_MS,
    maxRetry: stored.maxRetry ?? DEFAULTS.MAX_RETRY,
    cacheTtlMs: stored.cacheTtlMs || DEFAULTS.CACHE_TTL_MS,
    llmTimeoutMs: stored.llmTimeoutMs || DEFAULTS.LLM_TIMEOUT_MS
  };

  log.info('配置已加载', {
    amapJsKey: mask(merged.amapJsKey),
    amapWebKey: mask(merged.amapWebKey),
    llmBaseUrl: merged.llmBaseUrl,
    llmModel: merged.llmModel,
    hasLlmKey: !!merged.llmApiKey
  });
  return merged;
}

function mask(key) {
  if (!key) return '(未配置)';
  return key.length <= 8 ? '****' : `${key.slice(0, 4)}****${key.slice(-4)}`;
}

/** 获取全部设置（返回副本） */
export function getSettings() {
  return { ...settings };
}

/** 获取单个配置项 */
export function get(key) {
  return settings[key];
}

/**
 * 更新设置
 * @param {object} patch 部分字段
 */
export function updateSettings(patch) {
  settings = { ...settings, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    log.info('设置已保存', Object.keys(patch));
  } catch (e) {
    log.error('保存设置到本地失败', e && e.message);
  }
  // 通知界面层（如启动时的"未配置 Key"提醒横幅）重新检查配置状态
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('mrp:settings-updated'));
  }
  return { ...settings };
}

/** 恢复默认参数（不清空 Key） */
export function resetSettings() {
  const keepKeys = {
    amapJsKey: settings.amapJsKey,
    amapSecurityCode: settings.amapSecurityCode,
    amapWebKey: settings.amapWebKey,
    llmBaseUrl: settings.llmBaseUrl,
    llmApiKey: settings.llmApiKey,
    llmModel: settings.llmModel
  };
  settings = { ...loadDefaultsOnly(), ...keepKeys };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  log.info('参数已恢复默认（Key 保留）');
  return { ...settings };
}

function loadDefaultsOnly() {
  return {
    maxPoints: DEFAULTS.MAX_POINTS,
    requestIntervalMs: DEFAULTS.REQUEST_INTERVAL_MS,
    requestTimeoutMs: DEFAULTS.REQUEST_TIMEOUT_MS,
    maxRetry: DEFAULTS.MAX_RETRY,
    cacheTtlMs: DEFAULTS.CACHE_TTL_MS,
    llmTimeoutMs: DEFAULTS.LLM_TIMEOUT_MS
  };
}

/**
 * 校验高德 JS Key 是否可用
 * @throws {AppError} CFG_001
 */
export function requireAmapJsKey() {
  if (!settings.amapJsKey) {
    throw new AppError('CFG_001', {
      module: 'config',
      func: 'requireAmapJsKey',
      context: { keyType: '高德 JS API Key' }
    });
  }
  return settings.amapJsKey;
}

/**
 * 校验高德 Web 服务 Key 是否可用（距离矩阵必需）
 * @throws {AppError} CFG_001
 */
export function requireAmapWebKey() {
  if (!settings.amapWebKey) {
    throw new AppError('CFG_001', {
      module: 'config',
      func: 'requireAmapWebKey',
      context: { keyType: '高德 Web 服务 Key（距离矩阵）' }
    });
  }
  return settings.amapWebKey;
}
