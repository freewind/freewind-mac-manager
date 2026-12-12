import { setActiveHostId } from "@shared/client-api"
import { FEATURE_KEYS, FEATURE_LABELS, type FeatureKey } from "@shared/features"
import {
  HOST_URL_PARAM,
  LOCAL_HOST_ID,
  resolveActiveHostId,
} from "@shared/hosts"
import { QueryClientProvider, useQueryClient } from "@tanstack/react-query"
import { createRootRoute, useNavigate, useRouter } from "@tanstack/react-router"
import {
  AppSidebar,
  AppSidebarLayout,
} from "@web/components/custom/app-sidebar"
import { DesktopResizableShell } from "@web/components/custom/DesktopResizableShell"
import { Button } from "@web/components/ui/button"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@web/components/ui/sidebar"
import { AiAssistantButton } from "@web/features/ai-assistant/AiAssistantButton"
import { AiAssistantDialog } from "@web/features/ai-assistant/AiAssistantDialog"
import { AiCallPage } from "@web/features/ai-call/AiCallPage"
import { AiTopicsPage } from "@web/features/ai-topics/AiTopicsPage"
import { CaddyPage } from "@web/features/caddy/CaddyPage"
import { CertificatesPage } from "@web/features/certificates/CertificatesPage"
import { DashboardPage } from "@web/features/dashboard/DashboardPage"
import { DatabasePage } from "@web/features/database/DatabasePage"
import { DiskGrowthPage } from "@web/features/disk-growth/DiskGrowthPage"
import { DockerPage } from "@web/features/docker/DockerPage"
import { FilesPage } from "@web/features/files/FilesPage"
import { FlClashPage } from "@web/features/flclash/FlClashPage"
import { FrpPage } from "@web/features/frp/FrpPage"
import { FsIndexPage } from "@web/features/fs-index/FsIndexPage"
import { GeminiPage } from "@web/features/gemini/GeminiPage"
import { HardwarePage } from "@web/features/hardware/HardwarePage"
import { HostFeatureErrorBoundary } from "@web/features/hosts/HostFeatureErrorBoundary"
import { HostSettingsPage } from "@web/features/hosts/HostSettingsPage"
import { HostTabsBar } from "@web/features/hosts/HostTabsBar"
import { getHostQueryClient } from "@web/features/hosts/host-query-client"
import { useHostsQuery } from "@web/features/hosts/queries"
import { ServerConfigCard } from "@web/features/hosts/ServerConfigCard"
import { useServerConfigQuery } from "@web/features/hosts/server-config-queries"
import { McpBridgePage } from "@web/features/mcp-bridge/McpBridgePage"
import { McpServersPage } from "@web/features/mcp-servers/McpServersPage"
import { MediaPage } from "@web/features/media/MediaPage"
import { PermissionsPage } from "@web/features/permissions/PermissionsPage"
import { PiPage } from "@web/features/pi/PiPage"
import { PortsPage } from "@web/features/ports/PortsPage"
import { ProcessesPage } from "@web/features/processes/ProcessesPage"
import { SystemServicesPage } from "@web/features/system-services/SystemServicesPage"
import { TaskCenter } from "@web/features/tasks/TaskCenter"
import { TrafficPage } from "@web/features/traffic/TrafficPage"
import { ArrowLeft } from "lucide-react"
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react"

/** URL 查询参数的规范化结果：值只能是字符串或删除（undefined）。 */
export type AppSearch = {
  feature?: FeatureKey
  host?: string
} & Record<string, string | undefined>

/**
 * 规范化 ?feature= 与 ?host=：合法值原样保留；缺失或非法时删除该参数（渲染时回落默认），
 * 不把默认值写回 URL，保持「概览页且本机时 URL 简洁」的既有形态。
 */
export const parseFeatureSearch = (
  search: Record<string, unknown>
): AppSearch => {
  const { feature, host, ...rest } = search
  // URL 查询参数的值只会是字符串；非字符串值（不应出现）按未知参数丢弃。
  const stringRest = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => typeof value === "string")
  ) as Record<string, string | undefined>
  const normalizedHost =
    typeof host === "string" && host.trim() && host.trim() !== LOCAL_HOST_ID
      ? host.trim()
      : undefined
  const base: AppSearch = normalizedHost
    ? { ...stringRest, [HOST_URL_PARAM]: normalizedHost }
    : stringRest
  if (typeof feature !== "string") return base
  if (feature === "photos" || feature === "videos" || feature === "music") {
    return {
      ...base,
      feature: "media",
      ...(feature === "photos" ? {} : { mediaTab: feature }),
    }
  }
  return FEATURE_KEYS.includes(feature as FeatureKey)
    ? { ...base, feature: feature as FeatureKey }
    : base
}

