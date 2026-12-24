/**
 * usePlanner.js —— 规划流程编排（唯一职责：串起「点位 → 距离矩阵 → 求解 → 结果」）
 *
 * 界面组件只消费这里暴露的状态与方法，不直接调用底层模块，
 * 这样流程变更时只需改这一处。
 */

import { reactive, computed } from 'vue';
import { createLogger } from '../core/logger.js';
import { reportError, wrapError, AppError } from '../core/errors.js';
import { batchGeocode, geocode } from '../core/geocoder.js';
import { parseAddressList, formatDistance, formatDuration } from '../core/format.js';
import { buildDistanceMatrix } from '../core/distanceMatrix.js';
import { pushHistory } from '../core/planHistory.js';
import { solveTSP } from '../core/solver/tsp.js';
import { solveStar } from '../core/solver/star.js';
import { PLANNER_MODE, STAR_DIRECTION, TRAVEL_MODE, get } from '../core/config.js';
import { t } from '../i18n/index.js';

const log = createLogger('usePlanner');

/** 内置示例点位（北京，坐标已内置，无需联网解析即可体验） */
const DEMO_POINTS = [
  { name: '北京南站', address: '北京南站', lng: 116.378517, lat: 39.865246 },
  { name: '天安门', address: '天安门', lng: 116.397499, lat: 39.908722 },
  { name: '中关村', address: '中关村', lng: 116.316529, lat: 39.984725 },
  { name: '五道口', address: '五道口', lng: 116.337594, lat: 39.992806 },
  { name: '望京SOHO', address: '望京SOHO', lng: 116.478086, lat: 39.996348 },
  { name: '鸟巢', address: '国家体育场(鸟巢)', lng: 116.3968, lat: 39.9933 }
];

let idSeed = 1;

const state = reactive({
  /** 点位列表：{id, name, address, lng, lat} */
  points: [],
  /** 规划模式：star / closed / open */
  mode: PLANNER_MODE.CLOSED,
  /** 出行方式 */
  travelMode: TRAVEL_MODE.DRIVING,
  /** 星型方向 */
  starDirection: STAR_DIRECTION.ONE_TO_MANY,
  /** 起点索引（顺序路线）或中心点索引（星型） */
  startIndex: 0,
  /** 终点索引（仅开路模式，null 表示自由终点） */
  endIndex: null,

  // 运行状态
  planning: false,
  progress: { done: 0, total: 0, stage: '' },
  result: null,
  lastError: null,
  /**
   * 结果面板中被勾选、需要显示在地图上的步骤号（从 1 开始），空数组表示全部隐藏
   */
  selectedSteps: [],
  /**
   * 绘制阶段的进度（规划完成后还要逐段调接口画真实路线）
   * { done, total, stage }
   */
  drawProgress: { done: 0, total: 0, stage: '' },
  /**
   * 每段的路线详情（结果面板展开后展示换乘/步行/驾车逐步信息）
   * 结构：{ [step]: { travelMode, fallback, totalDistance, totalDuration, parts: [...] } }
   */
  segmentDetails: {},
  /** 绘制结果：成功/失败段数，用于提示是否有段退化为直线 */
  drawSummary: null,
  /**
   * 地图编辑模式：开启后点击地图才能新增点位、点击标记删除点位
   * （防止误触地图导致已规划路径消失）
   */
  editMode: false,
  /**
   * 驾车备选路线选择：{ [step]: pathIndex }，缺省 0（高德推荐方案）
   */
  altSelections: {}
});

/** 是否处于星型模式 */
const isStarMode = computed(() => state.mode === PLANNER_MODE.STAR);
/** 是否有足够点位 */
const canPlan = computed(() => state.points.length >= 2 && !state.planning);

/**
 * 添加一个点位
 * @param {{name?:string, address?:string, lng?:number, lat?:number}} p
 */
function addPoint(p) {
  const point = {
    id: idSeed++,
    name: p.name || p.address || `点位${state.points.length + 1}`,
    address: p.address || p.name || '',
    lng: Number.isFinite(p.lng) ? p.lng : null,
    lat: Number.isFinite(p.lat) ? p.lat : null
  };
  state.points.push(point);
  log.info(`新增点位: ${point.name}`, { lng: point.lng, lat: point.lat });
  return point;
}

