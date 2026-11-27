<script setup>
/**
 * MapView.vue —— 地图视图（唯一职责：把点位与规划结果渲染到地图上）
 *
 * 本组件不做任何计算，只根据传入的点位与结果对象负责渲染。
 */
import { ref, onMounted, onBeforeUnmount, watch } from 'vue';
import { MapRenderer } from '../core/mapRenderer.js';
import { createLogger } from '../core/logger.js';
import { reportError, wrapError } from '../core/errors.js';

const log = createLogger('MapView');

const props = defineProps({
  points: { type: Array, required: true },
  result: { type: Object, default: null },
  mode: { type: String, required: true },
  travelMode: { type: String, default: 'driving' },
  startIndex: { type: Number, default: 0 },
  endIndex: { type: [Number, null], default: null },
  selectedSteps: { type: Array, default: () => [] },
  /** 地图编辑模式：开启后点击地图加点、点击标记删点 */
  editMode: { type: Boolean, default: false },
  /** 驾车备选路线选择 { [step]: pathIndex } */
  altSelections: { type: Object, default: () => ({}) }
});

const emit = defineEmits([
  'map-click',
  // 编辑模式：点击标记删除点位（参数为点位索引）
  'marker-remove',
  // 编辑模式开关
  'update:edit-mode',
  // 绘制阶段进度（done, total）
  'draw-progress',
  // 各段路线详情（{ [step]: detail }）
  'segment-details',
  // 绘制结果汇总（{ okCount, failCount }）
  'draw-summary'
]);

const mapEl = ref(null);
let renderer = null;
/** 主题切换监听器（卸载时需移除） */
let themeHandler = null;
/** 底图样式切换监听器（卸载时需移除） */
let styleHandler = null;
const ready = ref(false);
/** 实时路况图层开关 */
const trafficOn = ref(false);
/** 底图瓦片缺失提示（通常是高德 Key 域名白名单未包含 localhost） */
const tileMissing = ref(false);
/** 本次会话内用户已手动关闭提示（sessionStorage，新标签页会重新提示） */
const tileHintDismissed = ref(sessionStorage.getItem('mrp_tile_hint_dismissed') === '1');

/** 图层面板是否展开 */
const layersOpen = ref(false);
/** 当前底图类型：standard | satellite | satelliteRoad */
const baseLayer = ref('standard');
/** 3D 视角开关 */
const is3D = ref(false);

/** 底图类型选项（swatch 用 CSS 渐变模拟缩略图，避免额外图片资源） */
const BASE_LAYERS = [
  {
    value: 'standard',
    label: '标准地图',
    swatch: 'linear-gradient(135deg,#e8f0e6 0%,#dce8f5 55%,#f2f4ef 100%)'
  },
  {
    value: 'satellite',
    label: '卫星地图',
    swatch: 'linear-gradient(135deg,#3f5a33 0%,#5c7a44 45%,#7d9a5e 100%)'
  },
  {
    value: 'satelliteRoad',
    label: '卫星+路网',
    swatch: 'linear-gradient(135deg,#3f5a33 0%,#8a7a55 50%,#e0c060 100%)'
  }
];

/** 切换底图类型 */
function setBaseLayer(mode) {
  baseLayer.value = mode;
  if (renderer) renderer.setBaseLayerMode(mode);
  log.info(`底图类型：${mode}`);
}

/** 切换 3D 视角 */
function toggle3D() {
  const next = !is3D.value;
  if (renderer) renderer.set3DMode(next);
  is3D.value = next;
  log.info(`视角：${next ? '3D' : '2D'}`);
}

function dismissTileHint() {
  tileMissing.value = false;
  tileHintDismissed.value = true;
  try {
    sessionStorage.setItem('mrp_tile_hint_dismissed', '1');
  } catch (e) {
    /* 忽略存储异常 */
  }
  log.info('用户手动关闭底图提示');
}

