/**
 * mapRenderer.js —— 地图渲染（唯一职责：把点位与路线画到地图上）
 *
 * 只负责"画"，不负责业务判断：画什么顺序由调用方（求解结果）决定。
 *
 * 绘制策略：
 *  - 顺序路线（环路 / 开路）：用 AMap.Driving 带途经点规划，得到贴合真实道路的折线
 *  - 星型路线：以中心点为枢纽画多条辐射线，用 Polyline 直连（分支多，逐条规划太慢）
 */

import { createLogger } from './logger.js';
import { AppError, wrapError } from './errors.js';
import { getAMap } from './amapLoader.js';
import { getJSON } from './httpClient.js';
import { getSharedLimiter } from './rateLimiter.js';
import { get, AMAP_REST_BASE, TRAVEL_MODE } from './config.js';

const log = createLogger('mapRenderer');

/** 高德限流关键字（用于识别是否需要加长退避） */
const RATE_LIMIT_PATTERN = /CUQPS|EXCEED|QPS|10021|10003|10005/;

/**
 * 带限流与退避重试的路线接口请求
 *
 * 绘制阶段每段路线都要单独调一次接口，如果直接连续请求会稳定触发高德 QPS 限制
 * （infocode=10021 / CUQPS），失败后只能退化为两点直连——这正是之前星型路线
 * 出现直线的根因。这里复用全局限流器，并对限流错误做加长退避重试。
 *
 * @param {object} o
 * @param {string} o.url
 * @param {object} o.params
 * @param {(data:any)=>boolean} o.isOk 成功判定（v3 看 status，v4 看 errcode）
 * @param {(data:any)=>string} [o.errorInfo] 错误信息提取
 * @param {string} o.label 日志标签
 * @returns {Promise<object|null>} 成功返回数据，最终失败返回 null
 */
async function requestRoute({ url, params, isOk, errorInfo, label }) {
  const limiter = getSharedLimiter(get('requestIntervalMs'));
  const maxRetry = Math.max(2, Number(get('maxRetry')) || 2);
  let lastInfo = '';

  for (let attempt = 0; attempt <= maxRetry; attempt++) {
    let data = null;
    try {
      data = await limiter.execute(() => getJSON(url, params, { label, retry: 0 }));
    } catch (err) {
      lastInfo = (err && err.message) || String(err);
      log.warn(`${label} 请求异常：${lastInfo}`);
    }

    if (data && isOk(data)) return data;

    if (data) lastInfo = errorInfo ? errorInfo(data) : '无有效数据';

    if (attempt < maxRetry) {
      const isRateLimit = RATE_LIMIT_PATTERN.test(
        String(lastInfo) + String((data && (data.infocode || data.errcode)) || '')
      );
      const wait = isRateLimit ? 900 * (attempt + 1) : 400 * (attempt + 1);
      log.warn(`${label} 请求失败（${lastInfo}），${wait}ms 后重试 ${attempt + 1}/${maxRetry}`);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }

  log.error(`${label} 请求最终失败：${lastInfo}`);
  return null;
}

/** 途经点上限（高德 Driving 限制 16 个途经点） */
const MAX_WAYPOINTS = 16;

const COLOR = {
  route: '#3b82f6',
  routeReturn: '#93c5fd',
  star: '#10b981',
  start: '#22c55e',
  via: '#3b82f6',
  end: '#ef4444'
};

/** 地铁路线兜底色板（未收录的线路按名字哈希取色，保证同线路同色） */
const METRO_COLORS = [
  '#e60012', '#00833f', '#f2b700', '#006cb7', '#c7438b',
  '#009fae', '#009944', '#a19386', '#8fbe2f', '#6f4faa'
];

/**
 * 各地地铁线路官方标志色（线路名 → 颜色）
 *
 * 为什么需要这张表：高德公交换乘接口（v3/direction/transit/integrated）返回的
 * buslines 字段只有 name / type / polyline / departure_stop / arrival_stop / distance /
 * duration，**没有颜色字段**（官方文档字段表已逐项核对）。所以想让线路用官方标志色，
 * 只能本地按线路名映射。
 *
 * 线路名匹配用正则，兼容高德的多种写法：
 *   「地铁4号线大兴线(天宫院--安河桥北)」「地铁1号线八通线(苹果园--环球度假区)」
 *   「地铁10号线外环(车道沟--车道沟)」「地铁3号线(曹杨路--上海松江站)」
 * 匹配的是**线路号**，与"外环/内环/大兴线/八通线"等后缀无关（它们是同一条线的分支/贯通交路，
 * 颜色与主线一致，这也符合实际地铁图）。
 */
const METRO_LINE_COLORS = {
  北京: {
    1: '#C23A30', // 1号线 / 八通线（贯通运营，同色）
    2: '#004A9D',
    3: '#A33B85',
    4: '#008E9C', // 4号线 / 大兴线（贯通运营，同色）
    5: '#A6217F',
    6: '#D29700',
    7: '#F6C64B',
    8: '#009B6B',
    9: '#8DC73F',
    10: '#009DC7',
    11: '#EF7C00',
    12: '#9C6B4A',
    13: '#F9E300',
    14: '#D4A7A6',
    15: '#653278',
    16: '#8AC541',
    17: '#00A9A9',
    19: '#D2A6C8',
    亦庄线: '#E3679B',
    昌平线: '#D986BA',
    房山线: '#D86018',
    S1线: '#A8A8A8',
    首都机场线: '#A192B2',
    大兴机场线: '#0F4FA8',
    西郊线: '#D2232A',
    燕房线: '#D2232A'
  },
  上海: {
    1: '#E4002B',
    2: '#97D700',
    3: '#FFD100',
    4: '#5F259F',
    5: '#886EBA',
    6: '#D9027D',
    7: '#FF6900',
    8: '#00A3E0',
    9: '#71CCE7',
    10: '#C1A7E2',
    11: '#76232F',
    12: '#007B5F',
    13: '#EF95CF',
    14: '#827A04',
    15: '#BBA786',
    16: '#98D4BB',
    17: '#BC796F',
    18: '#D6A461',
    浦江线: '#B5B5B5',
    磁浮线: '#008B8B'
  },
  广州: {
    1: '#F3D03E',
    2: '#00629B',
    3: '#ECA154',
    4: '#00843D',
    5: '#CF0A2C',
    6: '#802F86',
    7: '#97D700',
    8: '#008C95',
    9: '#71CC98',
    13: '#8BC7A7',
    14: '#81312F',
    18: '#002E5F',
    21: '#201747',
    22: '#693B33',
    广佛线: '#C4D600',
    海珠有轨: '#0099CC',
    黄埔有轨: '#E5007F'
  },
  深圳: {
    1: '#00B140',
    2: '#B94700',
    3: '#00A9E0',
    4: '#E3242B',
    5: '#A05EB5',
    6: '#00A9E0',
    7: '#005A9C',
    8: '#F0B323',
    9: '#7A6058',
    10: '#F6A800',
    11: '#6E3C9E',
    12: '#A192B2',
    14: '#D4A017',
    16: '#6B9BD2',
    20: '#A3D8F4'
  },
  成都: {
    1: '#1B4E9B',
    2: '#E60012',
    3: '#F4A100',
    4: '#009B4C',
    5: '#8B4A9E',
    6: '#CE0037',
    7: '#62C6E8',
    8: '#005B94',
    9: '#F5A623',
    10: '#0072BC',
    17: '#F5B335',
    18: '#009FDA'
  },
  杭州: {
    1: '#E4002B',
    2: '#F7941D',
    3: '#BA9B37',
    4: '#68A644',
    5: '#8FA9C5',
    6: '#0057B8',
    7: '#A05EB5',
    8: '#00A0A0',
    9: '#C8553D',
    10: '#8FC31F',
    16: '#6CC8B6',
    19: '#4B2E83'
  },
  南京: {
    1: '#00539C',
    2: '#D2232A',
    3: '#00A650',
    4: '#C6AF90',
    5: '#F5C518',
    7: '#E8792C',
    10: '#C6A87C',
    S1: '#8CC63F',
    S3: '#B07AA1',
    S8: '#6B8E23'
  },
  武汉: {
    1: '#0057A8',
    2: '#E85E13',
    3: '#F0C200',
    4: '#007A33',
    5: '#8C4B9E',
    6: '#00A9B5',
    7: '#5B2C87',
    8: '#A8B400',
    11: '#E4002B',
    21: '#C4161C'
  },
  西安: {
    1: '#005BAC',
    2: '#E60012',
    3: '#F2A900',
    4: '#009B4C',
    5: '#00A0B0',
    6: '#6E4C9B',
    9: '#F5A623',
    14: '#009BBF'
  },
  重庆: {
    1: '#005BAA',
    2: '#00A650',
    3: '#F2A900',
    4: '#F5A623',
    5: '#7A2E8E',
    6: '#E60012',
    9: '#8C6EAF',
    10: '#F2B05E',
    环线: '#A05EB5'
  },
  天津: {
    1: '#E4002B',
    2: '#F5C518',
    3: '#00A0DF',
    4: '#00A650',
    5: '#8C4B9E',
    6: '#F26522',
    9: '#00857D'
  }
};

/** 城市别名 → METRO_LINE_COLORS 的键 */
const CITY_ALIASES = {
  北京市: '北京', 上海市: '上海', 广州市: '广州', 深圳市: '深圳',
  成都市: '成都', 杭州市: '杭州', 南京市: '南京', 武汉市: '武汉',
  西安市: '西安', 重庆市: '重庆', 天津市: '天津'
};

/**
 * 从高德线路名里抽出「线路号 / 线路标识」
 * 例："地铁4号线大兴线(天宫院--安河桥北)" → "4"
 *     "地铁10号线外环(车道沟--车道沟)"     → "10"
 *     "地铁1号线八通线(苹果园--环球度假区)" → "1"
 *     "地铁亦庄线(宋家庄--亦庄火车站)"      → "亦庄线"
 *     "地铁S1线(...)"                       → "S1"
 * @param {string} name
 * @returns {string} 线路号或线路名，取不到返回 ''
 */
function metroLineKey(name) {
  const s = String(name || '').trim();
  if (!s) return '';
  // 地铁N号线 —— 只取数字部分，忽略"大兴线/八通线/外环/内环"等前后缀
  const m = s.match(/地铁\s*(\d+)\s*号线/);
  if (m) return m[1];
  // 地铁S1线 / 地铁S3线
  const ms = s.match(/地铁\s*([Ss]\d+)\s*线/);
  if (ms) return ms[1].toUpperCase();
  // 地铁亦庄线 / 磁浮线 / 广佛线 / 环线 —— 取「地铁X线」里的 X
  const mn = s.match(/地铁\s*([^\s()（）]+?线)/);
  if (mn) return mn[1];
  // 兜底：括号前的名字（去掉"地铁"前缀）
  const bare = s.replace(/^地铁/, '').replace(/[（(].*$/, '').trim();
  return bare;
}

/** 展示用短名：去掉括号里的起讫站，避免气泡里字太长 */
function metroShortName(name) {
  return String(name || '').replace(/[（(][^）)]*[）)]/g, '').trim() || String(name || '');
}

/**
 * 取地铁线路的官方标志色
 * @param {string} name 高德返回的线路名，如"地铁4号线大兴线(天宫院--安河桥北)"
 * @param {string} city 城市名/adcode，可缺省（缺省时按线路号在全部城市里找唯一匹配）
 * @returns {string|null} 命中返回颜色，未命中返回 null（由调用方走哈希兜底）
 */
export function metroOfficialColor(name, city) {
  const key = metroLineKey(name);
  if (!key) return null;

  // 1. 指定城市时优先在该城市里找
  const c = CITY_ALIASES[String(city || '').trim()] || String(city || '').trim();
  if (c && METRO_LINE_COLORS[c] && METRO_LINE_COLORS[c][key]) {
    return METRO_LINE_COLORS[c][key];
  }

  // 2. 没给城市（或该城市没收录）：按线路号在所有城市里找，唯一命中才用
  const hits = [];
  Object.keys(METRO_LINE_COLORS).forEach((cityName) => {
    const color = METRO_LINE_COLORS[cityName][key];
    if (color) hits.push(color);
  });
  const uniq = Array.from(new Set(hits));
  if (uniq.length === 1) return uniq[0];

  // 3. 多城市同号但颜色不同 → 无法确定，交给哈希兜底
  return null;
}

/** 公交路线配色 */
const BUS_COLORS = [
  '#f97316', '#f59e0b', '#84cc16', '#14b8a6', '#06b6d4',
  '#6366f1', '#a855f7', '#ec4899', '#ef4444', '#22c55e'
];

/**
 * 按线路名稳定生成颜色：同一条线路始终同色
 *
 * 地铁优先用各地官方标志色（metroOfficialColor），未收录才回落到哈希取色。
 * @param {string} name 线路名（如"地铁4号线大兴线"）
 * @param {boolean} isMetro 是否地铁
 * @param {string} [city] 城市，用于精确定位地铁官方色
 */
function transitLineColor(name, isMetro, city) {
  if (isMetro) {
    const official = metroOfficialColor(name, city);
    if (official) return official;
  }
  const palette = isMetro ? METRO_COLORS : BUS_COLORS;
  const key = String(name || '');
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0;
  }
  return palette[h % palette.length];
}

