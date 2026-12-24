/**
 * 富文本块（含 <b>/<br> 等标记）的多语言词条。
 * 模板里用 v-html="t('html.xxx')" 渲染；内容全部是静态文案，无用户输入。
 */
const LABEL = (s) => '<span class="text-muted font-medium">' + s + '</span>';

export default {
  'zh-CN': {
    'html.banner':
      '<strong>尚未配置高德 API Key</strong>——地图与路线规划暂不可用。点击「去配置」在设置面板填写（<strong>一次填写永久保存在本机，关掉网页也不用重填</strong>），或打开项目内「api-key-config」文件夹，按说明用配置文件方式填写。申请入口：console.amap.com',
    'html.settingsJs':
      LABEL('用途：') + '在浏览器里渲染地图、地图选点、地址搜索与地理编码。<br />' +
      LABEL('申请：') + 'console.amap.com → 应用管理 → 创建新应用 → 添加 Key，平台选择「<strong>Web端 (JS API)</strong>」。<br />' +
      LABEL('注意：') + '此 Key 需配套下方安全密钥；若配置了域名白名单，需包含 localhost。',
    'html.settingsSec':
      LABEL('用途：') + '配合上面的 JS API Key 做安全校验（2021 年后申请的 Key 必填）。<br />' +
      LABEL('在哪里看：') + '控制台该 JS Key 的详情/「设置」里，名为安全密钥（securityJsCode），原样复制到这里。',
    'html.settingsWeb':
      LABEL('用途：') + '通过 HTTP 接口获取真实路网距离与路线（距离矩阵、路径规划），是本工具计算的核心，不在网页里显示地图。<br />' +
      LABEL('申请：') + '同一个应用下<strong>再添加一个 Key</strong>，平台选择「<strong>Web服务</strong>」。<br />' +
      LABEL('注意：') + '它与 JS API Key 是<strong>两个不同的 Key，不能混用</strong>——填反会报 INVALID_USER_KEY(10001)。个人账号有每日调用配额，10 个点规划一次约 45 次请求。',
    'html.settingsLlm':
      LABEL('用途：') + '仅 AI 助手对话使用，手动规划完全不需要它（距离与路线数据都来自高德接口，不经大模型）。<br />' +
      LABEL('申请：') + 'platform.deepseek.com（或所选兼容服务商的开放平台）注册后创建 API Key。',
    'html.settingsPersist':
      LABEL('关于保存：') + '以上配置保存在本机浏览器的 localStorage——<span class="text-soft">关闭网页、明天再开、重启电脑都不会丢失，无需重新填写</span>；仅在换浏览器、清除浏览器数据或换电脑时才需要重填。喜欢文件方式配置的，见项目内「api-key-config」文件夹（含模板与示例）。',
    'html.tileHint':
      '底图瓦片未加载：你的高德 JS Key 可能设置了域名白名单，而当前地址不在其中。请到高德控制台给该 Key 添加 <code>localhost</code> 白名单（或改用无白名单的 Key），详见 使用说明书.md 第八节 Q1。'
  },
  en: {
    'html.banner':
      '<strong>AMap API Key is not configured yet</strong> — map and route planning are unavailable. Click “Configure” to fill it in the settings panel (<strong>saved on this device; no need to re-enter after closing</strong>), or open the “api-key-config” folder and follow the file-based instructions. Apply at console.amap.com',
    'html.settingsJs':
      LABEL('Usage: ') + 'Renders the map in the browser, picks stops, searches addresses and geocodes.<br />' +
      LABEL('Apply: ') + 'console.amap.com → Application Management → Create application → Add Key, platform “<strong>Web (JS API)</strong>”.<br />' +
      LABEL('Note: ') + 'This key needs the Security Code below; if a domain whitelist is configured it must include localhost.',
    'html.settingsSec':
      LABEL('Usage: ') + 'Security check paired with the JS API Key above (required for keys issued after 2021).<br />' +
      LABEL('Where to find it: ') + 'In the console open that JS Key → Details / Settings and copy the “securityJsCode” value as is.',
    'html.settingsWeb':
      LABEL('Usage: ') + 'Fetches real road distances and routes over HTTP (distance matrix, route planning) — the core of this tool; it does not display a map.<br />' +
      LABEL('Apply: ') + 'In the same application <strong>add another Key</strong>, platform “<strong>Web Service</strong>”.<br />' +
      LABEL('Note: ') + 'It is a <strong>different key from the JS API Key — never mix them up</strong>; swapping them raises INVALID_USER_KEY(10001). Personal accounts have a daily quota; planning 10 stops takes about 45 requests.',
    'html.settingsLlm':
      LABEL('Usage: ') + 'Only used by the AI assistant chat; manual planning does not need it (distances and routes come from AMap, never via the LLM).<br />' +
      LABEL('Apply: ') + 'Sign up at platform.deepseek.com (or your compatible provider’s console) and create an API Key.',
    'html.settingsPersist':
      LABEL('About saving: ') + 'All settings are stored in this browser’s localStorage — <span class="text-soft">closing the page, reopening tomorrow or rebooting will not lose them; no need to re-enter</span>. You only need to re-enter them when switching browsers, clearing browser data or changing computers. For a file-based setup, see the “api-key-config” folder (templates and examples included).',
    'html.tileHint':
      'Map tiles failed to load: your AMap JS Key may have a domain whitelist that does not include this origin. Add <code>localhost</code> to that key’s whitelist in the AMap console (or use a key without a whitelist). See section 8, Q1 of 使用说明书.md.'
  },
  ja: {
    'html.banner':
      '<strong>AMap API Key が未設定です</strong>——地図とルート検索は利用できません。「設定する」をクリックして設定パネルで入力してください（<strong>この端末に保存され、ページを閉じても再入力不要</strong>）。または「api-key-config」フォルダーの手順に従って設定ファイルで入力できます。取得先：console.amap.com',
    'html.settingsJs':
      LABEL('用途：') + 'ブラウザで地図を描画し、地点選択・住所検索・ジオコーディングを行います。<br />' +
      LABEL('取得：') + 'console.amap.com → アプリ管理 → 新規アプリ作成 → Key 追加、プラットフォームは「<strong>Web端 (JS API)</strong>」を選択。<br />' +
      LABEL('注意：') + 'このキーには下のセキュリティキーが必要です。ドメインホワイトリストを設定した場合は localhost を含めてください。',
    'html.settingsSec':
      LABEL('用途：') + '上記 JS API Key と組み合わせて認証します（2021 年以降発行のキーは必須）。<br />' +
      LABEL('確認場所：') + 'コンソールの該当 JS Key の詳細 / 設定にある「セキュリティキー（securityJsCode）」をそのまま貼り付けてください。',
    'html.settingsWeb':
      LABEL('用途：') + 'HTTP で実際の道路距離とルートを取得します（距離行列・経路検索）。本ツールの中核で、地図表示はしません。<br />' +
      LABEL('取得：') + '同じアプリ内で<strong>もう一つ Key を追加</strong>し、プラットフォームは「<strong>Web サービス</strong>」を選択。<br />' +
      LABEL('注意：') + 'JS API Key とは<strong>別の Key であり、混用できません</strong>——逆にすると INVALID_USER_KEY(10001) になります。個人アカウントには1日の呼び出し上限があり、10 地点の検索で約 45 リクエストです。',
    'html.settingsLlm':
      LABEL('用途：') + 'AI アシスタントの会話でのみ使用します。手動検索には不要です（距離・ルートは AMap から取得し、LLM を経由しません）。<br />' +
      LABEL('取得：') + 'platform.deepseek.com（または互換プロバイダーのコンソール）で登録し API Key を作成してください。',
    'html.settingsPersist':
      LABEL('保存について：') + '上記設定はこのブラウザの localStorage に保存されます——<span class="text-soft">ページを閉じても、翌日開いても、PC を再起動しても失われず、再入力は不要です</span>。ブラウザの変更・データ消去・PC の買い替え時のみ再入力が必要です。ファイル設定を好む場合は「api-key-config」フォルダー（テンプレートと例付き）を参照してください。',
    'html.tileHint':
      '地図タイルが読み込めません：AMap JS Key にドメインホワイトリストが設定され、現在のオリジンが含まれていない可能性があります。コンソールでそのキーに <code>localhost</code> を追加するか（またはホワイトリストなしのキーを使用）、使用说明书.md 第 8 節 Q1 を参照してください。'
  },
  ko: {
    'html.banner':
      '<strong>AMap API Key가 아직 없습니다</strong> — 지도와 경로 탐색을 사용할 수 없습니다. 「설정하기」를 눌러 설정 패널에서 입력하세요(<strong>이 기기에 저장되어 페이지를 닫아도 다시 입력할 필요 없음</strong>). 또는 「api-key-config」 폴더의 안내대로 설정 파일을 사용할 수 있습니다. 발급: console.amap.com',
    'html.settingsJs':
      LABEL('용도: ') + '브라우저에서 지도 렌더링, 지점 선택, 주소 검색, 지오코딩을 담당합니다.<br />' +
      LABEL('발급: ') + 'console.amap.com → 앱 관리 → 새 앱 만들기 → Key 추가, 플랫폼은 「<strong>Web端 (JS API)</strong>」 선택.<br />' +
      LABEL('주의: ') + '이 키에는 아래 보안 키가 필요하며, 도메인 화이트리스트가 있으면 localhost를 포함해야 합니다.',
    'html.settingsSec':
      LABEL('용도: ') + '위 JS API Key와 함께 보안 검증에 사용됩니다(2021년 이후 발급 키는 필수).<br />' +
      LABEL('확인 위치: ') + '콘솔에서 해당 JS Key의 상세/설정에 있는 보안 키(securityJsCode)를 그대로 붙여넣으세요.',
    'html.settingsWeb':
      LABEL('용도: ') + 'HTTP로 실제 도로 거리와 경로를 가져옵니다(거리 행렬·경로 탐색). 이 도구 계산의 핵심이며 지도를 표시하지는 않습니다.<br />' +
      LABEL('발급: ') + '같은 앱에서 <strong>Key를 하나 더 추가</strong>하고 플랫폼은 「<strong>Web 서비스</strong>」를 선택.<br />' +
      LABEL('주의: ') + 'JS API Key와는 <strong>서로 다른 Key라 혼용할 수 없습니다</strong> — 바꿔 넣으면 INVALID_USER_KEY(10001). 개인 계정은 일일 호출 한도가 있으며 지점 10개 탐색 시 약 45회 요청이 필요합니다.',
    'html.settingsLlm':
      LABEL('용도: ') + 'AI 도우미 대화에만 사용됩니다. 수동 탐색에는 필요 없습니다(거리와 경로는 AMap에서 가져오며 LLM을 거치지 않음).<br />' +
      LABEL('발급: ') + 'platform.deepseek.com(또는 선택한 호환 서비스 콘솔)에서 가입 후 API Key를 만드세요.',
    'html.settingsPersist':
      LABEL('저장 안내: ') + '위 설정은 이 브라우저의 localStorage에 저장됩니다 — <span class="text-soft">페이지를 닫거나 내일 다시 열거나 PC를 재부팅해도 사라지지 않으며 다시 입력할 필요 없습니다</span>. 브라우저를 바꾸거나 데이터를 지우거나 PC를 바꿀 때만 다시 입력하면 됩니다. 파일 방식은 「api-key-config」 폴더(템플릿·예시 포함)를 참고하세요.',
    'html.tileHint':
      '지도 타일을 불러오지 못했습니다: AMap JS Key에 도메인 화이트리스트가 설정되어 현재 주소가 포함되지 않았을 수 있습니다. 콘솔에서 해당 키에 <code>localhost</code>를 추가하거나(또는 화이트리스트 없는 키 사용) 使用说明书.md 8절 Q1을 참고하세요.'
  },
  es: {
    'html.banner':
      '<strong>Aún no se ha configurado la clave de API de AMap</strong> — el mapa y la planificación no están disponibles. Pulsa «Configurar» para introducirla en el panel de ajustes (<strong>se guarda en este equipo; no hace falta volver a escribirla al cerrar</strong>), o abre la carpeta «api-key-config» y sigue las instrucciones del archivo. Solicítala en console.amap.com',
    'html.settingsJs':
      LABEL('Uso: ') + 'Renderiza el mapa en el navegador, selección de puntos, búsqueda de direcciones y geocodificación.<br />' +
      LABEL('Solicitar: ') + 'console.amap.com → Gestión de aplicaciones → Crear aplicación → Añadir Key, plataforma «<strong>Web (JS API)</strong>».<br />' +
      LABEL('Nota: ') + 'Esta clave necesita el código de seguridad de abajo; si hay lista blanca de dominios, debe incluir localhost.',
    'html.settingsSec':
      LABEL('Uso: ') + 'Se usa con la clave JS API de arriba para la verificación de seguridad (obligatorio para claves posteriores a 2021).<br />' +
      LABEL('Dónde verla: ') + 'En la consola, abre esa clave JS → Detalles / Ajustes y copia tal cual el «securityJsCode».',
    'html.settingsWeb':
      LABEL('Uso: ') + 'Obtiene distancias y rutas reales por HTTP (matriz de distancias, planificación) — el núcleo de esta herramienta; no muestra el mapa.<br />' +
      LABEL('Solicitar: ') + 'En la misma aplicación <strong>añade otra Key</strong>, plataforma «<strong>Servicio Web</strong>».<br />' +
      LABEL('Nota: ') + 'Es una <strong>clave distinta de la clave JS API: no las mezcles</strong> — si las intercambias salta INVALID_USER_KEY(10001). Las cuentas personales tienen cuota diaria; planificar 10 puntos supone unas 45 peticiones.',
    'html.settingsLlm':
      LABEL('Uso: ') + 'Solo lo usa el chat del asistente IA; la planificación manual no lo necesita (distancias y rutas vienen de AMap, nunca del LLM).<br />' +
      LABEL('Solicitar: ') + 'Regístrate en platform.deepseek.com (o la consola de tu proveedor compatible) y crea una API Key.',
    'html.settingsPersist':
      LABEL('Sobre el guardado: ') + 'Todo se guarda en el localStorage de este navegador — <span class="text-soft">cerrar la página, volver mañana o reiniciar el equipo no los pierde; no hace falta volver a escribirlos</span>. Solo tendrás que reintroducirlos si cambias de navegador, borras los datos o cambias de equipo. Para configurar por archivo, mira la carpeta «api-key-config» (plantillas y ejemplos).',
    'html.tileHint':
      'No se cargaron los mosaicos del mapa: tu clave JS de AMap puede tener una lista blanca de dominios que no incluye este origen. Añade <code>localhost</code> en la consola de AMap (o usa una clave sin lista blanca). Consulta la sección 8, Q1 de 使用说明书.md.'
  }
};
