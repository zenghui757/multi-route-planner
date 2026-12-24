<script setup>
/**
 * LogPanel.vue —— 日志面板（唯一职责：实时展示系统日志与错误，便于排查问题）
 *
 * 直接订阅 core/logger 与 core/errors，因此无需在各组件里手动传日志。
 */
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { subscribeLogs, clearLogs, getLogs, LEVEL_NAMES } from '../core/logger.js';
import { subscribeErrors, clearErrors, getErrors, formatError } from '../core/errors.js';
import { formatTime } from '../core/format.js';
import { t } from '../i18n/index.js';
import { tr } from '../i18n/runtime.js';

const props = defineProps({
  visible: { type: Boolean, default: false }
});

const logs = ref([]);
const errors = ref([]);
const minLevel = ref('DEBUG');
const tab = ref('logs');

let unsubLogs = null;
let unsubErrors = null;

onMounted(() => {
  logs.value = [...getLogs()];
  errors.value = [...getErrors()];
  unsubLogs = subscribeLogs((list) => {
    logs.value = [...list];
  });
  unsubErrors = subscribeErrors((list) => {
    errors.value = [...list];
  });
});

onBeforeUnmount(() => {
  if (unsubLogs) unsubLogs();
  if (unsubErrors) unsubErrors();
});

const LEVEL_CLASS = {
  DEBUG: 'text-faint',
  INFO: 'text-blue-400',
  WARN: 'text-amber-400',
  ERROR: 'text-red-400'
};

function levelWeight(level) {
  return LEVEL_NAMES.indexOf(level);
}

const filteredLogs = () => {
  const min = levelWeight(minLevel.value);
  return logs.value.filter((l) => levelWeight(l.level) >= min).slice(-300);
};

function handleClearLogs() {
  clearLogs();
  logs.value = [];
}

function handleClearErrors() {
  clearErrors();
  errors.value = [];
}
</script>

<template>
  <div v-if="visible" class="h-56 bg-base border-t border-line flex flex-col shrink-0">
    <div class="px-3 py-1.5 border-b border-line flex items-center gap-3">
      <div class="flex gap-1">
        <button
          class="px-2 py-0.5 text-[11px] rounded"
          :class="tab === 'logs' ? 'bg-subtle text-strong' : 'text-muted hover:text-main'"
          @click="tab = 'logs'"
        >
          {{ t('日志 ({n})', { n: logs.length }) }}
        </button>
        <button
          class="px-2 py-0.5 text-[11px] rounded"
          :class="
            tab === 'errors'
              ? 'bg-subtle text-strong'
              : 'text-muted hover:text-main'
          "
          @click="tab = 'errors'"
        >
          {{ t('错误 ({n})', { n: errors.length }) }}
        </button>
      </div>

      <div v-if="tab === 'logs'" class="flex items-center gap-1.5">
        <span class="text-[11px] text-faint">{{ t('级别') }}</span>
        <select
          v-model="minLevel"
          class="text-[11px] bg-panel text-main border border-edge rounded px-1.5 py-0.5"
        >
          <option v-for="lv in LEVEL_NAMES" :key="lv" :value="lv">{{ lv }}</option>
        </select>
      </div>

      <div class="flex-1"></div>

      <button
        class="text-[11px] text-muted hover:text-main"
        @click="tab === 'logs' ? handleClearLogs() : handleClearErrors()"
      >
        {{ t('清空') }}
      </button>
    </div>

    <!-- 日志列表 -->
    <div v-if="tab === 'logs'" class="flex-1 overflow-y-auto px-2 py-1 font-mono text-[11px]">
      <div v-if="filteredLogs().length === 0" class="text-faint py-4 text-center">
        {{ t('暂无日志') }}
      </div>
      <div
        v-for="l in filteredLogs()"
        :key="l.id"
        class="flex gap-2 py-0.5 hover:bg-panel/50"
      >
        <span class="text-faint shrink-0">{{ l.time }}</span>
        <span class="shrink-0 w-12" :class="LEVEL_CLASS[l.level]">{{ l.level }}</span>
        <span class="text-muted shrink-0">[{{ l.module }}]</span>
        <span class="text-soft break-all">{{ tr(l.message) }}</span>
      </div>
    </div>

    <!-- 错误列表 -->
    <div v-else class="flex-1 overflow-y-auto px-2 py-1 font-mono text-[11px]">
      <div v-if="errors.length === 0" class="text-faint py-4 text-center">{{ t('暂无错误记录') }}</div>
      <div
        v-for="(e, i) in errors"
        :key="i"
        class="py-1 border-b border-line"
      >
        <div class="flex gap-2">
          <span class="text-faint shrink-0">{{ formatTime(e.timestamp) }}</span>
          <span class="text-red-400 shrink-0">{{ e.code }}</span>
          <span class="text-soft break-all">{{ formatError(e) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
