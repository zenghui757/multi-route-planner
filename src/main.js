/**
 * main.js —— 应用入口（唯一职责：创建应用、注册全局错误兜底）
 */

import { createApp } from 'vue';
import App from './App.vue';
import './styles/main.css';
import { createLogger } from './core/logger.js';
import { reportError, wrapError } from './core/errors.js';
import { startDomI18n } from './i18n/dom.js';

const log = createLogger('main');

/* 主题：挂载前恢复上次选择，避免闪烁；无记录时跟随系统（浅色为兜底） */
try {
  const savedTheme = localStorage.getItem('mrp_theme');
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = savedTheme === 'light' || savedTheme === 'dark'
    ? savedTheme
    : (prefersDark ? 'dark' : 'light');
  document.documentElement.classList.add(theme);
} catch (e) {
  document.documentElement.classList.add('light');
}

log.info('应用启动中…');

const app = createApp(App);

/**
 * 全局兜底：任何未被业务代码捕获的异常，都进入统一的错误管理，
 * 保证界面上一定能看到「是什么错、在哪错的」。
 */
window.addEventListener('error', (event) => {
  reportError(
    wrapError(event.error || event.message, {
      code: 'UI_001',
      module: 'window',
      func: 'onerror',
      context: { message: event.message, source: event.filename, line: event.lineno }
    })
  );
});

window.addEventListener('unhandledrejection', (event) => {
  reportError(
    wrapError(event.reason, {
      code: 'UI_001',
      module: 'window',
      func: 'unhandledrejection'
    })
  );
});

/**
 * Vue 组件内未捕获的错误
 */
app.config.errorHandler = (err, instance, info) => {
  reportError(
    wrapError(err, {
      code: 'UI_001',
      module: instance && instance.$options ? instance.$options.name || 'component' : 'component',
      func: 'renderOrLifecycle',
      context: { info }
    })
  );
};

app.config.warnHandler = (msg, instance, trace) => {
  log.warn(`Vue 警告: ${msg}`, { trace });
};

app.mount('#app');

/* 多语言：挂载后把整页按当前语言翻译，并跟随 Vue 的后续更新 */
startDomI18n();

log.info('应用已挂载');
