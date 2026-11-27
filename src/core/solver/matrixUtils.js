/**
 * matrixUtils.js —— 距离矩阵工具（唯一职责：安全读取与计算矩阵数据）
 *
 * 之所以单独成文件：算法各步骤（初始解 / 2-opt / Or-opt / 结算）都要读矩阵，
 * 统一处理「不可达(null)」和「非对称」问题，避免每个文件各写一套导致口径不一致。
 */

import { createLogger } from '../logger.js';

const log = createLogger('matrixUtils');

/** 不可达用一个足够大的数参与比较，不会选中但不至于溢出 */
export const UNREACHABLE = Number.MAX_SAFE_INTEGER / 4;

/**
 * 安全读取 i->j 的距离
 * 不可达（null/undefined/负数）时返回 UNREACHABLE
 */
export function dist(matrix, i, j) {
  const row = matrix && matrix[i];
  if (!row) return UNREACHABLE;
  const v = row[j];
  if (v === null || v === undefined || !Number.isFinite(v) || v < 0) return UNREACHABLE;
  return v;
}

/**
 * 计算一条路径的总长度
 * @param {number[]} route 点位索引序列，如 [0,2,1,3]
 * @param {number[][]} matrix 距离矩阵
 * @param {object} [options]
 * @param {boolean} [options.closed=false] true 表示最后还要回到起点（环路）
 * @param {number[][]} [options.durationMatrix] 同时统计总时长
 * @returns {{distance:number, duration:number, segments:Array}}
 */
export function calcRoute(route, matrix, options = {}) {
  const { closed = false, durationMatrix = null } = options;

  let distance = 0;
  let duration = 0;
  const segments = [];

  const limit = closed ? route.length : route.length - 1;

  for (let k = 0; k < limit; k++) {
    const from = route[k];
    const to = route[(k + 1) % route.length];

    const d = dist(matrix, from, to);
    const t = durationMatrix ? dist(durationMatrix, from, to) : 0;

    const seg = {
      step: k + 1,
      fromIndex: from,
      toIndex: to,
      distance: d === UNREACHABLE ? null : d,
      duration: t === UNREACHABLE ? null : t,
      isReturn: closed && k === route.length - 1
    };
    segments.push(seg);

    distance += d;
    duration += t;
  }

  return { distance, duration, segments };
}

/**
 * 创建"未访问"标记数组
 * @param {number} n
 * @param {number[]} [fixed] 已固定（视为已访问）的索引
 */
export function createVisited(n, fixed = []) {
  const visited = new Array(n).fill(false);
  fixed.forEach((i) => {
    if (i >= 0 && i < n) visited[i] = true;
  });
  return visited;
}

/**
 * 克隆路径（防止算法内部改动影响外部数据）
 */
export function cloneRoute(route) {
  return route.slice();
}

/**
 * 把路径中的一段反转（2-opt 的核心动作）
 * @param {number[]} route
 * @param {number} i 起始下标（含）
 * @param {number} j 结束下标（含）
 */
export function reverseSegment(route, i, j) {
  while (i < j) {
    const tmp = route[i];
    route[i] = route[j];
    route[j] = tmp;
    i++;
    j--;
  }
}

/** 输出矩阵健康度（用于日志排查） */
export function inspectMatrix(matrix) {
  const n = matrix ? matrix.length : 0;
  let missing = 0;
  let zero = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = matrix[i][j];
      if (v === null || v === undefined) {
        missing++;
      } else if (v === 0 && i !== j) {
        zero++;
      }
    }
  }
  const info = { size: `${n}x${n}`, missing, zeroOffDiagonal: zero };
  log.debug('矩阵健康度检查', info);
  return info;
}
