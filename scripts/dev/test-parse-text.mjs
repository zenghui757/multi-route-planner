/**
 * parseAddressList 单元测试（无需网络/浏览器）
 * 运行：node scripts/test-parse-text.mjs
 */
import { parseAddressList } from '../../src/core/format.js';

let passed = 0, failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) { passed++; console.log('  ✅ ' + name + (detail ? ' — ' + detail : '')); }
  else { failed++; console.log('  ❌ ' + name + (detail ? ' — ' + detail : '')); }
};

// 1. 顿号分隔
let r = parseAddressList('北京南站、天安门、中关村');
check('顿号分隔', r.list.join('|') === '北京南站|天安门|中关村', r.list.join('|'));

// 2. 多种分隔符混用
r = parseAddressList('北京南站，天安门;中关村；五道口|鸟巢\n望京SOHO');
check('逗号/分号(全半角)/竖线/换行混用', r.list.length === 6, r.list.join('|'));

// 3. Tab 分隔（Excel 粘贴）
r = parseAddressList('北京南站\t天安门\t中关村');
check('Tab 分隔', r.list.length === 3, r.list.join('|'));

// 4. 全角空格分隔
r = parseAddressList('北京南站　天安门');
check('全角空格分隔', r.list.length === 2, r.list.join('|'));

// 5. 引号包裹（Excel/CSV 复制）
r = parseAddressList('"北京南站","天安门"');
check('去引号', r.list.join('|') === '北京南站|天安门', r.list.join('|'));

// 6. 序号前缀（多行常见）
r = parseAddressList('1. 北京南站\n2、天安门\n3)中关村');
check('去序号前缀', r.list.join('|') === '北京南站|天安门|中关村', r.list.join('|'));

// 7. 小数地址不受序号清理影响
r = parseAddressList('3.5公里处、天安门');
check('小数开头不误伤', r.list.join('|') === '3.5公里处|天安门', r.list.join('|'));

// 8. 重复地址去重
r = parseAddressList('天安门、天安门、北京南站');
check('重复去重', r.list.join('|') === '天安门|北京南站' && r.duplicates.length === 1, `list=${r.list.join('|')} dup=${r.duplicates.length}`);

// 9. 空片段 / 空文本
r = parseAddressList('北京南站、、，；\n\n天安门');
check('跳过空片段', r.list.length === 2, r.list.join('|'));
r = parseAddressList('');
check('空文本返回空', r.list.length === 0 && r.duplicates.length === 0);

// 10. null / undefined 安全
r = parseAddressList(null);
check('null 安全', r.list.length === 0);

// 11. 单地址（无分隔符）
r = parseAddressList('国家体育场(鸟巢)');
check('单地址保留括号', r.list.join('|') === '国家体育场(鸟巢)', r.list.join('|'));

console.log('\n结果：通过', passed, '失败', failed);
process.exit(failed > 0 ? 1 : 0);