/** 公交分段配色：步行/公交/地铁/上车站/换乘站/下车站 */
const TRANSIT_COLOR = {
  walk: '#9ca3af',
  bus: '#f59e0b',
  metro: '#3b82f6',
  board: '#22c55e',
  transfer: '#eab308',
  alight: '#ef4444'
};

/** 备选路线悬停预览高亮色 */
const ALT_PREVIEW_COLOR = '#f97316';

/**
 * 底图样式（高德官方内置样式，与官网/手机高德观感一致）
 *
 * 日间用 normal —— 高德官网默认样式：白底、路网清晰、POI 图标丰富、水系绿地为柔和浅色。
 *
 * 夜间用 dark（幻影黑）而非 darkblue（极夜蓝）：darkblue 的官方样式整体过暗，
 * 路网几乎不可见（仅次要道路有微弱轮廓），实测观感"糊成一片"，不适合作为规划底图；
 * dark 是真正可用的深色底图，路网层级清晰、POI 仍可辨认。
 * 备选：'amap://styles/blue'（靛青蓝）偏亮蓝调，如需可切换。
 */
export const MAP_STYLE = {
  LIGHT: 'amap://styles/normal',
  DARK: 'amap://styles/dark'
};

/** 全部可选底图样式（供界面切换比对用；name 为高德中文名） */
export const MAP_STYLE_OPTIONS = [
  { value: 'amap://styles/normal', name: '标准' },
  { value: 'amap://styles/dark', name: '幻影黑' },
  { value: 'amap://styles/darkblue', name: '极夜蓝' },
  { value: 'amap://styles/blue', name: '靛青蓝' },
  { value: 'amap://styles/light', name: '月光银' },
  { value: 'amap://styles/whitesmoke', name: '远山黛' },
  { value: 'amap://styles/grey', name: '雅士灰' },
  { value: 'amap://styles/fresh', name: '草色青' },
  { value: 'amap://styles/macaron', name: '马卡龙' }
];

