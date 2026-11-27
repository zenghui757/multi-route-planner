/**
 * format.js —— 展示格式化（唯一职责：把原始数据转成人类可读文本）
 */

import { createLogger } from './logger.js';

const log = createLogger('format');

/**
 * 距离格式化：小于 1000 米显示米，否则显示公里
 * @param {number|null} meters
 * @returns {string}
 */
export function formatDistance(meters) {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} 米`;
  return `${(meters / 1000).toFixed(2)} 公里`;
}

/**
 * 时长格式化
 * @param {number|null} seconds
 * @returns {string}
 */
export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  const s = Math.round(seconds);
  if (s < 60) return `${s} 秒`;

  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);

  if (hours > 0) {
    return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
  }
  return `${minutes} 分钟`;
}

/**
 * 时间戳转可读时间
 */
export function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * 解析批量粘贴的地址文本
 *
 * 支持（可混用）：换行、半/全角逗号、顿号、半/全角分号、Tab、竖线、全角空格
 * 额外清理：
 *  - 去除首尾引号（从 Excel/CSV 复制常见 "北京南站"）
 *  - 去除有序列表序号前缀（如 "1. " "2、" "3)"；"3.5公里" 这类小数不受影响）
 *  - 去除完全重复的地址（保留首个）
 *
 * @param {string} text 用户粘贴的原始文本
 * @returns {{list: string[], duplicates: string[]}} list 为清洗后的地址，duplicates 为被忽略的重复项
 */
export function parseAddressList(text) {
  const SEPARATOR = /[\n\r\t,，、;；|\u3000]+/;
  const SURROUNDING_QUOTES = /^["'“”‘’]+|["'“”‘’]+$/g;
  // 序号前缀：数字 + (.) 且紧跟字符不是数字（避免误伤 "3.5公里" 这类小数开头）
  const INDEX_PREFIX = /^\d+\s*[.、)）](?!\d)/;
  // 纯数字片段：序号被「、」这类既是分隔符又是序号点的符号拆出来后只剩数字（如 "2、天安门" → "2"）
  const PURE_INDEX = /^\d{1,4}$/;

  const seen = new Set();
  const list = [];
  const duplicates = [];

  String(text || '')
    .split(SEPARATOR)
    .forEach((raw) => {
      const item = raw.trim().replace(SURROUNDING_QUOTES, '').replace(INDEX_PREFIX, '').trim();
      if (!item || PURE_INDEX.test(item)) return;
      if (seen.has(item)) {
        duplicates.push(item);
        return;
      }
      seen.add(item);
      list.push(item);
    });

  return { list, duplicates };
}

/**
 * 生成 CSV 内容（用于导出结果）
 * @param {Array<string>} headers
 * @param {Array<Array>} rows
 */
export function toCSV(headers, rows) {
  const escape = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(escape).join(',')];
  rows.forEach((r) => lines.push(r.map(escape).join(',')));
  // 加 BOM 便于 Excel 正确识别 UTF-8
  return '﻿' + lines.join('\n');
}

/**
 * 触发浏览器下载
 */
export function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
  try {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    log.info(`文件已导出: ${filename}`);
  } catch (err) {
    log.error('导出文件失败', err && err.message);
    throw err;
  }
}
