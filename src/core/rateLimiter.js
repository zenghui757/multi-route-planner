/**
 * rateLimiter.js —— 请求限流器（唯一职责：控制请求发送节奏）
 *
 * 高德 Web 服务对免费用户有 QPS 限制，连续快速请求会被拒绝。
 * 本模块把请求串行化，并保证相邻两次请求之间至少间隔 intervalMs 毫秒。
 */

import { createLogger } from './logger.js';

const log = createLogger('rateLimiter');

export class RateLimiter {
  /**
   * @param {number} intervalMs 相邻请求最小间隔
   */
  constructor(intervalMs = 250) {
    this.intervalMs = intervalMs;
    this.lastTime = 0;
    this.queue = Promise.resolve();
    this.pending = 0;
    log.info(`限流器初始化，间隔 ${intervalMs}ms`);
  }

  /**
   * 排队执行一个任务
   * @template T
   * @param {() => Promise<T>} task
   * @returns {Promise<T>}
   */
  execute(task) {
    this.pending++;
    const run = async () => {
      const wait = this.intervalMs - (Date.now() - this.lastTime);
      if (wait > 0) {
        log.debug(`限流等待 ${wait}ms`);
        await sleep(wait);
      }
      try {
        return await task();
      } finally {
        this.lastTime = Date.now();
        this.pending--;
      }
    };

    this.queue = this.queue.then(run, run);
    return this.queue;
  }

  /** 当前排队中的任务数 */
  getPendingCount() {
    return this.pending;
  }

  /** 动态调整间隔 */
  setInterval(ms) {
    this.intervalMs = ms;
    log.info(`限流间隔调整为 ${ms}ms`);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 全局共享的高德限流器实例 */
let sharedLimiter = null;

/**
 * 获取共享限流器（间隔来自配置）
 */
export function getSharedLimiter(intervalMs) {
  if (!sharedLimiter) {
    sharedLimiter = new RateLimiter(intervalMs);
  } else if (intervalMs !== undefined && sharedLimiter.intervalMs !== intervalMs) {
    sharedLimiter.setInterval(intervalMs);
  }
  return sharedLimiter;
}