onMounted(async () => {
  try {
    renderer = new MapRenderer();
    await renderer.init(mapEl.value);
    ready.value = true;
    log.info('地图组件已就绪');
    renderAll();

    // 注册地图点击 -> 通知父组件（仅编辑模式下会真正加点，父组件做门禁）
    renderer.onClick((p) => {
      emit('map-click', p);
    });

    // 编辑模式下点击标记 -> 通知父组件删除该点位
    renderer.onMarkerRemove = (idx) => {
      emit('marker-remove', idx);
    };

    // 底图检测：8 秒后仍未触发高德 complete 事件 => 大概率是域名白名单问题
    // （v2.0 瓦片渲染在 canvas 里，无法用 DOM img 判断，必须用官方 complete 事件）
    // 调试入口：URL 带 ?debug_tile_hint=1 可强制显示提示（验证样式/关闭交互用）
    const forceHint = new URLSearchParams(location.search).get('debug_tile_hint') === '1';
    const checkTileHint = () => {
      // 手动关闭优先级最高：本次会话内即使带调试参数也不再弹出
      if (tileHintDismissed.value) return;
      if (forceHint) {
        tileMissing.value = true;
        return;
      }
      if (!renderer) return;
      if (!renderer.tileComplete && !tileHintDismissed.value) {
        tileMissing.value = true;
        log.warn('底图长时间未加载完成，很可能是高德 Key 域名白名单未包含 localhost');
      }
    };
    if (forceHint) checkTileHint();
    else setTimeout(checkTileHint, 8000);

    // 主题切换 -> 同步底图样式（日间 normal / 夜间 dark；用户手动指定过则不覆盖）
    themeHandler = (e) => {
      const isLight = !!(e && e.detail && e.detail.isLight);
      if (renderer) renderer.applyTheme(isLight);
    };
    window.addEventListener('mrp:theme-changed', themeHandler);

    // 用户在工具栏手动选择底图样式 -> 立即应用
    styleHandler = (e) => {
      const value = e && e.detail && e.detail.value;
      if (!renderer) return;
      if (value === '__auto__') {
        // 交还给主题控制：清掉手动记录后按当前主题应用
        renderer.applyTheme(document.documentElement.classList.contains('light'));
      } else {
        renderer.setMapStyle(value);
      }
    };
    window.addEventListener('mrp:map-style-changed', styleHandler);
  } catch (err) {
    reportError(
      wrapError(err, { module: 'MapView', func: 'onMounted' })
    );
  }
});

onBeforeUnmount(() => {
  if (themeHandler) {
    window.removeEventListener('mrp:theme-changed', themeHandler);
    themeHandler = null;
  }
  if (styleHandler) {
    window.removeEventListener('mrp:map-style-changed', styleHandler);
    styleHandler = null;
  }
  if (renderer) {
    renderer.destroy();
    renderer = null;
    log.info('地图组件已卸载');
  }
});

/** 全量重绘：点位 + 路线 */
async function renderAll() {
  if (!renderer || !ready.value) return;

  const valid = props.points.filter((p) => Number.isFinite(p.lng) && Number.isFinite(p.lat));
  renderer.clear();

  if (valid.length === 0) return;

  // 绘制期公用：进度上报 + 详情收集容器
  const details = {};
  const onProgress = (done, total) => emit('draw-progress', done, total);

  if (props.result && props.result.type === 'star') {
    // 中心辐射：画辐射线
    renderer.renderPoints(props.points, {
      startIndex: props.startIndex,
      endIndex: null
    });
    const summary = await renderer.drawStarRoutes(props.points, props.result.hubIndex, props.result.items, props.travelMode, {
      visibleSteps: new Set(props.selectedSteps),
      onProgress,
      details
    });
    emit('segment-details', details);
    emit('draw-summary', summary || {});
    emit('draw-progress', 0, 0); // 绘制结束，收起进度条
  } else if (props.result && props.result.order) {
    // 顺序路线：画真实道路路线
    const isClosed = props.result.type === 'closed';
    renderer.renderPoints(props.points, {
      order: props.result.order,
      startIndex: props.startIndex,
      endIndex: isClosed ? null : props.endIndex
    });
    const summary = await renderer.drawSequentialRoute(props.points, props.result.order, {
      closed: isClosed,
      travelMode: props.travelMode,
      totalDistance: props.result.totalDistance,
      totalDuration: props.result.totalDuration,
      segments: props.result.segments,
      visibleSteps: new Set(props.selectedSteps),
      onProgress,
      details
    });
    emit('segment-details', details);
    emit('draw-summary', summary || {});
    emit('draw-progress', 0, 0); // 绘制结束，收起进度条
  } else {
    // 无结果时只显示点位
    renderer.renderPoints(props.points, {
      startIndex: props.startIndex,
      endIndex: props.mode === 'open' ? props.endIndex : null
    });
  }

  renderer.fitView(props.points);
}

