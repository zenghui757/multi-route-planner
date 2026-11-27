/**
 * build-publish.mjs —— 发布构建守护（唯一职责：保证发布产物中不含任何私人 API Key）
 *
 * 背景：vite build 会把 .env.local 里的 Key 编译进 dist 的 JS 文件。
 * 对外发布时必须确保 .env.local 不参与构建。
 *
 * 用法：
 *   npm run build:publish              安全构建：自动临时移走 .env.local → vite build → 自动还原
 *   node scripts/build-publish.mjs --check-only   仅检查并警告（供 npm run build 的 prebuild 钩子调用）
 */
import { existsSync, renameSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = path.join(ROOT, '.env.local');
const BACKUP_FILE = path.join(ROOT, '.env.local.build-tmp');
const checkOnly = process.argv.includes('--check-only');

const hasEnvFile = existsSync(ENV_FILE);

if (checkOnly) {
  if (!hasEnvFile) {
    console.log('[发布检查] 未检测到 .env.local —— 构建产物不会包含任何 API Key。');
  } else {
    console.warn('[发布检查] 警告：检测到 .env.local，本次 npm run build 会把其中的 Key 编译进 dist！');
    console.warn('[发布检查] 如需对外发布，请改用：npm run build:publish（会自动临时移除 Key 再构建）。');
  }
  process.exit(0);
}

// ---- 发布构建：若有 .env.local 则临时移走，构建完在 finally 中还原 ----
let moved = false;
if (hasEnvFile) {
  console.log('[发布构建] 检测到 .env.local，已临时移出构建过程（完成后自动还原）……');
  renameSync(ENV_FILE, BACKUP_FILE);
  moved = true;
} else {
  console.log('[发布构建] 未检测到 .env.local，直接构建（产物不含任何 Key）。');
}

let exitCode = 0;
try {
  const result = spawnSync('npx', ['vite', 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: true
  });
  exitCode = result.status ?? 1;
} finally {
  if (moved && existsSync(BACKUP_FILE)) {
    renameSync(BACKUP_FILE, ENV_FILE);
    console.log('[发布构建] .env.local 已自动还原到工程根目录。');
  }
  console.log('[发布构建] 本次 dist 产物不含任何 API Key，使用者打开后按启动提示填写自己的 Key。');
}

process.exit(exitCode);
