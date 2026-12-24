<script setup>
/**
 * AppHeader.vue —— 顶部工具栏（唯一职责：模式与参数切换、触发规划）
 */
import { computed, ref } from 'vue';
import {
  PLANNER_MODE,
  PLANNER_MODE_LABEL,
  TRAVEL_MODE,
  TRAVEL_MODE_LABEL,
  STAR_DIRECTION
} from '../core/config.js';
import { MAP_STYLE_OPTIONS, getManualMapStyle, setManualMapStyle } from '../core/map/mapStyle.js';
import { useI18n } from '../i18n/index.js';

const { locale, setLocale, langs } = useI18n();

const props = defineProps({
  mode: { type: String, required: true },
  travelMode: { type: String, required: true },
  starDirection: { type: String, default: STAR_DIRECTION.ONE_TO_MANY },
  planning: { type: Boolean, default: false },
  canPlan: { type: Boolean, default: false },
  pointCount: { type: Number, default: 0 }
});

/** 主题切换：dark 为默认，light 写入 html class + localStorage */
const isLight = ref(document.documentElement.classList.contains('light'));

/** 底图样式选择：'' 表示跟随主题，其余为用户手动指定的样式 */
const mapStyleValue = ref(getManualMapStyle() || '__auto__');

/** 切换底图样式；__auto__ = 交还给主题自动控制 */
function onMapStyleChange(value) {
  if (value === '__auto__') {
    setManualMapStyle('');
    mapStyleValue.value = '__auto__';
  } else {
    setManualMapStyle(value);
    mapStyleValue.value = value;
  }
  window.dispatchEvent(
    new CustomEvent('mrp:map-style-changed', { detail: { value } })
  );
}

function toggleTheme() {
  const next = isLight.value ? 'dark' : 'light';
  document.documentElement.classList.toggle('light', next === 'light');
  document.documentElement.classList.toggle('dark', next === 'dark');
  try {
    localStorage.setItem('mrp_theme', next);
  } catch (e) {
    /* 忽略存储异常 */
  }
  isLight.value = next === 'light';
  // 通知地图切换底图样式（日间 normal / 夜间 dark；用户手动指定过则不覆盖）
  window.dispatchEvent(new CustomEvent('mrp:theme-changed', { detail: { isLight: next === 'light' } }));
}

const emit = defineEmits([
  'update:mode',
  'update:travelMode',
  'update:starDirection',
  'plan',
  'open-settings',
  'open-history',
  'open-ai',
  'load-demo'
]);

const modes = [
  { value: PLANNER_MODE.STAR, label: PLANNER_MODE_LABEL[PLANNER_MODE.STAR], tip: '以中心点为枢纽，分别往返各目标点（如配送、巡查）' },
  { value: PLANNER_MODE.CLOSED, label: PLANNER_MODE_LABEL[PLANNER_MODE.CLOSED], tip: '从起点出发转一圈回到起点（如环线配送、巡检）' },
  { value: PLANNER_MODE.OPEN, label: PLANNER_MODE_LABEL[PLANNER_MODE.OPEN], tip: '从起点出发依次经过各点，不回起点' }
];

const travelModes = [
  { value: TRAVEL_MODE.DRIVING, label: TRAVEL_MODE_LABEL[TRAVEL_MODE.DRIVING] },
  { value: TRAVEL_MODE.WALKING, label: TRAVEL_MODE_LABEL[TRAVEL_MODE.WALKING] },
  { value: TRAVEL_MODE.RIDING, label: TRAVEL_MODE_LABEL[TRAVEL_MODE.RIDING] },
  { value: TRAVEL_MODE.TRANSIT, label: TRAVEL_MODE_LABEL[TRAVEL_MODE.TRANSIT] }
];

const isStar = computed(() => props.mode === PLANNER_MODE.STAR);
const isOpen = computed(() => props.mode === PLANNER_MODE.OPEN);
</script>

