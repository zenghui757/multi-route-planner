/**
 * errors.js —— 错误定义与定位管理（唯一职责：统一错误结构 + 精确定位）
 *
 * 设计目标：任何一处出错，都能立刻回答三个问题：
 *   1. 哪个模块、哪个函数出的错？（module / func）
 *   2. 当时在做什么？（context 上下文数据）
 *   3. 底层原始原因是什么？（cause 保留原始错误）
 *
 * 所有异步/同步异常都应通过 wrapError() 包装后再向上抛出。
 */

import { createLogger } from './logger.js';
import { tr } from '../i18n/runtime.js';

const log = createLogger('errors');

/**
 * 错误码表
 * 命名规则：<模块前缀>_<编号>
 * 前缀：CFG 配置 / NET 网络 / AMAP 地图 / GEO 地理编码 / DIST 距离矩阵
 *      ALG 算法 / LLM 大模型 / UI 界面 / GEN 通用
 */
export const ErrorCode = {
  // 通用
  GEN_000: '未知错误',

  // 配置
  CFG_001: '缺少必要的 Key 配置',
  CFG_002: 'Key 配置格式异常',

  // 网络
  NET_001: '网络请求失败',
  NET_002: '网络请求超时',
  NET_003: '响应内容解析失败',
  NET_004: '重试次数耗尽',

  // 高德地图
  AMAP_001: '高德 SDK 加载失败',
  AMAP_002: '地图实例创建失败',
  AMAP_003: '安全密钥配置失败',
  AMAP_004: '地图服务未就绪',

  // 地理编码
  GEO_001: '待编码地址为空',
  GEO_002: '地理编码请求失败',
  GEO_003: '未找到该地址对应的坐标',
  GEO_004: '批量地理编码部分失败',

  // 距离矩阵
  DIST_001: '点位数量不足，无法构建距离矩阵',
  DIST_002: '距离矩阵请求失败',
  DIST_003: '距离矩阵不完整，存在缺失行',
  DIST_004: '点位数量超出上限',
  DIST_005: '存在不可达点位',

  // 算法
  ALG_001: '点位数不足，无法求解路径',
  ALG_002: '距离矩阵非法',
  ALG_003: '路径求解失败',

  // 大模型
  LLM_001: '未配置大模型服务',
  LLM_002: '大模型请求失败',
  LLM_003: '大模型响应格式异常',
  LLM_004: '工具调用执行失败',
  LLM_005: '大模型返回内容为空',

  // 界面
  UI_001: '界面组件异常'
};

/**
 * 面向用户的处理建议（提升可操作性）
 */
export const ErrorHint = {
  CFG_001: '请在「设置」中填写对应的 Key 后重试。',
  NET_001: '请检查网络连接或代理设置后重试。',
  NET_002: '当前网络较慢，可稍后重试或减少点位数量。',
  NET_004: '请求连续失败，请检查网络或 Key 配额是否用尽。',
  AMAP_001: '高德 SDK 加载失败，请检查网络或 JS Key 是否正确。',
  GEO_003: '该地址可能无法识别，请尝试更完整准确的地址。',
  DIST_003: '距离矩阵存在缺失，可能是部分请求失败，请重试。',
  DIST_004: '单次规划点位过多，请减少点位或分批规划。',
  DIST_005: '部分点位之间无法规划路线，请检查地址是否有效。',
  ALG_002: '距离矩阵数据异常，请重新计算距离矩阵。',
  LLM_001: '请在「设置」中配置大模型的 Base URL、Key 与模型名。',
  LLM_002: '请检查大模型服务地址、Key 是否正确，或额度是否充足。'
};

/**
 * 应用统一错误类
 */
