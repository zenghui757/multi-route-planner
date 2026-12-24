<script setup>
/**
 * AiChatDrawer.vue —— AI 助手抽屉（唯一职责：自然语言交互与工具调用编排）
 *
 * 流程：用户输入 → 请求大模型 → 若返回工具调用则执行工具 → 把结果回传 → 再请求
 *      最多循环 MAX_ROUNDS 轮，直到大模型给出自然语言结论。
 *
 * 关键点：距离与顺序全部由 solve_route 等工具真实计算，
 * 大模型只负责理解意图、决定调用哪个工具、以及向用户解释结果。
 */

import { ref, nextTick } from 'vue';
import { chat } from '../core/llm/llmClient.js';
import { TOOLS, SYSTEM_PROMPT } from '../core/llm/tools.js';
import { createToolExecutor } from '../core/llm/toolExecutor.js';
import { usePlanner } from '../composables/usePlanner.js';
import { batchGeocode } from '../core/geocoder.js';
import { formatDistance, formatDuration } from '../core/format.js';
import { createLogger } from '../core/logger.js';
import { reportError, wrapError } from '../core/errors.js';
import { PLANNER_MODE } from '../core/config.js';
import { t } from '../i18n/index.js';

const log = createLogger('AiChatDrawer');

const props = defineProps({
  visible: { type: Boolean, default: false },
  points: { type: Array, default: () => [] },
  result: { type: Object, default: null }
});
const emit = defineEmits(['close']);

const uiMessages = ref([]);
const input = ref('');
const loading = ref(false);
const MAX_ROUNDS = 6;

const scrollRef = ref(null);

const {
  state,
  clearPoints,
  addPoint,
  plan,
  loadDemo
} = usePlanner();

/* ---------------- 工具处理器（桥接到真实能力） ---------------- */

async function handleGeocode(addresses) {
  log.info(`AI 请求地理编码 ${addresses.length} 个地址`);
  const { success, failed } = await batchGeocode(addresses);
  const result = success.map((s) => ({
    name: s.address,
    lng: s.lng,
    lat: s.lat,
    formattedAddress: s.formattedAddress
  }));
  return {
    success: result,
    failed: failed.map((f) => ({ address: f.address, reason: f.error }))
  };
}

async function handleSolveRoute(params) {
  const { points, mode, startName, endName, travelMode } = params;
  log.info('AI 请求求解路径', { mode, count: points.length, travelMode });

  // 用 AI 提供的点位重建规划状态（界面与地图会同步更新）
  clearPoints();
  points.forEach((p) => {
    addPoint({
      name: p.name,
      address: p.name,
      lng: Number.isFinite(p.lng) ? p.lng : null,
      lat: Number.isFinite(p.lat) ? p.lat : null
    });
  });

  state.mode =
    mode === 'star' ? PLANNER_MODE.STAR : mode === 'open' ? PLANNER_MODE.OPEN : PLANNER_MODE.CLOSED;
  state.travelMode = travelMode || 'driving';

  // 按名称匹配起点与终点
  const names = state.points.map((p) => p.name);
  const startIdx = startName ? names.indexOf(startName) : 0;
  state.startIndex = startIdx >= 0 ? startIdx : 0;

  if (mode === 'open' && endName) {
    const endIdx = names.indexOf(endName);
    state.endIndex = endIdx >= 0 && endIdx !== state.startIndex ? endIdx : null;
  } else {
    state.endIndex = null;
  }

  const result = await plan();

  if (!result) {
    return {
      error: true,
      message: (state.lastError && state.lastError.message) || '规划失败，请检查点位或配置'
    };
  }

  // 精简后回传给大模型，避免占用过多 token
  if (result.type === 'star') {
    return {
      type: 'star',
      direction: result.direction,
      hub: result.pointNames[result.hubIndex],
      items: result.items.map((it) => ({
        name: it.name,
        distanceKm: it.distance === null ? null : Number((it.distance / 1000).toFixed(2)),
        durationMin: it.duration === null ? null : Math.round(it.duration / 60)
      })),
      totalDistanceKm: Number((result.totalDistance / 1000).toFixed(2))
    };
  }

  return {
    type: result.type,
    order: result.order.map((i) => result.pointNames[i]),
    totalDistanceKm: Number((result.totalDistance / 1000).toFixed(2)),
    totalDurationMin: Math.round(result.totalDuration / 60),
    segments: result.segments.map((s) => ({
      step: s.step,
      from: result.pointNames[s.fromIndex],
      to: result.pointNames[s.toIndex],
      distanceKm:
        s.distance === null ? null : Number((s.distance / 1000).toFixed(2)),
      durationMin: s.duration === null ? null : Math.round(s.duration / 60)
    }))
  };
}

