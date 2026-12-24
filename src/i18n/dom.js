/**
 * i18n DOM 适配层：
 *   把已渲染界面的文本节点 / 占位符 / title / aria-label 按字典就地翻译。
 *
 * 为什么不在每处模板里写 t()：界面文案分布在 8 个 Vue 组件与多个核心模块的
 * 提示语里，逐条改写侵入大、容易漏。这里以「简体中文原文」为键，在渲染后
 * 统一翻译，并用 MutationObserver 跟随后续的响应式更新（Vue 重新写入中文原文时
 * 会再次翻译）。
 *
 * 规则：
 *   - 只处理包含中日韩字符的文本节点与 title / placeholder / aria-label
 *   - 文本节点按「去掉首尾空白后的整段」命中词条，比较时忽略全部空白差异
 *   - 带数字插值的句子由 PATTERNS 规则处理（如 “6 个点位”）
 *   - data-i18n-skip 子树（语言下拉、代码块等）不翻译
 */
import { locale, t, dictLookup, DICTS } from './index.js';

const ATTRS = ['title', 'placeholder', 'aria-label'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE']);
/** 这些标签只翻译属性（placeholder 等），不翻译内部文本 */
const ATTR_ONLY_TAGS = new Set(['TEXTAREA']);
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;

/** 带变量的句子：整句（空白已剥离）匹配后转成带占位符的词条 */
const PATTERNS = [
  [/^(\d+)个点位$/, (m) => t('个点位', { n: m[1] })],
  [/^(\d+)个点$/, (m) => t('{n} 个点', { n: m[1] })],
  [/^第(\d+)个点$/, (m) => t('点{n}', { n: m[1] })],
  [/^地图：(.+)$/, (m) => t('地图：{name}', { name: lookup(m[1]) })],
  [
    /^请求间隔用于规避高德接口的QPS限制，默认(\d+)ms。$/,
    (m) => t('请求间隔用于规避高德接口的 QPS 限制，默认 {n}ms。', { n: m[1] })
  ],
  [/^相比初始解优化(.+?)（(\d+)轮迭代）$/, (m) => t('相比初始解优化 {d}（{n} 轮迭代）', { d: m[1], n: m[2] })],
  [/^有(\d+)段路线接口未返回，地图上以直线示意（可稍后重新规划）$/, (m) => t('有 {n} 段路线接口未返回，地图上以直线示意（可稍后重新规划）', { n: m[1] })],
  [/^有(\d+)对点位之间无可用路线，相关距离已按不可达处理$/, (m) => t('有 {n} 对点位之间无可用路线，相关距离已按不可达处理', { n: m[1] })],
  [/^终点未指定，已自动选择总用时最短的「(.+?)」（已对比全部候选终点）$/, (m) => t('终点未指定，已自动选择总用时最短的「{name}」（已对比全部候选终点）', { name: m[1] })],
  [/^按距离排序（(.+)）$/, (m) => t('按距离排序（{dir}）', { dir: lookup(m[1]) })],
  [/^最优顺序（(.+)）$/, (m) => t('最优顺序（{mode}）', { mode: lookup(m[1]) })],
  [/^方案(\d+)$/, (m) => t('方案 {n}', { n: m[1] })],
  [/^步行(.+)$/, (m) => t('步行 {d}', { d: m[1] })],
  [/^(\d+)站$/, (m) => t('{n} 站', { n: m[1] })]
];

function strip(s) {
  return String(s).replace(/\s+/g, '');
}

function lookup(text) {
  const code = locale.value;
  const n = strip(text);
  const v = dictLookup(DICTS[code], text);
  if (v !== undefined) return v;
  if (code === 'zh-CN') return text;
  const en = dictLookup(DICTS.en, text);
  if (en !== undefined) return en;
  for (const [re, fn] of PATTERNS) {
    const m = n.match(re);
    if (m) return fn(m);
  }
  return text;
}

function hasSkipAncestor(el) {
  let p = el;
  while (p && p.nodeType === 1) {
    if (p.hasAttribute && p.hasAttribute('data-i18n-skip')) return true;
    if (SKIP_TAGS.has(p.tagName)) return true;
    p = p.parentNode;
  }
  return false;
}

function translateNodeText(node) {
  const parent = node.parentNode;
  if (!parent || parent.nodeType !== 1) return;
  if (ATTR_ONLY_TAGS.has(parent.tagName) || hasSkipAncestor(parent)) return;

  if (node.__i18nOut !== undefined && node.nodeValue !== node.__i18nOut) {
    node.__i18nSrc = node.nodeValue;
    node.__i18nOut = undefined;
  }
  const src = node.__i18nSrc !== undefined ? node.__i18nSrc : node.nodeValue;
  if (src == null) return;
  const parts = String(src).match(/^(\s*)([\s\S]*?)(\s*)$/);
  const lead = parts[1];
  const core = parts[2];
  const tail = parts[3];
  if (!core) return;
  if (!CJK.test(core)) {
    if (node.__i18nOut !== undefined && node.nodeValue !== src) node.__i18nOut = undefined;
    return;
  }
  node.__i18nSrc = src;
  const out = lookup(core);
  const finalText = lead + out + tail;
  node.__i18nOut = finalText;
  if (node.nodeValue !== finalText) node.nodeValue = finalText;
}

function translateAttr(el, name) {
  let val = el.getAttribute(name);
  if (val == null) return;
  if (!el.__i18nAttrs) el.__i18nAttrs = {};
  const store = el.__i18nAttrs;
  const outKey = name + '_out';
  if (store[outKey] !== undefined && val !== store[outKey]) {
    store[name] = val;
    delete store[outKey];
  }
  const src = store[name] !== undefined ? store[name] : val;
  if (!CJK.test(src)) return;
  store[name] = src;
  const out = lookup(src);
  store[outKey] = out;
  if (val !== out) el.setAttribute(name, out);
}

function walk(root) {
  if (!root || root.nodeType !== 1) return;
  if (hasSkipAncestor(root)) return;

  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const p = node.parentNode;
      return p && p.nodeType === 1 && !ATTR_ONLY_TAGS.has(p.tagName) && !hasSkipAncestor(p)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT;
    }
  });
  let n;
  while ((n = tw.nextNode())) translateNodeText(n);

  const withAttrs = [];
  if (root.matches && root.matches('[title],[placeholder],[aria-label]')) withAttrs.push(root);
  if (root.querySelectorAll) {
    const list = root.querySelectorAll('[title],[placeholder],[aria-label]');
    for (let i = 0; i < list.length; i++) withAttrs.push(list[i]);
  }
  for (const el of withAttrs) {
    if (hasSkipAncestor(el)) continue;
    for (const a of ATTRS) if (el.hasAttribute(a)) translateAttr(el, a);
  }
}

/** 重新翻译整页（切换语言时调用） */
export function retranslateAll() {
  if (typeof document !== 'undefined' && document.body) walk(document.body);
}

let observer = null;
let scheduled = false;

function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    if (!document.body) return;
    walk(document.body);
  });
}

/** 挂载：首次翻译 + 监听 DOM 变化 + 监听语言切换事件 */
export function startDomI18n() {
  if (typeof document === 'undefined') return;
  retranslateAll();
  if (observer) return;
  observer = new MutationObserver((mutations) => {
    let need = false;
    for (const m of mutations) {
      if (m.type === 'childList' || m.type === 'characterData') { need = true; break; }
      if (m.type === 'attributes' && ATTRS.includes(m.attributeName)) { need = true; break; }
    }
    if (need) schedule();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS
  });
  window.addEventListener('mrp:locale-changed', retranslateAll);
}
