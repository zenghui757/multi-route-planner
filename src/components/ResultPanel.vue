<script setup>
/**
 * ResultPanel.vue —— 结果面板（唯一职责：展示规划结果与错误信息）
 */
import { computed, ref, watch } from 'vue';
import { formatDistance, formatDuration, toCSV, downloadFile } from '../core/format.js';
import { createLogger } from '../core/logger.js';
import { TRAVEL_MODE_LABEL } from '../core/config.js';

const log = createLogger('ResultPanel');

const props = defineProps({
  result: { type: Object, default: null },
  points: { type: Array, default: () => [] },
  mode: { type: String, default: '' },
  travelMode: { type: String, default: 'driving' },
  lastError: { type: Object, default: null },
  progress: { type: Object, default: () => ({ done: 0, total: 0, stage: '' }) },
  planning: { type: Boolean, default: false },
  selectedSteps: { type: Array, default: () => [] },
  /** { [step]: detail } 各段路线详情（换乘/步行/逐步指令） */
  segmentDetails: { type: Object, default: () => ({}) },
  /** 绘制阶段进度 { done, total, stage } */
  drawProgress: { type: Object, default: () => ({ done: 0, total: 0, stage: '' }) },
  /** 绘制结果汇总 { okCount, failCount } */
  drawSummary: { type: Object, default: null },
  /** 驾车备选路线选择 { [step]: pathIndex } */
  altSelections: { type: Object, default: () => ({}) }
});

const emit = defineEmits(['toggle-step', 'set-all-steps', 'select-alt', 'preview-alt']);

const isSelected = (step) => props.selectedSteps.includes(step);

const isStar = computed(() => props.result && props.result.type === 'star');

/** 步骤总数（星型=分支数，顺序路线=段数） */
const totalSteps = computed(() => {
  if (!props.result) return 0;
  return isStar.value
    ? (props.result.items || []).length
    : (props.result.segments || []).length;
});

/** 当前勾选的段数（只统计有效步骤号） */
const selectedCount = computed(() =>
  props.selectedSteps.filter((s) => s >= 1 && s <= totalSteps.value).length
);

/** 主控复选框状态：全选 / 半选（部分勾选）/ 未选 */
const allSelected = computed(
  () => totalSteps.value > 0 && selectedCount.value === totalSteps.value
);
const someSelected = computed(() => selectedCount.value > 0 && !allSelected.value);

/** 主控复选框：全选状态下点击=全部隐藏，否则=全部显示 */
function onMasterToggle() {
  emit('set-all-steps', !allSelected.value);
}

/** 已展开详情的步骤号集合 */
const expanded = ref(new Set());

// 重新规划后旧结果的展开态不应残留
watch(
  () => props.result,
  () => {
    if (expanded.value.size > 0) expanded.value = new Set();
  }
);

function toggleExpand(step) {
  const s = new Set(expanded.value);
  if (s.has(step)) s.delete(step);
  else s.add(step);
  expanded.value = s;
}
const isExpanded = (step) => expanded.value.has(step);

/** 某一步的详情（若尚未回传则为 null） */
const detailOf = (step) => props.segmentDetails[step] || null;

/** 详情里是否还有待展示的内容 */
const hasParts = (step) => {
  const d = detailOf(step);
  return !!(d && d.parts && d.parts.length > 0);
};

/** 单条详情的文字描述（按出行方式分别描述） */
function partText(p) {
  if (p.kind === 'walk') return p.text || `步行 ${formatDistance(p.distance)}`;
  if (p.kind === 'metro' || p.kind === 'bus') {
    const line = p.lineName || (p.kind === 'metro' ? '地铁' : '公交');
    const stops = p.stopCount ? ` · ${p.stopCount} 站` : '';
    return `${p.transfer ? '换乘 ' : '乘坐 '}${line}：${p.from || '?'} → ${p.to || '?'}${stops}`;
  }
  return p.text || '';
}

/** 单条详情的距离/时长 */
function partMeta(p) {
  const bits = [];
  if (p.distance) bits.push(formatDistance(p.distance));
  if (p.duration) bits.push(formatDuration(p.duration));
  return bits.join(' · ');
}

// ---------- 驾车备选路线（高德 v5 多方案） ----------

