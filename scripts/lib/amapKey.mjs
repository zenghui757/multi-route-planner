/**
 * amapKey.mjs —— 测试/探测脚本的 Key 读取工具（唯一职责：从 .env.local 读 Key）
 *
 * 项目内不硬编码任何真实 Key。脚本需要真实 Key 时从这里读：
 *   import { requireWebKey } from './lib/amapKey.mjs';
 *   const KEY = requireWebKey();
 *
 * .env.local 缺失时给出指引并退出（提示按「api-key-config/填写说明.md」配置）。
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** 从项目根目录 .env.local 读取指定配置项（读不到返回空字符串） */
export function readEnvKey(name) {
  const file = path.join(ROOT, '.env.local');
  if (!existsSync(file)) return '';
  const line = readFileSync(file, 'utf-8')
    .split(/\r?\n/)
    .find((l) => l.trim().startsWith(name + '='));
  return line ? line.split('=').slice(1).join('=').trim() : '';
}

/** 取高德 Web 服务 Key；缺失时打印配置指引并退出（exit 1） */
export function requireWebKey() {
  const key = readEnvKey('VITE_AMAP_WEB_KEY');
  if (!key) {
    console.error('[Key 缺失] 未在项目根目录 .env.local 中找到 VITE_AMAP_WEB_KEY。');
    console.error('[Key 缺失] 请按「api-key-config/填写说明.md」配置后重试。');
    console.error('[Key 缺失] （浏览器端在设置面板填的 Key 存于 localStorage，Node 脚本读不到，文件方式二者通用）');
    process.exit(1);
  }
  return key;
}