async function handleGetRouteDetail() {
  const r = props.result;
  if (!r) return { message: '当前还没有规划结果' };
  if (r.type === 'star') {
    return { type: 'star', items: r.items.map((i) => ({ name: i.name, distanceKm: i.distance ? Number((i.distance / 1000).toFixed(2)) : null })) };
  }
  return {
    type: r.type,
    totalDistanceKm: Number((r.totalDistance / 1000).toFixed(2)),
    totalDurationMin: Math.round(r.totalDuration / 60),
    segments: r.segments.map((s) => ({
      from: r.pointNames[s.fromIndex],
      to: r.pointNames[s.toIndex],
      distanceKm: s.distance === null ? null : Number((s.distance / 1000).toFixed(2)),
      durationMin: s.duration === null ? null : Math.round(s.duration / 60)
    }))
  };
}

const executeTool = createToolExecutor({
  geocodeAddresses: handleGeocode,
  solveRoute: handleSolveRoute,
  getRouteDetail: handleGetRouteDetail
});

/* ---------------- 对话编排 ---------------- */

/** 把 UI 消息转换为 API 消息（去掉仅用于展示的字段） */
function toApiMessages() {
  const list = [{ role: 'system', content: SYSTEM_PROMPT }];
  uiMessages.value.forEach((m) => {
    if (m.role === 'user') list.push({ role: 'user', content: m.content });
    else if (m.role === 'assistant') {
      const msg = { role: 'assistant' };
      if (m.content) msg.content = m.content;
      if (m.toolCalls) msg.tool_calls = m.toolCalls;
      list.push(msg);
    } else if (m.role === 'tool') {
      list.push({ role: 'tool', content: m.content, tool_call_id: m.toolCallId, name: m.name });
    }
  });
  return list;
}

async function scrollToBottom() {
  await nextTick();
  if (scrollRef.value) scrollRef.value.scrollTop = scrollRef.value.scrollHeight;
}

async function send() {
  const text = input.value.trim();
  if (!text || loading.value) return;

  input.value = '';
  uiMessages.value.push({ role: 'user', content: text });
  await scrollToBottom();

  loading.value = true;
  log.info('用户发送消息', { length: text.length });

  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const res = await chat(toApiMessages(), { tools: TOOLS, tool_choice: 'auto' });

      if (res.toolCalls.length === 0) {
        // 没有工具调用，说明已给出最终答复
        uiMessages.value.push({ role: 'assistant', content: res.content });
        await scrollToBottom();
        break;
      }

      // 记录助手的工具调用意图
      uiMessages.value.push({
        role: 'assistant',
        content: res.content || '',
        toolCalls: res.toolCalls,
        toolSummary: res.toolCalls.map((t) => toolLabel(t.function.name)).join('、')
      });
      await scrollToBottom();

      // 逐个执行工具并把结果追加为 tool 消息
      for (const toolCall of res.toolCalls) {
        const out = await executeTool(toolCall);
        uiMessages.value.push({
          role: 'tool',
          content: out.content,
          toolCallId: out.toolCallId,
          name: out.name,
          toolName: toolLabel(out.name),
          toolResultPreview: preview(out.content)
        });
        await scrollToBottom();
      }
    }
  } catch (err) {
    const appErr = wrapError(err, { module: 'AiChatDrawer', func: 'send' });
    reportError(appErr);
    uiMessages.value.push({
      role: 'assistant',
      content: `${t('出错了：')}${appErr.getUserMessage()}`,
      isError: true
    });
  } finally {
    loading.value = false;
    await scrollToBottom();
  }
}

