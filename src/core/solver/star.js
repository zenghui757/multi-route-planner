/**
 * star.js —— 星型路径（唯一职责：一对多 / 多对一的距离查询与排序）
 *
 * 星型不是 TSP：它不排访问顺序，而是「以某个中心点为枢纽，分别到其余各点」的辐射状结构。
 * 因此本模块只需要读取距离矩阵的一行 / 一列，无需任何优化算法。
 *
 * 两种方向：
 *  - oneToMany 同起点多终点：读取矩阵第 hubIndex 行
 *  - manyToOne 多起点同终点：读取矩阵第 hubIndex 列
 */

import { createLogger } from '../logger.js';
import { AppError, wrapError } from '../errors.js';
import { dist, UNREACHABLE } from './matrixUtils.js';

const log = createLogger('star');

/**
 * 计算星型路径
 *
 * @param {number[][]} matrix 距离矩阵（米）
 * @param {object} options
 * @param {number[][]} [options.durationMatrix] 时长矩阵（秒）
 * @param {number} [options.hubIndex=0] 中心点索引
 * @param {'oneToMany'|'manyToOne'} [options.direction='oneToMany']
 * @param {string[]} [options.pointNames] 点位名称
 * @returns {{hubIndex:number, direction:string, items:Array, totalDistance:number, maxDistance:number, unreachable:Array}}
 * @throws {AppError} ALG_002 矩阵非法 / ALG_003 计算失败
 */
export function solveStar(matrix, options = {}) {
  const {
    durationMatrix = null,
    hubIndex = 0,
    direction = 'oneToMany',
    pointNames = []
  } = options;

  log.time('solveStar');
  log.info(`计算星型路径：中心点=${hubIndex}，方向=${direction}`);

  try {
    const n = matrix ? matrix.length : 0;
    if (n < 2) {
      throw new AppError('ALG_001', {
        module: 'star',
        func: 'solveStar',
        context: { n },
        message: '星型路径至少需要 2 个点位（1 个中心点 + 至少 1 个目标点）'
      });
    }

    if (hubIndex < 0 || hubIndex >= n) {
      throw new AppError('ALG_002', {
        module: 'star',
        func: 'solveStar',
        context: { hubIndex, n },
        message: `中心点索引 ${hubIndex} 超出范围（共 ${n} 个点）`
      });
    }

    const oneToMany = direction !== 'manyToOne';
    const items = [];
    const unreachable = [];

    for (let j = 0; j < n; j++) {
      if (j === hubIndex) continue;

      // 同起点多终点：中心 -> 目标，读行
      // 多起点同终点：目标 -> 中心，读列
      const d = oneToMany ? dist(matrix, hubIndex, j) : dist(matrix, j, hubIndex);
      const t = durationMatrix
        ? oneToMany
          ? dist(durationMatrix, hubIndex, j)
          : dist(durationMatrix, j, hubIndex)
        : 0;

      const reachable = d < UNREACHABLE;

      items.push({
        index: j,
        name: pointNames[j] || `点${j + 1}`,
        distance: reachable ? d : null,
        duration: reachable && t < UNREACHABLE ? t : null,
        reachable
      });

      if (!reachable) {
        unreachable.push({
          index: j,
          name: pointNames[j] || `点${j + 1}`
        });
      }
    }

    // 可达的点按距离升序，不可达的排在最后
    items.sort((a, b) => {
      if (!a.reachable && !b.reachable) return 0;
      if (!a.reachable) return 1;
      if (!b.reachable) return -1;
      return a.distance - b.distance;
    });

    const reachableItems = items.filter((i) => i.reachable);
    const totalDistance = reachableItems.reduce((sum, i) => sum + i.distance, 0);
    const maxDistance = reachableItems.length
      ? reachableItems[reachableItems.length - 1].distance
      : 0;

    if (unreachable.length > 0) {
      log.warn(`星型路径中有 ${unreachable.length} 个点不可达`, unreachable);
    }

    const cost = log.timeEnd('solveStar');
    log.info(
      `星型计算完成：${items.length} 个目标点，单程合计 ${(totalDistance / 1000).toFixed(2)} 公里，` +
        `最远 ${(maxDistance / 1000).toFixed(2)} 公里，耗时 ${cost}ms`
    );

    return {
      hubIndex,
      direction: oneToMany ? 'oneToMany' : 'manyToOne',
      items,
      totalDistance,
      maxDistance,
      unreachable
    };
  } catch (err) {
    throw wrapError(err, {
      code: err && err.code ? err.code : 'ALG_003',
      module: 'star',
      func: 'solveStar',
      context: { hubIndex, direction }
    });
  }
}
