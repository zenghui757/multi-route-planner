/**
 * tsp.js —— TSP 路径求解编排（唯一职责：组合各优化步骤，产出最终路径）
 *
 * 职责边界：本文件只做「编排与结算」，
 * 初始解交给 nearestNeighbor，去交叉交给 twoOpt，整段搬迁交给 orOpt。
 *
 * 支持的两种模式：
 *  - closed 环路：从起点出发遍历所有点，最后回到起点
 *  - open   开路：从起点出发遍历所有点，不回起点（可指定终点）
 */

import { createLogger } from '../logger.js';
import { AppError, wrapError } from '../errors.js';
import { calcRoute, inspectMatrix, UNREACHABLE } from './matrixUtils.js';
import { buildNearestNeighborRoute } from './nearestNeighbor.js';
import { improve2Opt } from './twoOpt.js';
import { improveOrOpt } from './orOpt.js';
import { perturb } from './perturb.js';
import { solveHeldKarp, EXACT_MAX_N } from './heldKarp.js';

const log = createLogger('tsp');

/**
 * 求解 TSP 路径
 *
 * @param {number[][]} matrix 距离矩阵（单位：米，null 表示不可达）
 * @param {object} options
 * @param {number[][]} [options.durationMatrix] 时长矩阵（单位：秒，来自高德真实路线规划）
 * @param {'closed'|'open'} [options.mode='closed'] 环路 / 开路
 * @param {number} [options.startIndex=0] 起点索引
 * @param {number|null} [options.endIndex=null] 终点索引（仅开路模式生效）
 * @param {number} [options.maxIterations=30] 单轮局部搜索的最大迭代
 * @param {'distance'|'duration'} [options.objective='duration'] 优化目标：
 *        'duration' 用真实用时矩阵求最短总耗时；'distance' 求最短总距离
 * @param {number} [options.ilsIterations=40] 迭代局部搜索的扰动重启次数
 * @param {string[]} [options.pointNames] 点位名称，用于日志与结果可读性
 * @returns {{order:number[], totalDistance:number, totalDuration:number, segments:Array, iterations:number, initialDistance:number, unreachableSegments:Array, exact:boolean, endCandidates:Array|null}}
 *          exact=true 表示 Held-Karp 动态规划全局最优（n ≤ 18）；endCandidates 仅自由终点时返回（按总用时升序）
 * @throws {AppError} ALG_001 点位不足 / ALG_002 矩阵非法 / ALG_003 求解失败
 */
