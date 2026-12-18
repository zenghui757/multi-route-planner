<script setup>
/**
 * HistoryDialog.vue —— 规划历史面板（唯一职责：展示会话内的历史规划并支持恢复/删除）
 *
 * 数据来自 sessionStorage：刷新页面仍保留，关闭标签页/浏览器后自动清零。
 * 「恢复」会把该次规划的点位、模式参数与求解结果整体还原，
 * 地图随后自动重绘（重新调路线接口画真实道路，距离矩阵直接复用结果，不再重算）。
 */
import { ref, watch } from 'vue';
import { loadHistory, removeHistory, clearHistory } from '../core/planHistory.js';
import { PLANNER_MODE_LABEL, TRAVEL_MODE_LABEL } from '../core/config.js';
import { createLogger } from '../core/logger.js';

const log = createLogger('HistoryDialog');

const props = defineProps({
  visible: { type: Boolean, default: false }
});
const emit = defineEmits(['close', 'restore']);

const list = ref([]);

watch(
  () => props.visible,
  (v) => {
    if (v) list.value = loadHistory();
  }
);

function modeLabel(r) {
  return PLANNER_MODE_LABEL[r.mode] || r.mode;
}
function travelLabel(r) {
  return TRAVEL_MODE_LABEL[r.travelMode] || r.travelMode || '';
}
function timeLabel(ts) {
  const d = new Date(ts);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
function summaryLine(r) {
  const s = r.summary || '';
  return s;
}

function onRestore(r) {
  log.info(`恢复历史规划：${modeLabel(r)}（${timeLabel(r.time)}）`);
  emit('restore', JSON.parse(JSON.stringify(r)));
  emit('close');
}

function onDelete(r) {
  list.value = removeHistory(r.id);
}

function onClear() {
  list.value = clearHistory();
}
</script>

<template>
  <div
    v-if="visible"
    class="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
    @click.self="emit('close')"
  >
    <div class="bg-panel border border-line rounded-lg w-[min(560px,calc(100vw-24px))] max-h-[85vh] flex flex-col">
      <div class="px-4 py-3 border-b border-line flex items-center justify-between shrink-0">
        <div>
          <h2 class="text-sm font-semibold text-strong">规划历史</h2>
          <p class="text-[10px] text-faint mt-0.5">
            本次使用期间自动记录（最多 20 条）；关闭网页后自动清零，刷新页面不丢失
          </p>
        </div>
        <button class="text-muted hover:text-main" @click="emit('close')">×</button>
      </div>

      <div class="flex-1 overflow-y-auto p-4 space-y-2">
        <div v-if="list.length === 0" class="text-[11px] text-faint py-8 text-center">
          暂无历史记录<br />完成一次规划后会自动记录在这里
        </div>

        <div
          v-for="r in list"
          :key="r.id"
          class="rounded-lg border border-edge bg-base p-2.5 flex items-center gap-2"
        >
          <div class="flex-1 min-w-0">
            <p class="text-xs text-main">
              <span class="font-medium">{{ modeLabel(r) }}</span>
              <span class="text-muted"> · {{ travelLabel(r) }} · {{ r.pointCount }} 个点</span>
              <span class="text-faint"> · {{ timeLabel(r.time) }}</span>
            </p>
            <p class="text-[10px] text-muted mt-0.5">{{ summaryLine(r) }}</p>
          </div>
          <button
            class="shrink-0 px-2 py-1 text-[11px] bg-blue-600 text-white rounded hover:bg-blue-500"
            @click="onRestore(r)"
          >
            恢复
          </button>
          <button
            class="shrink-0 px-2 py-1 text-[11px] text-muted border border-edge rounded hover:bg-subtle hover:text-main"
            title="删除这条历史"
            @click="onDelete(r)"
          >
            删除
          </button>
        </div>
      </div>

      <div class="px-4 py-3 border-t border-line flex justify-between shrink-0">
        <button
          class="px-3 py-1.5 text-xs text-muted border border-edge rounded hover:bg-subtle"
          :disabled="list.length === 0"
          :class="list.length === 0 ? 'opacity-50 cursor-not-allowed' : ''"
          @click="onClear"
        >
          清空历史
        </button>
        <button
          class="px-3 py-1.5 text-xs text-soft border border-edge rounded hover:bg-subtle"
          @click="emit('close')"
        >
          关闭
        </button>
      </div>
    </div>
  </div>
</template>
