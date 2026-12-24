<script setup>
/**
 * PointPanel.vue —— 点位管理面板（唯一职责：管理待规划的点位集合）
 */
import { ref, onMounted } from 'vue';
import { createLogger } from '../core/logger.js';
import { getAMap } from '../core/amapLoader.js';
import { t } from '../i18n/index.js';

const log = createLogger('PointPanel');

const props = defineProps({
  points: { type: Array, required: true },
  mode: { type: String, required: true },
  startIndex: { type: Number, default: 0 },
  endIndex: { type: [Number, null], default: null },
  disabled: { type: Boolean, default: false }
});

const emit = defineEmits([
  'add',
  'remove',
  'update',
  'clear',
  'update:startIndex',
  'update:endIndex',
  'paste'
]);

const input = ref('');
const showPaste = ref(false);
const pasteText = ref('');

function handleAdd() {
  const text = input.value.trim();
  if (!text) return;
  log.info(`用户新增地址: ${text}`);
  emit('add', { name: text, address: text });
  input.value = '';
}

function handlePaste() {
  const text = pasteText.value.trim();
  if (!text) return;
  log.info('用户批量粘贴地址');
  emit('paste', text);
  pasteText.value = '';
  showPaste.value = false;
}

// ===== 单个地点内联修改 =====
const editingId = ref(null);
const editText = ref('');

/** 开始修改某地点：进入内联编辑态 */
function startEdit(p) {
  editingId.value = p.id;
  editText.value = p.name;
}

/** 取消修改 */
function cancelEdit() {
  editingId.value = null;
  editText.value = '';
}

/** 保存修改 */
function saveEdit(id) {
  const text = editText.value.trim();
  if (!text) {
    cancelEdit();
    return;
  }
  emit('update', { id, name: text });
  cancelEdit();
}

const isStar = () => props.mode === 'star';
const isOpen = () => props.mode === 'open';

/**
 * 点位在列表中的角色（决定徽标与底色）：
 *  - star 模式：startIndex 是「中心」（蓝色心），不显示终点
 *  - closed 模式：startIndex 是「起点」（绿色起），不显示终点
 *  - open 模式：startIndex「起点」+ endIndex「终点」（红色终）
 * 切换模式后旧角色自动失效，避免残留上色
 */
const roleOf = (i) => {
  if (props.mode === 'star') return i === props.startIndex ? 'hub' : 'normal';
  if (i === props.startIndex) return 'start';
  if (props.mode === 'open' && props.endIndex !== null && i === props.endIndex) return 'end';
  return 'normal';
};

/** 各角色对应的行底色 / 徽标样式 / 徽标文字 */
const ROLE_UI = {
  hub: {
    row: 'bg-blue-500/10 border border-blue-500/40',
    badge: 'bg-blue-600 text-white',
    text: '心'
  },
  start: {
    row: 'bg-[rgb(var(--c-ok-bg))] border border-[rgb(var(--c-ok-border))]',
    badge: 'bg-green-600 text-white',
    text: '起'
  },
  end: {
    row: 'bg-[rgb(var(--c-error-bg))] border border-[rgb(var(--c-error-border))]',
    badge: 'bg-red-600 text-white',
    text: '终'
  },
  normal: {
    row: 'bg-base/60 border border-line/40',
    badge: 'bg-subtle text-main',
    text: ''
  }
};

// 搜索输入框 DOM 引用
const inputRef = ref(null);

// 挂载后绑定高德 AutoComplete（搜索下拉提示），选中即带坐标添加
onMounted(async () => {
  try {
    const AMap = await getAMap();
    if (!inputRef.value) return;
    const auto = new AMap.AutoComplete({
      input: inputRef.value,
      city: '全国',
      output: 'json'
    });
    auto.on('select', (e) => {
      const poi = e && e.poi;
      if (!poi) return;
      const loc = poi.location;
      const lng = loc && typeof loc.getLng === 'function' ? loc.getLng() : loc && loc.lng;
      const lat = loc && typeof loc.getLat === 'function' ? loc.getLat() : loc && loc.lat;
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
        log.warn('选中项无坐标，已忽略', { name: poi.name });
        return;
      }
      log.info('搜索选中', { name: poi.name, lng, lat });
      emit('add', {
        name: poi.name || '',
        address: poi.district + (poi.address || ''),
        lng,
        lat
      });
      // 清空输入（同时清 v-model 与 DOM 实际值）
      input.value = '';
      if (inputRef.value) inputRef.value.value = '';
    });
    log.debug('搜索自动补全已启用');
  } catch (err) {
    log.warn('搜索自动补全初始化失败', err && err.message);
  }
});
</script>