/** 某段的驾车备选方案列表（无/仅一条则返回 null） */
const altOf = (step) => {
  const d = detailOf(step);
  return d && Array.isArray(d.alternatives) && d.alternatives.length > 1 ? d.alternatives : null;
};

/** 某段当前选中的备选索引（缺省 0 = 高德推荐） */
const selOf = (step) => {
  const v = props.altSelections[step];
  const alts = altOf(step);
  if (alts && Number.isInteger(v) && v >= 0 && v < alts.length) return v;
  return 0;
};

/** 卡片展示的距离/时长：有备选时显示选中方案，否则显示距离矩阵值 */
function dispOf(step, fbDistance, fbDuration) {
  const alts = altOf(step);
  if (alts) {
    const a = alts[selOf(step)] || alts[0];
    return { distance: a.distance, duration: a.duration };
  }
  return { distance: fbDistance, duration: fbDuration };
}

/** 下拉展开状态（记录当前展开的步骤号） */
const altOpen = ref(null);

function toggleAltOpen(step) {
  altOpen.value = altOpen.value === step ? null : step;
}

/** 选中某个备选方案 */
function chooseAlt(step, ai) {
  emit('select-alt', step, ai);
  altOpen.value = null;
  emit('preview-alt', step, -1); // 取消悬停预览
}

/** 方案标签（下拉选项与收起状态共用） */
function altOptionLabel(step, ai) {
  const alts = altOf(step);
  const a = alts[ai];
  if (!a) return '';
  const prefix = ai === 0 ? '高德推荐' : `方案 ${ai + 1}`;
  return `${prefix} · ${formatDistance(a.distance)} · ${formatDuration(a.duration)}`;
}

/** 方案特征标记：最快 / 最短 */
function altTags(step, ai) {
  const alts = altOf(step);
  if (!alts || !alts[ai]) return '';
  const tags = [];
  const minDur = Math.min(...alts.map((a) => (a.duration > 0 ? a.duration : Infinity)));
  const minDist = Math.min(...alts.map((a) => (a.distance > 0 ? a.distance : Infinity)));
  if (alts[ai].duration > 0 && alts[ai].duration <= minDur) tags.push('最快');
  if (alts[ai].distance > 0 && alts[ai].distance <= minDist) tags.push('最短');
  return tags.join(' / ');
}

/** 顺序路线的分段明细 */
const segmentRows = computed(() => {
  if (!props.result || isStar.value || !props.result.segments) return [];
  return props.result.segments.map((s) => ({
    step: s.step,
    fromName: props.result.pointNames[s.fromIndex] || `点${s.fromIndex + 1}`,
    toName: props.result.pointNames[s.toIndex] || `点${s.toIndex + 1}`,
    distance: s.distance,
    duration: s.duration,
    isReturn: s.isReturn
  }));
});

/** 优化幅度（环路/开路） */
const savedDistance = computed(() => {
  if (!props.result || isStar.value) return null;
  const { initialDistance, totalDistance } = props.result;
  if (!Number.isFinite(initialDistance) || !Number.isFinite(totalDistance)) return null;
  return initialDistance - totalDistance;
});

function exportCSV() {
  if (!props.result) return;
  const rows = [];
  const title = isStar.value
    ? '中心辐射'
    : props.result.type === 'closed'
      ? '闭环路线'
      : '单程路线';

  if (isStar.value) {
    rows.push(['点位', '距离(米)', '时长(秒)', '是否可达']);
    props.result.items.forEach((it) => {
      rows.push([it.name, it.distance ?? '', it.duration ?? '', it.reachable ? '是' : '否']);
    });
  } else {
    rows.push(['步骤', '从', '到', '距离(米)', '时长(秒)', '备注']);
    segmentRows.value.forEach((r) => {
      rows.push([
        r.step,
        r.fromName,
        r.toName,
        r.distance ?? '',
        r.duration ?? '',
        r.isReturn ? '返回起点' : ''
      ]);
    });
  }

  const csv = toCSV(rows[0], rows.slice(1));
  downloadFile(`${title}_${Date.now()}.csv`, csv, 'text/csv;charset=utf-8');
  log.info('结果已导出为 CSV');
}

function exportJSON() {
  if (!props.result) return;
  downloadFile(`规划结果_${Date.now()}.json`, JSON.stringify(props.result, null, 2), 'application/json');
  log.info('结果已导出为 JSON');
}
</script>