export function solveTSP(matrix, options = {}) {
  const {
    durationMatrix = null,
    mode = 'closed',
    startIndex = 0,
    endIndex = null,
    maxIterations = 30,
    objective = 'duration',
    ilsIterations = 40,
    pointNames = []
  } = options;

  log.time('solveTSP');
  log.info(`开始求解：模式=${mode}，起点=${startIndex}，终点=${endIndex}`);

  try {
    // ---- 入参校验 ----
    if (!Array.isArray(matrix) || matrix.length < 2) {
      throw new AppError('ALG_001', {
        module: 'tsp',
        func: 'solveTSP',
        context: { size: matrix ? matrix.length : 0, mode }
      });
    }

    const n = matrix.length;
    if (matrix.some((row) => !Array.isArray(row) || row.length !== n)) {
      throw new AppError('ALG_002', {
        module: 'tsp',
        func: 'solveTSP',
        context: { n, badRows: matrix.filter((r) => !Array.isArray(r) || r.length !== n).length },
        message: '距离矩阵不是完整的方阵'
      });
    }

    if (startIndex < 0 || startIndex >= n) {
      throw new AppError('ALG_002', {
        module: 'tsp',
        func: 'solveTSP',
        context: { startIndex, n },
        message: `起点索引 ${startIndex} 超出范围（共 ${n} 个点）`
      });
    }

    if (endIndex !== null && (endIndex < 0 || endIndex >= n || endIndex === startIndex)) {
      throw new AppError('ALG_002', {
        module: 'tsp',
        func: 'solveTSP',
        context: { endIndex, startIndex, n },
        message: `终点索引 ${endIndex} 无效（不能等于起点或超出范围）`
      });
    }

    const isClosed = mode === 'closed';
    const fixedEnd = !isClosed && endIndex !== null;

    inspectMatrix(matrix);

    // 优化目标矩阵：默认用真实用时（来自高德逐段路线规划），可切换为距离
    const useDuration = objective === 'duration' && durationMatrix;
    const costMatrix = useDuration ? durationMatrix : matrix;
    if (useDuration) inspectMatrix(durationMatrix);

    // 初始解（最近邻）：仅作"较初始解优化"的对比基准（距离口径，米）
    const nnRoute = buildNearestNeighborRoute(costMatrix, {
      startIndex,
      endIndex: fixedEnd ? endIndex : null
    });
    const nnSettle = calcRoute(nnRoute, matrix, { closed: isClosed, durationMatrix });
    const initialDistance = nnSettle.distance;

    let route = null;
    let iterations = 0;
    let exact = false;
    let endCosts = null;

    // ---- 1. 精确求解：点位数 ≤ EXACT_MAX_N 时用 Held-Karp 动态规划求全局最优 ----
    if (n <= EXACT_MAX_N) {
      const hk = solveHeldKarp(costMatrix, {
        startIndex,
        endIndex: fixedEnd ? endIndex : null,
        mode: isClosed ? 'closed' : 'open'
      });
      if (hk.feasible) {
        route = hk.order;
        exact = true;
        endCosts = hk.endCosts;
        log.info(
          `Held-Karp 精确求解（n=${n}）：目标[${useDuration ? '用时' : '距离'}]全局最优 ` +
            (useDuration
              ? `${Math.round(hk.totalCost / 60)} 分钟`
              : `${(hk.totalCost / 1000).toFixed(2)} 公里`)
        );
      } else {
        log.warn('Held-Karp 无可行解（存在不可达组合），回退启发式近似');
      }
    } else {
      log.info(`点位数 ${n} 超过 ${EXACT_MAX_N}，使用启发式近似（最近邻 + 2-opt + ILS）`);
    }

    // ---- 2. 启发式回退：NN + 局部搜索 + 迭代局部搜索 ----
    if (!route) {
      const calcTotal = (r) => calcRoute(r, costMatrix, { closed: isClosed }).distance;

      const r0 = nnRoute.slice();
      log.info(
        `初始解（最近邻）优化目标[${useDuration ? '用时' : '距离'}]：` +
          (useDuration
            ? `${Math.round(calcTotal(r0) / 60)} 分钟`
            : `${(calcTotal(r0) / 1000).toFixed(2)} 公里`)
      );

      /** 局部搜索：2-opt + Or-opt 直到无改进 */
      const localSearch = (r) => {
        let rIter = 0;
        for (let k = 0; k < maxIterations; k++) {
          rIter++;
          const before = calcTotal(r);
          const r2 = improve2Opt(r, costMatrix, { closed: isClosed, fixedEnd });
          improveOrOpt(r, costMatrix, { calcTotal, fixedEnd });
          const after = calcTotal(r);
          if (!r2.improved && after >= before - 1e-6) break;
        }
        return r;
      };

      localSearch(r0);

      let best = r0.slice();
      let bestCost = calcTotal(best);

      const maxIls = useDuration && durationMatrix ? ilsIterations : Math.min(ilsIterations, 15);
      for (let it = 0; it < maxIls; it++) {
        const cand = localSearch(perturb(best, fixedEnd));
        const candCost = calcTotal(cand);
        if (candCost < bestCost - 1e-6) {
          best = cand.slice();
          bestCost = candCost;
          iterations++;
          log.debug(`ILS 第 ${it + 1} 次扰动有效，目标降至 ${bestCost.toFixed(0)}`);
        }
      }
      route = best;
    }

    // ---- 3. 结算 ----
    const result = calcRoute(route, matrix, {
      closed: isClosed,
      durationMatrix
    });

    const unreachableSegments = result.segments
      .filter((s) => s.distance === null || s.distance >= UNREACHABLE)
      .map((s) => ({
        from: pointNames[s.fromIndex] || `点${s.fromIndex + 1}`,
        to: pointNames[s.toIndex] || `点${s.toIndex + 1}`
      }));

    if (unreachableSegments.length > 0) {
      log.warn(`路径中存在 ${unreachableSegments.length} 段不可达`, unreachableSegments);
    }

    // 自由终点（Held-Karp）：把每个候选终点的费用顺序换算成距离/时长
    let endCandidates = null;
    if (exact && endCosts) {
      endCandidates = endCosts.map((e) => {
        const c = calcRoute(e.order, matrix, { closed: false, durationMatrix });
        return { endIndex: e.endIndex, totalDistance: c.distance, totalDuration: c.duration };
      });
    }

    const cost = log.timeEnd('solveTSP');
    log.info(
      `求解完成（${exact ? '动态规划精确解' : `启发式 ${iterations} 轮`}）：` +
        `总距离 ${(result.distance / 1000).toFixed(2)} 公里，` +
        `较初始解优化 ${((initialDistance - result.distance) / 1000).toFixed(2)} 公里，耗时 ${cost}ms`
    );

    return {
      order: route,
      totalDistance: result.distance,
      totalDuration: result.duration,
      segments: result.segments,
      iterations,
      initialDistance,
      unreachableSegments,
      objective: useDuration ? 'duration' : 'distance',
      exact,
      endCandidates
    };
  } catch (err) {
    throw wrapError(err, {
      code: err && err.code ? err.code : 'ALG_003',
      module: 'tsp',
      func: 'solveTSP',
      context: { mode, startIndex, endIndex }
    });
  }
}
