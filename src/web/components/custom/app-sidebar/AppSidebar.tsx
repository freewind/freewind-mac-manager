import { FEATURE_LABELS, type FeatureKey } from "@shared/features"
import { HighlightText } from "@web/components/custom/HighlightText"
import { Button } from "@web/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@web/components/ui/collapsible"
import { Input } from "@web/components/ui/input"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@web/components/ui/resizable"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@web/components/ui/sidebar"
import {
  Activity,
  BadgeCheck,
  Blocks,
  Bot,
  Cable,
  ChartLine,
  ChevronRight,
  CircuitBoard,
  Container,
  Cpu,
  Database,
  EthernetPort,
  FolderTree,
  Gauge,
  Globe,
  Images,
  type LucideIcon,
  MessagesSquare,
  PanelLeftClose,
  Phone,
  Router,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wifi,
  X,
} from "lucide-react"
import { type ReactNode, useEffect, useRef, useState } from "react"
import type {
  GroupProps,
  PanelImperativeHandle,
  PanelSize,
} from "react-resizable-panels"

/** 功能菜单的唯一清单引用自 @shared/features。 */
export type { FeatureKey }

export type SidebarGroupId = "pinned" | "ai" | "network" | "system"

type FeatureItem = {
  key: FeatureKey
  label: string
  icon: LucideIcon
  group: SidebarGroupId
  keywords: string[]
}

type GroupMeta = {
  id: SidebarGroupId
  label: string
  collapsible: boolean
  defaultOpen: boolean
}

const SIDEBAR_WIDTH_STORAGE_KEY = "hostdeck.sidebar-width"
const SIDEBAR_GROUPS_STORAGE_KEY = "hostdeck.sidebar-groups"
const DEFAULT_SIDEBAR_WIDTH_PX = 256
const MIN_SIDEBAR_WIDTH_PX = 200
const MAX_SIDEBAR_WIDTH_PX = 480

export const clampSidebarWidthPx = (widthPx: number): number => {
  if (!Number.isFinite(widthPx)) return DEFAULT_SIDEBAR_WIDTH_PX
  return Math.round(
    Math.min(MAX_SIDEBAR_WIDTH_PX, Math.max(MIN_SIDEBAR_WIDTH_PX, widthPx))
  )
}

export const readStoredSidebarWidth = (): number => {
  if (typeof window === "undefined") return DEFAULT_SIDEBAR_WIDTH_PX
  try {
    const raw = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY)
    if (!raw) return DEFAULT_SIDEBAR_WIDTH_PX
    return clampSidebarWidthPx(Number(raw))
  } catch {
    return DEFAULT_SIDEBAR_WIDTH_PX
  }
}

export const saveStoredSidebarWidth = (widthPx: number): void => {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      SIDEBAR_WIDTH_STORAGE_KEY,
      String(clampSidebarWidthPx(widthPx))
    )
  } catch {
    // 禁用存储时忽略持久化
  }
}

const readStoredCollapsedGroups = (): SidebarGroupId[] => {
  const defaults = GROUPS.filter((g) => !g.defaultOpen).map((g) => g.id)
  if (typeof window === "undefined") return defaults
  try {
    const raw = window.localStorage.getItem(SIDEBAR_GROUPS_STORAGE_KEY)
    if (!raw) return defaults
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return defaults
    return parsed.filter(
      (id): id is SidebarGroupId =>
        typeof id === "string" &&
        GROUPS.some((g) => g.id === id && g.collapsible)
    )
  } catch {
    return defaults
  }
}

const saveStoredCollapsedGroups = (groups: SidebarGroupId[]): void => {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      SIDEBAR_GROUPS_STORAGE_KEY,
      JSON.stringify(groups)
    )
  } catch {
    // ignore
  }
}

const GROUPS: readonly GroupMeta[] = [
  { id: "pinned", label: "常用", collapsible: false, defaultOpen: true },
  { id: "ai", label: "AI 与模型", collapsible: true, defaultOpen: true },
  { id: "network", label: "网络与服务", collapsible: true, defaultOpen: false },
  { id: "system", label: "系统与运维", collapsible: true, defaultOpen: false },
]