<template>
  <aside class="w-80 bg-panel border-l border-line flex flex-col shrink-0">
    <div class="px-3 py-2 border-b border-line">
      <h2 class="text-xs font-semibold text-main">规划结果</h2>
    </div>

    <div class="flex-1 overflow-y-auto p-3">
      <!-- 进行中 -->
      <div v-if="planning" class="text-xs text-muted">
        <p class="mb-2">{{ progress.stage }}…</p>
        <div v-if="progress.total > 0" class="w-full bg-subtle rounded-full h-1.5">
          <div
            class="bg-strong h-1.5 rounded-full transition-all"
            :style="{ width: `${(progress.done / progress.total) * 100}%` }"
          ></div>
        </div>
        <p v-if="progress.total > 0" class="mt-1 text-[11px] text-faint">
          {{ progress.done }} / {{ progress.total }}
        </p>
      </div>

      <!-- 错误 -->
      <div
        v-else-if="lastError"
        class="text-xs bg-[rgb(var(--c-error-bg))] border border-[rgb(var(--c-error-border))] rounded-md p-2.5"
      >
        <p class="text-[rgb(var(--c-error-title))] font-medium mb-1">{{ lastError.code }}</p>
        <p class="text-[rgb(var(--c-error-text))] mb-2">{{ lastError.message }}</p>
        <p class="text-[11px] text-[rgb(var(--c-error-title))] font-mono break-all">{{ lastError.detail }}</p>
      </div>

      <!-- 空状态 -->
      <div v-else-if="!result" class="text-[11px] text-faint py-6 text-center">
        添加点位后点击「开始规划」<br />结果将在这里显示
      </div>

      <!-- 结果 -->
      <div v-else>
        <!-- 汇总卡片 -->
        <div v-if="!isStar" class="grid grid-cols-2 gap-2 mb-3">
          <div class="bg-base rounded-lg p-2.5">
            <p class="text-[11px] text-muted">总距离</p>
            <p class="text-lg font-semibold text-strong">
              {{ formatDistance(result.totalDistance) }}
            </p>
          </div>
          <div class="bg-base rounded-lg p-2.5">
            <p class="text-[11px] text-muted">预计总时长</p>
            <p class="text-lg font-semibold text-strong">
              {{ formatDuration(result.totalDuration) }}
            </p>
          </div>
        </div>

        <div v-else class="grid grid-cols-2 gap-2 mb-3">
          <div class="bg-base rounded-lg p-2.5">
            <p class="text-[11px] text-muted">各分支合计</p>
            <p class="text-lg font-semibold text-strong">
              {{ formatDistance(result.totalDistance) }}
            </p>
          </div>
          <div class="bg-base rounded-lg p-2.5">
            <p class="text-[11px] text-muted">最远分支</p>
            <p class="text-lg font-semibold text-strong">
              {{ formatDistance(result.maxDistance) }}
            </p>
          </div>
        </div>

        <p v-if="result.objective === 'duration'" class="text-[11px] text-[rgb(var(--c-accent))] mb-2">
          已按各段真实用时优化顺序（数据来自高德逐段路线规划）
        </p>
        <p v-if="result.exact" class="text-[11px] text-[rgb(var(--c-accent))] mb-2">
          已用动态规划（Held-Karp）求得全局最优顺序
        </p>
        <p v-if="result.autoEnd" class="text-[11px] text-[rgb(var(--c-accent))] mb-2">
          终点未指定，已自动选择总用时最短的「{{ result.autoEndName }}」（已对比全部候选终点）
        </p>
        <p v-if="result.fromCache" class="text-[11px] text-faint mb-2">
          距离矩阵来自缓存
        </p>

        <!-- 绘制路线进度条（逐段调接口取真实路线） -->
        <div v-if="drawProgress.total > 0 && drawProgress.done < drawProgress.total" class="mb-2">
          <div class="flex items-center justify-between text-[11px] text-muted mb-1">
            <span>{{ drawProgress.stage || '绘制路线' }}</span>
            <span>{{ drawProgress.done }} / {{ drawProgress.total }}</span>
          </div>
          <div class="w-full bg-subtle rounded-full h-1.5">
            <div
              class="bg-strong h-1.5 rounded-full transition-all"
              :style="{ width: `${(drawProgress.done / drawProgress.total) * 100}%` }"
            ></div>
          </div>
        </div>

        <!-- 有段退化为直线的提示 -->
        <div
          v-if="drawSummary && drawSummary.failCount > 0"
          class="text-[11px] text-[rgb(var(--c-warn-text))] bg-[rgb(var(--c-warn-bg))] border border-[rgb(var(--c-warn-border))] rounded p-2 mb-2"
        >
          有 {{ drawSummary.failCount }} 段路线接口未返回，地图上以直线示意（可稍后重新规划）
        </div>

        <!-- 星型明细 -->
        <div v-if="isStar">
          <p class="text-[11px] text-muted mb-1.5">
            按距离排序（{{ result.direction === 'oneToMany' ? '中心 → 各点' : '各点 → 中心' }}）
          </p>

          <!-- 地图路线显示控制（主控复选框，已含全选/全不选能力） -->
          <div class="mb-1.5 px-2 py-1.5 rounded bg-base/60 border border-edge/50">
            <label
              class="flex items-center gap-1.5 cursor-pointer select-none"
              title="勾选 = 显示全部路线；取消 = 隐藏全部路线"
            >
              <input
                type="checkbox"
                class="accent-strong cursor-pointer"
                :checked="allSelected"
                :indeterminate.prop="someSelected"
                @change="onMasterToggle"
              />
              <span class="text-[11px] text-main font-medium">地图显示</span>
              <span class="text-[10px] text-faint">{{ selectedCount }}/{{ totalSteps }}</span>
            </label>
          </div>

          <template v-for="(it, k) in result.items" :key="it.index">
          <div class="rounded-lg border border-edge bg-base p-2 mb-2">
            <div class="flex items-center gap-2">
              <input
                type="checkbox"
                class="shrink-0 accent-strong cursor-pointer"
                :checked="isSelected(k + 1)"
                @change="emit('toggle-step', k + 1)"
              />
              <span class="w-4 h-4 rounded-full bg-subtle text-[10px] flex items-center justify-center text-main shrink-0">
                {{ k + 1 }}
              </span>
              <span class="flex-1 min-w-0 truncate text-main text-xs" :title="it.name">{{ it.name }}</span>
              <span class="shrink-0 text-right leading-tight">
                <span class="block text-xs" :class="it.reachable ? 'text-soft' : 'text-[rgb(var(--c-warn-text))]'">
                  {{ it.reachable ? formatDistance(dispOf(k + 1, it.distance, null).distance) : '不可达' }}
                </span>
                <span
                  v-if="it.reachable && dispOf(k + 1, it.distance, it.duration).duration"
                  class="block text-[10px] text-muted"
                >
                  {{ formatDuration(dispOf(k + 1, it.distance, it.duration).duration) }}
                </span>
              </span>
              <button
                v-if="hasParts(k + 1)"
                class="text-[10px] text-muted hover:text-main px-1 shrink-0"
                :title="isExpanded(k + 1) ? '收起路线细节' : '展开路线细节'"
                @click="toggleExpand(k + 1)"
              >
                {{ isExpanded(k + 1) ? '▲' : '▼' }}
              </button>
            </div>

            <!-- 驾车备选路线下拉（悬停地图高亮预览） -->
            <div
              v-if="altOf(k + 1)"
              class="relative mt-1.5"
              @mouseleave="emit('preview-alt', k + 1, -1)"
            >
              <button
                class="w-full flex items-center justify-between gap-1 px-1.5 py-1 rounded border border-edge bg-subtle/40 text-[10px] text-soft hover:text-main"
                title="选择走哪条路线（驾车多方案）"
                @click.stop="toggleAltOpen(k + 1)"
              >
                <span class="truncate">{{ altOptionLabel(k + 1, selOf(k + 1)) }}</span>
                <span class="shrink-0">{{ altOpen === k + 1 ? '▲' : '▼' }}</span>
              </button>
              <div
                v-if="altOpen === k + 1"
                class="fixed inset-0 z-10 cursor-default"
                @click="altOpen = null"
              ></div>
              <div
                v-if="altOpen === k + 1"
                class="absolute left-0 right-0 top-full mt-1 z-20 rounded-md border border-edge bg-panel shadow-sm py-1 max-h-56 overflow-y-auto"
              >
                <div
                  v-for="(a, ai) in altOf(k + 1)"
                  :key="ai"
                  class="px-2 py-1.5 text-[11px] cursor-pointer flex items-center justify-between gap-2"
                  :class="ai === selOf(k + 1) ? 'text-main bg-subtle/60' : 'text-soft hover:bg-subtle'"
                  @mouseenter="emit('preview-alt', k + 1, ai)"
                  @click="chooseAlt(k + 1, ai)"
                >
                  <span>{{ altOptionLabel(k + 1, ai) }}</span>
                  <span v-if="altTags(k + 1, ai)" class="text-[9px] text-main shrink-0">
                    {{ altTags(k + 1, ai) }}
                  </span>
                </div>
              </div>
            </div>

            <!-- 展开：路线细节 -->
            <div
              v-if="isExpanded(k + 1) && detailOf(k + 1)"
              class="mt-1.5 px-2 py-1.5 rounded bg-subtle/60 text-[11px] leading-relaxed"
            >
              <div
                v-for="(p, pi) in detailOf(k + 1).parts"
                :key="pi"
                class="flex items-start gap-1.5 py-0.5"
              >
                <span
                  class="w-2 h-2 rounded-full shrink-0 mt-1"
                  :style="{ background: p.color || (p.kind === 'walk' ? '#9ca3af' : '#3b82f6') }"
                ></span>
                <span class="flex-1 text-soft">{{ partText(p) }}</span>
                <span class="shrink-0 text-faint">{{ partMeta(p) }}</span>
              </div>
              <p v-if="detailOf(k + 1).fallback" class="text-[10px] text-[rgb(var(--c-warn-text))] mt-1">
                该段接口返回异常，地图上以直线示意
              </p>
            </div>
          </div>
          </template>
        </div>

        <!-- 顺序路线明细 -->
        <div v-else>
          <div v-if="savedDistance > 1" class="text-[11px] text-[rgb(var(--c-ok-text))] mb-2">
            相比初始解优化 {{ formatDistance(savedDistance) }}（{{ result.iterations }} 轮迭代）
          </div>

          <p class="text-[11px] text-muted mb-1.5">
            最优顺序（{{ TRAVEL_MODE_LABEL[travelMode] || travelMode }}）
          </p>

          <!-- 地图路线显示控制（主控复选框，已含全选/全不选能力） -->
          <div class="mb-1.5 px-2 py-1.5 rounded bg-base/60 border border-edge/50">
            <label
              class="flex items-center gap-1.5 cursor-pointer select-none"
              title="勾选 = 显示全部路线；取消 = 隐藏全部路线"
            >
              <input
                type="checkbox"
                class="accent-strong cursor-pointer"
                :checked="allSelected"
                :indeterminate.prop="someSelected"
                @change="onMasterToggle"
              />
              <span class="text-[11px] text-main font-medium">地图显示</span>
              <span class="text-[10px] text-faint">{{ selectedCount }}/{{ totalSteps }}</span>
            </label>
          </div>

          <template v-for="r in segmentRows" :key="r.step">
          <div
            class="rounded-lg border border-edge bg-base p-2 mb-2"
            :class="r.isReturn ? 'border-dashed' : ''"
          >
            <div class="flex items-center gap-2">
              <input
                type="checkbox"
                class="shrink-0 accent-strong cursor-pointer"
                :checked="isSelected(r.step)"
                @change="emit('toggle-step', r.step)"
              />
              <span
                class="w-4 h-4 rounded-full text-[10px] flex items-center justify-center shrink-0"
                :class="r.isReturn ? 'bg-subtle text-soft' : 'bg-strong text-base'"
              >
                {{ r.step }}
              </span>
              <div class="flex-1 min-w-0">
                <p class="truncate text-main text-xs leading-tight" :title="`${r.fromName} → ${r.toName}`">
                  {{ r.fromName }} → {{ r.toName }}
                </p>
                <p class="text-[10px] text-muted mt-0.5">
                  <span :class="dispOf(r.step, r.distance, r.duration).distance === null ? 'text-[rgb(var(--c-warn-text))]' : ''">
                    {{
                      dispOf(r.step, r.distance, r.duration).distance === null
                        ? '不可达'
                        : formatDistance(dispOf(r.step, r.distance, r.duration).distance)
                    }}
                  </span>
                  <span v-if="dispOf(r.step, r.distance, r.duration).duration">
                    · {{ formatDuration(dispOf(r.step, r.distance, r.duration).duration) }}
                  </span>
                  <span v-if="r.isReturn" class="ml-1">· 返回起点</span>
                </p>
              </div>
              <button
                v-if="hasParts(r.step)"
                class="text-[10px] text-muted hover:text-main px-1 shrink-0"
                :title="isExpanded(r.step) ? '收起路线细节' : '展开路线细节'"
                @click="toggleExpand(r.step)"
              >
                {{ isExpanded(r.step) ? '▲' : '▼' }}
              </button>
            </div>

            <!-- 驾车备选路线下拉（悬停地图高亮预览） -->
            <div
              v-if="altOf(r.step)"
              class="relative mt-1.5"
              @mouseleave="emit('preview-alt', r.step, -1)"
            >
              <button
                class="w-full flex items-center justify-between gap-1 px-1.5 py-1 rounded border border-edge bg-subtle/40 text-[10px] text-soft hover:text-main"
                title="选择走哪条路线（驾车多方案）"
                @click.stop="toggleAltOpen(r.step)"
              >
                <span class="truncate">{{ altOptionLabel(r.step, selOf(r.step)) }}</span>
                <span class="shrink-0">{{ altOpen === r.step ? '▲' : '▼' }}</span>
              </button>
              <div
                v-if="altOpen === r.step"
                class="fixed inset-0 z-10 cursor-default"
                @click="altOpen = null"
              ></div>
              <div
                v-if="altOpen === r.step"
                class="absolute left-0 right-0 top-full mt-1 z-20 rounded-md border border-edge bg-panel shadow-sm py-1 max-h-56 overflow-y-auto"
              >
                <div
                  v-for="(a, ai) in altOf(r.step)"
                  :key="ai"
                  class="px-2 py-1.5 text-[11px] cursor-pointer flex items-center justify-between gap-2"
                  :class="ai === selOf(r.step) ? 'text-main bg-subtle/60' : 'text-soft hover:bg-subtle'"
                  @mouseenter="emit('preview-alt', r.step, ai)"
                  @click="chooseAlt(r.step, ai)"
                >
                  <span>{{ altOptionLabel(r.step, ai) }}</span>
                  <span v-if="altTags(r.step, ai)" class="text-[9px] text-main shrink-0">
                    {{ altTags(r.step, ai) }}
                  </span>
                </div>
              </div>
            </div>

            <!-- 展开：路线细节（换乘 / 步行 / 驾车逐步指令） -->
            <div
              v-if="isExpanded(r.step) && detailOf(r.step)"
              class="mt-1.5 px-2 py-1.5 rounded bg-subtle/60 text-[11px] leading-relaxed"
            >
              <div
                v-for="(p, pi) in detailOf(r.step).parts"
                :key="pi"
                class="flex items-start gap-1.5 py-0.5"
              >
                <span
                  class="w-2 h-2 rounded-full shrink-0 mt-1"
                  :style="{ background: p.color || (p.kind === 'walk' ? '#9ca3af' : '#3b82f6') }"
                ></span>
                <span class="flex-1 text-soft">{{ partText(p) }}</span>
                <span class="shrink-0 text-faint">{{ partMeta(p) }}</span>
              </div>
              <p v-if="detailOf(r.step).fallback" class="text-[10px] text-[rgb(var(--c-warn-text))] mt-1">
                该段接口返回异常，地图上以直线示意
              </p>
            </div>
          </div>
          </template>
        </div>

        <!-- 不可达提示 -->
        <div
          v-if="result.unreachableAll && result.unreachableAll.length > 0"
          class="mt-3 text-[11px] text-[rgb(var(--c-warn-text))] bg-[rgb(var(--c-warn-bg))] border border-[rgb(var(--c-warn-border))] rounded p-2"
        >
          有 {{ result.unreachableAll.length }} 对点位之间无可用路线，相关距离已按不可达处理
        </div>
      </div>
    </div>

    <!-- 导出 -->
    <div v-if="result" class="px-3 py-2 border-t border-line flex gap-2">
      <button
        class="flex-1 px-2 py-1.5 text-xs text-soft border border-edge rounded hover:bg-subtle"
        @click="exportCSV"
      >
        导出 CSV
      </button>
      <button
        class="flex-1 px-2 py-1.5 text-xs text-soft border border-edge rounded hover:bg-subtle"
        @click="exportJSON"
      >
        导出 JSON
      </button>
    </div>
  </aside>
</template>
