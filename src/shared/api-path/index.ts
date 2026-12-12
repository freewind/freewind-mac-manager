export const API_BASE = "/api" as const

export const ApiPath = {
  health: `${API_BASE}/health`,
  /** 多主机管理：本机局域网地址、/24 局域网扫描、远程主机配置与同源代理入口。 */
  hosts: `${API_BASE}/hosts`,
  hostsLocal: `${API_BASE}/hosts/local`,
  hostsDiscover: `${API_BASE}/hosts/discover`,
  hostsBeacon: `${API_BASE}/hosts/beacon`,
  hostsTest: `${API_BASE}/hosts/test`,
  hostsSelf: `${API_BASE}/hosts/self`,
  host: `${API_BASE}/hosts/:hostId`,
  /** 远程主机代理传输例外（JSON/SSE/上传/下载透传，不进 OpenAPI 契约）。 */
  hostsProxyPrefix: `${API_BASE}/hosts/:hostId/proxy`,
  /** 当前选中主机的系统能力、启用的页面清单与每台 Server 独立配置（走远程主机代理）。 */
  serverConfig: `${API_BASE}/server-config`,
  flclashStatus: `${API_BASE}/flclash/status`,
  /** 热切换运行模式（rule / global / direct）。 */
  flclashMode: `${API_BASE}/flclash/mode`,
  flclashProxies: `${API_BASE}/flclash/proxies`,
  /** 热切换手动选择组节点或固定自动组节点。 */
  flclashProxySelect: `${API_BASE}/flclash/proxies/select`,
  /** 取消自动组（url-test / fallback 等）的固定节点，恢复自动选择。 */
  flclashProxyUnpin: `${API_BASE}/flclash/proxies/unpin`,
  /** 按需测速（单节点或整组）。 */
  flclashProxyDelay: `${API_BASE}/flclash/proxies/delay`,
  flclashConnections: `${API_BASE}/flclash/connections`,
  flclashConnection: `${API_BASE}/flclash/connections/:id`,
  /** FlClash 订阅源（proxy-providers + 只读 database.sqlite）。 */
  flclashProviders: `${API_BASE}/flclash/providers`,
  /** 单个订阅源的配置文件原文（只读）。 */
  flclashProviderFile: `${API_BASE}/flclash/providers/file`,
  /** 运行时 config.yaml 中实际生效的代理组、rule-providers 与分流规则。 */
  flclashRouting: `${API_BASE}/flclash/routing`,
  /** 脱敏后的运行时 config.yaml 原文（secret 已脱敏）。 */
  flclashRuntimeConfig: `${API_BASE}/flclash/runtime-config`,
  /** 可复用规则集列表。 */
  flclashRuleSets: `${API_BASE}/flclash/rule-sets`,
  /** 单个规则集的保存与删除。 */
  flclashRuleSet: `${API_BASE}/flclash/rule-sets/:slug`,
  /** 从运行时 config.yaml 或历史 clash_merge_config 一键导入规则集。 */
  flclashRuleSetImport: `${API_BASE}/flclash/rule-sets/import`,
  /**
   * 规则集 YAML 下载（传输例外，返回 text/yaml）：
   * 走统一鉴权中间件（Authorization: Bearer），供跨设备 Mihomo rule-providers 拉取。
   */
  flclashRuleSetYaml: `${API_BASE}/flclash/rule-sets/:slug/yaml`,
  /** 局域网统一出口订阅状态与开关/重置接口（受登录鉴权保护）。 */
  flclashLanSubscription: `${API_BASE}/flclash/lan-subscription`,
  /**
   * 局域网统一出口 Clash 订阅 YAML（传输例外，返回 text/yaml）：
   * 需先开启订阅开关且校对随机路径令牌与 allow-lan 状态，供 FlClash 直接「从 URL 导入」。
   */
  flclashLanSubYaml: `${API_BASE}/flclash/sub/:file`,
  /** GeoSite.dat：全部分类与域名预览。 */
  flclashGeosite: `${API_BASE}/flclash/geosite`,
  /** GeoIP.dat：全部国家网段统计与预览。 */
  flclashGeoip: `${API_BASE}/flclash/geoip`,
  /** GEOIP.metadb / Country.mmdb：按标签或国家聚合的网段。 */
  flclashGeoipDb: `${API_BASE}/flclash/geoip-db`,
  /** ASN.mmdb：按 ASN 聚合的网段。 */
  flclashAsn: `${API_BASE}/flclash/asn`,
  diskGrowthScans: `${API_BASE}/disk-growth/scans`,
  diskGrowthEntries: `${API_BASE}/disk-growth/entries`,
  diskGrowthTree: `${API_BASE}/disk-growth/tree`,
  diskGrowthScan: `${API_BASE}/disk-growth/scan`,
  diskGrowthReveal: `${API_BASE}/disk-growth/reveal`,
  diskGrowthEntry: `${API_BASE}/disk-growth/entry`,
  diskGrowthSettings: `${API_BASE}/disk-growth/settings`,
  /** 文件系统索引（由外部 freewind-fs-index CLI 驱动）。 */
  fsIndexStatus: `${API_BASE}/fs-index/status`,
  fsIndexRebuild: `${API_BASE}/fs-index/rebuild`,
  fsIndexBrowse: `${API_BASE}/fs-index/browse`,
  fsIndexSettings: `${API_BASE}/fs-index/settings`,
  fsIndexClean: `${API_BASE}/fs-index/clean`,
  fsIndexSearch: `${API_BASE}/fs-index/search`,
  filesDirectory: `${API_BASE}/files/directory`,
  filesEntries: `${API_BASE}/files/entries`,
  filesEntryName: `${API_BASE}/files/entries/name`,
  filesEntriesCopy: `${API_BASE}/files/entries/copy`,
  filesEntriesMove: `${API_BASE}/files/entries/move`,
  filesDirectories: `${API_BASE}/files/directories`,
  filesContent: `${API_BASE}/files/content`,
  filesSearch: `${API_BASE}/files/search`,
  filesDownload: `${API_BASE}/files/download`,
  filesUploads: `${API_BASE}/files/uploads`,
  trafficStatus: `${API_BASE}/traffic/status`,
  trafficSnapshots: `${API_BASE}/traffic/snapshots`,
  trafficSnapshotsMerge: `${API_BASE}/traffic/snapshots/merge`,
  trafficGroups: `${API_BASE}/traffic/groups`,
  trafficProcessesKill: `${API_BASE}/traffic/processes/kill`,
  dashboardOverview: `${API_BASE}/dashboard/overview`,
  hardwareOverview: `${API_BASE}/hardware/overview`,
  dashboardProcesses: `${API_BASE}/dashboard/processes`,
  dashboardPorts: `${API_BASE}/dashboard/ports`,
  portsBindings: `${API_BASE}/ports/bindings`,
  portsProcessesKill: `${API_BASE}/ports/processes/kill`,
  processes: `${API_BASE}/processes`,
  processesKill: `${API_BASE}/processes/kill`,
  systemServices: `${API_BASE}/system-services/services`,
  systemService: `${API_BASE}/system-services/service`,
  systemServicesRun: `${API_BASE}/system-services/run`,
  systemServicesRestart: `${API_BASE}/system-services/restart`,
  systemServicesLoaded: `${API_BASE}/system-services/loaded`,
  systemServicesReveal: `${API_BASE}/system-services/reveal`,
  systemServicesTrash: `${API_BASE}/system-services/trash`,
  systemServicesLogs: `${API_BASE}/system-services/logs`,
  permissionsMatrix: `${API_BASE}/permissions/matrix`,
  permissionsOpenPanel: `${API_BASE}/permissions/open-panel`,
  permissionsReveal: `${API_BASE}/permissions/reveal`,
  permissionsReset: `${API_BASE}/permissions/reset`,
  permissionsResetAll: `${API_BASE}/permissions/reset-all`,
  permissionsClearOutdated: `${API_BASE}/permissions/clear-outdated`,
  /** 应用图标读取例外（返回 image/png，供 <img> 直接展示）。 */
  permissionsIcon: `${API_BASE}/permissions/icon`,
  /** 本机钥匙串证书管理（读取、验证、导入、自签生成、信任设置、删除与下载）。 */
  certificates: `${API_BASE}/certificates`,
  certificatesVerify: `${API_BASE}/certificates/verify`,
  certificatesImport: `${API_BASE}/certificates/import`,
  certificatesGenerate: `${API_BASE}/certificates/generate`,
  certificatesTrust: `${API_BASE}/certificates/trust`,
  certificatesDelete: `${API_BASE}/certificates/delete`,
  /** 证书 PEM/.crt 下载例外（返回 application/x-x509-ca-cert 供直接安装或保存）。 */
  certificatesDownload: `${API_BASE}/certificates/download`,
  /** 媒体库（统一目录配置、扫描、缩略图、Range 流与批量下载）。 */
  mediaLibrary: `${API_BASE}/media`,
  mediaFolders: `${API_BASE}/media/folders`,
  mediaFolder: `${API_BASE}/media/folders/:folderId`,
  mediaScan: `${API_BASE}/media/scan`,
  mediaDiscover: `${API_BASE}/media/discover`,
  mediaDiscoverStream: `${API_BASE}/media/discover/stream`,
  mediaDeleteItems: `${API_BASE}/media/items/delete`,
  mediaThumb: `${API_BASE}/media/thumb/:itemId`,
  mediaStream: `${API_BASE}/media/stream/:itemId`,
  mediaDownload: `${API_BASE}/media/download`,
  mediaUpload: `${API_BASE}/media/upload`,
  frpConfig: `${API_BASE}/frp/config`,
  frpProbe: `${API_BASE}/frp/probe`,
  frpService: `${API_BASE}/frp/service`,
  caddyStatus: `${API_BASE}/caddy/status`,
  caddyRules: `${API_BASE}/caddy/rules`,
  caddyValidate: `${API_BASE}/caddy/validate`,
  caddyApply: `${API_BASE}/caddy/apply`,
  caddyService: `${API_BASE}/caddy/service`,
  piModels: `${API_BASE}/pi/models`,
  piSettings: `${API_BASE}/pi/settings`,
  piBenchmarks: `${API_BASE}/pi/benchmarks`,
  piBenchmark: `${API_BASE}/pi/benchmarks/:id`,
  piLabRuns: `${API_BASE}/pi/lab/runs`,
  piLabRun: `${API_BASE}/pi/lab/runs/:id`,
  piLabCancel: `${API_BASE}/pi/lab/runs/:id/cancel`,
  piLabSession: `${API_BASE}/pi/lab/session`,
  piProvider: `${API_BASE}/pi/providers/:providerId`,
  piProviderApiKey: `${API_BASE}/pi/providers/:providerId/api-key`,
  geminiOverview: `${API_BASE}/gemini/overview`,
  geminiFile: `${API_BASE}/gemini/file`,
  geminiSessions: `${API_BASE}/gemini/sessions`,
  geminiSessionExport: `${API_BASE}/gemini/sessions/:source/:id/export`,
  aiAssistantSettings: `${API_BASE}/ai-assistant/settings`,
  aiAssistantSessions: `${API_BASE}/ai-assistant/sessions`,
  aiAssistantSession: `${API_BASE}/ai-assistant/sessions/:sessionId`,
  aiAssistantMessage: `${API_BASE}/ai-assistant/sessions/:sessionId/message`,
  aiAssistantExecution: `${API_BASE}/ai-assistant/executions/:executionId`,
  aiAssistantExecutionStop: `${API_BASE}/ai-assistant/executions/:executionId/stop`,
  /**
   * 执行事件订阅（SSE）。传输例外：事件不是真相来源，只是进度通知，
   * 重连后按同一个 executionId 重新订阅即可，不会重发原指令。
   */
  aiAssistantExecutionEvents: `${API_BASE}/ai-assistant/executions/:executionId/events`,
  /** AI 话题：一个话题一个 Agent 对话，话题下按线程组织消息。 */
  aiTopics: `${API_BASE}/ai-topics`,
  /** 话题自己的 AI 配置（模型与提示词），与 AI 助手设置互不影响。 */
  aiTopicSettings: `${API_BASE}/ai-topic-settings`,
  aiTopic: `${API_BASE}/ai-topics/:topicId`,
  aiTopicThreads: `${API_BASE}/ai-topics/:topicId/threads`,
  aiTopicThread: `${API_BASE}/ai-topics/:topicId/threads/:threadId`,
  aiTopicThreadMessages: `${API_BASE}/ai-topics/:topicId/threads/:threadId/messages`,
  /**
   * 向话题提交一次对话（SSE，传输例外）。请求体带 threadId，
   * 回复写回该线程或由 Agent 指定的线程。
   */
  aiTopicMessage: `${API_BASE}/ai-topics/:topicId/messages`,
  /** 当前执行（用于停止）；没有执行时 409。 */
  aiTopicExecutionStop: `${API_BASE}/ai-topics/:topicId/execution/stop`,
  /**
   * AI 通话：一次通话是一个会话，消息线性排列，不分话题与线程。
   * 文字由手机系统语音输入法打进输入框，不再上传音频。
   */
  aiCallSessions: `${API_BASE}/ai-call/sessions`,
  /** 语音识别：把一段 16k 单声道 PCM 交给服务端识别，返回文本。 */
  aiCallTranscribe: `${API_BASE}/ai-call/transcribe`,
  /** 通话角色：一套提示词加自己的模型，可建多个。 */
  aiCallPersonas: `${API_BASE}/ai-call/personas`,
  aiCallPersona: `${API_BASE}/ai-call/personas/:personaId`,
  aiCallSession: `${API_BASE}/ai-call/sessions/:sessionId`,
  /** 向通话提交一次发言（SSE，传输例外）。 */
  aiCallMessage: `${API_BASE}/ai-call/sessions/:sessionId/messages`,
  /** 当前执行：中断后按它核实是否真的还在跑。 */
  aiCallExecution: `${API_BASE}/ai-call/sessions/:sessionId/execution`,
  /** 打断后停掉当前执行；没有正在执行时 409。 */
  aiCallExecutionStop: `${API_BASE}/ai-call/sessions/:sessionId/execution/stop`,
  /** 挂断：只标一个结束时间，历史保留。 */
  aiCallFinish: `${API_BASE}/ai-call/sessions/:sessionId/finish`,
  dockerOverview: `${API_BASE}/docker/overview`,
  dockerContainers: `${API_BASE}/docker/containers`,
  dockerContainersAction: `${API_BASE}/docker/containers/action`,
  dockerContainersLogs: `${API_BASE}/docker/containers/logs`,
  dockerContainer: `${API_BASE}/docker/container`,
  dockerImages: `${API_BASE}/docker/images`,
  dockerImagesPull: `${API_BASE}/docker/images/pull`,
  dockerImage: `${API_BASE}/docker/image`,
  dockerVolumes: `${API_BASE}/docker/volumes`,
  dockerVolume: `${API_BASE}/docker/volume`,
  dockerNetworks: `${API_BASE}/docker/networks`,
  dockerNetwork: `${API_BASE}/docker/network`,
  dockerColima: `${API_BASE}/docker/colima`,
  dockerColimaAction: `${API_BASE}/docker/colima/action`,
  tasks: `${API_BASE}/tasks`,
  task: `${API_BASE}/tasks/:id`,
  databaseTables: `${API_BASE}/database/tables`,
  databaseTable: `${API_BASE}/database/tables/:table`,
  databaseRecords: `${API_BASE}/database/tables/:table/records`,
  databaseRecord: `${API_BASE}/database/tables/:table/record`,
  databaseRecordDelete: `${API_BASE}/database/tables/:table/records/delete`,
  databaseBackups: `${API_BASE}/database/backups`,
  databaseBackup: `${API_BASE}/database/backups/:backupId`,
  databaseBackupsDelete: `${API_BASE}/database/backups/delete`,
  databaseBackupRestore: `${API_BASE}/database/backups/restore`,
  /**
   * 文件传输例外（不进 JSON 契约）：
   * - 上传导入：multipart/form-data，单个文件不超过
   *   `DATABASE_BACKUP_UPLOAD_MAX_BYTES`（8GiB，按本机 1.8GB 库的几倍留余量），
   *   超出回 413；只接受 `.sqlite3` 且头部是 SQLite 格式的文件，否则 400；
   *   实现必须流式接收并在接收前检查目标磁盘可用空间，不得整文件读入内存；
   *   仍需访问密码（浏览器原生表单无法自设 Authorization，走 cookie）；
   *   上传时的原始文件名只用于展示，不能作为路径来源。
   */
  databaseBackupUpload: `${API_BASE}/database/backups/upload`,
  /**
   * 下载：返回 application/octet-stream 与 Content-Disposition，
   * 文件名取自服务端记录（不是客户端输入）；未登录 401，
   * 备份不存在 404，完整性不通过 409。
   * 备份文件是 GB 量级（当前库 1.8GB），同样必须流式发送，不能整文件读入内存。
   */
  databaseBackupDownload: `${API_BASE}/database/backups/:backupId/download`,
  collaborationTopics: `${API_BASE}/collaboration/topics`,
  collaborationTopic: `${API_BASE}/collaboration/topics/:topicId`,
  collaborationThreads: `${API_BASE}/collaboration/topics/:topicId/threads`,
  collaborationThread: `${API_BASE}/collaboration/topics/:topicId/threads/:threadId`,
  collaborationComments: `${API_BASE}/collaboration/topics/:topicId/threads/:threadId/comments`,
  collaborationComment: `${API_BASE}/collaboration/topics/:topicId/threads/:threadId/comments/:commentId`,
  collaborationSearch: `${API_BASE}/collaboration/search`,
  collaborationEvents: `${API_BASE}/collaboration/events`,
  /** MCP Servers：服务器配置、连接、能力与调用记录。 */
  mcpServers: `${API_BASE}/mcp-servers`,
  /** 全部调用记录，也支持 ?serverId= 过滤；与 /mcp-servers/:id 不同方法，不会互相截断。 */
  mcpServerCalls: `${API_BASE}/mcp-servers/calls`,
  mcpServer: `${API_BASE}/mcp-servers/:id`,
  mcpServerConnect: `${API_BASE}/mcp-servers/:id/connect`,
  mcpServerDisconnect: `${API_BASE}/mcp-servers/:id/disconnect`,
  mcpServerCapabilities: `${API_BASE}/mcp-servers/:id/capabilities`,
  mcpServerLogs: `${API_BASE}/mcp-servers/:id/logs`,
  /**
   * 工具名放在 body 而不是路径：MCP 不限制工具名字符集，放路径需要额外转义，
   * 容易在客户端与服务端之间出现不一致。
   */
  mcpServerToolCall: `${API_BASE}/mcp-servers/:id/tool-call`,
  mcpServerResourceRead: `${API_BASE}/mcp-servers/:id/resource-read`,
  mcpServerPromptGet: `${API_BASE}/mcp-servers/:id/prompt-get`,
  /** MCP Bridge：本地 MCP 桥接服务配置、状态、工具清单与日志。 */
  mcpBridgeState: `${API_BASE}/mcp-bridge`,
  mcpBridgeConfig: `${API_BASE}/mcp-bridge/config`,
  mcpBridgeTokenRotate: `${API_BASE}/mcp-bridge/token/rotate`,
  mcpBridgePerfLog: `${API_BASE}/mcp-bridge/perf-log`,
} as const

export type ApiPathKey = keyof typeof ApiPath
export type ApiPathValue = (typeof ApiPath)[ApiPathKey]

type ColonParamToOpenApi<T extends string> =
  T extends `${infer Head}:${infer Param}/${infer Rest}`
    ? `${Head}{${Param}}/${ColonParamToOpenApi<Rest>}`
    : T extends `${infer Head}:${infer Param}`
      ? `${Head}{${Param}}`
      : T

/** OpenAPI 路由用：保留 /api 前缀，把 :param 转成 {param}。 */
export function toOpenApiPath<const T extends ApiPathValue>(
  value: T
): ColonParamToOpenApi<T> {
  return value.replaceAll(/:([A-Za-z0-9_]+)/g, "{$1}") as ColonParamToOpenApi<T>
}