// 勾选变化：不重算，只切换对应段的显示/隐藏
watch(
  () => [...props.selectedSteps],
  (steps) => {
    if (!renderer || !props.result) return;
    const total = (props.result.segments || props.result.items || []).length;
    for (let step = 1; step <= total; step++) {
      renderer.setSegmentVisible(step, steps.includes(step));
    }
  }
);

// 编辑模式：光标与标记提示切换
watch(
  () => props.editMode,
  (v) => {
    if (renderer) renderer.setEditMode(v);
  }
);

// 驾车备选路线选择变化：切换该段显示的折线，并按勾选状态恢复显隐
watch(
  () => ({ ...props.altSelections }),
  (sel) => {
    if (!renderer || !props.result) return;
    Object.entries(sel).forEach(([step, idx]) => {
      const ok = renderer.setSegmentAlternative(Number(step), idx);
      if (ok) {
        renderer.setSegmentVisible(Number(step), props.selectedSteps.includes(Number(step)));
      }
    });
  }
);

/** 切换实时路况图层 */
function toggleTraffic() {
  trafficOn.value = !trafficOn.value;
  if (renderer) renderer.setTrafficVisible(trafficOn.value);
  log.info(`路况图层：${trafficOn.value ? '开' : '关'}`);
}

/** 悬停预览备选路线（供 App 通过模板 ref 调用） */
function previewAlternative(step, index) {
  if (renderer) renderer.previewSegmentAlternative(step, index);
}

/** 清除备选路线预览 */
function clearPreviewAlternative(step) {
  if (renderer) renderer.clearPreviewAlternative(step);
}

defineExpose({ previewAlternative, clearPreviewAlternative });

// 点位或结果变化时重绘
watch(
  () => [
    props.points.map((p) => `${p.lng},${p.lat}`).join('|'),
    props.result,
    props.mode,
    props.startIndex,
    props.endIndex,
    ready.value
  ],
  () => renderAll()
);
</script>