export class AppError extends Error {
  /**
   * @param {string} code 错误码，见 ErrorCode
   * @param {object} meta
   * @param {string} meta.module 出错模块（文件名）
   * @param {string} meta.func 出错函数
   * @param {object} meta.context 上下文数据（入参、状态等）
   * @param {string} meta.message 覆盖默认描述
   * @param {Error} meta.cause 原始错误
   */
  constructor(code, meta = {}) {
    const defaultMsg = tr(ErrorCode[code] || '未知错误');
    super(meta.message || defaultMsg);

    this.name = 'AppError';
    this.code = code;
    this.module = meta.module || 'unknown';
    this.func = meta.func || 'unknown';
    this.context = meta.context || {};
    this.cause = meta.cause || null;
    this.timestamp = Date.now();

    /** 定位标识，如 "distanceMatrix.build" */
    this.location = `${this.module}.${this.func}`;

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, AppError);
    }
  }

  /** 面向用户的提示语（含处理建议） */
  getUserMessage() {
    const hint = ErrorHint[this.code];
    const base = tr(ErrorCode[this.code] || this.message);
    return hint ? `${base}。${tr(hint)}` : base;
  }

  /** 一行式摘要，便于日志与展示 */
  toString() {
    return `[${this.code}] ${tr(this.message)} | ${tr('定位')}:${this.location}`;
  }
}

/**
 * 把任意异常包装成 AppError（核心工具）
 *
 * 若传入的已是 AppError，则补充缺失的定位信息后返回，不重复包装。
 *
 * @param {*} err 原始错误
 * @param {object} meta { code, module, func, context }
 * @returns {AppError}
 */
export function wrapError(err, meta = {}) {
  // 已是 AppError：补全定位信息即可
  if (err instanceof AppError) {
    if (meta.module && err.module === 'unknown') err.module = meta.module;
    if (meta.func && err.func === 'unknown') err.func = meta.func;
    if (meta.context) err.context = { ...meta.context, ...err.context };
    err.location = `${err.module}.${err.func}`;
    return err;
  }

  const code = meta.code || 'GEN_000';
  const causeMsg =
    err && err.message
      ? err.message
      : typeof err === 'string'
        ? err
        : safeStringify(err);

  return new AppError(code, {
    ...meta,
    cause: err instanceof Error ? err : null,
    message: meta.message || `${tr(ErrorCode[code] || '未知错误')}（${causeMsg}）`
  });
}

/**
 * 断言：条件不满足时抛出 AppError
 */
export function assertError(condition, code, meta = {}) {
  if (!condition) {
    throw new AppError(code, meta);
  }
}

function safeStringify(v) {
  try {
    return JSON.stringify(v);
  } catch (e) {
    return String(v);
  }
}

/**
 * 格式化为可检索的定位文本（写入日志用）
 */
export function formatError(err) {
  if (!(err instanceof AppError)) {
    const raw = err && err.message ? err.message : safeStringify(err);
    return `[GEN_000] ${tr(raw)} | ${tr('定位')}:${tr('未包装异常')}`;
  }
  let text = `[${err.code}] ${tr(err.message)} | ${tr('定位')}:${err.location}`;
  if (err.context && Object.keys(err.context).length > 0) {
    // 上下文里的中文取值也走词表（如 keyType: '高德 JS API Key'），非字符串原样保留
    const ctx = {};
    for (const k of Object.keys(err.context)) {
      const v = err.context[k];
      ctx[k] = typeof v === 'string' ? tr(v) : v;
    }
    text += ` | ${tr('上下文')}:${safeStringify(ctx)}`;
  }
  if (err.cause && err.cause.message) {
    text += ` | ${tr('原因')}:${tr(err.cause.message)}`;
  }
  return text;
}

/* ---------------- 全局错误收集（供 UI 展示） ---------------- */

const MAX_ERRORS = 100;
const errorList = [];
const errorListeners = new Set();

/**
 * 记录一个错误到全局错误列表（并写入日志）
 * @param {AppError|Error} err
 * @returns {AppError}
 */
export function reportError(err) {
  const appErr = err instanceof AppError ? err : wrapError(err, { module: 'unknown', func: 'unknown' });
  errorList.push(appErr);
  if (errorList.length > MAX_ERRORS) errorList.shift();

  log.error(formatError(appErr));
  errorListeners.forEach((fn) => {
    try {
      fn(errorList);
    } catch (e) {
      console.error('[errors] 错误订阅回调异常:', e);
    }
  });
  return appErr;
}

export function getErrors() {
  return errorList;
}

export function clearErrors() {
  errorList.length = 0;
  errorListeners.forEach((fn) => fn(errorList));
}

export function subscribeErrors(fn) {
  errorListeners.add(fn);
  return () => errorListeners.delete(fn);
}
