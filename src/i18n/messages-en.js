/**
 * English messages for the Route Planner.
 * Keys are the Simplified Chinese source strings (plus a few named keys for
 * long HTML blocks / strings with interpolation).
 */
export default {
  /* ---------- app shell ---------- */
  '整合版路径规划工具': 'Route Planner',
  '尚未配置高德 API Key——地图与路线规划暂不可用。点击「去配置」在设置面板填写（一次填写永久保存在本机，关掉网页也不用重填），或打开项目内「api-key-config」文件夹，按说明用配置文件方式填写。申请入口：console.amap.com':
    'AMap API Key is not configured yet — map and route planning are unavailable. Click “Configure” to fill it in the settings panel (saved on this device; no need to re-enter after closing), or open the “api-key-config” folder and follow the file-based instructions. Apply at console.amap.com',
  '去配置': 'Configure',
  '就绪': 'Ready',
  '隐藏日志 / 错误': 'Hide logs / errors',
  '显示日志 / 错误': 'Show logs / errors',
  '个点位': '{n} stops',

  /* ---------- header ---------- */
  '路径规划工具': 'Route Planner',
  '中心辐射': 'Hub & Spoke',
  '闭环路线': 'Loop',
  '单程路线': 'One-way',
  '以中心点为枢纽，分别往返各目标点（如配送、巡查）':
    'A central hub with round trips to each target (e.g. delivery, inspection)',
  '从起点出发转一圈回到起点（如环线配送、巡检）':
    'Leave the start, visit every stop, then return to the start (e.g. circular delivery, patrol)',
  '从起点出发依次经过各点，不回起点':
    'Visit every stop in order without returning to the start',
  '同起点 → 多终点': 'One origin → many destinations',
  '多起点 → 同终点': 'Many origins → one destination',
  '驾车': 'Driving',
  '步行': 'Walking',
  '骑行': 'Cycling',
  '公交': 'Transit',
  '地图底图样式（选中后自动记住，不再随日间/夜间切换）':
    'Map style (remembered; stops following the light/dark theme)',
  '地图：{name}': 'Map: {name}',
  '地图：跟随主题': 'Map: follow theme',
  '标准': 'Standard',
  '幻影黑': 'Phantom Black',
  '极夜蓝': 'Polar Night',
  '靛青蓝': 'Indigo',
  '月光银': 'Moonlight Silver',
  '远山黛': 'Mountain Mist',
  '雅士灰': 'Classic Gray',
  '草色青': 'Meadow Green',
  '马卡龙': 'Macaron',
  '夜间模式': 'Dark',
  '日间模式': 'Light',
  '切换到夜间模式': 'Switch to dark mode',
  '切换到日间模式': 'Switch to light mode',
  '示例': 'Demo',
  '历史': 'History',
  '设置': 'Settings',
  'AI 助手': 'AI Assistant',
  '开始规划': 'Plan route',
  '规划中…': 'Planning…',
  '本次使用期间的规划记录（关闭网页自动清零）':
    'Route history for this session (cleared when the page closes)',
  '语言': 'Language',

  /* ---------- point panel ---------- */
  '中心点与目标': 'Hub & Targets',
  '点位管理': 'Stops',
  '收起': 'Collapse',
  '批量粘贴': 'Bulk paste',
  '输入目标地址后回车': 'Enter a destination address and press Enter',
  '输入地址后回车': 'Enter an address and press Enter',
  '加': 'Add',
  '支持换行、逗号、顿号、分号、Tab 等分隔（可混用）&#10;例如：&#10;北京南站、天安门、中关村、五道口':
    'Separate by newline, comma, semicolon, Tab, etc. (you can mix them)\nExample:\nBeijing South, Tiananmen, Zhongguancun, Wudaokou',
  '批量添加': 'Add all',
  '中心点': 'Hub',
  '起点': 'Start',
  '终点（可选）': 'End (optional)',
  '不指定（自动选择）': 'Auto (choose the best)',
  '尚未添加点位': 'No stops yet',
  '可在上方输入地址，或点击「示例」快速体验':
    'Type an address above, or click “Demo” to try it',
  '保存': 'Save',
  '取消': 'Cancel',
  '尚未解析坐标': 'Coordinates not resolved yet',
  '待解析': 'Pending',
  '修改': 'Edit',
  '清空全部': 'Clear all',

  /* ---------- map view ---------- */
  '底图瓦片未加载：你的高德 JS Key 可能设置了域名白名单，而当前地址不在其中。请到高德控制台给该 Key 添加 localhost 白名单（或改用无白名单的 Key），详见 使用说明书.md 第八节 Q1。':
    'Map tiles failed to load: your AMap JS Key may have a domain whitelist that does not include this origin. Add localhost to that key’s whitelist (or use a key without a whitelist) in the AMap console. See section 8, Q1 of 使用说明书.md.',
  '关闭提示（本次会话不再显示）': 'Dismiss (do not show again this session)',
  '图层': 'Layers',
  '图层：底图类型 / 实时路况 / 视角': 'Layers: base map / live traffic / view angle',
  '编辑模式已开启：点击地图加点，点击标记删点':
    'Edit mode is on: click the map to add stops, click a marker to remove it',
  '开启编辑模式后才能在地图上选点': 'Turn on edit mode to pick stops on the map',
  '编辑中（点击标记可删点）': 'Editing (click a marker to remove it)',
  '编辑选点': 'Edit stops',
  '地图类型': 'Base map',
  '标准地图': 'Standard',
  '卫星地图': 'Satellite',
  '卫星+路网': 'Satellite + labels',
  '地图显示': 'Show on map',
  '实时路况': 'Live traffic',
  '3D 视角': '3D view',
  '地图配色请用顶部「地图：」下拉切换': 'Switch colors with the “Map:” dropdown in the header',
  '点击地图空白处：新增点位': 'Click an empty spot on the map: add a stop',
  '点击已有标记：移除该点': 'Click an existing marker: remove that stop',

  /* ---------- result panel ---------- */
  '规划结果': 'Results',
  '添加点位后点击「开始规划」': 'Add stops and click “Plan route”',
  '结果将在这里显示': 'Results will appear here',
  '总距离': 'Total distance',
  '预计总时长': 'Est. duration',
  '各分支合计': 'Sum of branches',
  '最远分支': 'Farthest branch',
  '已按各段真实用时优化顺序（数据来自高德逐段路线规划）':
    'Order optimized by actual leg durations (from AMap route planning)',
  '已用动态规划（Held-Karp）求得全局最优顺序':
    'Global optimum found with Held-Karp dynamic programming',
  '终点未指定，已自动选择总用时最短的「{name}」（已对比全部候选终点）':
    'No end point selected; picked the fastest “{name}” (compared all candidates)',
  '距离矩阵来自缓存': 'Distance matrix from cache',
  '绘制路线': 'Drawing routes',
  '有 {n} 段路线接口未返回，地图上以直线示意（可稍后重新规划）':
    '{n} legs had no route returned; shown as straight lines (re-plan later)',
  '按距离排序（{dir}）': 'Sorted by distance ({dir})',
  '中心 → 各点': 'hub → stops',
  '各点 → 中心': 'stops → hub',
  '不可达': 'Unreachable',
  '收起路线细节': 'Collapse leg details',
  '展开路线细节': 'Expand leg details',
  '选择走哪条路线（驾车多方案）': 'Choose the route (driving alternatives)',
  '该段接口返回异常，地图上以直线示意':
    'Route API failed for this leg; shown as a straight line',
  '相比初始解优化 {d}（{n} 轮迭代）':
    'Improved by {d} over the initial solution ({n} iterations)',
  '最优顺序（{mode}）': 'Optimal order ({mode})',
  '返回起点': 'Return to start',
  '有 {n} 对点位之间无可用路线，相关距离已按不可达处理':
    '{n} pairs of stops have no available route and are treated as unreachable',
  '导出 CSV': 'Export CSV',
  '导出 JSON': 'Export JSON',
  '高德推荐': 'AMap best',
  '方案 {n}': 'Option {n}',
  '最快': 'Fastest',
  '最短': 'Shortest',
  '地铁': 'Subway',
  '公交': 'Bus',
  '步行 {d}': 'Walk {d}',
  '换乘': 'Transfer',
  '乘坐': 'Ride',
  '站': 'stops',
  '点{n}': 'Stop {n}',
  '点位': 'Stop',
  '距离(米)': 'Distance (m)',
  '时长(秒)': 'Duration (s)',
  '是否可达': 'Reachable',
  '步骤': 'Step',
  '从': 'From',
  '到': 'To',
  '备注': 'Note',
  '是': 'Yes',
  '否': 'No',
  '结果已导出为 CSV': 'Results exported as CSV',
  '结果已导出为 JSON': 'Results exported as JSON',

  /* ---------- history dialog ---------- */
  '规划历史': 'Route history',
  '本次使用期间自动记录（最多 20 条）；关闭网页后自动清零，刷新页面不丢失':
    'Saved automatically for this session (max 20); cleared when the page closes, kept across refresh',
  '暂无历史记录': 'No history yet',
  '完成一次规划后会自动记录在这里': 'Completed plans are saved here automatically',
  '{n} 个点': '{n} stops',
  '恢复': 'Restore',
  '删除': 'Delete',
  '删除这条历史': 'Delete this record',
  '清空历史': 'Clear history',
  '关闭': 'Close',

  /* ---------- log panel ---------- */
  '日志 ({n})': 'Logs ({n})',
  '错误 ({n})': 'Errors ({n})',
  '级别': 'Level',
  '清空': 'Clear',
  '暂无日志': 'No logs',
  '暂无错误记录': 'No errors',

  /* ---------- settings dialog ---------- */
  '高德地图': 'AMap',
  'JS API Key（Web端）': 'JS API Key (Web)',
  '用于地图渲染与地理编码': 'Used for map rendering and geocoding',
  '用途：': 'Purpose: ',
  '申请：': 'Apply: ',
  '注意：': 'Note: ',
  '在哪里看：': 'Where to find it: ',
  '在浏览器里渲染地图、地图选点、地址搜索与地理编码。':
    'Renders the map in the browser, picks stops, searches addresses and geocodes.',
  'console.amap.com → 应用管理 → 创建新应用 → 添加 Key，平台选择「Web端 (JS API)」。':
    'console.amap.com → Application Management → Create application → Add Key, platform “Web (JS API)”.',
  '此 Key 需配套下方安全密钥；若配置了域名白名单，需包含 localhost。':
    'This key needs the Security Code below; if a domain whitelist is set it must include localhost.',
  '安全密钥': 'Security Code',
  'JS API 绑定的安全密钥': 'Security code bound to the JS API Key',
  '配合上面的 JS API Key 做安全校验（2021 年后申请的 Key 必填）。':
    'Security check paired with the JS API Key above (required for keys issued after 2021).',
  '控制台该 JS Key 的详情/「设置」里，名为安全密钥（securityJsCode），原样复制到这里。':
    'In the console open that JS Key → Details / Settings, copy the “securityJsCode” value as is.',
  'Web 服务 Key（距离矩阵）': 'Web Service Key (distance matrix)',
  '用于获取真实路网距离': 'Fetches real road distances',
  '通过 HTTP 接口获取真实路网距离与路线（距离矩阵、路径规划），是本工具计算的核心，不在网页里显示地图。':
    'Fetches real road distances and routes over HTTP (distance matrix, route planning) — the core of this tool; it does not display a map.',
  '同一个应用下': 'In the same application, ',
  '再添加一个 Key': 'add another Key',
  '平台选择「': 'choose platform “',
  'Web服务': 'Web Service',
  '它与 JS API Key 是': 'It is a different key from the JS API Key — ',
  '两个不同的 Key，不能混用': 'never mix them up',
  '——填反会报 INVALID_USER_KEY(10001)。个人账号有每日调用配额，10 个点规划一次约 45 次请求。':
    ' — swapping them raises INVALID_USER_KEY(10001). Personal accounts have a daily quota; planning 10 stops takes about 45 requests.',
  '大模型（AI 智能规划）': 'LLM (AI planning)',
  '服务地址 Base URL': 'Base URL',
  '留空则无法使用 AI 助手': 'Leave empty to disable the AI assistant',
  '仅 AI 助手对话使用，手动规划完全不需要它（距离与路线数据都来自高德接口，不经大模型）。':
    'Only used by the AI assistant chat; manual planning does not need it (distances and routes come from AMap, never via the LLM).',
  '（或所选兼容服务商的开放平台）注册后创建 API Key。':
    ' (or your compatible provider’s console) and create an API Key.',
  '模型名称': 'Model name',
  '支持任何 OpenAI 兼容接口（DeepSeek、通义、智谱、Kimi 等），请填写对应的 Base URL 与模型名。':
    'Works with any OpenAI-compatible API (DeepSeek, Qwen, Zhipu, Kimi, etc.); fill in the matching Base URL and model name.',
  '运行参数': 'Runtime parameters',
  '公交城市': 'Transit city',
  '公交路线按此城市计算': 'Transit routes are computed for this city',
  '点位数上限': 'Max stops',
  '请求间隔(ms)': 'Request interval (ms)',
  '超时(ms)': 'Timeout (ms)',
  '重试次数': 'Retries',
  '请求间隔用于规避高德接口的 QPS 限制，默认 {n}ms。':
    'The request interval avoids AMap QPS limits; default {n}ms.',
  '关于保存：': 'About saving: ',
  '以上配置保存在本机浏览器的 localStorage——':
    'All settings are stored in this browser’s localStorage — ',
  '关闭网页、明天再开、重启电脑都': 'closing the page, reopening tomorrow or rebooting ',
  '不会丢失，无需重新填写': 'will not lose them; no need to re-enter',
  '；仅在换浏览器、清除浏览器数据或换电脑时才需要重填。喜欢文件方式配置的，见项目内「api-key-config」文件夹（含模板与示例）。':
    '. You only need to re-enter them when switching browsers, clearing browser data or changing computers. For a file-based setup, see the “api-key-config” folder (templates and examples included).',
  '恢复默认参数': 'Reset defaults',

  /* ---------- AI drawer ---------- */
  'AI 路径规划助手': 'AI Route Assistant',
  '用自然语言描述需求，距离由真实路网计算':
    'Describe your trip in natural language; distances come from the real road network',
  '例如：': 'For example:',
  '「从北京南站出发，依次去天安门、中关村、五道口，最后回北京南站」':
    '“Leave Beijing South, visit Tiananmen, Zhongguancun and Wudaokou, then return to Beijing South”',
  '「帮我规划一条不回起点的最短路線」':
    '“Plan a one-way route that does not return to the start”',
  '调用工具：': 'Tool call: ',
  '思考中…': 'Thinking…',
  '描述你的规划需求（Enter 发送，Shift+Enter 换行）':
    'Describe your planning request (Enter to send, Shift+Enter for a new line)',
  '发送': 'Send',
  // 角色徽标（心=中心点 / 起=起点 / 终=终点）与内置示例地名
  "心": "C",
  "起": "S",
  "终": "E",
  "北京南站": "Beijing South Railway Station",
  "天安门": "Tiananmen",
  "中关村": "Zhongguancun",
  "五道口": "Wudaokou",
  "望京SOHO": "Wangjing SOHO",
  "鸟巢": "Bird's Nest"
};
