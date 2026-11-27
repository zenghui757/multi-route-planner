<script setup>
/**
 * SettingsDialog.vue —— 设置弹窗（唯一职责：让用户配置 Key 与可调参数）
 */
import { ref, watch } from 'vue';
import { getSettings, updateSettings, resetSettings, DEFAULTS } from '../core/config.js';
import { createLogger } from '../core/logger.js';

const log = createLogger('SettingsDialog');

const props = defineProps({
  visible: { type: Boolean, default: false }
});
const emit = defineEmits(['close']);

const form = ref({ ...getSettings() });

watch(
  () => props.visible,
  (v) => {
    if (v) {
      form.value = { ...getSettings() };
      log.debug('打开设置面板');
    }
  }
);

function save() {
  updateSettings({
    amapJsKey: form.value.amapJsKey.trim(),
    amapSecurityCode: form.value.amapSecurityCode.trim(),
    amapWebKey: form.value.amapWebKey.trim(),
    llmBaseUrl: form.value.llmBaseUrl.trim(),
    llmApiKey: form.value.llmApiKey.trim(),
    llmModel: form.value.llmModel.trim(),
    maxPoints: Number(form.value.maxPoints) || DEFAULTS.MAX_POINTS,
    requestIntervalMs: Number(form.value.requestIntervalMs) || DEFAULTS.REQUEST_INTERVAL_MS,
    requestTimeoutMs: Number(form.value.requestTimeoutMs) || DEFAULTS.REQUEST_TIMEOUT_MS,
    maxRetry: Number(form.value.maxRetry) ?? DEFAULTS.MAX_RETRY,
    transitCity: (form.value.transitCity || '').trim() || DEFAULTS.TRANSIT_CITY
  });
  log.info('设置已保存');
  emit('close');
}

function reset() {
  const s = resetSettings();
  form.value = { ...s };
}
</script>