const useFeatureNavigation = () => {
  const search = rootRoute.useSearch()
  const navigate = useNavigate()
  const router = useRouter()
  const feature: FeatureKey = search.feature ?? "overview"

  // 返回按钮只在「当前历史条目由应用内导航产生」时出现：router 导航与未迁移的
  // 分区 hook 都会留下非空 history state，直接打开链接或回到首条时是 null。
  const subscribeHistory = useCallback(
    (onStoreChange: () => void) => router.history.subscribe(onStoreChange),
    [router]
  )
  const canGoBack = useSyncExternalStore(
    subscribeHistory,
    () => window.history.state !== null,
    () => false
  )

  const selectFeature = (next: FeatureKey): void => {
    if (next === feature) return
    void navigate({
      to: ".",
      search: (prev: AppSearch) => ({
        ...prev,
        feature: next === "overview" ? undefined : next,
        // 切换功能时清掉子页定位，避免留下无意义的深链。
        piTab: undefined,
        mediaTab: undefined,
      }),
    })
  }

  return { feature, hostParam: search.host, canGoBack, selectFeature }
}

export const App = () => {
  const rootQueryClient = useQueryClient()
  const navigate = useNavigate()
  const { feature, hostParam, canGoBack, selectFeature } =
    useFeatureNavigation()
  const hostsQuery = useHostsQuery(true)

  const enabledRemoteIds = (hostsQuery.data?.hosts ?? [])
    .filter((item) => item.enabled)
    .map((item) => item.id)

  // 主机清单还在加载时先保留 URL 里的 host 参数；加载完成后若不在已启用列表则安全回退 local。
  const resolvedHostId = hostsQuery.data
    ? resolveActiveHostId(hostParam, enabledRemoteIds)
    : (hostParam ?? LOCAL_HOST_ID)

  const [syncedHostId, setSyncedHostId] = useState<string>(() => {
    setActiveHostId(resolvedHostId)
    return resolvedHostId
  })

  useLayoutEffect(() => {
    if (resolvedHostId !== syncedHostId) {
      setActiveHostId(resolvedHostId)
      setSyncedHostId(resolvedHostId)
    }
    if (hostsQuery.data && hostParam && resolvedHostId === LOCAL_HOST_ID) {
      void navigate({
        to: ".",
        replace: true,
        search: (prev: AppSearch) => ({ ...prev, host: undefined }),
      })
    }
  }, [resolvedHostId, syncedHostId, hostsQuery.data, hostParam, navigate])

  const selectHost = (nextHostId: string): void => {
    const validTarget = resolveActiveHostId(nextHostId, enabledRemoteIds)
    setActiveHostId(validTarget)
    setSyncedHostId(validTarget)
    void navigate({
      to: ".",
      search: (prev: AppSearch) => ({
        ...prev,
        host: validTarget === LOCAL_HOST_ID ? undefined : validTarget,
        // 若当前在「主机设置」里点选某台电脑标签，直接进入该电脑的概览页。
        feature: prev.feature === "hosts" ? undefined : prev.feature,
        piTab: undefined,
      }),
    })
  }

  const goBack = (): void => {
    window.history.back()
  }

  /** 定位到 Pi 页的「AI助手」子标签；即使已在 Pi 页，也要改写 piTab 参数。 */
  const openAiAssistantSettings = (): void => {
    void navigate({
      to: ".",
      search: (prev: AppSearch) => ({
        ...prev,
        feature: "pi",
        piTab: "assistant",
      }),
    })
  }

  // 认证是无状态的：清掉密码 cookie 后整页刷新即可回到登录页。
  const scopedQueryClient = getHostQueryClient(syncedHostId, rootQueryClient)
  const serverConfigQuery = useServerConfigQuery(true, scopedQueryClient)
  const enabledFeatures = useMemo(() => {
    const list = serverConfigQuery.data?.features
    if (!list) return undefined
    return new Set(list.filter((item) => item.enabled).map((item) => item.key))
  }, [serverConfigQuery.data])

  const effectiveFeature: FeatureKey =
    feature !== "hosts" && enabledFeatures && !enabledFeatures.has(feature)
      ? "overview"
      : feature

  useEffect(() => {
    if (
      feature !== "hosts" &&
      enabledFeatures &&
      !enabledFeatures.has(feature)
    ) {
      void navigate({
        to: ".",
        replace: true,
        search: (prev: AppSearch) => ({
          ...prev,
          feature: undefined,
          piTab: undefined,
        }),
      })
    }
  }, [enabledFeatures, feature, navigate])

  const activeHostLabel =
    syncedHostId === LOCAL_HOST_ID
      ? hostsQuery.data?.local.displayName || "本机"
      : (hostsQuery.data?.hosts.find((item) => item.id === syncedHostId)
          ?.name ?? syncedHostId)

  return (
    <DesktopResizableShell>
      <SidebarProvider className="h-svh overflow-hidden">
        <AppSidebarLayout
          sidebar={
            <AppSidebar
              active={effectiveFeature}
              onSelect={selectFeature}
              enabledFeatures={enabledFeatures}
              hostSlot={
                <HostTabsBar
                  overview={hostsQuery.data}
                  activeHostId={syncedHostId}
                  inHostSettings={effectiveFeature === "hosts"}
                  onSelectHost={selectHost}
                  onOpenHostSettings={() => selectFeature("hosts")}
                />
              }
            />
          }
        >
          <SidebarInset className="h-full min-h-0 min-w-0 overflow-hidden">
            <div className="flex shrink-0 items-center gap-2 border-b px-2 py-2">
              <SidebarTrigger />
              {canGoBack ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="返回"
                  title="返回"
                  onClick={goBack}
                >
                  <ArrowLeft />
                </Button>
              ) : null}
              <div className="ml-auto flex items-center gap-2">
                <AiAssistantButton />
                <QueryClientProvider client={scopedQueryClient}>
                  <TaskCenter key={syncedHostId} />
                </QueryClientProvider>
              </div>
            </div>
            {/* 内容区只给确定高度与兜底滚动：各页自己用 min-h-0 flex-1 的局部滚动区。 */}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
              {effectiveFeature === "hosts" ? (
                <HostSettingsPage
                  onSelectHost={selectHost}
                  serverConfigSlot={
                    <QueryClientProvider client={scopedQueryClient}>
                      <ServerConfigCard
                        key={syncedHostId}
                        hostLabel={activeHostLabel}
                      />
                    </QueryClientProvider>
                  }
                />
              ) : (
                <QueryClientProvider client={scopedQueryClient}>
                  <HostFeatureErrorBoundary
                    key={`${syncedHostId}:${effectiveFeature}`}
                    hostLabel={activeHostLabel}
                    featureLabel={FEATURE_LABELS[effectiveFeature]}
                    onOpenHostSettings={() => selectFeature("hosts")}
                  >
                    <div
                      key={syncedHostId}
                      className="flex min-h-0 min-w-0 flex-1 flex-col"
                    >
                      {effectiveFeature === "overview" ? (
                        <DashboardPage />
                      ) : null}
                      {effectiveFeature === "files" ? <FilesPage /> : null}
                      {effectiveFeature === "disk-growth" ? (
                        <DiskGrowthPage />
                      ) : null}
                      {effectiveFeature === "fs-index" ? <FsIndexPage /> : null}
                      {effectiveFeature === "processes" ? (
                        <ProcessesPage />
                      ) : null}
                      {effectiveFeature === "traffic" ? <TrafficPage /> : null}
                      {effectiveFeature === "ports" ? <PortsPage /> : null}
                      {effectiveFeature === "frp" ? <FrpPage /> : null}
                      {effectiveFeature === "caddy" ? <CaddyPage /> : null}
                      {effectiveFeature === "system-services" ? (
                        <SystemServicesPage />
                      ) : null}
                      {effectiveFeature === "pi" ? <PiPage /> : null}
                      {effectiveFeature === "gemini" ? <GeminiPage /> : null}
                      {effectiveFeature === "flclash" ? <FlClashPage /> : null}
                      {effectiveFeature === "docker" ? <DockerPage /> : null}
                      {effectiveFeature === "database" ? (
                        <DatabasePage />
                      ) : null}
                      {effectiveFeature === "hardware" ? (
                        <HardwarePage />
                      ) : null}
                      {effectiveFeature === "mcp-servers" ? (
                        <McpServersPage />
                      ) : null}
                      {effectiveFeature === "mcp-bridge" ? (
                        <McpBridgePage />
                      ) : null}
                      {effectiveFeature === "ai-topics" ? (
                        <AiTopicsPage />
                      ) : null}
                      {effectiveFeature === "ai-call" ? <AiCallPage /> : null}
                      {effectiveFeature === "permissions" ? (
                        <PermissionsPage />
                      ) : null}
                      {effectiveFeature === "certificates" ? (
                        <CertificatesPage />
                      ) : null}
                      {effectiveFeature === "media" ? <MediaPage /> : null}
                    </div>
                  </HostFeatureErrorBoundary>
                </QueryClientProvider>
              )}
            </div>
          </SidebarInset>
        </AppSidebarLayout>
        <QueryClientProvider client={scopedQueryClient}>
          <AiAssistantDialog
            key={syncedHostId}
            onOpenModelSettings={openAiAssistantSettings}
          />
        </QueryClientProvider>
      </SidebarProvider>
    </DesktopResizableShell>
  )
}

/** 根路由只负责把 ?feature= 与 ?host= 规范化为类型安全的搜索状态，页面分发仍由 App 承担。 */
export const rootRoute = createRootRoute({
  validateSearch: parseFeatureSearch,
  component: App,
})