/** 读取当前主题（html 上 light / dark class 决定），返回对应的底图样式 */
export function currentMapStyle() {
  const isLight =
    typeof document !== 'undefined' && document.documentElement.classList.contains('light');
  return isLight ? MAP_STYLE.LIGHT : MAP_STYLE.DARK;
}

/** 用户手动指定的底图样式（存 localStorage，覆盖主题默认）。
 *  用途：让用户能逐个试样式，找到顺眼的那个并记住。 */
const MAP_STYLE_KEY = 'mrp_map_style';

export function getManualMapStyle() {
  try {
    return localStorage.getItem(MAP_STYLE_KEY) || '';
  } catch (e) {
    return '';
  }
}

export function setManualMapStyle(style) {
  try {
    if (style) localStorage.setItem(MAP_STYLE_KEY, style);
    else localStorage.removeItem(MAP_STYLE_KEY);
  } catch (e) {
    /* 忽略存储异常 */
  }
}

export class MapRenderer {
  constructor() {
    this.map = null;
    this.markers = [];
    this.overlays = [];
    this.driving = null;
    /** 底图瓦片是否加载完成（高德 complete 事件） */
    this.tileComplete = false;
    /** 悬停路线时的共享气泡 */
    this.infoWindow = null;
    /** 顺序路线：步骤号 -> 该段线条（用于复选框显隐） */
    this.segmentLines = new Map();
    /** 驾车备选路线：步骤号 -> { lines, active }（lines 与高德返回的多方案一一对应） */
    this.segmentAlts = new Map();
    /** 地图编辑模式：开启后点击标记触发删除回调 */
    this.editMode = false;
    /** 编辑模式下点击标记的回调（由 MapView 注入，参数为点位索引） */
    this.onMarkerRemove = null;
    /** 实时路况图层（懒创建） */
    this.trafficLayer = null;
    /** 卫星图层（懒创建） */
    this._satelliteLayer = null;
    /** 卫星图上的路网图层（懒创建） */
    this._roadNetLayer = null;
    /** 当前底图模式：standard | satellite | satelliteRoad */
    this.baseLayerMode = 'standard';
    /** 是否 3D 视角 */
    this.is3D = false;
    /** 备选路线悬停预览中的线条 */
    this._previewLine = null;
    this._previewStep = null;
  }

  /**
   * 创建地图实例
   * @param {HTMLElement|string} container
   * @throws {AppError} AMAP_002
   */
  async init(container) {
    try {
      const AMap = await getAMap();
      this.AMap = AMap;
      this.container = typeof container === 'string' ? document.getElementById(container) : container;
      // 用户手动指定过样式就优先用它，否则跟随主题（日间 normal / 夜间 dark）
      const initialStyle = getManualMapStyle() || currentMapStyle();
      /**
       * viewMode 必须是 '3D'，否则俯仰角无效。
       *
       * 官方文档原文：pitch「俯仰角度，默认 0，最大值根据地图当前 zoom 级别不断增大，
       * **2D地图下无效**」；「开启 3D 地图视图效果，需要在 Map 初始化的时候给地图添加
       * viewMode:'3D' 属性」。也就是说 pitch 只能在『创建时』就切成 3D，运行时无法补开。
       *
       * 视觉上仍然是正俯视的平面地图（pitch=0、rotation=0），
       * 只有用户主动打开「3D 视角」开关后才倾斜，所以观感与原先的 2D 一致。
       */
      this.map = new AMap.Map(container, {
        zoom: 11,
        center: [116.397428, 39.90923], // 默认北京
        viewMode: '3D', // 必须为 3D，否则 setPitch 无效
        pitch: 0, // 初始正俯视
        rotation: 0,
        pitchEnable: false, // 不开启倾斜交互，由「3D 视角」开关接管
        rotateEnable: false,
        resizeEnable: true,
        mapStyle: initialStyle,
        // 保留高德官方默认的 POI / 道路 / 建筑标注，观感与官网一致
        // （不要关闭 showLabel 或 features，否则会退化成"素图"）
        features: ['bg', 'point', 'road', 'building'],
        showLabel: true
      });
      log.info('底图样式已应用', { mapStyle: initialStyle, manual: !!getManualMapStyle() });
      // complete 事件 = 底图瓦片加载完成（鉴权失败时不会触发，用于检测白名单问题）
      this.map.on('complete', () => {
        this.tileComplete = true;
        log.info('底图加载完成');
      });
      log.info('地图实例创建成功');
      // 开发调试钩子（生产构建不含）：浏览器控制台可访问 renderer 实例
      if (import.meta.env && import.meta.env.DEV) {
        window.__mapRenderer = this;
      }
      return this.map;
    } catch (err) {
      throw wrapError(err, {
        code: 'AMAP_002',
        module: 'mapRenderer',
        func: 'init'
      });
    }
  }

  /** 清空所有覆盖物（标记与线） */
  clear() {
    if (!this.map) return;
    this._clearPreview();
    this.markers.forEach((m) => this.map.remove(m));
    this.overlays.forEach((o) => this.map.remove(o));
    this.markers = [];
    this.overlays = [];
    if (this.driving) {
      this.driving.clear();
    }
    this._removeLegend();
    this._hideTip();
    this.segmentLines = new Map();
    this.segmentAlts = new Map();
    this.transitLines = [];
    log.debug('地图覆盖物已清空');
  }

  /**
   * 渲染点位标记
   * @param {Array} points [{lng, lat, name, role}]
   * @param {object} [options]
   * @param {number[]} [options.order] 访问顺序（点位索引数组），有则显示序号
   * @param {number} [options.startIndex]
   * @param {number} [options.endIndex]
   */
  renderPoints(points, options = {}) {
    if (!this.map) return;
    const { order = null, startIndex = 0, endIndex = null } = options;
    const AMap = this.AMap;

    // 清除旧标记
    this.markers.forEach((m) => this.map.remove(m));
    this.markers = [];

    // 计算每个点位在访问顺序中的位次
    const stepMap = new Map();
    if (order) {
      order.forEach((pointIndex, k) => stepMap.set(pointIndex, k));
    }

    points.forEach((p, i) => {
      if (!Number.isFinite(p.lng) || !Number.isFinite(p.lat)) {
        log.warn(`跳过无坐标点位: ${p.name}`);
        return;
      }

      let color = COLOR.via;
      let label = '';

      if (i === startIndex) {
        color = COLOR.start;
        label = '起';
      } else if (endIndex !== null && i === endIndex) {
        color = COLOR.end;
        label = '终';
      } else if (stepMap.has(i)) {
        label = String(stepMap.get(i));
      } else {
        label = String(i + 1);
      }

      const marker = new AMap.Marker({
        position: [p.lng, p.lat],
        content: buildMarkerHtml(label, color),
        offset: new AMap.Pixel(-14, -14),
        title: this.editMode ? `点击移除：${p.name || ''}` : p.name || '',
        zIndex: i === startIndex || i === endIndex ? 200 : 100
      });

      // 编辑模式下点击标记 = 删除该点位（回调由 MapView 注入）
      marker.on('click', () => {
        if (this.editMode && typeof this.onMarkerRemove === 'function') {
          log.debug(`编辑模式点击标记：${p.name}（索引 ${i}）`);
          this.onMarkerRemove(i);
        }
      });

      marker.setMap(this.map);
      this.markers.push(marker);
    });

    log.info(`已渲染 ${this.markers.length} 个点位标记`);
  }

