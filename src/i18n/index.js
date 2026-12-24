/**
 * i18n 运行时（唯一职责：语言状态、字典选择、插值、持久化）
 *
 * 设计：
 *   - 以「简体中文原文」作为消息键；界面文本由 DOM 适配层统一翻译（见 dom.js）
 *   - 支持 简体中文 / 繁體中文 / English / 日本語 / 한국어 / Español
 *   - 回退链：当前语言 → English → 中文原文
 *   - 语言偏好写入 localStorage，首次访问按浏览器语言自动识别
 */
import { ref } from 'vue';
import EN from './messages-en.js';
import JA from './messages-ja.js';
import KO from './messages-ko.js';
import ES from './messages-es.js';
import RU from './messages-ru.js';
import ZH_CN from './messages-zh-cn.js';
import ZH_TW from './messages-zh-tw.js';
import HTML from './messages-html.js';
import EXTRA from './messages-extra.js';
import LOG from './messages-log.js';

// 富文本块（html.*）并入各语言字典
Object.assign(ZH_CN, HTML['zh-CN']);
Object.assign(EN, HTML.en);
Object.assign(JA, HTML.ja);
Object.assign(KO, HTML.ko);
Object.assign(ES, HTML.es);
Object.assign(EN, EXTRA.en);
Object.assign(JA, EXTRA.ja);
Object.assign(KO, EXTRA.ko);
Object.assign(ES, EXTRA.es);
// 运行时日志 / 错误文案（与界面词条同样按语言独立文件维护）
Object.assign(EN, LOG.en);
Object.assign(JA, LOG.ja);
Object.assign(KO, LOG.ko);
Object.assign(ES, LOG.es);
Object.assign(RU, LOG.ru);

export const LANGS = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'zh-TW', label: '繁體中文' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'es', label: 'Español' },
  { code: 'ru', label: 'Русский' }
];

const STORAGE_KEY = 'mrp_lang';
const SUPPORTED = LANGS.map((l) => l.code);
export const DICTS = { 'zh-CN': ZH_CN, 'zh-TW': ZH_TW, en: EN, ja: JA, ko: KO, es: ES, ru: RU };

/* ---------- 键匹配：忽略空白差异（换行 / 缩进不影响命中） ---------- */
export function normKey(s) {
  return String(s).replace(/\s+/g, '');
}
const normCache = new WeakMap();
function normMap(dict) {
  if (!normCache.has(dict)) {
    const map = {};
    for (const k in dict) map[normKey(k)] = dict[k];
    normCache.set(dict, map);
  }
  return normCache.get(dict);
}
export function dictLookup(dict, text) {
  if (!dict) return undefined;
  if (dict[text] !== undefined) return dict[text];
  return normMap(dict)[normKey(text)];
}

function detectLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED.includes(saved)) return saved;
  } catch (e) {
    /* 隐私模式下读不到 localStorage，忽略 */
  }
  const nav = (typeof navigator !== 'undefined' && navigator.language) || 'zh-CN';
  const low = String(nav).toLowerCase();
  if (low.startsWith('zh')) return /tw|hk|mo|hant/.test(low) ? 'zh-TW' : 'zh-CN';
  if (low.startsWith('ja')) return 'ja';
  if (low.startsWith('ko')) return 'ko';
  if (low.startsWith('es')) return 'es';
  if (low.startsWith('ru')) return 'ru';
  if (low.startsWith('en')) return 'en';
  return 'zh-CN';
}

export const locale = ref(detectLang());

/** 切换语言并持久化；同时同步 <html lang>，并通知 DOM 适配层重译 */
export function setLocale(code) {
  if (!SUPPORTED.includes(code)) return;
  locale.value = code;
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch (e) {
    /* ignore */
  }
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('lang', code);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mrp:locale-changed', { detail: code }));
  }
}

/**
 * 取词条并插值。
 * @param {string} key 简体中文原文（或自定义键，如 html.banner）
 * @param {Object} [vars] 形如 {n: 3}，替换文案里的 {n}
 */
export function t(key, vars) {
  const code = locale.value;
  let text;
  if (code === 'zh-CN') {
    const v = dictLookup(ZH_CN, key);
    text = v !== undefined ? v : key;
  } else {
    const v = dictLookup(DICTS[code], key);
    const w = v !== undefined ? v : dictLookup(EN, key);
    text = w !== undefined ? w : key;
  }
  if (vars) {
    text = String(text).replace(/\{(\w+)\}/g, (m, name) =>
      vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : m
    );
  }
  return text;
}

/** 组件内统一入口 */
export function useI18n() {
  return { t, locale, setLocale, langs: LANGS };
}

if (typeof document !== 'undefined') {
  document.documentElement.setAttribute('lang', locale.value);
}
