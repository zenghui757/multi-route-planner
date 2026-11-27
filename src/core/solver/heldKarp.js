/**
 * heldKarp.js —— 精确求解器（唯一职责：Held-Karp 动态规划求全局最优路径）
 *
 * 复杂度：时间 O(2^n × n²)，空间 O(2^n × n)。n ≤ 18 时内存峰值约 60MB、耗时亚秒级，
 * 因此 EXACT_MAX_N = 18：不超过 18 个点用本模块求【理论全局最优】，
 * 更大规模由 tsp.js 自动回退启发式（NN + 2-opt + Or-opt + ILS）。
 *
 * 支持三种形态（优化目标由传入的代价矩阵决定：用时矩阵或距离矩阵）：
 *  - closed 环路：固定起点，遍历全部后回到起点
 *  - open 固定终点：起点 → 指定终点，中间点任意排列
 *  - open 自由终点：一次 DP 同时给出【每个可能终点】的最优代价，
 *    供「自动选终点」直接取全局最优，无需逐个枚举求解
 *
 * 不可达（null）按不可扩展处理；无可行解时返回 feasible=false，由上层回退启发式。
 */

import { dist } from './matrixUtils.js';

/** 启用精确 DP 的最大点位数（n ≤ 18 时内存/耗时均可控） */
export const EXACT_MAX_N = 18;

/**
 * Held-Karp 精确求解
 * @param {number[][]} costMatrix 代价矩阵（null 表示不可达）
 * @param {object} options
 * @param {number} [options.startIndex=0] 起点索引
 * @param {number|null} [options.endIndex=null] 终点索引（open 固定终点时生效）
 * @param {'closed'|'open'} [options.mode='closed']
 * @returns {{
 *   feasible: boolean,
 *   order: number[],
 *   totalCost: number,
 *   endCosts: Array<{endIndex:number, cost:number, order:number[]}>|null
 * }} endCosts 仅自由终点时返回，按代价升序，每项含对应最优顺序
 */
export function solveHeldKarp(costMatrix, { startIndex = 0, endIndex = null, mode = 'closed' } = {}) {
  const n = costMatrix.length;
  const isClosed = mode === 'closed';
  const FULL = (1 << n) - 1;

  // dp[mask * n + j]：从 startIndex 出发、已访问集合恰为 mask（必含 start 与 j）、当前在 j 的最小代价
  const size = (1 << n) * n;
  const dp = new Float64Array(size).fill(Infinity);
  const parent = new Int32Array(size).fill(-1);
  const idx = (mask, j) => mask * n + j;

  const startBit = 1 << startIndex;
  dp[idx(startBit, startIndex)] = 0;

  for (let mask = 1; mask <= FULL; mask++) {
    if (!(mask & startBit)) continue; // 状态集合必含起点
    for (let j = 0; j < n; j++) {
      if (!(mask & (1 << j))) continue;
      const cur = dp[idx(mask, j)];
      if (cur === Infinity) continue;
      for (let k = 0; k < n; k++) {
        if (mask & (1 << k)) continue;
        const step = dist(costMatrix, j, k);
        if (step >= Number.MAX_SAFE_INTEGER / 4) continue; // 不可达段不扩展
        const nmask = mask | (1 << k);
        const id = idx(nmask, k);
        const cand = cur + step;
        if (cand < dp[id]) {
          dp[id] = cand;
          parent[id] = j;
        }
      }
    }
  }

  // ---- 回溯路径：从 (FULL, last) 沿 parent 逆推到起点 ----
  function reconstruct(last) {
    const order = [];
    let mask = FULL;
    let j = last;
    while (j !== -1) {
      order.push(j);
      const p = parent[idx(mask, j)];
      mask &= ~(1 << j);
      j = p;
      if (mask === 0) break;
    }
    return order.reverse();
  }

  // ---- 结算 ----
  if (isClosed) {
    let best = Infinity;
    let bestJ = -1;
    for (let j = 0; j < n; j++) {
      if (j === startIndex) continue;
      const back = dist(costMatrix, j, startIndex);
      if (back >= Number.MAX_SAFE_INTEGER / 4) continue;
      const c = dp[idx(FULL, j)] + back;
      if (c < best) {
        best = c;
        bestJ = j;
      }
    }
    if (bestJ === -1) return { feasible: false, order: [], totalCost: Infinity, endCosts: null };
    return { feasible: true, order: reconstruct(bestJ), totalCost: best, endCosts: null };
  }

  if (endIndex !== null) {
    const c = dp[idx(FULL, endIndex)];
    if (c === Infinity) return { feasible: false, order: [], totalCost: Infinity, endCosts: null };
    return { feasible: true, order: reconstruct(endIndex), totalCost: c, endCosts: null };
  }

  // 自由终点：每个终点的最优代价 + 对应顺序（按代价升序）
  const endCosts = [];
  for (let j = 0; j < n; j++) {
    if (j === startIndex) continue;
    const c = dp[idx(FULL, j)];
    if (c === Infinity) continue;
    endCosts.push({ endIndex: j, cost: c, order: reconstruct(j) });
  }
  if (endCosts.length === 0) return { feasible: false, order: [], totalCost: Infinity, endCosts: null };
  endCosts.sort((a, b) => a.cost - b.cost);
  return {
    feasible: true,
    order: endCosts[0].order,
    totalCost: endCosts[0].cost,
    endCosts
  };
}