  /**
   * 绘制顺序路线（环路 / 开路），贴合真实道路
   * @param {Array} points 全部点位
   * @param {number[]} order 访问顺序（点位索引数组）
   * @param {object} [options]
   * @param {boolean} [options.closed=false] 是否回到起点
   * @param {string} [options.travelMode='driving']
   */
  async drawSequentialRoute(points, order, options = {}) {
    if (!this.map || !order || order.length < 2) {
      log.warn('路线数据不足，跳过绘制');
      return;
    }
    const {
      closed = false,
      travelMode = 'driving',
      segments = null,
      visibleSteps = null,
      onProgress = null,
      details = null
    } = options;

    const path = order.map((i) => points[i]);
    if (closed) path.push(points[order[0]]); // 闭环补回起点

    const totalSegments = path.length - 1;
    log.info(`绘制顺序路线：${path.length} 个节点，模式 ${travelMode}，闭环=${closed}`);

    this.segmentLines = new Map();
    this.transitLines = [];

    let okCount = 0;
    let failCount = 0;

    // 逐段调用高德 API：每段独立一条线（真实用时/距离，且可单独控制显隐）
    for (let k = 0; k < totalSegments; k++) {
      const from = path[k];
      const to = path[k + 1];
      const seg = segments ? segments[k] : null;
      const step = k + 1;

      let line = null;
      if (travelMode === TRAVEL_MODE.TRANSIT) {
        line = await this.drawTransitSegment(from, to, null, { step, seg, details });
      } else {
        line = await this._drawRealSegment(from, to, travelMode, COLOR.route, seg, { step, details });
      }

      if (line) {
        this.segmentLines.set(step, line);
        // 未被勾选的步骤直接隐藏
        if (visibleSteps && !visibleSteps.has(step)) {
          this._setLinesVisible(line, false);
        }
        okCount++;
      } else {
        failCount++;
      }

      if (onProgress) onProgress(k + 1, totalSegments);
    }

    if (travelMode === TRAVEL_MODE.TRANSIT) this.addTransitLegend();
    log.info(`顺序路线绘制完成：成功 ${okCount} 段，失败 ${failCount} 段`);
    return { success: okCount > 0, okCount, failCount, details };
  }

  /**
   * 批量设置某段图形（线或线数组）的显隐
   * 公交段返回的是数组（多条线 + 站点标记），需逐个处理
   */
  _setLinesVisible(entry, visible) {
    if (!entry) return;
    const list = Array.isArray(entry) ? entry : [entry];
    list.forEach((o) => {
      if (o && typeof o.setMap === 'function') {
        o.setMap(visible ? this.map : null);
      }
    });
  }

  /**
   * 控制某一段路线在地图上的显示/隐藏（结果面板复选框用）
   * @param {number} step 步骤号（从 1 开始）
   * @param {boolean} visible
   */
  setSegmentVisible(step, visible) {
    const entry = this.segmentLines && this.segmentLines.get(step);
    if (!entry) return false;
    this._setLinesVisible(entry, visible);
    return true;
  }

  /** 批量设置所有段显隐 */
  setAllSegmentsVisible(visible) {
    if (!this.segmentLines) return;
    this.segmentLines.forEach((entry) => this._setLinesVisible(entry, visible));
  }

  /** 判断某段当前是否显示在地图上 */
  _isEntryVisible(entry) {
    if (!entry) return false;
    const list = Array.isArray(entry) ? entry : [entry];
    return list.some((o) => o && typeof o.getMap === 'function' && o.getMap());
  }

  /**
   * 设置地图编辑模式：开启后点击标记删除点位，光标变十字
   * @param {boolean} on
   */
  setEditMode(on) {
    this.editMode = !!on;
    if (this.map) {
      this.map.setDefaultCursor(this.editMode ? 'crosshair' : 'default');
    }
    // 标记悬停提示同步更新
    this.markers.forEach((m) => {
      if (!m._origTitle) m._origTitle = m.getTitle ? m.getTitle() || '' : '';
      if (typeof m.setTitle === 'function') {
        m.setTitle(this.editMode ? `点击移除：${m._origTitle}` : m._origTitle);
      }
    });
    log.debug(`编辑模式：${this.editMode ? '开' : '关'}`);
  }

  /**
   * 显示/隐藏实时路况图层（红色拥堵、黄色缓行、绿色畅通，类似手机高德）
   * @param {boolean} visible
   */
  setTrafficVisible(visible) {
    if (!this.map) return false;
    if (visible) {
      if (!this.trafficLayer) {
        this.trafficLayer = new this.AMap.TileLayer.Traffic({
          autoRefresh: true,
          opacity: 0.75
        });
        log.info('路况图层已创建');
      }
      this.trafficLayer.setMap(this.map);
    } else if (this.trafficLayer) {
      this.trafficLayer.setMap(null);
    }
    return true;
  }

  /**
   * 切换底图模式：标准 / 卫星 / 卫星+路网
   *
   * 说明：卫星图不是样式（mapStyle），而是**图层**（TileLayer），二者互不影响。
   * 卫星模式下需要额外叠一层 RoadNet 才能看到路名，否则只有纯影像。
   *
   * @param {'standard'|'satellite'|'satelliteRoad'} mode
   */
  setBaseLayerMode(mode) {
    if (!this.map) return false;
    const AMap = this.AMap;

    // 懒创建，避免用户不用卫星图时也加载瓦片
    if (!this._satelliteLayer) {
      this._satelliteLayer = new AMap.TileLayer.Satellite({ zIndex: 1 });
    }
    if (!this._roadNetLayer) {
      this._roadNetLayer = new AMap.TileLayer.RoadNet({ zIndex: 2 });
    }

    const wantSatellite = mode === 'satellite' || mode === 'satelliteRoad';
    const wantRoadNet = mode === 'satelliteRoad';

    this._satelliteLayer.setMap(wantSatellite ? this.map : null);
    this._roadNetLayer.setMap(wantRoadNet ? this.map : null);

    this.baseLayerMode = mode;
    log.info('底图模式已切换', { baseLayerMode: mode });
    return true;
  }

  /**
   * 切换 2D / 3D 视角
   *
   * 依赖 init 时传入的 viewMode:'3D'——2D 模式下 setPitch 不会生效。
   * setPitch(角度, immediately, duration)；角度范围 0~83。
   * setStatus 只控制交互开关（能否手动倾斜/旋转），不影响程序化设置。
   *
   * @param {boolean} enable3D
   * @returns {boolean} 是否切换成功
   */
  set3DMode(enable3D) {
    if (!this.map) return false;
    if (this.is3D === !!enable3D) return true;

    try {
      if (enable3D) {
        // 先放开交互，再抬高视角
        this.map.setStatus({ pitchEnable: true, rotateEnable: true });
        this.map.setPitch(50, false, 300);
      } else {
        this.map.setPitch(0, false, 300);
        this.map.setRotation(0, false, 300);
        // 关掉交互，避免用户在地图上手滑把视角又拧歪
        this.map.setStatus({ pitchEnable: false, rotateEnable: false });
      }
      this.is3D = !!enable3D;
      log.info(`视角已切换为 ${enable3D ? '3D' : '2D'}`, { pitch: enable3D ? 50 : 0 });
      return true;
    } catch (err) {
      log.warn('切换视角失败', err && err.message);
      return false;
    }
  }

  /** 清空所有底图相关图层（切样式/重绘时不残留） */
  clearBaseLayers() {
    if (this._satelliteLayer) {
      this._satelliteLayer.setMap(null);
      this._satelliteLayer = null;
    }
    if (this._roadNetLayer) {
      this._roadNetLayer.setMap(null);
      this._roadNetLayer = null;
    }
    this.baseLayerMode = 'standard';
  }

