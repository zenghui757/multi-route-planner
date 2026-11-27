/**
 * llmClient.js —— 大模型客户端（唯一职责：与 OpenAI 兼容接口通信）
 *
 * 只负责通信与错误归类，不关心业务语义，也不解析工具调用的具体内容。
 * 支持任意 OpenAI 兼容服务（DeepSeek / 通义 / 智谱 / Kimi 等），
 * 只需在设置里改 Base URL 与模型名。
 */

import { createLogger } from '../logger.js';
import { AppError, wrapError } from '../errors.js';
import { request } from '../httpClient.js';
import { get } from '../config.js';

const log = createLogger('llmClient');

/**
 * 发起一轮对话
 *
 * @param {Array<{role:string, content:string, tool_calls?:Array, tool_call_id?:string, name?:string}>} messages
 * @param {object} [options]
 * @param {Array} [options.tools] 工具定义（OpenAI function calling 格式）
 * @param {string|object} [options.tool_choice='auto']
 * @param {number} [options.temperature=0.3]
 * @param {number} [options.maxTokens=2000]
 * @returns {Promise<{content:string, toolCalls:Array, raw:object, usage:object}>}
 * @throws {AppError} LLM_001 未配置 / LLM_002 请求失败 / LLM_003 响应异常 / LLM_005 空响应
 */
export async function chat(messages, options = {}) {
  const { tools = null, tool_choice = 'auto', temperature = 0.3, maxTokens = 2000 } = options;

  const baseUrl = (get('llmBaseUrl') || '').trim().replace(/\/+$/, '');
  const apiKey = (get('llmApiKey') || '').trim();
  const model = (get('llmModel') || '').trim();

  if (!baseUrl || !apiKey || !model) {
    throw new AppError('LLM_001', {
      module: 'llmClient',
      func: 'chat',
      context: {
        hasBaseUrl: !!baseUrl,
        hasApiKey: !!apiKey,
        hasModel: !!model
      }
    });
  }

  const url = `${baseUrl}/chat/completions`;

  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens
  };

  if (tools && tools.length > 0) {
    body.tools = tools;
    body.tool_choice = tool_choice;
  }

  log.info(`请求大模型：${model}，消息 ${messages.length} 条，工具 ${tools ? tools.length : 0} 个`);

  let data;
  try {
    data = await request(url, {
      method: 'POST',
      body,
      headers: { Authorization: `Bearer ${apiKey}` },
      timeout: get('llmTimeoutMs'),
      retry: 1, // 大模型请求较慢，重试 1 次即可
      label: 'llm'
    });
  } catch (err) {
    throw wrapError(err, {
      code: 'LLM_002',
      module: 'llmClient',
      func: 'chat',
      context: { model, baseUrl, messageCount: messages.length }
    });
  }

  if (!data || !Array.isArray(data.choices) || data.choices.length === 0) {
    throw new AppError('LLM_003', {
      module: 'llmClient',
      func: 'chat',
      context: { raw: data ? JSON.stringify(data).slice(0, 300) : 'empty' },
      message: '大模型响应中缺少 choices 字段'
    });
  }

  const choice = data.choices[0];
  const message = choice.message || {};

  const content = message.content || '';
  const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];

  if (!content && toolCalls.length === 0) {
    throw new AppError('LLM_005', {
      module: 'llmClient',
      func: 'chat',
      context: { model, finishReason: choice.finish_reason }
    });
  }

  log.info(`大模型返回：文本 ${content.length} 字，工具调用 ${toolCalls.length} 个`, {
    usage: data.usage
  });

  return {
    content,
    toolCalls,
    raw: data,
    usage: data.usage || {}
  };
}

/**
 * 测试大模型连通性（发送一条极短消息）
 * @returns {Promise<{ok:boolean, message:string}>}
 */
export async function testConnection() {
  try {
    const res = await chat([{ role: 'user', content: '回复"ok"两个字' }], { maxTokens: 10 });
    return { ok: true, message: res.content || '（无文本内容）' };
  } catch (err) {
    return { ok: false, message: err.getUserMessage ? err.getUserMessage() : String(err) };
  }
}