/** 删除点位 */
function removePoint(id) {
  const idx = state.points.findIndex((p) => p.id === id);
  if (idx === -1) return;
  const [removed] = state.points.splice(idx, 1);
  log.info(`删除点位: ${removed.name}`);

  // 修正索引，避免指向已删除位置
  if (state.startIndex >= state.points.length) state.startIndex = 0;
  if (state.endIndex !== null) {
    if (state.endIndex === idx) state.endIndex = null;
    else if (state.endIndex > idx) state.endIndex--;
  }
}

/**
 * 修改单个点位（名称/地址）。
 * 若修改后名称能解析到新坐标，则更新坐标（让「改地点」真正生效）；
 * 解析失败则保留原坐标，仅更新文字标签。
 * @param {number} id
 * @param {{name?:string, address?:string}} patch
 */
async function updatePoint(id, patch) {
  const p = state.points.find((x) => x.id === id);
  if (!p) return;
  if (typeof patch.name === 'string' && patch.name.trim()) p.name = patch.name.trim();
  if (typeof patch.address === 'string') p.address = patch.address;
  log.info(`修改点位: ${p.name}`);

  // 重新地理编码，解析新坐标（失败则保留原坐标）
  try {
    const geo = await geocode(p.name);
    if (geo && Number.isFinite(geo.lng) && Number.isFinite(geo.lat)) {
      p.lng = geo.lng;
      p.lat = geo.lat;
      log.info('修改后重新解析坐标成功', { lng: p.lng, lat: p.lat });
    } else {
      log.warn('修改后地理编码无结果，保留原坐标');
    }
  } catch (e) {
    log.warn('修改后地理编码失败，保留原坐标', e && e.message);
  }
}

/** 清空全部点位 */
function clearPoints() {
  const n = state.points.length;
  state.result = null;
  state.startIndex = 0;
  state.endIndex = null;
  state.points = [];
  log.info(`已清空 ${n} 个点位`);
}

/** 加载示例数据 */
function loadDemo() {
  clearPoints();
  // name 仅用于界面显示，按当前语言本地化；address 保持中文原文（供地理编码/路线检索）
  DEMO_POINTS.forEach((p) => addPoint({ ...p, name: t(p.name) }));
  state.startIndex = 0;
  state.endIndex = null;
  log.info(`已加载 ${DEMO_POINTS.length} 个示例点位`);
}

/** 批量粘贴文本解析（支持换行/逗号/顿号/分号/Tab/竖线等分隔符混用） */
function addPointsFromText(text) {
  const { list, duplicates } = parseAddressList(text);

  log.info(`从文本解析到 ${list.length} 个地址`);
  if (duplicates.length > 0) {
    log.warn(`已忽略 ${duplicates.length} 个重复地址：${duplicates.slice(0, 5).join('、')}`);
  }
  list.forEach((line) => addPoint({ name: line, address: line }));
  return list.length;
}

/**
 * 主流程：执行规划
 * @returns {Promise<object|null>}
 */