const FEATURES: readonly FeatureItem[] = [
  {
    key: "overview",
    label: "概览",
    icon: Gauge,
    group: "pinned",
    keywords: ["dashboard", "gailan", "gl"],
  },
  {
    key: "files",
    label: "文件管理",
    icon: FolderTree,
    group: "pinned",
    keywords: ["finder", "files", "wj"],
  },
  {
    key: "processes",
    label: "进程管理",
    icon: Cpu,
    group: "pinned",
    keywords: ["process", "pid", "jc"],
  },
  {
    key: "traffic",
    label: "流量监控",
    icon: ChartLine,
    group: "pinned",
    keywords: ["traffic", "net", "ll"],
  },
  {
    key: "ports",
    label: "端口管理",
    icon: EthernetPort,
    group: "pinned",
    keywords: ["ports", "lsof", "dk"],
  },

  {
    key: "media",
    label: "媒体库",
    icon: Images,
    group: "pinned",
    keywords: [
      "media",
      "photo",
      "image",
      "gallery",
      "video",
      "movie",
      "music",
      "audio",
      "song",
      "mt",
      "tp",
      "xc",
      "sp",
      "yy",
      "图片",
      "相册",
      "视频",
      "音乐",
    ],
  },

  {
    key: "pi",
    label: "Pi Agent",
    icon: Bot,
    group: "ai",
    keywords: ["pi", "model", "provider"],
  },
  {
    key: "gemini",
    label: "Gemini",
    icon: Sparkles,
    group: "ai",
    keywords: ["gemini", "antigravity", "session"],
  },
  {
    key: "ai-topics",
    label: "AI 话题",
    icon: MessagesSquare,
    group: "ai",
    keywords: ["topic", "chat", "ht"],
  },
  {
    key: "ai-call",
    label: "AI 通话",
    icon: Phone,
    group: "ai",
    keywords: ["call", "voice", "th"],
  },
  {
    key: "mcp-servers",
    label: "MCP Servers",
    icon: Blocks,
    group: "ai",
    keywords: ["mcp", "tool"],
  },
  {
    key: "mcp-bridge",
    label: "MCP Bridge",
    icon: Cable,
    group: "ai",
    keywords: ["mcp", "bridge", "gemini", "extension", "tool"],
  },

  {
    key: "frp",
    label: "FRP 内网穿透",
    icon: Globe,
    group: "network",
    keywords: ["frp", "frpc", "tunnel"],
  },
  {
    key: "caddy",
    label: "Caddy 网关",
    icon: Router,
    group: "network",
    keywords: ["caddy", "proxy", "gateway"],
  },
  {
    key: "flclash",
    label: FEATURE_LABELS.flclash,
    icon: Wifi,
    group: "network",
    keywords: ["clash", "mihomo", "proxy", "vpn"],
  },
  {
    key: "system-services",
    label: "系统服务",
    icon: Activity,
    group: "network",
    keywords: ["launchd", "service", "fw"],
  },

  {
    key: "disk-growth",
    label: "磁盘增长",
    icon: TrendingUp,
    group: "system",
    keywords: ["disk", "storage", "cp"],
  },
  {
    key: "fs-index",
    label: "文件索引",
    icon: Database,
    group: "system",
    keywords: ["index", "fsidx", "search", "sy"],
  },
  {
    key: "docker",
    label: "Docker",
    icon: Container,
    group: "system",
    keywords: ["docker", "colima", "container"],
  },
  {
    key: "database",
    label: "数据库",
    icon: Database,
    group: "system",
    keywords: ["sqlite", "database", "db", "sjk"],
  },
  {
    key: "hardware",
    label: "硬件",
    icon: CircuitBoard,
    group: "system",
    keywords: ["hardware", "cpu", "yj"],
  },
  {
    key: "permissions",
    label: "权限矩阵",
    icon: ShieldCheck,
    group: "system",
    keywords: ["permission", "tcc", "qx"],
  },
  {
    key: "certificates",
    label: "本机证书",
    icon: BadgeCheck,
    group: "system",
    keywords: ["cert", "certificate", "ssl", "tls", "ca", "keychain", "zs"],
  },
  {
    key: "hosts",
    label: "主机设置",
    icon: Server,
    group: "system",
    keywords: ["host", "lan", "scan", "server", "zj"],
  },
]