  /**
   * 切换某段选中的驾车备选路线（不重算，仅换显示的折线）
   * @param {number} step 步骤号
   * @param {number} index 备选方案索引（0=高德推荐）
   */
  setSegmentAlternative(step, index) {
    this._clearPreview(step);
    const alt = this.segmentAlts && this.segmentAlts.get(step);
    if (!alt || !alt.lines[index]) return false;
    const wasVisible = this._isEntryVisible(alt.lines[alt.active]);
    if (index !== alt.active) {
      this._setLinesVisible(alt.lines[alt.active], false);
      alt.active = index;
      this._setLinesVisible(alt.lines[index], wasVisible);
    }
    this.segmentLines.set(step, alt.lines[alt.active]);
    return true;
  }

  /**
   * 悬停预览某条备选路线：橙色加粗临时高亮显示（不改变选中状态）
   * 当前选中的路线悬停时同样高亮，便于在下拉中对照确认
   * @param {number} step
   * @param {number} index 备选索引
   */
  previewSegmentAlternative(step, index) {
    const alt = this.segmentAlts && this.segmentAlts.get(step);
    if (!alt) return;
    this._clearPreview();
    if (index < 0) return;
    const line = alt.lines[index];
    if (!line) return;
    const style = line._origStyle || { color: '#3b82f6', weight: 5 };
    line.setOptions({
      strokeColor: ALT_PREVIEW_COLOR,
      strokeWeight: style.weight + 4,
      strokeOpacity: 1,
      zIndex: 92
    });
    line.setMap(this.map);
    this._previewLine = line;
    this._previewStep = step;
    log.debug(`预览第 ${step} 段备选路线：方案 ${index + 1}`);
  }

  /** 清除悬停预览（step 省略时清除任意预览） */
  clearPreviewAlternative(step) {
    this._clearPreview(step);
  }

  _clearPreview(step) {
    if (!this._previewLine) return;
    if (step != null && this._previewStep !== step) return;
    const alt = this.segmentAlts && this.segmentAlts.get(this._previewStep);
    const isActive = !!(alt && alt.lines[alt.active] === this._previewLine);
    const style = this._previewLine._origStyle || { color: '#3b82f6', weight: 5 };
    try {
      this._previewLine.setOptions({
        strokeColor: style.color,
        strokeWeight: style.weight,
        strokeOpacity: 0.9,
        zIndex: 60
      });
      this._previewLine.setMap(isActive ? this.map : null);
    } catch (e) {
      /* 预览线条可能已被清空，忽略 */
    }
    this._previewLine = null;
    this._previewStep = null;
  }

  /**
   * 绘制星型路线（真实道路，不再是两点直连）
   * @param {Array} points 全部点位
   * @param {number} hubIndex 中心点索引
   * @param {Array<{index:number}>} items 目标点列表（已按距离排序）
   * @param {string} [travelMode='driving'] 出行方式
   */
  async drawStarRoutes(points, hubIndex, items, travelMode = 'driving', options = {}) {
    if (!this.map) return;
    const hub = points[hubIndex];
    if (!hub) return;
    // 兼容旧调用：第 5 个参数直接传 Set（可见步骤集合）
    const opts = options instanceof Set ? { visibleSteps: options } : options || {};
    const { visibleSteps = null, onProgress = null, details = null } = opts;

    this.segmentLines = new Map();
    this.transitLines = [];

    log.info(`绘制中心辐射路线：中心点 ${hub.name || hubIndex}，${items.length} 条分支，模式 ${travelMode}`);

    let okCount = 0;
    let failCount = 0;
    const total = items.length;

    // 每条分支逐段调用高德 API 画真实道路（公交走分段绘制，驾车/步行/骑行走单段规划）
    for (let k = 0; k < total; k++) {
      const item = items[k];
      const target = points[item.index];
      if (!target || !Number.isFinite(target.lng)) {
        if (onProgress) onProgress(k + 1, total);
        continue;
      }

      const step = k + 1;
      let line = null;
      if (travelMode === TRAVEL_MODE.TRANSIT) {
        line = await this.drawTransitSegment(hub, target, null, { step, seg: item, details });
      } else {
        line = await this._drawRealSegment(hub, target, travelMode, COLOR.star, item, { step, details });
      }

      if (line) {
        this.segmentLines.set(step, line);
        if (visibleSteps && !visibleSteps.has(step)) {
          this._setLinesVisible(line, false);
        }
        okCount++;
      } else {
        log.warn(`分支 ${hub.name} -> ${target.name} 真实路线绘制失败，已退化为直线`);
        failCount++;
      }

      if (onProgress) onProgress(k + 1, total);
    }

    if (travelMode === TRAVEL_MODE.TRANSIT) this.addTransitLegend();
    log.info(`中心辐射绘制完成：成功 ${okCount} 条，失败 ${failCount} 条`);
    return { success: okCount > 0, okCount, failCount, details };
  }

  /**
   * 画一条真实道路路线（REST 接口，线条自绘：带方向箭头与悬停高亮）
   * @returns {Promise<boolean>} 是否成功
   */
  async _drawRealSegment(from, to, travelMode, color, seg = null, opts = {}) {
    const distance = seg ? seg.distance : null;
    const duration = seg ? seg.duration : null;
    const step = opts.step || null;
    let tip = `${from.name || ''} → ${to.name || ''}`;
    if (step) tip = `第 ${step} 段 · ${tip}`;
    if (seg && seg.isReturn) tip = `${tip}（返回起点）`;
    if (Number.isFinite(distance)) {
      tip += ` · ${(distance / 1000).toFixed(2)} 公里`;
      if (Number.isFinite(duration) && duration > 0) {
        tip += ` · 约 ${Math.round(duration / 60)} 分钟`;
      }
    }

    try {
      const isRiding = travelMode === TRAVEL_MODE.RIDING;
      const isDriving = travelMode === TRAVEL_MODE.DRIVING;

      // 驾车优先走 v5：一次请求即返回多条备选路线（高德推荐 + 备选），失败回退 v3
      let altPaths = null; // [{ distance, duration, coords }]
      let steps = [];

      if (isDriving) {
        const d5 = await requestRoute({
          url: `${AMAP_REST_BASE}/v5/direction/driving`,
          params: {
            key: get('amapWebKey'),
            origin: `${from.lng},${from.lat}`,
            destination: `${to.lng},${to.lat}`,
            strategy: 32,
            alternative_route: 3,
            show_fields: 'cost,polyline,steps'
          },
          label: `segment-draw-v5:${step || '-'}`,
          isOk: (d) =>
            d && d.status === '1' && d.route && Array.isArray(d.route.paths) && d.route.paths.length > 0,
          errorInfo: (d) => `${d.info || ''}(${d.infocode || ''})`
        });
        if (d5) {
          altPaths = d5.route.paths
            .map((p) => ({
              distance: Number(p.distance) || 0,
              duration: Number(p.cost && p.cost.duration) || 0,
              coords: (p.steps || []).flatMap((st) => parsePolyline(st.polyline))
            }))
            .filter((a) => a.coords.length >= 2);
          if (altPaths.length === 0) altPaths = null;
          else steps = d5.route.paths[0].steps || [];
        }
      }

      if (!altPaths) {
        // 步行/骑行（或 v5 失败的驾车）：单方案接口
        const url = isRiding
          ? `${AMAP_REST_BASE}/v4/direction/bicycling`
          : `${AMAP_REST_BASE}/v3/direction/${travelMode}`;
        const params = {
          key: get('amapWebKey'),
          origin: `${from.lng},${from.lat}`,
          destination: `${to.lng},${to.lat}`,
          output: 'JSON'
        };
        if (!isRiding) params.strategy = 0;

        const data = await requestRoute({
          url,
          params,
          label: `segment-draw:${step || '-'}`,
          isOk: (d) => (isRiding ? d && d.errcode === 0 : d && d.status === '1'),
          errorInfo: (d) =>
            isRiding ? `${d.errmsg || ''}(${d.errcode})` : `${d.info || ''}(${d.infocode || ''})`
        });

        if (!data) {
          log.warn(`分段路线获取失败，改用直线: ${from.name} -> ${to.name}`);
          if (step && opts.details) {
            opts.details[step] = {
              travelMode,
              fallback: true,
              parts: [],
              totalDistance: distance,
              totalDuration: duration
            };
          }
          return this._drawPolyline([from, to], color, false, { title: `${tip}（直线示意）` });
        }

        steps = isRiding
          ? ((data.data && data.data.paths && data.data.paths[0] && data.data.paths[0].steps) || [])
          : ((data.route && data.route.paths && data.route.paths[0] && data.route.paths[0].steps) || []);
      }

      const coords = altPaths ? altPaths[0].coords : steps.flatMap((st) => parseStepPath(st));

      // 分段详情：逐步指令 + 距离/时长（结果面板展开后展示，类似手机版导航）
      if (step && opts.details) {
        opts.details[step] = {
          travelMode,
          fallback: false,
          totalDistance: distance,
          totalDuration: duration,
          parts: steps
            .map((st) => ({
              kind: travelMode,
              text: st.instruction || st.road || '',
              road: st.road || '',
              distance: Number(st.step_distance != null ? st.step_distance : st.distance) || 0,
              duration:
                Number(st.cost && st.cost.duration != null ? st.cost.duration : st.duration) || 0
            }))
            .filter((p) => p.text),
          // 驾车多备选路线（v5 返回多条时，结果面板提供下拉切换）
          alternatives:
            altPaths && altPaths.length > 1
              ? altPaths.map((a) => ({ distance: a.distance, duration: a.duration }))
              : null
        };
      }

      if (coords.length < 2) {
        return this._drawPolyline([from, to], color, false, { title: tip });
      }

      // 驾车多备选：预建全部方案折线（只显示选中那条），供下拉切换与悬停高亮
      if (altPaths && altPaths.length > 1) {
        const lines = altPaths.map((a, ai) =>
          this._makeLine(a.coords, {
            color,
            title: `${tip}（方案 ${ai + 1}：${(a.distance / 1000).toFixed(2)} 公里 · 约 ${Math.round(a.duration / 60)} 分钟）`,
            weight: 5
          })
        );
        lines.forEach((l) => l.setMap(null));
        lines[0].setMap(this.map); // 默认显示高德推荐方案
        this.segmentAlts.set(step, { lines, active: 0 });
        return lines[0];
      }
      return this._makeLine(coords, { color, title: tip, weight: 5 });
    } catch (err) {
      log.error(`分段路线绘制异常: ${from.name} -> ${to.name}`, err && err.message);
      if (step && opts.details) {
        opts.details[step] = {
          travelMode,
          fallback: true,
          parts: [],
          totalDistance: distance,
          totalDuration: duration
        };
      }
      return this._drawPolyline([from, to], color, false, { title: `${tip}（直线示意）` });
    }
  }

