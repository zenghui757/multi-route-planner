/**
 * perturb.js —— 路径扰动（唯一职责：为迭代局部搜索提供跳出局部最优的手段）
 *
 * 局部搜索（2-opt/Or-opt）容易卡在局部最优，用一次"大动作"打乱再重新搜索，
 * 往往能得到明显更优的解。这里实现经典的 double-bridge（4-opt 特例）。
 */

import { createLogger } from '../logger.js';

const log = createLogger('perturb');

/**
 * Double-bridge 扰动：把路径切成 4 段，重排为 A → C → B → D
 * 起点（下标 0）保持在首位不动；开路模式下末位（终点）也保持不动。
 *
 * @param {number[]} route 当前路径
 * @param {boolean} [fixedEnd=false] 末位是否为固定终点
 * @returns {number[]} 扰动后的新路径
 */
export function doubleBridge(route, fixedEnd = false) {
  const n = route.length;
  if (n < 5) return randomSwap(route, fixedEnd);

  // 可变动区间：[1, tail)
  const tail = fixedEnd ? n - 1 : n;
  const span = tail - 1; // 可重新排列的元素个数
  if (span < 4) return randomSwap(route, fixedEnd);

  // 在 1..tail 之间取 3 个切点，保证每段至少 1 个元素
  const cuts = sortedRandomCuts(span, 3);
  const a = 1 + cuts[0];
  const b = 1 + cuts[1];
  const c = 1 + cuts[2];

  const A = route.slice(0, a);
  const B = route.slice(a, b);
  const C = route.slice(b, c);
  const D = route.slice(c, tail);

  const out = A.concat(C, B, D);
  if (fixedEnd) out.push(route[n - 1]);

  return out;
}

/** 点数较少时的退化扰动：随机交换两个中间点 */
export function randomSwap(route, fixedEnd = false) {
  const out = route.slice();
  const tail = fixedEnd ? out.length - 1 : out.length;
  if (tail - 1 < 2) return out;

  const i = 1 + Math.floor(Math.random() * (tail - 1));
  let j = 1 + Math.floor(Math.random() * (tail - 1));
  if (i === j) j = 1 + ((j + 1 - 1) % (tail - 1));

  const tmp = out[i];
  out[i] = out[j];
  out[j] = tmp;
  return out;
}

/** 反转一段中间路径（另一种扰动） */
export function randomReverse(route, fixedEnd = false) {
  const out = route.slice();
  const tail = fixedEnd ? out.length - 1 : out.length;
  if (tail - 1 < 3) return out;

  const i = 1 + Math.floor(Math.random() * (tail - 2));
  const j = i + 1 + Math.floor(Math.random() * (tail - i - 1));
  let lo = i;
  let hi = Math.min(j, tail - 1);
  while (lo < hi) {
    const t = out[lo];
    out[lo] = out[hi];
    out[hi] = t;
    lo++;
    hi--;
  }
  return out;
}

/** 在 [0, span) 内取 count 个递增随机数 */
function sortedRandomCuts(span, count) {
  const picks = [];
  let guard = 0;
  while (picks.length < count && guard++ < 100) {
    const v = Math.floor(Math.random() * span);
    if (!picks.includes(v)) picks.push(v);
  }
  while (picks.length < count) {
    picks.push(Math.min(span - 1, picks.length));
  }
  return picks.sort((x, y) => x - y);
}

/** 随机选择一种扰动方式（保持多样性） */
export function perturb(route, fixedEnd = false) {
  const r = Math.random();
  if (r < 0.7) return doubleBridge(route, fixedEnd);
  if (r < 0.9) return randomReverse(route, fixedEnd);
  return randomSwap(route, fixedEnd);
}

export { log as perturbLog };
