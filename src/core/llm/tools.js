/**
 * tools.js —— 工具定义（唯一职责：声明可供大模型调用的工具 schema）
 *
 * 本文件只定义"有哪些工具、参数是什么"，不含任何执行逻辑，
 * 执行统一在 toolExecutor.js 中完成。
 *
 * 设计原则：让大模型调用【确定性的计算】而不是让它自己估算距离，
 * 这样 AI 给出的方案一定有真实数据支撑，不会出现编造的里程。
 */

/** 可供大模型调用的工具列表（OpenAI function calling 格式） */
export const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'geocode_addresses',
      description:
        '把中文地址批量转换为经纬度坐标。当用户给出文字地址但还没有坐标时，必须先调用此工具。',
      parameters: {
        type: 'object',
        properties: {
          addresses: {
            type: 'array',
            items: { type: 'string' },
            description: '需要解析的地址数组，例如 ["北京南站", "天安门"]'
          }
        },
        required: ['addresses']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'solve_route',
      description:
        '规划经过多个地点的最优路线，返回最优访问顺序、总距离与总时长。这是核心工具，任何需要"排顺序、算总路程"的需求都应调用它。',
      parameters: {
        type: 'object',
        properties: {
          points: {
            type: 'array',
            description: '参与规划的点位列表，按顺序给出',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', description: '地点名称' },
                lng: { type: 'number', description: '经度，若未知可省略' },
                lat: { type: 'number', description: '纬度，若未知可省略' }
              },
              required: ['name']
            }
          },
          mode: {
            type: 'string',
            enum: ['closed', 'open', 'star'],
            description:
              'closed=闭环路线（遍历所有点后回到起点）；open=单程路线（遍历但不回起点）；star=中心辐射（以中心点为枢纽分别往返各点）'
          },
          startName: {
            type: 'string',
            description: '起点名称（closed/open 模式使用），需与 points 中的 name 一致'
          },
          endName: {
            type: 'string',
            description: '终点名称（仅 open 模式可选），需与 points 中的 name 一致'
          },
          travelMode: {
            type: 'string',
            enum: ['driving', 'walking', 'riding'],
            description: '出行方式，默认 driving'
          }
        },
        required: ['points', 'mode']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_route_detail',
      description: '获取最近一次规划结果的详细分段信息，包括每一段从哪到哪、距离与预计时长。',
      parameters: {
        type: 'object',
        properties: {}
      }
    }
  }
];

/** 系统提示词：约束大模型的行为，强调必须调用工具获取真实数据 */
export const SYSTEM_PROMPT = `你是一个路径规划助手，帮助用户规划经过多个地点的最优路线。

重要规则：
1. 绝对不要自己估算或编造任何距离、时长数据。所有数字必须通过调用工具获得。
2. 需要排顺序或算路程时，必须调用 solve_route 工具。
3. 用户给出文字地址但没有坐标时，先调用 geocode_addresses 获取坐标。
4. 拿到工具返回的真实数据后，用简洁清晰的中文给出方案，包括：
   - 推荐顺序
   - 总距离与预计总时长
   - 简要说明理由（如顺路、避免绕行等）
5. 如果用户的需求有歧义（例如没说是否返回起点），先简要询问或按最合理的方式假设并说明。
6. 回答保持简洁，重点突出，不要罗列工具返回的原始 JSON。`;

/**
 * 根据工具名获取定义（用于日志与校验）
 */
export function getToolDefinition(name) {
  return TOOLS.find((t) => t.function.name === name) || null;
}