async function plan() {
  if (state.planning) {
    log.warn('已有规划任务在执行，忽略本次请求');
    return null;
  }

  state.planning = true;
  state.lastError = null;
  state.result = null;
  state.progress = { done: 0, total: 0, stage: '准备中' };
  state.altSelections = {};

  log.time('plan');
  log.info('===== 开始规划 =====', {
    模式: state.mode,
    出行方式: state.travelMode,
    点位数: state.points.length
  });

  try {
    // ---- 步骤 1：校验 ----
    if (state.points.length < 2) {
      throw new AppError('ALG_001', {
        module: 'usePlanner',
        func: 'plan',
        context: { count: state.points.length }
      });
    }

    const maxPoints = get('maxPoints');
    if (state.points.length > maxPoints) {
      throw new AppError('DIST_004', {
        module: 'usePlanner',
        func: 'plan',
        context: { count: state.points.length, maxPoints }
      });
    }

    // ---- 步骤 2：补全缺失坐标（地理编码）----
    state.progress = { done: 0, total: 0, stage: '解析地址' };
    const needGeocode = state.points.filter((p) => !Number.isFinite(p.lng) || !Number.isFinite(p.lat));

    if (needGeocode.length > 0) {
      log.info(`有 ${needGeocode.length} 个点位需要地理编码`);
      const { success, failed } = await batchGeocode(
        needGeocode.map((p) => p.address || p.name),
        {
          onProgress: (done, total) => {
            state.progress = { done, total, stage: '解析地址' };
          }
        }
      );

      // 回填坐标
      success.forEach((geo, k) => {
        const target = needGeocode[k];
        if (target) {
          target.lng = geo.lng;
          target.lat = geo.lat;
          if (!target.name || target.name === target.address) target.name = geo.formattedAddress;
        }
      });

      if (failed.length > 0) {
        throw new AppError('GEO_004', {
          module: 'usePlanner',
          func: 'plan',
          context: {
            failed: failed.map((f) => f.address),
            reasons: failed.map((f) => f.error)
          },
          message: `${failed.length} 个地址解析失败：${failed.map((f) => f.address).join('、')}`
        });
      }
    } else {
      log.debug('所有点位已有坐标，跳过地理编码');
    }

    // ---- 步骤 3：构建距离矩阵 ----
    state.progress = { done: 0, total: state.points.length, stage: '计算距离矩阵' };
    const points = state.points.map((p) => ({
      lng: p.lng,
      lat: p.lat,
      name: p.name
    }));
    const names = state.points.map((p) => p.name);

    const dm = await buildDistanceMatrix(points, state.travelMode, {
      onProgress: (done, total) => {
        state.progress = { done, total, stage: '计算距离矩阵' };
      }
    });

    // ---- 步骤 4：求解 ----
    state.progress = { done: 0, total: 0, stage: '求解最优路径' };
    let result;

    if (state.mode === PLANNER_MODE.STAR) {
      result = solveStar(dm.matrix, {
        durationMatrix: dm.durationMatrix,
        hubIndex: state.startIndex,
        direction: state.starDirection,
        pointNames: names
      });
      result.type = 'star';
    } else {
      const isClosed = state.mode === PLANNER_MODE.CLOSED;
      if (isClosed) {
        result = solveTSP(dm.matrix, {
          durationMatrix: dm.durationMatrix,
          mode: 'closed',
          startIndex: state.startIndex,
          endIndex: null,
          pointNames: names
        });
        result.type = 'closed';
      } else if (state.endIndex !== null) {
        result = solveTSP(dm.matrix, {
          durationMatrix: dm.durationMatrix,
          mode: 'open',
          startIndex: state.startIndex,
          endIndex: state.endIndex,
          pointNames: names
        });
        result.type = 'open';
      } else {
        // 单程路线：不指定终点 → 一次求解即得全部候选终点的最优费用
        // （n ≤ 18 时为 Held-Karp 精确解，endCandidates 按总用时升序）
        result = solveTSP(dm.matrix, {
          durationMatrix: dm.durationMatrix,
          mode: 'open',
          startIndex: state.startIndex,
          endIndex: null,
          pointNames: names
        });
        result.type = 'open';

        const cands = result.endCandidates || [];
        if (cands.length === 0) {
          throw new AppError('ALG_001', {
            module: 'usePlanner',
            func: 'plan',
            context: { pointCount: points.length },
            message: '单程路线至少需要起点之外的一个可达点位'
          });
        }
        const best = cands[0];
        state.endIndex = best.endIndex; // 回填，徽标/下拉/地图渲染自然联动
        result.autoEnd = true;
        result.autoEndName = names[best.endIndex];
        log.info(
          `单程路线未指定终点，已自动选择总用时最短的「${result.autoEndName}」` +
            `（${(best.totalDistance / 1000).toFixed(2)} 公里 / 约 ${Math.round(best.totalDuration / 60)} 分钟，` +
            `对比 ${cands.length} 个候选${result.exact ? '，动态规划精确解' : '，启发式近似'}）`
        );
      }
    }

    // 补充通用信息
    result.pointNames = names;
    result.travelMode = state.travelMode;
    result.fromCache = dm.fromCache;
    result.unreachableAll = dm.unreachable;

    state.result = result;
    // 默认全部勾选（顺序路线按段，星型按目标点）
    state.selectedSteps = (result.segments || result.items || []).map((_, i) => i + 1);
    state.progress = { done: 1, total: 1, stage: '完成' };

    const cost = log.timeEnd('plan');
    log.info(`===== 规划完成，总耗时 ${cost}ms =====`);

    // ---- 会话内记录本次规划（关闭网页自动清零），供「历史」面板恢复 ----
    try {
      pushHistory({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        time: Date.now(),
        mode: state.mode,
        travelMode: state.travelMode,
        starDirection: state.starDirection,
        startIndex: state.startIndex,
        endIndex: state.endIndex,
        pointCount: state.points.length,
        summary: `${formatDistance(result.totalDistance)} · ${formatDuration(result.totalDuration)}`,
        points: JSON.parse(JSON.stringify(state.points)),
        result: JSON.parse(JSON.stringify(result))
      });
    } catch (histErr) {
      log.warn('规划历史记录失败（不影响本次结果）', histErr && histErr.message);
    }

    return result;
  } catch (err) {
    const appErr = wrapError(err, {
      module: 'usePlanner',
      func: 'plan',
      context: { mode: state.mode, pointCount: state.points.length }
    });
    state.lastError = {
      code: appErr.code,
      location: appErr.location,
      message: appErr.getUserMessage(),
      detail: appErr.toString()
    };
    reportError(appErr);
    return null;
  } finally {
    state.planning = false;
  }
}

