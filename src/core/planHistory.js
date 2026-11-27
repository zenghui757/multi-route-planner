/**
 * planHistory.js —— 规划历史存取（唯一职责：会话内规划记录的读写）
 *
 * 存储介质：sessionStorage —— 刷新页面/同标签页内一直保留，
 * 关闭标签页或浏览器后自动清零（正是"使用时记录、关闭网页清零"的语义）。
 *
 * 每条记录包含完整快照（点位 + 模式参数 + 求解结果），
 * 恢复时无需重新计算距离矩阵，只需重新绘制地图路线。
 */

import { createLogger } from './logger.js';

const log = createLogger('planHistory');

const STORAGE_KEY = 'mrp_plan_history_v1';

/** 最多保留的历史条数（新的在前，超出丢弃最旧的） */
export const HISTORY_MAX = 20;

/** 读取全部历史（新的在前）；读取失败返回空数组 */
export function loadHistory() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (e) {
    log.warn('读取规划历史失败，按空处理', e && e.message);
    return [];
  }
}

/** 保存历史列表 */
function saveHistory(list) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    // 常见于会话存储超限：丢最旧的一半再试一次
    log.warn('保存规划历史失败，尝试裁剪后重试', e && e.message);
    try {
      const trimmed = list.slice(0, Math.max(1, Math.floor(HISTORY_MAX / 2)));
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch (e2) {
      log.error('规划历史保存仍失败，本次不记录', e2 && e2.message);
    }
  }
}

/** 追加一条记录（新的在前；超出上限丢弃最旧） */
export function pushHistory(entry) {
  const list = loadHistory();
  list.unshift(entry);
  if (list.length > HISTORY_MAX) list.length = HISTORY_MAX;
  saveHistory(list);
  log.info(`已记录规划历史（共 ${list.length} 条）`);
  return list;
}

/** 删除指定记录 */
export function removeHistory(id) {
  const list = loadHistory().filter((r) => r.id !== id);
  saveHistory(list);
  return list;
}

/** 清空全部历史 */
export function clearHistory() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    /* 忽略 */
  }
  log.info('规划历史已清空');
  return [];
}
