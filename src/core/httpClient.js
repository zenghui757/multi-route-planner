/**
 * httpClient.js —— 统一 HTTP 请求（唯一职责：发请求、管超时、做重试、包装错误）
 *
 * 所有外部网络访问都应走这里，好处：
 *  - 超时 / 重试 / 错误码统一，不用在每个业务模块重复写
 *  - 出错时天然带 NET_xxx 错误码与上下文，便于定位
 */

import { createLogger } from './logger.js';
import { AppError, wrapError } from './errors.js';
import { get } from './config.js';

const log = createLogger('httpClient');

/**
 * 发起一个 HTTP 请求
 *
 * @param {string} url 完整地址
 * @param {object} options
 * @param {string} [options.method='GET']
 * @param {object} [options.params] URL 查询参数（GET 用）
 * @param {object} [options.body] 请求体（POST 用，自动 JSON 序列化）
 * @param {object} [options.headers]
 * @param {number} [options.timeout] 超时毫秒，缺省取配置
 * @param {number} [options.retry] 重试次数，缺省取配置
 * @param {string} [options.label] 便于日志识别的标签
 * @returns {Promise<any>} 解析后的 JSON 数据
 * @throws {AppError} NET_001 请求失败 / NET_002 超时 / NET_003 解析失败 / NET_004 重试耗尽
 */
export async function request(url, options = {}) {
  const {
    method = 'GET',
    params,
    body,
    headers = {},
    timeout = get('requestTimeoutMs'),
    retry = get('maxRetry'),
    label = ''
  } = options;

  const fullUrl = buildUrl(url, params);
  const tag = label ? `[${label}]` : '';

  let lastError = null;

  for (let attempt = 0; attempt <= retry; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);

    log.debug(`${tag} 请求 attempt=${attempt + 1}/${retry + 1}`, {
      method,
      url: maskUrl(fullUrl)
    });

    try {
      const fetchOptions = {
        method,
        headers: { ...headers },
        signal: controller.signal
      };

      if (body !== undefined) {
        fetchOptions.headers['Content-Type'] = 'application/json';
        fetchOptions.body = JSON.stringify(body);
      }

      const response = await fetch(fullUrl, fetchOptions);
      clearTimeout(timer);

      if (!response.ok) {
        throw new AppError('NET_001', {
          module: 'httpClient',
          func: 'request',
          context: { status: response.status, url: maskUrl(fullUrl), label },
          message: `HTTP ${response.status} ${response.statusText}`
        });
      }

      const text = await response.text();

      let data;
      try {
        data = text ? JSON.parse(text) : null;
      } catch (e) {
        throw new AppError('NET_003', {
          module: 'httpClient',
          func: 'request',
          context: { url: maskUrl(fullUrl), preview: text.slice(0, 200), label },
          cause: e
        });
      }

      log.debug(`${tag} 请求成功`, { url: maskUrl(fullUrl) });
      return data;
    } catch (err) {
      clearTimeout(timer);

      const isAbort = err && err.name === 'AbortError';
      let appErr;
      if (isAbort) {
        appErr = new AppError('NET_002', {
          module: 'httpClient',
          func: 'request',
          context: { url: maskUrl(fullUrl), timeout, label }
        });
      } else if (err instanceof AppError) {
        appErr = err;
      } else {
        appErr = wrapError(err, {
          code: 'NET_001',
          module: 'httpClient',
          func: 'request',
          context: { url: maskUrl(fullUrl), label }
        });
      }

      lastError = appErr;
      log.warn(`${tag} 请求失败 attempt=${attempt + 1}`, appErr.toString());

      if (attempt < retry) {
        // 指数退避：500ms、1000ms、2000ms...
        const delay = 500 * Math.pow(2, attempt);
        log.debug(`${tag} ${delay}ms 后重试`);
        await sleep(delay);
      }
    }
  }

  // 重试耗尽
  const finalError = new AppError('NET_004', {
    module: 'httpClient',
    func: 'request',
    context: {
      url: maskUrl(fullUrl),
      attempts: retry + 1,
      lastCode: lastError && lastError.code,
      label
    },
    message: `请求重试 ${retry + 1} 次后仍失败（${lastError && lastError.message}）`,
    cause: lastError
  });
  log.error(`${tag} 重试耗尽`, finalError.toString());
  throw finalError;
}

/** GET 快捷方法 */
export function getJSON(url, params, options = {}) {
  return request(url, { ...options, method: 'GET', params });
}

/** POST 快捷方法 */
export function postJSON(url, body, options = {}) {
  return request(url, { ...options, method: 'POST', body });
}

function buildUrl(url, params) {
  if (!params || Object.keys(params).length === 0) return url;
  const qs = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return qs ? `${url}${url.includes('?') ? '&' : '?'}${qs}` : url;
}

/** 隐藏 URL 中的 key 参数，避免日志泄露密钥 */
function maskUrl(url) {
  return url.replace(/([?&]key=)[^&]+/gi, '$1***');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