  /**
   * 公交模式顺序路线：逐段绘制（步行灰虚线 / 公交橙 / 地铁蓝 + 上下车换乘站点）
   */
  async _drawTransitSequential(path) {
    const city = get('transitCity') || '北京';
    log.info(`公交模式逐段绘制：${path.length} 个节点，城市 ${city}`);

    let okCount = 0;
    let failCount = 0;
    for (let k = 0; k < path.length - 1; k++) {
      const seg = await this.drawTransitSegment(path[k], path[k + 1], city);
      if (seg) okCount++;
      else failCount++;
    }

    this.addTransitLegend();
    log.info(`公交绘制完成：成功 ${okCount} 段，失败 ${failCount} 段`);
    return { success: okCount > 0, okCount, failCount };
  }

  /**
   * 绘制一段公交路线（含步行接驳），返回 {distance, duration} 或 null
   * 分色规则：步行=灰色虚线，公交=橙色，地铁=蓝色；
   * 站点：首段上车=绿色，末段下车=红色，中间上下车=黄色（换乘）
   */
  async drawTransitSegment(from, to, city, opts = {}) {
    const key = get('amapWebKey');
    const c = city || get('transitCity') || '北京';
    const seg = opts.seg || null;
    /** 本段绘制出的所有图形（线 + 站点标记），便于按段显隐 */
    const drawn = [];
    const step = opts.step || null;
    /** 详情分段：步行 / 乘车（地铁或公交），供结果面板展开展示 */
    const parts = [];
    try {
      const data = await requestRoute({
        url: `${AMAP_REST_BASE}/v3/direction/transit/integrated`,
        params: {
          key,
          origin: `${from.lng},${from.lat}`,
          destination: `${to.lng},${to.lat}`,
          city: c,
          strategy: 0,
          output: 'JSON'
        },
        label: `transit-draw:${step || '-'}`,
        isOk: (d) => d && d.status === '1',
        errorInfo: (d) => `${d.info || ''}(${d.infocode || ''})`
      });

      if (!data) {
        log.warn(`公交方案获取失败: ${from.name} -> ${to.name}`);
        if (step && opts.details) {
          opts.details[step] = { travelMode: TRAVEL_MODE.TRANSIT, fallback: true, parts: [] };
        }
        const fl = this._drawPolyline([from, to], TRANSIT_COLOR.walk, true, { title: seg && seg.isReturn ? '返回起点（无公交方案）' : '无公交方案' });
        return fl ? [fl] : null;
      }

      const transits = (data.route && data.route.transits) || [];
      if (transits.length === 0) {
        log.warn(`两站间无公交方案: ${from.name} -> ${to.name}`);
        if (step && opts.details) {
          opts.details[step] = { travelMode: TRAVEL_MODE.TRANSIT, fallback: true, parts: [] };
        }
        const fl = this._drawPolyline([from, to], TRANSIT_COLOR.walk, true, {
          title: `${from.name || ''} → ${to.name || ''}（无公交方案）`
        });
        return fl ? [fl] : null;
      }

      const transit = transits[0];
      const allBuslines = [];

      (transit.segments || []).forEach((seg) => {
        // 步行接驳：灰色虚线
        if (seg.walking && Array.isArray(seg.walking.steps)) {
          const walkDist = Number(seg.walking.distance) || 0;
          const walkDur = Number(seg.walking.duration) || 0;
          // 详情：步行段（到哪个站/多少米）
          const nextStop =
            seg.bus && seg.bus.buslines && seg.bus.buslines[0] && seg.bus.buslines[0].departure_stop;
          if (walkDist > 0) {
            parts.push({
              kind: 'walk',
              distance: walkDist,
              duration: walkDur,
              text: nextStop && nextStop.name ? `步行约 ${walkDist} 米至「${nextStop.name}」` : `步行约 ${walkDist} 米`
            });
          }
          seg.walking.steps.forEach((st) => {
            const coords = parsePolyline(st && st.polyline);
            if (coords.length >= 2) {
              const wl = this._drawTransitLine(
                coords,
                TRANSIT_COLOR.walk,
                true,
                `步行接驳${walkDist ? ` ${walkDist} 米` : ''}`
              );
              if (wl) drawn.push(wl);
            }
          });
        }
        // 乘车段收集
        if (seg.bus && Array.isArray(seg.bus.buslines)) {
          seg.bus.buslines.forEach((b) => allBuslines.push(b));
        }
      });

      // 乘车线 + 站点标注
      allBuslines.forEach((b, idx) => {
        const isMetro = /地铁|铁路|railway/i.test(b.type || '');
        const lineName = b.name || (isMetro ? '地铁' : '公交');

        /**
         * 乘车段折线：
         * 首选高德返回的 busline.polyline —— 这是沿真实道路/轨道的坐标串，
         * 直接画即可贴合道路；缺失时才退化为「上车站→途经站→下车站」连线
         * （退化结果会是直线，仅在接口未返回 polyline 的非正常情况下出现）。
         */
        const coords = parsePolyline(b.polyline);
        if (coords.length < 2) {
          const fallback = [];
          const push = (loc) => {
            const [lng, lat] = String(loc || '').split(',').map(Number);
            if (Number.isFinite(lng) && Number.isFinite(lat)) fallback.push([lng, lat]);
          };
          push(b.departure_stop && b.departure_stop.location);
          (b.via_stops || []).forEach((v) => push(v && v.location));
          push(b.arrival_stop && b.arrival_stop.location);
          if (fallback.length >= 2) {
            log.warn(
              `乘车段无 polyline，退化为站点连直线：${lineName} ${from.name || ''} → ${to.name || ''}（${fallback.length} 个站）`
            );
            coords.push(...fallback);
          }
        }

        if (coords.length >= 2) {
          const stopName = b.arrival_stop && b.arrival_stop.name;
          // 气泡里的线路名用短名（去掉括号里的起讫站），否则一行太长
          const tipName = isMetro ? metroShortName(lineName) : lineName;
          const segTip = `${tipName}${stopName ? ` · 下车: ${stopName}` : ''}${
            Number(b.distance) ? ` · ${Number(b.distance)} 米` : ''
          }`;
          const bl = this._drawTransitLine(
            coords,
            transitLineColor(lineName, isMetro, c),
            false,
            segTip
          );
          if (bl) drawn.push(bl);
        }

        // 详情：乘车段（线路 + 上下车站 + 途经站数）
        const viaCount = Number(b.via_num) || ((b.via_stops || []).length) || 0;
        parts.push({
          kind: isMetro ? 'metro' : 'bus',
          lineName,
          color: transitLineColor(lineName, isMetro, c),
          from: (b.departure_stop && b.departure_stop.name) || '',
          to: (b.arrival_stop && b.arrival_stop.name) || '',
          stopCount: viaCount,
          distance: Number(b.distance) || 0,
          duration: Number(b.duration) || 0,
          // 是否为换乘段（本段内第一条线路之后都是换乘）
          transfer: idx > 0
        });

        // 站点：首段上车绿色，末段下车红色，中间的上下车都是换乘（黄色）
        if (b.departure_stop) {
          const kind = idx === 0 ? 'board' : 'transfer';
          const m1 = this._addStopMarker(b.departure_stop, kind, lineName);
          if (m1) drawn.push(m1);
        }
        if (b.arrival_stop) {
          const kind = idx === allBuslines.length - 1 ? 'alight' : 'transfer';
          const m2 = this._addStopMarker(b.arrival_stop, kind, lineName);
          if (m2) drawn.push(m2);
        }
      });

      // 记录线路配色供图例使用
      allBuslines.forEach((b) => {
        const isMetro = /地铁|铁路|railway/i.test(b.type || '');
        this._rememberLine(b.name || (isMetro ? '地铁' : '公交'), isMetro, c);
      });

      // 汇总详情
      if (step && opts.details) {
        opts.details[step] = {
          travelMode: TRAVEL_MODE.TRANSIT,
          fallback: false,
          totalDistance: Number(transit.distance) || null,
          totalDuration: Number(transit.duration) || null,
          parts
        };
      }

      return drawn.length > 0 ? drawn : null;
    } catch (err) {
      log.error(`公交段绘制异常: ${from.name} -> ${to.name}`, err && err.message);
      if (step && opts.details) {
        opts.details[step] = { travelMode: TRAVEL_MODE.TRANSIT, fallback: true, parts: [] };
      }
      const fl = this._drawPolyline([from, to], TRANSIT_COLOR.walk, true);
      return fl ? [fl] : null;
    }
  }