<template>
  <aside class="w-64 bg-panel border-r border-line flex flex-col shrink-0">
    <div class="px-3 py-2 border-b border-line">
      <div class="flex items-center justify-between mb-2">
        <h2 class="text-xs font-semibold text-main">
          {{ isStar() ? '中心点与目标' : '点位管理' }}
        </h2>
        <button
          class="text-[11px] text-muted hover:text-main"
          @click="showPaste = !showPaste"
        >
          {{ showPaste ? '收起' : '批量粘贴' }}
        </button>
      </div>

      <!-- 单个添加 -->
      <div class="flex gap-1.5">
        <input
          ref="inputRef"
          v-model="input"
          :placeholder="isStar() ? '输入目标地址后回车' : '输入地址后回车'"
          :disabled="disabled"
          class="flex-1 min-w-0 text-xs bg-base text-strong border border-edge rounded px-2 py-1.5 placeholder-faint appearance-none focus:outline-none focus:border-blue-500"
          @keyup.enter="handleAdd"
        />
        <button
          class="px-2.5 text-xs bg-blue-600 text-white rounded hover:bg-blue-500 disabled:bg-subtle disabled:text-faint"
          :disabled="disabled"
          @click="handleAdd"
        >
          加
        </button>
      </div>

      <!-- 批量粘贴 -->
      <div v-if="showPaste" class="mt-2">
        <textarea
          v-model="pasteText"
          rows="4"
          placeholder="支持换行、逗号、顿号、分号、Tab 等分隔（可混用）&#10;例如：&#10;北京南站、天安门、中关村、五道口"
          class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5 placeholder-faint appearance-none focus:outline-none focus:border-blue-500 resize-none"
        ></textarea>
        <button
          class="w-full mt-1 px-2 py-1 text-xs bg-subtle text-main rounded hover:bg-subtle"
          @click="handlePaste"
        >
          批量添加
        </button>
      </div>
    </div>

    <!-- 起点 / 中心点 设置 -->
    <div v-if="points.length > 0" class="px-3 py-2 border-b border-line">
      <label class="block text-[11px] text-muted mb-1">
        {{ isStar() ? '中心点' : '起点' }}
      </label>
      <select
        :value="startIndex"
        class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
        @change="emit('update:startIndex', Number($event.target.value))"
      >
        <option v-for="(p, i) in points" :key="p.id" :value="i">
          {{ i + 1 }}. {{ p.name }}
        </option>
      </select>

      <!-- 终点设置（仅开路模式） -->
      <div v-if="isOpen()" class="mt-2">
        <label class="block text-[11px] text-muted mb-1">终点（可选）</label>
        <select
          :value="endIndex === null ? '' : endIndex"
          class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
          @change="
            emit('update:endIndex', $event.target.value === '' ? null : Number($event.target.value))
          "
        >
          <option value="">不指定（自动选择）</option>
          <option
            v-for="(p, i) in points"
            :key="p.id"
            :value="i"
            :disabled="i === startIndex"
          >
            {{ i + 1 }}. {{ p.name }}
          </option>
        </select>
      </div>
    </div>

    <!-- 点位列表 -->
    <div class="flex-1 overflow-y-auto px-2 py-2">
      <div v-if="points.length === 0" class="text-[11px] text-faint px-1 py-4 text-center">
        尚未添加点位<br />可在上方输入地址，或点击「示例」快速体验
      </div>

      <div
        v-for="(p, i) in points"
        :key="p.id"
        class="flex items-center gap-2 px-2 py-1.5 mb-1 rounded text-xs"
        :class="ROLE_UI[roleOf(i)].row"
      >
        <span
          class="w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0"
          :class="ROLE_UI[roleOf(i)].badge"
        >
          {{ ROLE_UI[roleOf(i)].text ? t(ROLE_UI[roleOf(i)].text) : i + 1 }}
        </span>

        <!-- 编辑态：内联输入框 + 保存/取消 -->
        <template v-if="editingId === p.id">
          <input
            v-model="editText"
            class="flex-1 min-w-0 text-xs bg-base text-strong border border-blue-500 rounded px-1.5 py-0.5 appearance-none focus:outline-none"
            @keyup.enter="saveEdit(p.id)"
            @keyup.esc="cancelEdit"
          />
          <button
            class="text-faint hover:text-green-400 shrink-0 px-1"
            title="保存"
            @click="saveEdit(p.id)"
          >
            ✓
          </button>
          <button
            class="text-faint hover:text-red-400 shrink-0 px-1"
            title="取消"
            @click="cancelEdit"
          >
            ✕
          </button>
        </template>

        <!-- 普通态：名称 + 待解析徽标 + 修改/删除按钮 -->
        <template v-else>
          <span class="flex-1 min-w-0 truncate text-main" :title="p.name">{{ p.name }}</span>
          <span
            v-if="!Number.isFinite(p.lng)"
            class="text-[10px] text-amber-500 shrink-0"
            title="尚未解析坐标"
            >待解析</span
          >
          <button
            class="text-faint hover:text-blue-400 shrink-0 px-1"
            :disabled="disabled"
            title="修改"
            @click="startEdit(p)"
          >
            ✎
          </button>
          <button
            class="text-faint hover:text-red-400 shrink-0 px-1"
            :disabled="disabled"
            @click="emit('remove', p.id)"
          >
            ×
          </button>
        </template>
      </div>
    </div>

    <div v-if="points.length > 0" class="px-3 py-2 border-t border-line">
      <button
        class="w-full px-2 py-1 text-xs text-muted border border-edge rounded hover:bg-subtle"
        :disabled="disabled"
        @click="emit('clear')"
      >
        清空全部
      </button>
    </div>
  </aside>
</template>
