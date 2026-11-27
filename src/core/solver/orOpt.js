/**
 * orOpt.js —— Or-opt 局部优化（唯一职责：把连续的点段整体搬迁到更优位置）
 *
 * 与 2-opt 互补：2-opt 擅长解开交叉，Or-opt 擅长把「绕远的几个点」整段挪到顺路的位置。
 * 支持搬迁 1~3 个连续点，并同时尝试正向与反向两种插入方式。
 *
 * 实现说明：直接构造候选路径并计算总距离来比较，逻辑直观不易出错；
 * 本项目点位数 ≤ 20，该做法的性能完全够用。
 */

import { createLogger } from '../logger.js';

const log = createLogger('orOpt');

const EPSILON = 1e-6;

/**
 * 执行一轮 Or-opt 优化（原地修改 route）
 *
 * @param {number[]} route 当前路径（会被就地修改）
 * @param {number[][]} matrix 距离矩阵（本函数不直接读，交由 calcTotal 使用）
 * @param {object} options
 * @param {(route:number[]) => number} options.calcTotal 计算整条路径总距离
 * @param {boolean} [options.fixedEnd=false] 末位是否为固定终点
 * @param {number} [options.maxSegmentLength=3] 单次搬迁的最大点数
 * @returns {{route:number[], improved:boolean, moves:number}}
 */
export function improveOrOpt(route, matrix, options = {}) {
  const { calcTotal, fixedEnd = false, maxSegmentLength = 3 } = options;

  if (typeof calcTotal !== 'function') {
    log.warn('缺少 calcTotal，跳过 Or-opt');
    return { route, improved: false, moves: 0 };
  }

  const n = route.length;
  const tailGuard = fixedEnd ? 1 : 0; // 末位固定时，末尾若干位不参与搬迁
  let improved = false;
  let moves = 0;

  let currentTotal = calcTotal(route);

  // 片段起始下标从 1 开始：下标 0 是起点，必须固定
  for (let segLen = 1; segLen <= maxSegmentLength; segLen++) {
    for (let i = 1; i + segLen <= n - tailGuard; i++) {
      const seg = route.slice(i, i + segLen);
      const rest = [...route.slice(0, i), ...route.slice(i + segLen)];

      // 插入位置 p：表示插入到 rest 下标 p 之前
      // 起点固定在 0，因此 p 从 1 开始；末位固定时不能插到终点之后
      const pMax = fixedEnd ? rest.length - 1 : rest.length;

      let bestRoute = null;
      let bestTotal = currentTotal;

      for (let p = 1; p <= pMax; p++) {
        for (const reversed of [false, true]) {
          const insertSeg = reversed ? seg.slice().reverse() : seg;
          const candidate = [...rest.slice(0, p), ...insertSeg, ...rest.slice(p)];
          const total = calcTotal(candidate);

          if (total < bestTotal - EPSILON) {
            bestTotal = total;
            bestRoute = candidate;
          }
        }
      }

      if (bestRoute) {
        route.length = 0;
        route.push(...bestRoute);
        currentTotal = bestTotal;
        improved = true;
        moves++;
        log.debug(
          `Or-opt 搬迁 ${segLen} 个点（原下标 ${i}），总距离降至 ${bestTotal.toFixed(0)} 米`
        );
        // 路径已改变，重新开始扫描，避免下标失效
        return improveOrOpt(route, matrix, options);
      }
    }
  }

  if (improved) log.debug(`Or-opt 完成 ${moves} 次搬迁`);
  return { route, improved, moves };
}
