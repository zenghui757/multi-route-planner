/**
 * logger.js —— 统一日志模块（唯一职责：记录与分发日志）
 *
 * 全项目所有模块通过 createLogger('<模块名>') 获取日志器，
 * 保证每条日志都带「模块名 + 级别 + 时间戳」，便于快速定位来源。
 *
 * 能力：
 *  - 分级输出（DEBUG / INFO / WARN / ERROR）
 *  - 内存环形缓冲（默认 500 条），供 UI 日志面板实时展示
 *  - 订阅机制，Vue 组件可响应式监听
 *  - 简易计时器（time / timeEnd），用于性能定位
 */

const LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
  SILENT: 4
};

const LEVEL_NAMES = ['DEBUG', 'INFO', 'WARN', 'ERROR'];

const CONSOLE_STYLE = {
  DEBUG: 'color:#8a8a9a;',
  INFO: 'color:#4a9eff;',
  WARN: 'color:#e0a458;',
  ERROR: 'color:#e24b4a;font-weight:bold;'
};

const MAX_LOGS = 500;

let currentLevel = LEVELS.DEBUG;
let sequence = 0;

/** 日志缓冲区（最新在后） */
const logs = [];

/** 订阅者：收到 (logs) 通知 */
const listeners = new Set();

/** 计时器暂存 */
const timers = new Map();

function nowText() {
  const d = new Date();
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

function notify() {
  listeners.forEach((fn) => {
    try {
      fn(logs);
    } catch (err) {
      // 订阅者自身异常不能影响日志系统
      console.error('[logger] 订阅者回调异常:', err);
    }
  });
}

/**
 * 写入一条日志
 * @param {string} level 级别名
 * @param {string} module 模块名
 * @param {*} message 主消息
 * @param {*} data 附加数据
 */
function write(level, module, message, data) {
  if (LEVELS[level] < currentLevel) return;

  const entry = {
    id: ++sequence,
    time: nowText(),
    level,
    module,
    message: typeof message === 'string' ? message : safeStringify(message),
    data: data
  };

  logs.push(entry);
  if (logs.length > MAX_LOGS) logs.shift();

  const prefix = `%c[${entry.time}][${level}][${module}]`;
  const style = CONSOLE_STYLE[level] || '';
  const args = [prefix, style, entry.message];
  if (data !== undefined) args.push(data);

  switch (level) {
    case 'ERROR':
      console.error(...args);
      break;
    case 'WARN':
      console.warn(...args);
      break;
    case 'INFO':
      console.info(...args);
      break;
    default:
      console.log(...args);
  }

  notify();
}

function safeStringify(obj) {
  try {
    return JSON.stringify(obj);
  } catch (e) {
    return String(obj);
  }
}

/**
 * 创建模块日志器
 * @param {string} module 模块名（建议用文件名，如 'distanceMatrix'）
 */
export function createLogger(module) {
  const m = module || 'unknown';
  return {
    debug: (msg, data) => write('DEBUG', m, msg, data),
    info: (msg, data) => write('INFO', m, msg, data),
    warn: (msg, data) => write('WARN', m, msg, data),
    error: (msg, data) => write('ERROR', m, msg, data),

    /** 开始计时 */
    time: (label) => {
      timers.set(`${m}:${label}`, performance.now());
    },
    /** 结束计时并输出耗时（毫秒） */
    timeEnd: (label) => {
      const key = `${m}:${label}`;
      const start = timers.get(key);
      if (start === undefined) {
        write('WARN', m, `计时器不存在: ${label}`);
        return null;
      }
      const cost = Math.round(performance.now() - start);
      timers.delete(key);
      write('DEBUG', m, `⏱ ${label} 耗时 ${cost}ms`);
      return cost;
    }
  };
}

/** 获取全部日志（返回内部数组引用，配合 subscribe 使用） */
export function getLogs() {
  return logs;
}

/** 清空日志 */
export function clearLogs() {
  logs.length = 0;
  notify();
}

/**
 * 订阅日志变化
 * @param {(logs:Array)=>void} fn
 * @returns {()=>void} 取消订阅
 */
export function subscribeLogs(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 设置全局日志级别 */
export function setLogLevel(levelName) {
  if (LEVELS[levelName] === undefined) {
    write('WARN', 'logger', `未知日志级别: ${levelName}`);
    return;
  }
  currentLevel = LEVELS[levelName];
  write('INFO', 'logger', `日志级别切换为 ${levelName}`);
}

export { LEVELS, LEVEL_NAMES };
