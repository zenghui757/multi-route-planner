/**
 * map/transitColors.js —— 路线与公交配色、地铁线路官方色查询（纯数据 + 纯函数）
 *
 * 从 mapRenderer.js 拆出：不依赖地图实例，可单独测试/复用。
 */
export const ROUTE_COLOR = {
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
export function metroShortName(name) {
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
export function transitLineColor(name, isMetro, city) {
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
export const TRANSIT_COLOR = {
  walk: '#9ca3af',
  bus: '#f59e0b',
  metro: '#3b82f6',
  board: '#22c55e',
  transfer: '#eab308',
  alight: '#ef4444'
};

/** 备选路线悬停预览高亮色 */
export const ALT_PREVIEW_COLOR = '#f97316';
