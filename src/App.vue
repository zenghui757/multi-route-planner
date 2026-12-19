<script setup>
/**
 * App.vue —— 根组件（唯一职责：组装各面板、串联用户操作与规划流程）
 */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useI18n } from './i18n/index.js';
import AppHeader from './components/AppHeader.vue';
import PointPanel from './components/PointPanel.vue';
import MapView from './components/MapView.vue';
import ResultPanel from './components/ResultPanel.vue';
import SettingsDialog from './components/SettingsDialog.vue';
import HistoryDialog from './components/HistoryDialog.vue';
import LogPanel from './components/LogPanel.vue';
import AiChatDrawer from './components/AiChatDrawer.vue';
import { usePlanner } from './composables/usePlanner.js';
import { createLogger } from './core/logger.js';
import { getErrors } from './core/errors.js';
import { get } from './core/config.js';
import { reverseGeocode } from './core/geocoder.js';

const log = createLogger('App');
const { t, locale } = useI18n();

// 页面标题跟随语言（DOM 适配层翻译不了 <title>）
watch(
  locale,
  (code) => {
    document.title = t('整合版路径规划工具');
    document.documentElement.setAttribute('lang', code);
  },
  { immediate: true }
);

const {
  state,
  isStarMode,
  canPlan,
  addPoint,
  removePoint,
  updatePoint,
  clearPoints,
  loadDemo,
  addPointsFromText,
  plan,
  resetResult,
  toggleStep,
  setAllSteps,
  setDrawProgress,
  setSegmentDetails,
  setDrawSummary,
  toggleEditMode,
  setAltSelection
} = usePlanner();

const showSettings = ref(false);
const showLog = ref(false);
const showAi = ref(false);
const showHistory = ref(false);
/** 地图组件引用（备选路线悬停预览需要直接调用其方法） */
const mapViewRef = ref(null);

/** 错误数量（用于日志按钮角标提示） */
const errorCount = computed(() => getErrors().length);

// ---------- API Key 启动检查 ----------
// 工程内不含任何真实 Key（.env.local 不随项目分发）。
// 首次使用时在启动横幅强提醒：去设置面板填写（localStorage，立即生效），
// 或复制 .env.example 为 .env.local 填入后重启。
const amapConfigured = ref(checkAmapConfigured());

function checkAmapConfigured() {
  return !!(get('amapJsKey') && get('amapSecurityCode') && get('amapWebKey'));
}

function onSettingsUpdated() {
  const before = amapConfigured.value;
  amapConfigured.value = checkAmapConfigured();
  if (!before && amapConfigured.value) {
    log.info('高德 API Key 已配置完成，提醒横幅已解除');
  }
}

