/** 功能菜单的唯一清单；前端侧栏、路由校验与服务端能力声明共用同一来源。 */
export const FEATURE_KEYS = [
  "overview",
  "files",
  "disk-growth",
  "fs-index",
  "processes",
  "traffic",
  "ports",
  "media",
  "pi",
  "gemini",
  "ai-topics",
  "ai-call",
  "mcp-servers",
  "mcp-bridge",
  "frp",
  "caddy",
  "flclash",
  "system-services",
  "docker",
  "database",
  "hardware",
  "permissions",
  "certificates",
  "hosts",
] as const

export type FeatureKey = (typeof FEATURE_KEYS)[number]

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  overview: "概览",
  files: "文件管理",
  "disk-growth": "磁盘增长",
  "fs-index": "文件索引",
  processes: "进程管理",
  traffic: "流量监控",
  ports: "端口管理",
  media: "媒体库",
  pi: "Pi Agent",
  gemini: "Gemini",
  "ai-topics": "AI 话题",
  "ai-call": "AI 通话",
  "mcp-servers": "MCP Servers",
  "mcp-bridge": "MCP Bridge",
  frp: "FRP 内网穿透",
  caddy: "Caddy 网关",
  flclash: "Mihomo/FLClash",
  "system-services": "系统服务",
  docker: "Docker",
  database: "数据库",
  hardware: "硬件",
  permissions: "权限矩阵",
  certificates: "本机证书",
  hosts: "主机设置",
}

/** 核心入口不允许在能力配置中被禁用，避免切主机后找不到回退页或设置入口。 */
export const ALWAYS_ENABLED_FEATURES: readonly FeatureKey[] = [
  "overview",
  "hosts",
]