<template>
  <div class="flex-1 relative bg-base">
    <div ref="mapEl" class="absolute inset-0"></div>

    <!-- 底图缺失提示（域名白名单），可手动关闭 -->
    <div
      v-if="tileMissing"
      class="absolute top-3 left-1/2 -translate-x-1/2 max-w-[90%] bg-[rgb(var(--c-warn-bg))] border border-[rgb(var(--c-warn-border))] text-[rgb(var(--c-warn-text))] text-[11px] rounded-md pl-3 pr-2 py-2 leading-relaxed z-10 flex items-start gap-2"
    >
      <span>
        底图瓦片未加载：你的高德 JS Key 可能设置了域名白名单，而当前地址不在其中。
        请到高德控制台给该 Key 添加 <code>localhost</code> 白名单（或改用无白名单的 Key），
        详见 使用说明书.md 第八节 Q1。
      </span>
      <button
        class="shrink-0 w-4 h-4 flex items-center justify-center text-[rgb(var(--c-warn-text))] hover:bg-[rgb(var(--c-warn-border))]/40 border-[rgb(var(--c-warn-border))]/60 rounded-full text-[10px] leading-none mt-0.5"
        title="关闭提示（本次会话不再显示）"
        @click="dismissTileHint"
      >
        ×
      </button>
    </div>

    <!-- 地图浮动控制：编辑选点 + 实时路况 + 图层 -->
    <div class="absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5">
      <button
        class="px-2.5 py-1.5 rounded-md text-[11px] shadow border transition-colors"
        :class="
          layersOpen
            ? 'bg-panel text-main border-blue-500'
            : 'bg-panel text-soft border-edge hover:text-main'
        "
        title="图层：底图类型 / 实时路况 / 视角"
        @click="layersOpen = !layersOpen"
      >
        图层
      </button>
      <button
        class="px-2.5 py-1.5 rounded-md text-[11px] font-medium shadow border transition-colors"
        :class="
          editMode
            ? 'bg-blue-600 text-white border-blue-500'
            : 'bg-panel text-soft border-edge hover:text-main'
        "
        :title="editMode ? '编辑模式已开启：点击地图加点，点击标记删点' : '开启编辑模式后才能在地图上选点'"
        @click="emit('update:edit-mode', !editMode)"
      >
        {{ editMode ? '编辑中（点击标记可删点）' : '编辑选点' }}
      </button>

      <!-- 图层面板 -->
      <div
        v-if="layersOpen"
        class="w-[212px] bg-panel border border-edge rounded-lg shadow-lg p-3 text-left"
      >
        <p class="text-[11px] text-muted mb-1.5">地图类型</p>
        <div class="grid grid-cols-3 gap-1.5 mb-3">
          <button
            v-for="b in BASE_LAYERS"
            :key="b.value"
            class="flex flex-col items-center gap-1 rounded-md py-1.5 border transition-colors"
            :class="
              baseLayer === b.value
                ? 'border-blue-500 bg-blue-500/10 text-main'
                : 'border-transparent text-soft hover:bg-subtle'
            "
            @click="setBaseLayer(b.value)"
          >
            <span
              class="w-9 h-9 rounded-md border border-edge/60 shrink-0"
              :style="{ background: b.swatch }"
            ></span>
            <span class="text-[10px] leading-none">{{ b.label }}</span>
          </button>
        </div>

        <p class="text-[11px] text-muted mb-1.5">地图显示</p>
        <div class="flex flex-col gap-1">
          <button
            class="flex items-center justify-between px-2 py-1.5 rounded-md text-[11px] transition-colors"
            :class="trafficOn ? 'bg-blue-500/10 text-main' : 'text-soft hover:bg-subtle'"
            @click="toggleTraffic"
          >
            <span>实时路况</span>
            <span
              class="w-7 h-4 rounded-full relative transition-colors shrink-0"
              :class="trafficOn ? 'bg-blue-600' : 'bg-edge'"
            >
              <span
                class="absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all"
                :style="{ left: trafficOn ? '14px' : '2px' }"
              ></span>
            </span>
          </button>
          <button
            class="flex items-center justify-between px-2 py-1.5 rounded-md text-[11px] transition-colors"
            :class="is3D ? 'bg-blue-500/10 text-main' : 'text-soft hover:bg-subtle'"
            @click="toggle3D"
          >
            <span>3D 视角</span>
            <span
              class="w-7 h-4 rounded-full relative transition-colors shrink-0"
              :class="is3D ? 'bg-blue-600' : 'bg-edge'"
            >
              <span
                class="absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all"
                :style="{ left: is3D ? '14px' : '2px' }"
              ></span>
            </span>
          </button>
        </div>

        <p class="text-[10px] text-faint mt-2.5 leading-relaxed">
          地图配色请用顶部「地图：」下拉切换
        </p>
      </div>

      <p
        v-if="editMode"
        class="px-2 py-1 rounded bg-panel/95 border border-edge text-[10px] text-muted leading-relaxed max-w-[180px] text-left"
      >
        点击地图空白处：新增点位<br />点击已有标记：移除该点
      </p>
    </div>

    <div
      class="absolute inset-0 flex items-center justify-center text-xs text-faint pointer-events-none"
    >
      <!-- 地图容器 -->
    </div>
  </div>
</template>