onMounted(() => {
  window.addEventListener('mrp:settings-updated', onSettingsUpdated);
  if (!amapConfigured.value) {
    log.warn('尚未配置高德 API Key：请点击启动横幅中的「去配置」填写');
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('mrp:settings-updated', onSettingsUpdated);
});

/** 绘制阶段进度（规划完成后逐段画真实路线） */
const drawProgress = computed(() => state.drawProgress);

async function handlePlan() {
  log.info('用户点击开始规划');
  const result = await plan();
  if (result) {
    log.info('规划成功，结果已渲染');
  }
}

function handleModeChange(mode) {
  log.info(`切换规划模式: ${state.mode} -> ${mode}`);
  state.mode = mode;
  resetResult();
}

function handleTravelModeChange(v) {
  log.info(`切换出行方式: ${state.travelMode} -> ${v}`);
  state.travelMode = v;
  resetResult();
}

function handleStarDirectionChange(v) {
  log.info(`切换星型方向: ${v}`);
  state.starDirection = v;
  resetResult();
}

function handleStartIndexChange(i) {
  log.info(`设置起点/中心点: 第 ${i + 1} 个点`);
  state.startIndex = i;
  // 起点与终点不能相同
  if (state.endIndex === i) state.endIndex = null;
  resetResult();
}

function handleEndIndexChange(i) {
  log.info(`设置终点: ${i === null ? '不指定' : `第 ${i + 1} 个点`}`);
  state.endIndex = i;
  resetResult();
}

function handleAdd(p) {
  addPoint(p);
  resetResult();
}

function handlePaste(text) {
  const n = addPointsFromText(text);
  log.info(`批量添加 ${n} 个点位`);
  resetResult();
}

function handleRemove(id) {
  removePoint(id);
  resetResult();
}

/** 修改单个地点（名称/地址），并重新解析坐标 */
async function handleUpdate(patch) {
  await updatePoint(patch.id, patch);
  resetResult();
}

function handleClear() {
  clearPoints();
}

function handleToggleStep(step) {
  toggleStep(step);
}

function handleSetAllSteps(visible) {
  setAllSteps(visible);
}

function handleLoadDemo() {
  loadDemo();
  resetResult();
}

/**
 * 用户点击地图：仅在编辑模式下生效（防止误触导致已规划路径消失）
 * 逆地理编码取名后加入点位列表
 */
async function handleMapClick(p) {
  if (!state.editMode) {
    log.info('地图点击已忽略（编辑模式未开启）');
    return;
  }
  log.info('地图点击（编辑模式）', p);
  try {
    const name = await reverseGeocode(p.lng, p.lat);
    handleAdd({ name: name || '点位', address: name, lng: p.lng, lat: p.lat });
  } catch (err) {
    log.warn('逆地理失败，用默认名添加', err && err.message);
    handleAdd({ name: '点位', address: '', lng: p.lng, lat: p.lat });
  }
}

/** 编辑模式下点击地图上的标记：移除该点位 */
function handleMarkerRemove(idx) {
  if (!state.editMode) return;
  const p = state.points[idx];
  if (!p) return;
  log.info(`编辑模式删除点位：${p.name}`);
  handleRemove(p.id);
}

/** 结果面板选中某段的驾车备选路线 */
function handleSelectAlt(step, pathIndex) {
  setAltSelection(step, pathIndex);
}

/** 结果面板悬停备选路线：地图高亮预览（index<0 表示取消预览） */
function handlePreviewAlt(step, pathIndex) {
  if (pathIndex >= 0) {
    if (mapViewRef.value) mapViewRef.value.previewAlternative(step, pathIndex);
  } else if (mapViewRef.value) {
    mapViewRef.value.clearPreviewAlternative(step);
  }
}

/**
 * 从历史记录恢复一次规划：还原点位/模式/起终点与求解结果，
 * 地图随后自动重绘（复用已算好的距离与顺序，只重画真实路线）。
 */
function handleRestoreHistory(rec) {
  if (state.planning) {
    log.warn('正在规划中，忽略历史恢复');
    return;
  }
  state.points = (rec.points || []).map((p) => ({ ...p }));
  state.mode = rec.mode;
  state.travelMode = rec.travelMode;
  state.starDirection = rec.starDirection;
  state.startIndex = rec.startIndex;
  state.endIndex = rec.endIndex;
  state.result = rec.result || null;
  state.selectedSteps = ((rec.result && (rec.result.segments || rec.result.items)) || []).map(
    (_, i) => i + 1
  );
  state.altSelections = {};
  state.segmentDetails = {};
  state.drawSummary = null;
  state.drawProgress = { done: 0, total: 0, stage: '' };
  state.lastError = null;
  log.info(
    `已恢复历史规划：${rec.pointCount} 个点位，结果已还原（地图将重新绘制真实路线）`
  );
}
</script>

<template>
  <div class="h-full flex flex-col bg-base text-strong overflow-hidden">
    <AppHeader
      :mode="state.mode"
      :travel-mode="state.travelMode"
      :star-direction="state.starDirection"
      :planning="state.planning"
      :can-plan="canPlan"
      :point-count="state.points.length"
      @update:mode="handleModeChange"
      @update:travel-mode="handleTravelModeChange"
      @update:star-direction="handleStarDirectionChange"
      @plan="handlePlan"
      @open-settings="showSettings = true"
      @open-history="showHistory = true"
      @open-ai="showAi = true"
      @load-demo="handleLoadDemo"
    />

    <!-- 启动提醒：未配置 API Key 时强制展示（填写后实时消失） -->
    <div
      v-if="!amapConfigured"
      class="px-3 py-2 bg-[rgb(var(--c-warn-bg))] border-b border-[rgb(var(--c-warn-border))] text-[rgb(var(--c-warn-text))] text-xs flex items-center gap-3 shrink-0"
    >
      <span class="flex-1 leading-relaxed" v-html="t('html.banner')"></span>
      <button
        class="shrink-0 px-2.5 py-1 rounded border border-[rgb(var(--c-warn-border))] bg-[rgb(var(--c-warn-border))]/50 hover:bg-[rgb(var(--c-warn-border))]/80 font-medium"
        @click="showSettings = true"
      >
        去配置
      </button>
    </div>

    <div class="flex-1 flex min-h-0">
      <PointPanel
        :points="state.points"
        :mode="state.mode"
        :start-index="state.startIndex"
        :end-index="state.endIndex"
        :disabled="state.planning"
        @add="handleAdd"
        @remove="handleRemove"
        @update="handleUpdate"
        @clear="handleClear"
        @paste="handlePaste"
        @update:start-index="handleStartIndexChange"
        @update:end-index="handleEndIndexChange"
      />

      <MapView
        ref="mapViewRef"
        @map-click="handleMapClick"
        @marker-remove="handleMarkerRemove"
        @update:edit-mode="toggleEditMode"
        @draw-progress="setDrawProgress"
        @segment-details="setSegmentDetails"
        @draw-summary="setDrawSummary"
        :points="state.points"
        :result="state.result"
        :mode="state.mode"
        :travel-mode="state.travelMode"
        :start-index="state.startIndex"
        :end-index="state.endIndex"
        :selected-steps="state.selectedSteps"
        :edit-mode="state.editMode"
        :alt-selections="state.altSelections"
      />

      <ResultPanel
        :result="state.result"
        :points="state.points"
        :mode="state.mode"
        :travel-mode="state.travelMode"
        :last-error="state.lastError"
        :progress="state.progress"
        :planning="state.planning"
        :selected-steps="state.selectedSteps"
        :segment-details="state.segmentDetails"
        :draw-progress="state.drawProgress"
        :draw-summary="state.drawSummary"
        :alt-selections="state.altSelections"
        @toggle-step="handleToggleStep"
        @set-all-steps="handleSetAllSteps"
        @select-alt="handleSelectAlt"
        @preview-alt="handlePreviewAlt"
      />
    </div>

    <!-- 底部状态栏（规划/绘制进度条） -->
    <div
      class="px-3 py-1 bg-panel border-t border-line flex items-center gap-3 text-[11px] text-muted shrink-0"
    >
      <template v-if="state.planning">
        <span>{{ state.progress.stage }}</span>
        <div v-if="state.progress.total > 0" class="w-40 bg-subtle rounded-full h-1.5">
          <div
            class="bg-strong h-1.5 rounded-full transition-all"
            :style="{ width: `${(state.progress.done / state.progress.total) * 100}%` }"
          ></div>
        </div>
        <span v-if="state.progress.total > 0">{{ state.progress.done }} / {{ state.progress.total }}</span>
      </template>
      <template v-else-if="drawProgress.total > 0">
        <span>{{ drawProgress.stage }}</span>
        <div class="w-40 bg-subtle rounded-full h-1.5">
          <div
            class="bg-strong h-1.5 rounded-full transition-all"
            :style="{ width: `${(drawProgress.done / drawProgress.total) * 100}%` }"
          ></div>
        </div>
        <span>{{ drawProgress.done }} / {{ drawProgress.total }}</span>
      </template>
      <span v-else>就绪</span>
      <div class="flex-1"></div>
      <button
        class="hover:text-main"
        :class="errorCount > 0 ? 'text-[rgb(var(--c-error-title))]' : ''"
        @click="showLog = !showLog"
      >
        {{ showLog ? '隐藏' : '显示' }}日志 / 错误
        <span v-if="errorCount > 0" class="text-[rgb(var(--c-error-title))]">（{{ errorCount }}）</span>
      </button>
    </div>

    <LogPanel :visible="showLog" />

    <SettingsDialog :visible="showSettings" @close="showSettings = false" />

    <HistoryDialog :visible="showHistory" @close="showHistory = false" @restore="handleRestoreHistory" />

    <AiChatDrawer
      :visible="showAi"
      :points="state.points"
      :result="state.result"
      @close="showAi = false"
    />
  </div>
</template>