<template>
  <div
    v-if="visible"
    class="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
    @click.self="emit('close')"
  >
    <div class="bg-panel border border-line rounded-lg w-[520px] max-h-[85vh] overflow-y-auto">
      <div class="px-4 py-3 border-b border-line flex items-center justify-between">
        <h2 class="text-sm font-semibold text-strong">设置</h2>
        <button class="text-muted hover:text-main" @click="emit('close')">×</button>
      </div>

      <div class="p-4 space-y-5">
        <!-- 高德配置 -->
        <section>
          <h3 class="text-xs font-semibold text-soft mb-2">高德地图</h3>
          <div class="space-y-3">
            <div>
              <label class="block text-[11px] text-muted mb-1">JS API Key（Web端）</label>
              <input
                v-model="form.amapJsKey"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
                placeholder="用于地图渲染与地理编码"
              />
              <p class="text-[10px] text-faint mt-1 leading-relaxed">
                <span class="text-muted font-medium">用途：</span>在浏览器里渲染地图、地图选点、地址搜索与地理编码。<br />
                <span class="text-muted font-medium">申请：</span>console.amap.com → 应用管理 → 创建新应用 →
                添加 Key，平台选择「<strong>Web端 (JS API)</strong>」。<br />
                <span class="text-muted font-medium">注意：</span>此 Key 需配套下方安全密钥；
                若配置了域名白名单，需包含 localhost。
              </p>
            </div>
            <div>
              <label class="block text-[11px] text-muted mb-1">安全密钥</label>
              <input
                v-model="form.amapSecurityCode"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
                placeholder="JS API 绑定的安全密钥"
              />
              <p class="text-[10px] text-faint mt-1 leading-relaxed">
                <span class="text-muted font-medium">用途：</span>配合上面的 JS API Key 做安全校验（2021 年后申请的 Key 必填）。<br />
                <span class="text-muted font-medium">在哪里看：</span>控制台该 JS Key 的详情/「设置」里，
                名为安全密钥（securityJsCode），原样复制到这里。
              </p>
            </div>
            <div>
              <label class="block text-[11px] text-muted mb-1">
                Web 服务 Key（距离矩阵）
              </label>
              <input
                v-model="form.amapWebKey"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
                placeholder="用于获取真实路网距离"
              />
              <p class="text-[10px] text-faint mt-1 leading-relaxed">
                <span class="text-muted font-medium">用途：</span>通过 HTTP 接口获取真实路网距离与路线
                （距离矩阵、路径规划），是本工具计算的核心，不在网页里显示地图。<br />
                <span class="text-muted font-medium">申请：</span>同一个应用下<strong>再添加一个 Key</strong>，
                平台选择「<strong>Web服务</strong>」。<br />
                <span class="text-muted font-medium">注意：</span>它与 JS API Key 是
                <strong>两个不同的 Key，不能混用</strong>——填反会报 INVALID_USER_KEY(10001)。
                个人账号有每日调用配额，10 个点规划一次约 45 次请求。
              </p>
            </div>
          </div>
        </section>

        <!-- 大模型配置 -->
        <section>
          <h3 class="text-xs font-semibold text-soft mb-2">大模型（AI 智能规划）</h3>
          <div class="space-y-2">
            <div>
              <label class="block text-[11px] text-muted mb-1">服务地址 Base URL</label>
              <input
                v-model="form.llmBaseUrl"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
                placeholder="https://api.deepseek.com"
              />
            </div>
            <div>
              <label class="block text-[11px] text-muted mb-1">API Key</label>
              <input
                v-model="form.llmApiKey"
                type="password"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
                placeholder="留空则无法使用 AI 助手"
              />
              <p class="text-[10px] text-faint mt-1 leading-relaxed">
                <span class="text-muted font-medium">用途：</span>仅 AI 助手对话使用，手动规划完全不需要它
                （距离与路线数据都来自高德接口，不经大模型）。<br />
                <span class="text-muted font-medium">申请：</span>platform.deepseek.com
                （或所选兼容服务商的开放平台）注册后创建 API Key。
              </p>
            </div>
            <div>
              <label class="block text-[11px] text-muted mb-1">模型名称</label>
              <input
                v-model="form.llmModel"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
                placeholder="deepseek-chat"
              />
            </div>
          </div>
          <p class="text-[11px] text-faint mt-1.5">
            支持任何 OpenAI 兼容接口（DeepSeek、通义、智谱、Kimi 等），
            请填写对应的 Base URL 与模型名。
          </p>
        </section>

        <!-- 运行参数 -->
        <section>
          <h3 class="text-xs font-semibold text-soft mb-2">运行参数</h3>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[11px] text-muted mb-1">公交城市</label>
              <input
                v-model="form.transitCity"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
                placeholder="公交路线按此城市计算"
              />
            </div>
            <div>
              <label class="block text-[11px] text-muted mb-1">点位数上限</label>
              <input
                v-model.number="form.maxPoints"
                type="number"
                min="2"
                max="50"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
              />
            </div>
            <div>
              <label class="block text-[11px] text-muted mb-1">请求间隔(ms)</label>
              <input
                v-model.number="form.requestIntervalMs"
                type="number"
                min="0"
                step="50"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
              />
            </div>
            <div>
              <label class="block text-[11px] text-muted mb-1">超时(ms)</label>
              <input
                v-model.number="form.requestTimeoutMs"
                type="number"
                min="1000"
                step="1000"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
              />
            </div>
            <div>
              <label class="block text-[11px] text-muted mb-1">重试次数</label>
              <input
                v-model.number="form.maxRetry"
                type="number"
                min="0"
                max="5"
                class="w-full text-xs bg-base text-strong border border-edge rounded px-2 py-1.5"
              />
            </div>
          </div>
          <p class="text-[11px] text-faint mt-1.5">
            请求间隔用于规避高德接口的 QPS 限制，默认 {{ DEFAULTS.REQUEST_INTERVAL_MS }}ms。
          </p>
        </section>

        <!-- 持久化说明：防止用户误以为关闭网页后要重新填写 -->
        <p class="text-[11px] text-faint leading-relaxed border-t border-line pt-3">
          <span class="text-muted font-medium">关于保存：</span>
          以上配置保存在本机浏览器的 localStorage——
          <span class="text-soft">关闭网页、明天再开、重启电脑都<span class="font-medium">不会丢失，无需重新填写</span></span>；
          仅在换浏览器、清除浏览器数据或换电脑时才需要重填。
          喜欢文件方式配置的，见项目内「API密钥配置」文件夹（含模板与示例）。
        </p>
      </div>

      <div class="px-4 py-3 border-t border-line flex justify-between">
        <button
          class="px-3 py-1.5 text-xs text-muted border border-edge rounded hover:bg-subtle"
          @click="reset"
        >
          恢复默认参数
        </button>
        <div class="flex gap-2">
          <button
            class="px-3 py-1.5 text-xs text-soft border border-edge rounded hover:bg-subtle"
            @click="emit('close')"
          >
            取消
          </button>
          <button
            class="px-4 py-1.5 text-xs bg-blue-600 text-white rounded hover:bg-blue-500"
            @click="save"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
