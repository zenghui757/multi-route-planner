/**
 * toolExecutor.js —— 工具执行器（唯一职责：把大模型的工具调用分发到具体实现）
 *
 * 具体实现由外部注入 handlers（桥接到界面状态与算法模块），
 * 本文件只负责：解析参数 → 分发 → 捕获异常 → 规范化返回值。
 *
 * 这样设计的好处：工具逻辑变了只改 handlers，执行与容错逻辑保持稳定。
 */

import { createLogger } from '../logger.js';
import { AppError, wrapError } from '../errors.js';
import { getToolDefinition } from './tools.js';

const log = createLogger('toolExecutor');

/**
 * 创建工具执行器
 *
 * @param {object} handlers
 * @param {(addresses:string[]) => Promise<Array>} handlers.geocodeAddresses
 * @param {(params:object) => Promise<object>} handlers.solveRoute
 * @param {() => Promise<object>} handlers.getRouteDetail
 * @returns {(toolCall:object) => Promise<{toolCallId:string, name:string, content:string}>}
 */
export function createToolExecutor(handlers) {
  const {
    geocodeAddresses,
    solveRoute,
    getRouteDetail
  } = handlers || {};

  /**
   * 执行单个工具调用
   * @param {{id:string, function:{name:string, arguments:string}}} toolCall
   */
  return async function executeTool(toolCall) {
    const name = toolCall && toolCall.function && toolCall.function.name;
    const toolCallId = toolCall && toolCall.id;
    const rawArgs = (toolCall && toolCall.function && toolCall.function.arguments) || '{}';

    log.info(`执行工具调用: ${name}`, { toolCallId });

    const def = getToolDefinition(name);
    if (!def) {
      const err = new AppError('LLM_004', {
        module: 'toolExecutor',
        func: 'executeTool',
        context: { name, toolCallId },
        message: `未知的工具: ${name}`
      });
      return {
        toolCallId,
        name,
        content: JSON.stringify({ error: err.message })
      };
    }

    let args;
    try {
      args = rawArgs ? JSON.parse(rawArgs) : {};
    } catch (e) {
      const err = new AppError('LLM_004', {
        module: 'toolExecutor',
        func: 'executeTool',
        context: { name, rawArgs: String(rawArgs).slice(0, 200) },
        message: `工具参数不是合法 JSON: ${String(rawArgs).slice(0, 100)}`,
        cause: e
      });
      log.error(`工具 ${name} 参数解析失败`, err.toString());
      return { toolCallId, name, content: JSON.stringify({ error: err.message }) };
    }

    try {
      let result;

      switch (name) {
        case 'geocode_addresses': {
          if (typeof geocodeAddresses !== 'function') {
            throw new AppError('LLM_004', {
              module: 'toolExecutor',
              func: 'executeTool',
              context: { name },
              message: '地理编码处理器未提供'
            });
          }
          const addresses = Array.isArray(args.addresses) ? args.addresses : [];
          if (addresses.length === 0) {
            throw new AppError('LLM_004', {
              module: 'toolExecutor',
              func: 'executeTool',
              context: { name },
              message: 'addresses 不能为空'
            });
          }
          result = await geocodeAddresses(addresses);
          break;
        }

        case 'solve_route': {
          if (typeof solveRoute !== 'function') {
            throw new AppError('LLM_004', {
              module: 'toolExecutor',
              func: 'executeTool',
              context: { name },
              message: '路径求解处理器未提供'
            });
          }
          if (!Array.isArray(args.points) || args.points.length < 2) {
            throw new AppError('LLM_004', {
              module: 'toolExecutor',
              func: 'executeTool',
              context: { name, count: args.points ? args.points.length : 0 },
              message: 'points 至少需要 2 个点位'
            });
          }
          result = await solveRoute({
            points: args.points,
            mode: args.mode || 'closed',
            startName: args.startName,
            endName: args.endName,
            travelMode: args.travelMode || 'driving'
          });
          break;
        }

        case 'get_route_detail': {
          if (typeof getRouteDetail !== 'function') {
            throw new AppError('LLM_004', {
              module: 'toolExecutor',
              func: 'executeTool',
              context: { name },
              message: '结果详情处理器未提供'
            });
          }
          result = await getRouteDetail();
          break;
        }

        default:
          throw new AppError('LLM_004', {
            module: 'toolExecutor',
            func: 'executeTool',
            context: { name },
            message: `未实现的工具: ${name}`
          });
      }

      const content = JSON.stringify(result);
      log.info(`工具 ${name} 执行成功，返回 ${content.length} 字符`);
      return { toolCallId, name, content };
    } catch (err) {
      const appErr = wrapError(err, {
        code: err && err.code ? err.code : 'LLM_004',
        module: 'toolExecutor',
        func: 'executeTool',
        context: { name, toolCallId }
      });
      log.error(`工具 ${name} 执行失败`, appErr.toString());
      // 把错误回传给大模型，让它决定如何向用户解释或换一种方式
      return {
        toolCallId,
        name,
        content: JSON.stringify({
          error: true,
          code: appErr.code,
          message: appErr.getUserMessage()
        })
      };
    }
  };
}
