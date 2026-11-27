/**
 * twoOpt.js —— 2-opt 局部优化（唯一职责：消除路径中的交叉）
 *
 * 原理：若路径中两条边 (i→i+1) 与 (j→j+1) 交叉，把中间段整体反转即可解开交叉，
 * 新的两条边变为 (i→j) 与 (i+1→j+1)。
 *
 * 约束：
 *  - 起点固定在路径首位，反转区间从下标 1 开始，不会移动起点
 *  - 开路模式若指定了终点，反转区间不含末位，终点同样保持固定
 */

import { createLogger } from '../logger.js';
import { dist, reverseSegment, UNREACHABLE } from './matrixUtils.js';

const log = createLogger('twoOpt');

const EPSILON = 1e-6;

/**
 * 执行一轮 2-opt 优化（原地修改 route）
 *
 * @param {number[]} route 当前路径（会被就地修改）
 * @param {number[][]} matrix 距离矩阵
 * @param {object} [options]
 * @param {boolean} [options.closed=false] 是否环路（环路要把「末点回起点」这条边也纳入）
 * @param {boolean} [options.fixedEnd=false] 末位是否为固定终点（开路指定终点时为 true）
 * @param {() => number} [options.calcTotal] 可选：计算整条路径总距离的函数
 * @returns {{route:number[], improved:boolean, swaps:number}}
 */
export function improve2Opt(route, matrix, options = {}) {
  const { closed = false, fixedEnd = false } = options;
  const n = route.length;
  let improved = false;
  let swaps = 0;

  // 反转区间 [i+1, j]
  // 上限：closed 时 j 可取到 n-1（末点与起点相连）；否则到 n-2
  // 若终点固定，末位不能参与反转，j 最多 n-3? 不：反转 [i+1..j]，只要 j <= n-2 就不会动末位
  const jMax = (closed ? n - 1 : n - 2) - (fixedEnd && !closed ? 1 : 0);

  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j <= jMax; j++) {
      if (j >= n) break;

      const a = route[i];
      const b = route[i + 1];
      const c = route[j];
      const d = route[closed ? (j + 1) % n : j + 1];

      // 反转后新边：a→c 与 b→d
      const before = dist(matrix, a, b) + dist(matrix, c, d);
      const after = dist(matrix, a, c) + dist(matrix, b, d);

      // 触及不可达时跳过，避免把路径改坏
      if (before >= UNREACHABLE || after >= UNREACHABLE) continue;

      if (after - before < -EPSILON) {
        reverseSegment(route, i + 1, j);
        improved = true;
        swaps++;
        log.debug(`2-opt 交换: 反转下标 ${i + 1}~${j}，节省 ${(before - after).toFixed(0)} 米`);
      }
    }
  }

  if (improved) log.debug(`2-opt 本轮完成 ${swaps} 次交换`);
  return { route, improved, swaps };
}
