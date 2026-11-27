/**
 * nearestNeighbor.js —— 最近邻初始解（唯一职责：构造 TSP 的初始访问顺序）
 *
 * 思路：从起点出发，每一步都走到「当前最近的未访问点」，直到走完所有点。
 * 结果通常不是最优，但足够作为 2-opt / Or-opt 的起点，且速度极快。
 */

import { createLogger } from '../logger.js';
import { dist, createVisited, UNREACHABLE } from './matrixUtils.js';

const log = createLogger('nearestNeighbor');

/**
 * 构造最近邻路径
 *
 * @param {number[][]} matrix 距离矩阵
 * @param {object} options
 * @param {number} [options.startIndex=0] 起点索引（固定在路径首位）
 * @param {number|null} [options.endIndex=null] 终点索引（固定在路径末位，仅开路模式用）
 * @returns {number[]} 完整访问顺序，长度等于矩阵维度，形如 [起点, ..., 终点]
 */
export function buildNearestNeighborRoute(matrix, options = {}) {
  const { startIndex = 0, endIndex = null } = options;
  const n = matrix.length;

  log.debug(`构造最近邻初始解：n=${n}, start=${startIndex}, end=${endIndex}`);

  const visited = createVisited(n, [startIndex, ...(endIndex !== null ? [endIndex] : [])]);
  const route = [startIndex];
  let current = startIndex;

  // 需要安排的点数：总数 - 起点 - 终点（若指定）
  const toVisit = n - visited.filter(Boolean).length;

  for (let step = 0; step < toVisit; step++) {
    let best = -1;
    let bestDist = UNREACHABLE;

    for (let j = 0; j < n; j++) {
      if (visited[j]) continue;
      const d = dist(matrix, current, j);
      if (d < bestDist) {
        bestDist = d;
        best = j;
      }
    }

    if (best === -1) {
      // 剩余点全部不可达，按顺序补齐，保证路径完整
      log.warn('存在与当前点不连通的点位，按顺序补入路径');
      const remaining = [];
      for (let j = 0; j < n; j++) if (!visited[j]) remaining.push(j);
      route.push(...remaining);
      break;
    }

    visited[best] = true;
    route.push(best);
    current = best;
  }

  if (endIndex !== null) route.push(endIndex);

  log.debug(`最近邻初始解完成: [${route.join(' -> ')}]`);
  return route;
}
