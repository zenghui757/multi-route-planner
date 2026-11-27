/**
 * cache.js —— 内存缓存（唯一职责：缓存带 TTL 的键值数据）
 *
 * 主要用于缓存距离矩阵结果，避免重复点位重复请求高德接口，
 * 既省配额也让二次规划瞬间完成。
 */

import { createLogger } from './logger.js';

const log = createLogger('cache');

export class TTLCache {
  /**
   * @param {number} ttlMs 有效期（毫秒）
   * @param {number} maxSize 最大条目数，超出后按 LRU 淘汰最久未使用的条目
   */
  constructor(ttlMs = 30 * 60 * 1000, maxSize = 200) {
    this.ttlMs = ttlMs;
    this.maxSize = maxSize;
    this.map = new Map();
    this.hitCount = 0;
    this.missCount = 0;
    log.info(`缓存初始化，TTL ${ttlMs}ms，容量 ${maxSize}`);
  }

  /**
   * 读取缓存
   * @returns {*} 命中返回值，未命中或已过期返回 undefined
   */
  get(key) {
    const item = this.map.get(key);
    if (!item) {
      this.missCount++;
      log.debug(`缓存未命中: ${key}`);
      return undefined;
    }
    if (Date.now() - item.createdAt > this.ttlMs) {
      this.map.delete(key);
      this.missCount++;
      log.debug(`缓存已过期: ${key}`);
      return undefined;
    }
    // LRU：命中即移到队尾（Map 保持插入序），淘汰时丢的才是真正最久未用的那条。
    // 距离矩阵会反复命中同一批点位，FIFO 会把仍在热用的条目先踢掉。
    this.map.delete(key);
    this.map.set(key, item);
    this.hitCount++;
    log.debug(`缓存命中: ${key}`);
    return item.value;
  }

  set(key, value) {
    // 已存在则先删再插，保证更新也算一次「最近使用」
    if (this.map.has(key)) this.map.delete(key);
    if (this.map.size >= this.maxSize) {
      // 淘汰队首（最久未使用）
      const oldestKey = this.map.keys().next().value;
      this.map.delete(oldestKey);
      log.debug(`缓存已满，LRU 淘汰: ${oldestKey}`);
    }
    this.map.set(key, { value, createdAt: Date.now() });
    log.debug(`缓存写入: ${key}`);
    return value;
  }

  has(key) {
    return this.get(key) !== undefined;
  }

  clear() {
    const size = this.map.size;
    this.map.clear();
    log.info(`缓存已清空（原 ${size} 条）`);
  }

  get size() {
    return this.map.size;
  }

  /** 命中率统计，便于观察效果 */
  getStats() {
    const total = this.hitCount + this.missCount;
    return {
      size: this.map.size,
      hit: this.hitCount,
      miss: this.missCount,
      hitRate: total === 0 ? 0 : Math.round((this.hitCount / total) * 100)
    };
  }
}

/** 全局共享的距离矩阵缓存 */
let sharedCache = null;

export function getSharedCache(ttlMs) {
  if (!sharedCache) {
    sharedCache = new TTLCache(ttlMs);
  } else if (ttlMs !== undefined && sharedCache.ttlMs !== ttlMs) {
    sharedCache.ttlMs = ttlMs;
  }
  return sharedCache;
}