  /**
   * 记住本次绘制出现过的线路（图例用）
   * 图例里地铁显示官方短名（去掉括号里的起讫站），避免文字过长
   */
  _rememberLine(name, isMetro, city) {
    if (!this.transitLines) this.transitLines = [];
    if (!this.transitLines.some((l) => l.name === name)) {
      this.transitLines.push({
        name: isMetro ? metroShortName(name) : name,
        color: transitLineColor(name, isMetro, city),
        metro: isMetro
      });
    }
  }

  /** 公交分段折线（coords 为 [lng,lat][]，带方向箭头与悬停） */
  _drawTransitLine(coords, color, dashed, title = '') {
    return this._makeLine(coords, { color, dashed, weight: dashed ? 4 : 6, title });
  }

  /** 公交站点小圆点标记（kind: board 上车 / alight 下车 / transfer 换乘） */
  _addStopMarker(stop, kind) {
    if (!stop || !stop.location) return;
    const [lng, lat] = String(stop.location).split(',').map(Number);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
    const AMap = this.AMap;
    const kindLabel = { board: '上车', alight: '下车', transfer: '换乘' }[kind] || '';
    const marker = new AMap.Marker({
      position: new AMap.LngLat(lng, lat),
      content: `<div style="width:10px;height:10px;border-radius:50%;background:${TRANSIT_COLOR[kind]};border:1.5px solid #fff;box-shadow:0 0 3px rgba(0,0,0,.4);"></div>`,
      offset: new AMap.Pixel(-5, -5),
      title: `${kindLabel}：${stop.name || ''}`,
      zIndex: 150
    });
    marker.setMap(this.map);
    this.markers.push(marker);
    return marker;
  }

  /** 公交图例（DOM 覆盖在地图容器上） */
  addTransitLegend() {
    if (!this.container) return;
    this._removeLegend();
    const swatch = (color) =>
      '<span style="display:inline-block;width:18px;height:3px;background:' + color +
      ';border-radius:2px;vertical-align:middle;margin-right:6px;"></span>';
    const swatchDash = (color) =>
      '<span style="display:inline-block;width:18px;height:0;border-top:3px dotted ' + color +
      ';vertical-align:middle;margin-right:6px;"></span>';
    const dot = (color) =>
      '<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:' + color +
      ';border:1px solid #fff;vertical-align:middle;margin-right:6px;"></span>';

    const isLight = document.documentElement.classList.contains('light');
    const div = document.createElement('div');
    div.style.cssText =
      'position:absolute;left:10px;bottom:34px;background:' +
      (isLight ? 'rgba(255,255,255,.92);color:#334155;' : 'rgba(15,23,42,.88);color:#e2e8f0;') +
      'font-size:11px;padding:8px 12px;border-radius:8px;z-index:200;line-height:2;pointer-events:none;box-shadow:0 1px 4px rgba(0,0,0,.15);';
    const items = [];
    if (this.transitLines && this.transitLines.length > 0) {
      this.transitLines.slice(0, 10).forEach((l) => {
        items.push(swatch(l.color) + (l.metro ? '' : '') + l.name);
      });
    } else {
      items.push(swatch(TRANSIT_COLOR.bus) + '公交', swatch(TRANSIT_COLOR.metro) + '地铁');
    }
    items.push(
      swatchDash(TRANSIT_COLOR.walk) + '步行接驳',
      dot(TRANSIT_COLOR.board) + '上车',
      dot(TRANSIT_COLOR.transfer) + '换乘',
      dot(TRANSIT_COLOR.alight) + '下车'
    );
    div.innerHTML = items.join('<br>');
    div.style.maxHeight = '260px';
    div.style.overflow = 'hidden';
    this.container.appendChild(div);
    this.legendEl = div;
    log.debug('公交图例已添加');
  }

  _removeLegend() {
    if (this.legendEl && this.legendEl.parentNode) {
      this.legendEl.parentNode.removeChild(this.legendEl);
    }
    this.legendEl = null;
  }