type AppSidebarProps = {
  active: FeatureKey
  onSelect: (key: FeatureKey) => void
  /** 当前主机启用的功能集合；缺省时展示全部。 */
  enabledFeatures?: ReadonlySet<FeatureKey>
  /** 主机切换区，显示在 logo 下方 */
  hostSlot?: ReactNode
}

export const AppSidebar = ({
  active,
  onSelect,
  enabledFeatures,
  hostSlot,
}: AppSidebarProps) => {
  const { isMobile, setOpen, setOpenMobile } = useSidebar()
  const [searchQuery, setSearchQuery] = useState("")
  const [collapsedGroups, setCollapsedGroups] = useState<SidebarGroupId[]>(
    readStoredCollapsedGroups
  )

  const trimmedQuery = searchQuery.trim().toLowerCase()
  const searching = trimmedQuery.length > 0

  const visibleFeatures = enabledFeatures
    ? FEATURES.filter((item) => enabledFeatures.has(item.key))
    : FEATURES

  const filteredItems = searching
    ? visibleFeatures.filter(
        (item) =>
          item.label.toLowerCase().includes(trimmedQuery) ||
          item.key.toLowerCase().includes(trimmedQuery) ||
          item.keywords.some((kw) => kw.toLowerCase().includes(trimmedQuery))
      )
    : visibleFeatures

  const toggleGroup = (groupId: SidebarGroupId): void => {
    setCollapsedGroups((prev) => {
      const next = prev.includes(groupId)
        ? prev.filter((id) => id !== groupId)
        : [...prev, groupId]
      saveStoredCollapsedGroups(next)
      return next
    })
  }

  const handleSelectFeature = (key: FeatureKey): void => {
    onSelect(key)
    if (isMobile) setOpenMobile(false)
  }

  return (
    <Sidebar
      collapsible={isMobile ? "offcanvas" : "none"}
      className={isMobile ? undefined : "w-full min-w-0"}
    >
      <SidebarHeader className="gap-2 border-b px-2.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Settings className="size-4 shrink-0" />
            <span className="truncate text-sm font-medium">HostDeck</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 shrink-0"
            aria-label="关闭侧边栏"
            title="关闭侧边栏"
            onClick={() => (isMobile ? setOpenMobile(false) : setOpen(false))}
          >
            <PanelLeftClose className="size-4" />
          </Button>
        </div>

        {hostSlot}
      </SidebarHeader>

      <div className="border-b px-2.5 py-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="搜索功能"
            placeholder="搜索功能…"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="h-8 pr-7 pl-8 text-xs"
          />
          {searchQuery ? (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => setSearchQuery("")}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      <SidebarContent className="pb-4">
        {searching && filteredItems.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-muted-foreground">
            未找到匹配「{searchQuery.trim()}」的功能
          </div>
        ) : null}

        {GROUPS.map((group) => {
          const items = filteredItems.filter((item) => item.group === group.id)
          if (items.length === 0) return null

          const activeInGroup = items.some((item) => item.key === active)
          const expanded =
            searching ||
            !group.collapsible ||
            activeInGroup ||
            !collapsedGroups.includes(group.id)

          if (!group.collapsible) {
            return (
              <SidebarGroup key={group.id}>
                <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                <SidebarMenu>
                  {items.map((feature) => (
                    <SidebarMenuItem key={feature.key}>
                      <SidebarMenuButton
                        isActive={active === feature.key}
                        tooltip={feature.label}
                        onClick={() => handleSelectFeature(feature.key)}
                      >
                        <feature.icon />
                        <HighlightText
                          text={feature.label}
                          keyword={searchQuery}
                        />
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroup>
            )
          }

          return (
            <Collapsible
              key={group.id}
              open={expanded}
              onOpenChange={() => {
                if (!searching) toggleGroup(group.id)
              }}
            >
              <SidebarGroup>
                <SidebarGroupLabel
                  render={
                    <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between pr-1 hover:text-foreground">
                      <span>{group.label}</span>
                      <ChevronRight
                        aria-hidden="true"
                        className={`size-3.5 transition-transform ${expanded ? "rotate-90" : ""}`}
                      />
                    </CollapsibleTrigger>
                  }
                />
                <CollapsibleContent>
                  <SidebarMenu>
                    {items.map((feature) => (
                      <SidebarMenuItem key={feature.key}>
                        <SidebarMenuButton
                          isActive={active === feature.key}
                          tooltip={feature.label}
                          onClick={() => handleSelectFeature(feature.key)}
                        >
                          <feature.icon />
                          <HighlightText
                            text={feature.label}
                            keyword={searchQuery}
                          />
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          )
        })}
      </SidebarContent>
    </Sidebar>
  )
}

type AppSidebarLayoutProps = {
  sidebar: ReactNode
  children: ReactNode
}

/**
 * 侧边栏与主内容区的分栏布局：
 * - 移动端沿用 Sidebar 的 Sheet 抽屉，直接并排渲染。
 * - 桌面端使用 shadcn Resizable 组件实现平滑拖拽调宽与拖至极窄自动收起，并与 SidebarProvider 的 open 状态双向同步。
 */
export const AppSidebarLayout = ({
  sidebar,
  children,
}: AppSidebarLayoutProps) => {
  const { isMobile, open, setOpen } = useSidebar()
  const [defaultWidthPx] = useState(readStoredSidebarWidth)
  const sidebarPanelRef = useRef<PanelImperativeHandle | null>(null)
  const lastValidWidthRef = useRef(defaultWidthPx)

  useEffect(() => {
    if (isMobile) return
    const panel = sidebarPanelRef.current
    if (!panel) return
    if (open && panel.isCollapsed()) {
      panel.expand()
    } else if (!open && !panel.isCollapsed()) {
      panel.collapse()
    }
  }, [isMobile, open])

  if (isMobile) {
    return (
      <>
        {sidebar}
        {children}
      </>
    )
  }

  const handleSidebarResize = (panelSize: PanelSize): void => {
    const nextWidth = Math.round(panelSize.inPixels)
    if (nextWidth <= 0) {
      if (open) setOpen(false)
      return
    }
    if (!open) setOpen(true)
    lastValidWidthRef.current = clampSidebarWidthPx(nextWidth)
  }

  const handleLayoutChanged: NonNullable<GroupProps["onLayoutChanged"]> = (
    layout,
    meta
  ) => {
    if (!meta.isUserInteraction) return
    const sidebarPercent = layout.sidebar
    if (typeof sidebarPercent === "number" && sidebarPercent > 0) {
      saveStoredSidebarWidth(lastValidWidthRef.current)
    }
  }

  return (
    <ResizablePanelGroup
      orientation="horizontal"
      onLayoutChanged={handleLayoutChanged}
      className="h-full w-full"
    >
      <ResizablePanel
        id="sidebar"
        panelRef={sidebarPanelRef}
        defaultSize={defaultWidthPx}
        minSize={MIN_SIDEBAR_WIDTH_PX}
        maxSize={MAX_SIDEBAR_WIDTH_PX}
        collapsible
        collapsedSize={0}
        onResize={handleSidebarResize}
        className="min-h-0 min-w-0 overflow-hidden"
      >
        {sidebar}
      </ResizablePanel>
      <ResizableHandle
        aria-label="调整侧边栏宽度"
        className="transition-colors after:w-2 hover:bg-primary/30 data-[separator=active]:bg-primary"
      />
      <ResizablePanel
        id="content"
        minSize={0}
        className="min-h-0 min-w-0 overflow-hidden"
      >
        {children}
      </ResizablePanel>
    </ResizablePanelGroup>
  )
}