<template>
  <header
    class="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2.5 bg-panel border-b border-line shrink-0"
  >
    <h1 class="text-sm font-semibold text-strong min-w-0 leading-snug">路径规划工具</h1>

    <!-- 模式切换 -->
    <div class="flex bg-base rounded-lg p-0.5 shrink-0">
      <button
        v-for="m in modes"
        :key="m.value"
        :title="m.tip"
        class="px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap"
        :class="
          mode === m.value
            ? 'bg-blue-600 text-white'
            : 'text-muted hover:text-main'
        "
        @click="emit('update:mode', m.value)"
      >
        {{ m.label }}
      </button>
    </div>

    <!-- 星型方向（仅星型模式显示） -->
    <select
      v-if="isStar"
      class="text-xs bg-base text-main border border-edge rounded-md px-2 py-1.5 shrink-0 max-w-full"
      :value="starDirection"
      @change="emit('update:starDirection', $event.target.value)"
    >
      <option :value="STAR_DIRECTION.ONE_TO_MANY">同起点 → 多终点</option>
      <option :value="STAR_DIRECTION.MANY_TO_ONE">多起点 → 同终点</option>
    </select>

    <!-- 出行方式 -->
    <select
      class="text-xs bg-base text-main border border-edge rounded-md px-2 py-1.5 shrink-0 max-w-full"
      :value="travelMode"
      @change="emit('update:travelMode', $event.target.value)"
    >
      <option v-for="t in travelModes" :key="t.value" :value="t.value">
        {{ t.label }}
      </option>
    </select>

    <div class="flex-1 min-w-0"></div>

    <span class="text-xs text-faint whitespace-nowrap shrink-0">{{ pointCount }} 个点位</span>

    <!-- 地图底图样式：直接试，选中的样式会被记住 -->
    <select
      class="text-xs bg-base text-main border border-edge rounded-md px-2 py-1.5 shrink-0 max-w-[180px]"
      title="地图底图样式（选中后自动记住，不再随日间/夜间切换）"
      :value="mapStyleValue"
      @change="onMapStyleChange($event.target.value)"
    >
      <option v-for="s in MAP_STYLE_OPTIONS" :key="s.value" :value="s.value">
        地图：{{ s.name }}
      </option>
      <option value="__auto__">地图：跟随主题</option>
    </select>

    <!-- 语言切换（不参与翻译，选项用各语言本名） -->
    <select
      class="text-xs bg-base text-main border border-edge rounded-md px-2 py-1.5 shrink-0 max-w-full"
      aria-label="语言 / Language"
      title="语言 / Language"
      data-i18n-skip
      :value="locale"
      @change="setLocale($event.target.value)"
    >
      <option v-for="l in langs" :key="l.code" :value="l.code">{{ l.label }}</option>
    </select>

    <button
      class="px-2.5 py-1.5 text-xs text-main border border-edge rounded-md hover:bg-subtle transition-colors shrink-0 whitespace-nowrap"
      :title="isLight ? '切换到夜间模式' : '切换到日间模式'"
      @click="toggleTheme"
    >
      {{ isLight ? '夜间模式' : '日间模式' }}
    </button>

    <button
      class="px-2.5 py-1.5 text-xs text-soft border border-edge rounded-md hover:bg-subtle transition-colors shrink-0 whitespace-nowrap"
      @click="emit('load-demo')"
    >
      示例
    </button>
    <button
      class="px-2.5 py-1.5 text-xs text-soft border border-edge rounded-md hover:bg-subtle transition-colors shrink-0 whitespace-nowrap"
      title="本次使用期间的规划记录（关闭网页自动清零）"
      @click="emit('open-history')"
    >
      历史
    </button>
    <button
      class="px-2.5 py-1.5 text-xs text-soft border border-edge rounded-md hover:bg-subtle transition-colors shrink-0 whitespace-nowrap"
      @click="emit('open-settings')"
    >
      设置
    </button>
    <button
      class="px-2.5 py-1.5 text-xs text-soft border border-edge rounded-md hover:bg-subtle transition-colors shrink-0 whitespace-nowrap"
      @click="emit('open-ai')"
    >
      AI 助手
    </button>
    <button
      class="px-4 py-1.5 text-xs font-medium rounded-md transition-colors shrink-0 whitespace-nowrap"
      :class="
        canPlan
          ? 'bg-blue-600 text-white hover:bg-blue-500'
          : 'bg-subtle text-faint cursor-not-allowed'
      "
      :disabled="!canPlan"
      @click="emit('plan')"
    >
      {{ planning ? '规划中…' : '开始规划' }}
    </button>
  </header>
</template>
