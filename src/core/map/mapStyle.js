/**
 * map/mapStyle.js —— 高德底图样式表、主题/手动样式偏好（不依赖地图实例）
 */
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