function toolLabel(name) {
  const map = {
    geocode_addresses: '解析地址',
    solve_route: '计算最优路线',
    get_route_detail: '查看路线明细'
  };
  return map[name] || name;
}

function preview(content) {
  try {
    const obj = JSON.parse(content);
    if (obj.error) return `失败：${obj.message || obj.error}`;
    if (obj.order) return `顺序 ${obj.order.join(' → ')}，共 ${obj.totalDistanceKm} 公里`;
    if (obj.items) return `${obj.items.length} 个目标点`;
    if (obj.success) return `成功解析 ${obj.success.length} 个地址`;
    return content.slice(0, 80);
  } catch (e) {
    return String(content).slice(0, 80);
  }
}

function handleKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send();
  }
}
</script>

<template>
  <div
    v-if="visible"
    class="fixed inset-0 bg-black/50 flex justify-end z-40"
    @click.self="emit('close')"
  >
    <div class="w-[min(440px,100vw)] h-full bg-panel border-l border-line flex flex-col">
      <div class="px-4 py-3 border-b border-line flex items-center justify-between shrink-0">
        <div>
          <h2 class="text-sm font-semibold text-strong">AI 路径规划助手</h2>
          <p class="text-[11px] text-faint mt-0.5">
            用自然语言描述需求，距离由真实路网计算
          </p>
        </div>
        <button class="text-muted hover:text-main text-lg" @click="emit('close')">×</button>
      </div>

      <!-- 消息区 -->
      <div ref="scrollRef" class="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        <div v-if="uiMessages.length === 0" class="text-[11px] text-faint py-6 text-center">
          例如：<br />
          「从北京南站出发，依次去天安门、中关村、五道口，最后回北京南站」<br />
          「帮我规划一条不回起点的最短路線」
        </div>

        <template v-for="(m, i) in uiMessages" :key="i">
          <!-- 用户消息 -->
          <div v-if="m.role === 'user'" class="flex justify-end">
            <div class="max-w-[85%] bg-blue-600 text-white text-xs rounded-lg px-3 py-2">
              {{ m.content }}
            </div>
          </div>

          <!-- 助手消息 -->
          <div v-else-if="m.role === 'assistant'" class="flex justify-start">
            <div
              class="max-w-[85%] text-xs rounded-lg px-3 py-2 whitespace-pre-wrap"
              :class="m.isError ? 'bg-[rgb(var(--c-error-bg))] text-[rgb(var(--c-error-text))] border border-[rgb(var(--c-error-border))]' : 'bg-subtle text-strong'"
            >
              <div v-if="m.toolSummary" class="text-[11px] text-[rgb(var(--c-accent))] mb-1">
                调用工具：{{ m.toolSummary }}
              </div>
              <div v-if="m.content">{{ m.content }}</div>
            </div>
          </div>

          <!-- 工具返回 -->
          <div v-else-if="m.role === 'tool'" class="flex justify-start">
            <div class="max-w-[85%] text-[11px] text-muted bg-base/70 border border-line rounded px-2.5 py-1.5">
              <span class="text-faint">{{ m.toolName }} → </span>
              {{ m.toolResultPreview }}
            </div>
          </div>
        </template>

        <div v-if="loading" class="flex justify-start">
          <div class="text-xs text-muted bg-subtle rounded-lg px-3 py-2">思考中…</div>
        </div>
      </div>

      <!-- 输入区 -->
      <div class="px-3 py-3 border-t border-line shrink-0">
        <textarea
          v-model="input"
          rows="3"
          placeholder="描述你的规划需求（Enter 发送，Shift+Enter 换行）"
          class="w-full text-xs bg-base text-strong border border-edge rounded px-2.5 py-2 placeholder-faint focus:outline-none focus:border-blue-500 resize-none"
          @keydown="handleKeydown"
        ></textarea>
        <div class="flex justify-end mt-2">
          <button
            class="px-4 py-1.5 text-xs rounded"
            :class="
              loading || !input.trim()
                ? 'bg-subtle text-faint cursor-not-allowed'
                : 'bg-blue-600 text-white hover:bg-blue-500'
            "
            :disabled="loading || !input.trim()"
            @click="send"
          >
            发送
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