/** 重置结果 */
function resetResult() {
  state.result = null;
  state.selectedSteps = [];
  state.lastError = null;
  state.segmentDetails = {};
  state.drawSummary = null;
  state.drawProgress = { done: 0, total: 0, stage: '' };
  state.altSelections = {};
  log.debug('结果已重置');
}

/** 更新绘制阶段进度（由 MapView 在逐段绘制时上报） */
function setDrawProgress(done, total, stage = '绘制路线') {
  state.drawProgress = { done, total, stage };
}

/** 写入各段路线详情（由 MapView 在绘制完成后回传） */
function setSegmentDetails(details) {
  state.segmentDetails = details || {};
  log.debug(`已写入 ${Object.keys(state.segmentDetails).length} 段路线详情`);
}

/** 记录绘制结果（成功/失败段数），用于提示退化为直线的情况 */
function setDrawSummary(summary) {
  state.drawSummary = summary;
  if (summary && summary.failCount > 0) {
    log.warn(`有 ${summary.failCount} 段路线获取失败，地图上以直线示意`);
  }
}

/** 勾选/取消勾选某个步骤（控制地图显隐） */
function toggleStep(step) {
  const idx = state.selectedSteps.indexOf(step);
  if (idx === -1) state.selectedSteps.push(step);
  else state.selectedSteps.splice(idx, 1);
  log.debug(`步骤 ${step} 勾选状态：${idx === -1 ? '显示' : '隐藏'}`);
}

/** 全选 / 全部隐藏 */
function setAllSteps(visible) {
  const all = (state.result && (state.result.segments || state.result.items)) || [];
  state.selectedSteps = visible ? all.map((_, i) => i + 1) : [];
  log.debug(`${visible ? '全选' : '全部隐藏'}（${state.selectedSteps.length} 项）`);
}

/** 判断某步骤是否被勾选 */
function isStepSelected(step) {
  return state.selectedSteps.includes(step);
}

/** 切换地图编辑模式（开启后才能点图加点 / 点标记删点） */
function toggleEditMode() {
  state.editMode = !state.editMode;
  log.info(`地图编辑模式：${state.editMode ? '开启（点击地图加点，点击标记删点）' : '关闭'}`);
  return state.editMode;
}

/** 记录某段选中的驾车备选方案（0=高德推荐） */
function setAltSelection(step, pathIndex) {
  state.altSelections[step] = pathIndex;
  log.debug(`第 ${step} 段选中备选路线：方案 ${pathIndex + 1}`);
}

export function usePlanner() {
  return {
    state,
    isStarMode,
    canPlan,
    addPoint,
    removePoint,
    updatePoint,
    clearPoints,
    loadDemo,
    addPointsFromText,
    plan,
    resetResult,
    toggleStep,
    setAllSteps,
    isStepSelected,
    setDrawProgress,
    setSegmentDetails,
    setDrawSummary,
    toggleEditMode,
    setAltSelection
  };
}