  /** 画折线（兼容 {lng,lat}[]，快速示意/退化用，同样带方向箭头与悬停） */
  _drawPolyline(pathPoints, color, dashed, opts = {}) {
    const coords = pathPoints.map((p) => [Number(p.lng), Number(p.lat)]);
    return this._makeLine(coords, {
      color,
      dashed,
      weight: 5,
      title: opts.title || ''
    });
  }

  /**
   * 统一线条创建：方向箭头（showDir）+ 鼠标悬停高亮 + 气泡提示
   * @param {Array<[number,number]>} coords [[lng,lat],...]
   * @param {object} opts { color, dashed, weight, title }
   */
  _makeLine(coords, opts = {}) {
    const AMap = this.AMap;
    const { color, dashed = false, weight = 5, title = '' } = opts;

    const path = coords.map(([lng, lat]) => new AMap.LngLat(lng, lat));
    const line = new AMap.Polyline({
      path,
      strokeColor: color,
      strokeWeight: weight,
      strokeOpacity: 0.9,
      strokeStyle: dashed ? 'dashed' : 'solid',
      lineJoin: 'round',
      lineCap: 'round',
      showDir: true, // 方向箭头
      zIndex: 60,
      cursor: 'pointer'
    });

    // 悬停高亮：加粗提亮 + 气泡显示线路信息
    line.on('mouseover', (e) => {
      line.setOptions({ strokeWeight: weight + 4, strokeOpacity: 1, zIndex: 95 });
      if (title && e && e.lnglat) {
        this._showTip(title, e.lnglat);
      }
    });
    line.on('mouseout', () => {
      line.setOptions({ strokeWeight: weight, strokeOpacity: 0.9, zIndex: 60 });
      this._hideTip();
    });

    line.setMap(this.map);
    line._origStyle = { color, weight }; // 备选预览高亮后恢复原样式用
    this.overlays.push(line);
    return line;
  }

  /**
   * 悬停气泡（共享实例，跟随鼠标位置）
   *
   * 注意：高德 InfoWindow 默认是**白底**容器，且不会跟随页面主题。
   * 之前内容里只写了字号/行高，没设背景和颜色 —— 夜间模式下文字继承页面
   * 的浅色（#e2e8f0 一类的"白字"），落在高德自己的白底上 → 白字白底看不见。
   * 所以这里必须把背景色和文字色**都显式写死**，与图例（_addTransitLegend）用同一套主题色。
   *
   * 另外高德在气泡外围还包了一层带 padding 的白底 div，
   * 只改内容 div 会露出一圈白边，所以同时把内容 div 铺满（负 margin）。
   */
  _showTip(text, lnglat) {
    const AMap = this.AMap;
    if (!this.infoWindow) {
      // isCustom 关掉高德默认的白底+阴影外观，完全由我们自己控制
      this.infoWindow = new AMap.InfoWindow({
        offset: new AMap.Pixel(0, -14),
        isCustom: false
      });
    }
    const isLight = document.documentElement.classList.contains('light');
    const bg = isLight ? 'rgba(255,255,255,.96)' : 'rgba(15,23,42,.94)';
    const fg = isLight ? '#1e293b' : '#f1f5f9';
    // 边框：日间浅灰、夜间稍亮的描边，保证在底图上能看出气泡边界
    const border = isLight ? 'rgba(148,163,184,.45)' : 'rgba(148,163,184,.35)';

    this.infoWindow.setContent(
      '<div style="' +
        'margin:-7px -9px;' + // 吃掉高德外层容器的默认 padding，避免露出白边
        'background:' + bg + ';' +
        'color:' + fg + ';' +
        'border:1px solid ' + border + ';' +
        'font-size:12px;line-height:1.5;padding:6px 9px;border-radius:6px;' +
        'white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.28);' +
        '">' +
        String(text).replace(/</g, '&lt;') +
        '</div>'
    );
    try {
      this.infoWindow.open(this.map, lnglat);
    } catch (e) {
      /* 坐标异常时忽略气泡，不影响高亮 */
    }
  }

  _hideTip() {
    if (this.infoWindow) {
      this.infoWindow.close();
    }
  }

  _clearDriving() {
    // 兼容保留：路线绘制已改用 REST 接口，无插件实例需要清理
    this.driving = null;
  }

  /** 自适应视野，让所有点位可见 */
  fitView(points) {
    if (!this.map || !points || points.length === 0) return;
    const valid = points.filter((p) => Number.isFinite(p.lng) && Number.isFinite(p.lat));
    if (valid.length === 0) return;

    if (valid.length === 1) {
      this.map.setCenter([valid[0].lng, valid[0].lat]);
      this.map.setZoom(14);
      return;
    }
    this.map.setFitView(null, false, [60, 60, 60, 60]);
    log.debug('视野已自适应');
  }

  /**
   * 切换底图样式（跟随主题切换时由 MapView 调用）
   * 若用户手动指定过样式，则主题切换不覆盖它。
   * @param {boolean} isLight 是否日间主题
   */
  applyTheme(isLight) {
    if (!this.map) return;
    const manual = getManualMapStyle();
    if (manual) {
      log.info('用户已手动指定底图样式，主题切换不覆盖', { mapStyle: manual });
      return;
    }
    const style = isLight ? MAP_STYLE.LIGHT : MAP_STYLE.DARK;
    this.setMapStyle(style);
  }

  /**
   * 直接设置底图样式（界面上的样式切换按钮调用）
   * @param {string} style 形如 amap://styles/normal
   * @param {boolean} [persist=true] 是否记住该选择
   */
  setMapStyle(style, persist = true) {
    if (!this.map || !style) return;
    try {
      this.map.setMapStyle(style);
      if (persist) setManualMapStyle(style);
      log.info('底图样式已切换', { mapStyle: style, persisted: persist });
    } catch (err) {
      log.warn('切换底图样式失败', err && err.message);
    }
  }

  /**
   * 注册地图点击事件（由 MapView 在 mount 后调用）
   * @param {(point:{lng:number, lat:number}) => void} cb
   */
  onClick(cb) {
    if (!this.map || typeof cb !== 'function') return;
    this.map.on('click', (e) => {
      const lng = e.lnglat.getLng();
      const lat = e.lnglat.getLat();
      log.debug(`地图被点击\uff1a${lng}, ${lat}`);
      cb({ lng, lat });
    });
  }

  /** 销毁地图 */
  destroy() {
    this.clear();
    if (this.map) {
      this.map.destroy();
      this.map = null;
      log.info('地图已销毁');
    }
  }
}

/**
 * 解析单个 step 的折线字段
 * v2.0 JS API 返回 LngLat 对象数组；字符串（"lng,lat;..."）也兼容（REST 格式）
 */
function parseStepPath(st) {
  const raw = st && (st.path || st.polyline);
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((pt) => {
        if (Array.isArray(pt)) return [Number(pt[0]), Number(pt[1])];
        if (pt && typeof pt.getLng === 'function') return [pt.getLng(), pt.getLat()];
        return [Number(pt.lng), Number(pt.lat)];
      })
      .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat));
  }
  return parsePolyline(raw);
}

/** 把 "lng,lat;lng,lat;..." 解析为 [[lng,lat],...] */
function parsePolyline(text) {
  return String(text || '')
    .split(';')
    .filter(Boolean)
    .map((pair) => {
      const [lng, lat] = pair.split(',').map(Number);
      return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null;
    })
    .filter(Boolean);
}

/** 生成标记点的 HTML（带序号的小圆点） */
function buildMarkerHtml(label, color) {
  return `<div style="
    width:28px;height:28px;border-radius:50%;
    background:${color};color:#fff;
    display:flex;align-items:center;justify-content:center;
    font-size:13px;font-weight:600;
    border:2px solid #fff;
    box-shadow:0 1px 4px rgba(0,0,0,.3);
  ">${label}</div>`;
}
