import {
  type FsIndexBrowseKind,
  type FsIndexBrowseMode,
  type FsIndexRebuildBody,
  type FsIndexRebuildResult,
  type FsIndexSettings,
  type FsIndexSortBy,
  TASK_KINDS,
} from "@shared/api-contract"
import { rebuildFsIndex as rebuildFsIndexApi } from "@shared/client-api"
import { describeError, formatBytes, formatTimestamp } from "@shared/format"
import { fsIndexRebuildTaskTarget } from "@shared/task-targets"
import { useQueryClient } from "@tanstack/react-query"
import { PageHeader } from "@web/components/custom/PageHeader"
import { Alert, AlertDescription, AlertTitle } from "@web/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@web/components/ui/alert-dialog"
import { Badge } from "@web/components/ui/badge"
import { Button } from "@web/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@web/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@web/components/ui/empty"
import { Input } from "@web/components/ui/input"
import { Label } from "@web/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@web/components/ui/select"
import { Skeleton } from "@web/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@web/components/ui/table"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@web/components/ui/tabs"
import { Textarea } from "@web/components/ui/textarea"
import { registerTaskCompletion } from "@web/features/tasks/completion"
import { useTaskAction } from "@web/hooks/use-task-action"
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Database,
  File,
  Folder,
  FolderSync,
  LoaderCircle,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Zap,
} from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  fsIndexKeys,
  useCleanFsIndexMutation,
  useFsIndexBrowseQuery,
  useFsIndexSettingsQuery,
  useFsIndexStatusQuery,
  useUpdateFsIndexSettingsMutation,
} from "./queries"

const DEFAULT_SETTINGS_FALLBACK: FsIndexSettings = {
  roots: [],
  exclude: "",
  fold: [],
  workers: 0,
  defaultSearchLimit: 50,
}

const splitLines = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

const buildBreadcrumbs = (
  targetPath: string
): { label: string; path: string }[] => {
  const normalized = targetPath.trim() || "/"
  if (normalized === "/") return [{ label: "/", path: "/" }]
  const parts = normalized.split("/").filter(Boolean)
  const crumbs: { label: string; path: string }[] = [{ label: "/", path: "/" }]
  let current = ""
  for (const part of parts) {
    current = `${current}/${part}`
    crumbs.push({ label: part, path: current })
  }
  return crumbs
}

export const FsIndexPage = () => {
  const queryClient = useQueryClient()
  const statusQuery = useFsIndexStatusQuery()
  const settingsQuery = useFsIndexSettingsQuery()
  const cleanMutation = useCleanFsIndexMutation()
  const updateSettingsMutation = useUpdateFsIndexSettingsMutation()

  const [activeTab, setActiveTab] = useState<"browse" | "settings">("browse")
  const [dirUpdatePath, setDirUpdatePath] = useState("")
  const [cleanDialogOpen, setCleanDialogOpen] = useState(false)
  const [fullConfirmDialog, setFullConfirmDialog] = useState<{
    open: boolean
    reason: string | null
  }>({ open: false, reason: null })
  const [skippedExpanded, setSkippedExpanded] = useState(false)

  // 浏览与检索状态
  const [browsePath, setBrowsePath] = useState("/")
  const [browsePathInput, setBrowsePathInput] = useState("/")
  const [searchInput, setSearchInput] = useState("")
  const [searchQuery, setSearchQuery] = useState("")
  const [searchMode, setSearchMode] = useState<FsIndexBrowseMode>("fuzzy")
  const [kindFilter, setKindFilter] = useState<FsIndexBrowseKind>("all")
  const [sortBy, setSortBy] = useState<FsIndexSortBy>("size")

  // 设置表单草稿状态（null 表示直接展示服务端当前配置，避免 useEffect setState）
  const [settingsDraft, setSettingsDraft] = useState<{
    rootsText: string
    excludeText: string
    foldText: string
    workersInput: string
    limitInput: string
  } | null>(null)
  const serverSettings = settingsQuery.data ?? DEFAULT_SETTINGS_FALLBACK
  const formValues = settingsDraft ?? {
    rootsText: serverSettings.roots.join("\n"),
    excludeText: serverSettings.exclude,
    foldText: serverSettings.fold.join("\n"),
    workersInput: String(serverSettings.workers),
    limitInput: String(serverSettings.defaultSearchLimit),
  }
  const { rootsText, excludeText, foldText, workersInput, limitInput } =
    formValues
  const settingsDirty = settingsDraft !== null
  const patchSettingsDraft = (patch: Partial<typeof formValues>) =>
    setSettingsDraft({ ...formValues, ...patch })

  useEffect(() => {
    return registerTaskCompletion(TASK_KINDS.fsIndexRebuild, () => {
      void queryClient.invalidateQueries({ queryKey: fsIndexKeys.all })
    })
  }, [queryClient])

  const rebuildAction = useTaskAction<FsIndexRebuildResult, FsIndexRebuildBody>(
    {
      kind: TASK_KINDS.fsIndexRebuild,
      target: (payload) =>
        fsIndexRebuildTaskTarget(payload.scope ?? "incremental", payload.path),
      run: (requestId, payload) => rebuildFsIndexApi(requestId, payload),
      onCompleted: (result) => {
        if (result.mode === "requires_full_scan") {
          setFullConfirmDialog({
            open: true,
            reason:
              result.fallbackReason ??
              "当前索引无法增量更新，需要全量重扫磁盘。",
          })
          return
        }
        void queryClient.invalidateQueries({ queryKey: fsIndexKeys.all })
        const scopeLabel =
          result.scope === "full"
            ? "全量重建"
            : result.scope === "directory"
              ? "目录更新"
              : "增量更新"
        toast.success(
          `${scopeLabel}完成（${result.dirCount.toLocaleString()} 目录 / ${result.fileCount.toLocaleString()} 文件，耗时 ${result.elapsedMs} ms）`
        )
      },
    }
  )

  const status = statusQuery.data
  const isReady = Boolean(status?.ready)

  const browseQuery = useFsIndexBrowseQuery(
    {
      path: browsePath,
      query: searchQuery,
      mode: searchMode,
      kind: kindFilter,
      sort: sortBy,
      order: sortBy === "name" || sortBy === "path" ? "asc" : "desc",
      limit: 200,
    },
    activeTab === "browse" && isReady
  )

  const breadcrumbs = useMemo(() => buildBreadcrumbs(browsePath), [browsePath])

  const navigateTo = (target: string) => {
    const next = target.trim() || "/"
    setBrowsePath(next)
    setBrowsePathInput(next)
    setSearchQuery("")
    setSearchInput("")
  }

  const handleSaveSettings = async () => {
    const workers = Number.parseInt(workersInput, 10)
    const defaultSearchLimit = Number.parseInt(limitInput, 10)
    if (Number.isNaN(workers) || workers < 0 || workers > 256) {
      toast.error("扫描线程数需为 0 ~ 256 的整数（0 表示自动）")
      return
    }
    if (
      Number.isNaN(defaultSearchLimit) ||
      defaultSearchLimit < 1 ||
      defaultSearchLimit > 10000
    ) {
      toast.error("默认搜索上限需为 1 ~ 10000 的整数")
      return
    }
    try {
      await updateSettingsMutation.mutateAsync({
        roots: splitLines(rootsText),
        exclude: excludeText,
        fold: splitLines(foldText),
        workers,
        defaultSearchLimit,
      })
      setSettingsDraft(null)
      toast.success("已保存 freewind-fs-index 配置并通过校验")
    } catch (error) {
      toast.error(describeError(error))
    }
  }

  const handleClean = async () => {
    try {
      const res = await cleanMutation.mutateAsync()
      setCleanDialogOpen(false)
      toast.success(res.removed ? "已清空索引文件" : "索引文件原本不存在")
    } catch (error) {
      toast.error(describeError(error))
    }
  }

  const activeTask = rebuildAction.task
  const isBusy = rebuildAction.busy || cleanMutation.isPending

  return (
    <div className="flex h-full min-h-0 flex-col overflow-auto">
      <PageHeader title="文件索引" />

      <div className="flex flex-col gap-4 p-4">
        {/* 状态概览卡片 */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="size-4 text-muted-foreground" />
                <CardTitle className="text-base">索引状态概览</CardTitle>
                {statusQuery.isLoading ? (
                  <Skeleton className="h-5 w-16" />
                ) : isReady ? (
                  <Badge variant="default">已就绪</Badge>
                ) : (
                  <Badge variant="secondary">未建立</Badge>
                )}
                {status ? (
                  <Badge
                    variant={
                      status.incrementalCapable ? "outline" : "secondary"
                    }
                  >
                    {status.incrementalCapable ? "支持增量更新" : "仅全量模式"}
                  </Badge>
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void statusQuery.refetch()}
                disabled={statusQuery.isFetching}
              >
                <RefreshCw
                  className={`size-3.5 ${statusQuery.isFetching ? "animate-spin" : ""}`}
                />
                刷新
              </Button>
            </div>
            {status ? (
              <CardDescription className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span>
                  最近更新：{" "}
                  {status.updatedAt
                    ? formatTimestamp(status.updatedAt)
                    : "从未更新"}
                </span>
                <span>索引文件：{status.indexPath}</span>
                {status.roots.length > 0 ? (
                  <span>根路径：{status.roots.join(", ")}</span>
                ) : null}
              </CardDescription>
            ) : null}
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            {statusQuery.isLoading ? (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
                {["dirs", "files", "folded", "size", "alloc", "idx"].map(
                  (k) => (
                    <Skeleton key={k} className="h-14 w-full" />
                  )
                )}
              </div>
            ) : status ? (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
                <div className="rounded-md border p-2.5">
                  <div className="text-xs text-muted-foreground">目录数</div>
                  <div className="mt-1 font-mono text-base font-semibold">
                    {status.dirCount.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-md border p-2.5">
                  <div className="text-xs text-muted-foreground">文件数</div>
                  <div className="mt-1 font-mono text-base font-semibold">
                    {status.fileCount.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-md border p-2.5">
                  <div className="text-xs text-muted-foreground">折叠目录</div>
                  <div className="mt-1 font-mono text-base font-semibold">
                    {status.foldedCount.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-md border p-2.5">
                  <div className="text-xs text-muted-foreground">
                    逻辑总大小
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold">
                    {formatBytes(status.totalSize)}
                  </div>
                </div>
                <div className="rounded-md border p-2.5">
                  <div className="text-xs text-muted-foreground">占盘大小</div>
                  <div className="mt-1 font-mono text-base font-semibold">
                    {formatBytes(status.totalAllocatedSize)}
                  </div>
                </div>
                <div className="rounded-md border p-2.5">
                  <div className="text-xs text-muted-foreground">索引体积</div>
                  <div className="mt-1 font-mono text-base font-semibold">
                    {formatBytes(status.indexSizeBytes)}
                  </div>
                </div>
              </div>
            ) : null}

            {status &&
            !status.incrementalCapable &&
            status.incrementalReason ? (
              <div className="text-xs text-muted-foreground">
                增量不可用原因：{status.incrementalReason}
              </div>
            ) : null}

            {/* 跳过 / 无权限路径明细 */}
            {status && status.skippedCount > 0 ? (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3">
                <button
                  type="button"
                  className="flex w-full items-center justify-between text-left text-xs font-medium text-amber-700 dark:text-amber-400"
                  onClick={() => setSkippedExpanded((v) => !v)}
                >
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="size-3.5" />
                    跳过 / 无权限路径（共 {status.skippedCount} 条）
                  </span>
                  {skippedExpanded ? (
                    <ChevronDown className="size-3.5" />
                  ) : (
                    <ChevronRight className="size-3.5" />
                  )}
                </button>
                {skippedExpanded ? (
                  <div className="mt-2 max-h-48 overflow-auto rounded border bg-background">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs">路径</TableHead>
                          <TableHead className="text-xs">原因</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {status.skippedPaths.map((item) => (
                          <TableRow key={item.path}>
                            <TableCell className="font-mono text-xs">
                              {item.path}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {item.reason}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 操作区 */}
            <div className="flex flex-wrap items-center gap-2 border-t pt-3">
              <Button
                size="sm"
                disabled={isBusy}
                onClick={() => void rebuildAction.run({ scope: "incremental" })}
              >
                {rebuildAction.busy ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <Zap className="size-3.5" />
                )}
                全盘增量更新
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isBusy}
                onClick={() =>
                  setFullConfirmDialog({ open: true, reason: null })
                }
              >
                <RefreshCw className="size-3.5" />
                强制全量重建
              </Button>
              <div className="flex items-center gap-1.5">
                <Input
                  value={dirUpdatePath}
                  onChange={(e) => setDirUpdatePath(e.target.value)}
                  placeholder="输入目录路径局部更新…"
                  className="h-8 w-56 text-xs"
                  disabled={isBusy}
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isBusy || dirUpdatePath.trim().length === 0}
                  onClick={() =>
                    void rebuildAction.run({
                      scope: "directory",
                      path: dirUpdatePath.trim(),
                    })
                  }
                >
                  <FolderSync className="size-3.5" />
                  更新目录
                </Button>
              </div>
              <Button
                size="sm"
                variant="destructive"
                className="ml-auto"
                disabled={isBusy || !isReady}
                onClick={() => setCleanDialogOpen(true)}
              >
                <Trash2 className="size-3.5" />
                清空索引
              </Button>
            </div>

            {/* 后台任务实时进度 */}
            {activeTask && activeTask.status === "running"
              ? (() => {
                  const progress = activeTask.progress
                  const hasProgressDetail = Boolean(
                    progress?.total ||
                      progress?.done ||
                      progress?.bytesDone ||
                      progress?.currentTarget
                  )
                  return (
                    <Alert
                      className={
                        hasProgressDetail
                          ? undefined
                          : "items-center [&>svg]:row-span-1 [&>svg]:translate-y-0"
                      }
                    >
                      <LoaderCircle className="animate-spin" />
                      <AlertTitle>
                        {progress?.stage ?? "正在更新索引…"}
                      </AlertTitle>
                      {hasProgressDetail ? (
                        <AlertDescription className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                          {progress?.total ? (
                            <span>
                              目录进度：{progress.done} / {progress.total}
                            </span>
                          ) : progress?.done ? (
                            <span>
                              已扫描节点：{progress.done.toLocaleString()}
                            </span>
                          ) : null}
                          {progress?.bytesDone ? (
                            <span>
                              已统计：{formatBytes(progress.bytesDone)}
                            </span>
                          ) : null}
                          {progress?.currentTarget ? (
                            <span className="truncate font-mono">
                              {progress.currentTarget}
                            </span>
                          ) : null}
                        </AlertDescription>
                      ) : null}
                    </Alert>
                  )
                })()
              : null}
          </CardContent>
        </Card>

        {/* 内容浏览与配置 Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "browse" | "settings")}
        >
          <TabsList>
            <TabsTrigger value="browse" className="gap-1.5">
              <Search className="size-3.5" />
              索引内容
            </TabsTrigger>
            <TabsTrigger value="settings" className="gap-1.5">
              <Settings className="size-3.5" />
              索引设置
            </TabsTrigger>
          </TabsList>

          <TabsContent value="browse" className="mt-3">
            {!isReady ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Database />
                  </EmptyMedia>
                  <EmptyTitle>尚未建立索引</EmptyTitle>
                  <EmptyDescription>
                    点击上方「全盘增量更新」或「强制全量重建」构建索引后即可浏览与检索。
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <Card>
                <CardHeader className="gap-3 pb-3">
                  {/* 路径面包屑 */}
                  <div className="flex flex-wrap items-center gap-1 text-xs">
                    {breadcrumbs.map((crumb, idx) => (
                      <span
                        key={crumb.path}
                        className="flex items-center gap-1"
                      >
                        {idx > 0 ? (
                          <ChevronRight className="size-3 text-muted-foreground" />
                        ) : null}
                        <button
                          type="button"
                          className="rounded px-1.5 py-0.5 font-mono hover:bg-muted"
                          onClick={() => navigateTo(crumb.path)}
                        >
                          {crumb.label}
                        </button>
                      </span>
                    ))}
                  </div>

                  {/* 路径跳转 & 目录内搜索工具条 */}
                  <div className="flex flex-wrap items-center gap-2">
                    <form
                      className="flex items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault()
                        navigateTo(browsePathInput)
                      }}
                    >
                      <Input
                        value={browsePathInput}
                        onChange={(e) => setBrowsePathInput(e.target.value)}
                        placeholder="目录路径"
                        className="h-8 w-56 font-mono text-xs"
                      />
                      <Button type="submit" size="sm" variant="outline">
                        打开
                      </Button>
                    </form>

                    <form
                      className="flex flex-1 items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault()
                        setSearchQuery(searchInput.trim())
                      }}
                    >
                      <Input
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="在当前目录内检索文件名…"
                        className="h-8 min-w-48 flex-1 text-xs"
                      />
                      <Select
                        value={searchMode}
                        onValueChange={(v) =>
                          setSearchMode(v as FsIndexBrowseMode)
                        }
                      >
                        <SelectTrigger className="h-8 w-28 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="fuzzy">模糊</SelectItem>
                          <SelectItem value="substring">子串</SelectItem>
                          <SelectItem value="wildcard">通配</SelectItem>
                          <SelectItem value="exact">精确</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select
                        value={kindFilter}
                        onValueChange={(v) =>
                          setKindFilter(v as FsIndexBrowseKind)
                        }
                      >
                        <SelectTrigger className="h-8 w-24 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">全部</SelectItem>
                          <SelectItem value="dir">目录</SelectItem>
                          <SelectItem value="file">文件</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select
                        value={sortBy}
                        onValueChange={(v) => setSortBy(v as FsIndexSortBy)}
                      >
                        <SelectTrigger className="h-8 w-28 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="size">按大小</SelectItem>
                          <SelectItem value="allocated">按占盘</SelectItem>
                          <SelectItem value="mtime">按修改时间</SelectItem>
                          <SelectItem value="name">按名称</SelectItem>
                          <SelectItem value="score">按相关度</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button type="submit" size="sm">
                        <Search className="size-3.5" />
                        检索
                      </Button>
                      {searchQuery ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setSearchInput("")
                            setSearchQuery("")
                          }}
                        >
                          清除
                        </Button>
                      ) : null}
                    </form>
                  </div>
                </CardHeader>

                <CardContent>
                  {browseQuery.isLoading ? (
                    <Skeleton className="h-48 w-full" />
                  ) : browseQuery.error ? (
                    <Alert variant="destructive">
                      <AlertDescription>
                        {describeError(browseQuery.error)}
                      </AlertDescription>
                    </Alert>
                  ) : browseQuery.data ? (
                    <div className="flex flex-col gap-2">
                      <div className="text-xs text-muted-foreground">
                        {browseQuery.data.mode === "search"
                          ? `检索命中 ${browseQuery.data.totalCount.toLocaleString()} 项（展示 ${browseQuery.data.items.length} 项）`
                          : `目录共 ${browseQuery.data.totalCount.toLocaleString()} 个直接子项`}
                        {browseQuery.data.truncated ? "（已截断）" : ""}
                      </div>
                      <div className="max-h-[520px] overflow-auto rounded-md border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>名称</TableHead>
                              <TableHead className="w-28 text-right">
                                逻辑大小
                              </TableHead>
                              <TableHead className="w-28 text-right">
                                占盘大小
                              </TableHead>
                              <TableHead className="w-40 text-right">
                                修改时间
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {browseQuery.data.items.length === 0 ? (
                              <TableRow>
                                <TableCell
                                  colSpan={4}
                                  className="py-8 text-center text-xs text-muted-foreground"
                                >
                                  无匹配条目
                                </TableCell>
                              </TableRow>
                            ) : (
                              browseQuery.data.items.map((item) => (
                                <TableRow key={item.path}>
                                  <TableCell className="max-w-md">
                                    <div className="flex items-center gap-2">
                                      {item.kind === "dir" ? (
                                        <Folder className="size-4 shrink-0 text-amber-500" />
                                      ) : (
                                        <File className="size-4 shrink-0 text-muted-foreground" />
                                      )}
                                      {item.kind === "dir" ? (
                                        <button
                                          type="button"
                                          className="truncate text-left font-medium hover:underline"
                                          onClick={() => navigateTo(item.path)}
                                        >
                                          {item.name}
                                        </button>
                                      ) : (
                                        <span className="truncate">
                                          {item.name}
                                        </span>
                                      )}
                                      {item.folded ? (
                                        <Badge
                                          variant="secondary"
                                          className="text-[10px]"
                                        >
                                          已折叠
                                        </Badge>
                                      ) : null}
                                    </div>
                                    {browseQuery.data.mode === "search" ? (
                                      <div className="truncate pl-6 font-mono text-[11px] text-muted-foreground">
                                        {item.path}
                                      </div>
                                    ) : null}
                                  </TableCell>
                                  <TableCell className="text-right font-mono text-xs">
                                    {formatBytes(item.size)}
                                  </TableCell>
                                  <TableCell className="text-right font-mono text-xs text-muted-foreground">
                                    {formatBytes(item.allocatedSize)}
                                  </TableCell>
                                  <TableCell className="text-right font-mono text-xs text-muted-foreground">
                                    {item.mtime > 0
                                      ? formatTimestamp(item.mtime)
                                      : "-"}
                                  </TableCell>
                                </TableRow>
                              ))
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="settings" className="mt-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  freewind-fs-index 配置（config.toml）
                </CardTitle>
                <CardDescription className="text-xs">
                  直接读写{" "}
                  {status?.configPath ?? "~/.freewind-fs-index/config.toml"}
                  ，保存前会自动执行 config check 校验。
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {settingsQuery.isLoading ? (
                  <Skeleton className="h-64 w-full" />
                ) : (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="fs-index-roots">
                        索引根路径（roots，每行一个，留空表示自动）
                      </Label>
                      <Textarea
                        id="fs-index-roots"
                        rows={3}
                        className="font-mono text-xs"
                        value={rootsText}
                        onChange={(e) =>
                          patchSettingsDraft({ rootsText: e.target.value })
                        }
                        placeholder="例如：/Users/alice"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="fs-index-exclude">
                        排除规则（exclude，.gitignore 风格）
                      </Label>
                      <Textarea
                        id="fs-index-exclude"
                        rows={10}
                        className="font-mono text-xs"
                        value={excludeText}
                        onChange={(e) =>
                          patchSettingsDraft({ excludeText: e.target.value })
                        }
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="fs-index-fold">
                        折叠目录名（fold，每行一个目录名，仅聚合大小不收录子项）
                      </Label>
                      <Textarea
                        id="fs-index-fold"
                        rows={5}
                        className="font-mono text-xs"
                        value={foldText}
                        onChange={(e) =>
                          patchSettingsDraft({ foldText: e.target.value })
                        }
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="fs-index-workers">
                          并发扫描线程数（workers，0 表示自动）
                        </Label>
                        <Input
                          id="fs-index-workers"
                          type="number"
                          min={0}
                          max={256}
                          value={workersInput}
                          onChange={(e) =>
                            patchSettingsDraft({ workersInput: e.target.value })
                          }
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="fs-index-limit">
                          默认搜索条数上限（default_search_limit）
                        </Label>
                        <Input
                          id="fs-index-limit"
                          type="number"
                          min={1}
                          max={10000}
                          value={limitInput}
                          onChange={(e) =>
                            patchSettingsDraft({ limitInput: e.target.value })
                          }
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <Button
                        size="sm"
                        disabled={
                          !settingsDirty || updateSettingsMutation.isPending
                        }
                        onClick={() => void handleSaveSettings()}
                      >
                        {updateSettingsMutation.isPending ? (
                          <LoaderCircle className="size-3.5 animate-spin" />
                        ) : null}
                        保存并校验配置
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!settingsDirty}
                        onClick={() => setSettingsDraft(null)}
                      >
                        撤销修改
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* 全量重扫确认弹窗 */}
      <AlertDialog
        open={fullConfirmDialog.open}
        onOpenChange={(open) =>
          setFullConfirmDialog((prev) => ({ ...prev, open }))
        }
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {fullConfirmDialog.reason
                ? "无法增量更新，是否全量重扫磁盘？"
                : "确认全量重扫磁盘？"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {fullConfirmDialog.reason ? (
                <span className="block font-medium text-foreground">
                  原因：{fullConfirmDialog.reason}
                </span>
              ) : null}
              全量扫描会遍历全部已配置的根目录，文件较多时可能耗时较长。你可以选择取消，或确认后继续执行。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setFullConfirmDialog({ open: false, reason: null })
                void rebuildAction.run({ scope: "full" })
              }}
              disabled={isBusy}
            >
              确认全量重扫
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 清空索引确认弹窗 */}
      <AlertDialog open={cleanDialogOpen} onOpenChange={setCleanDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认清空文件索引？</AlertDialogTitle>
            <AlertDialogDescription>
              将删除 {status?.indexPath ?? "索引文件"}
              ，清空后文件名检索、媒体库发现和目录大小统计会退回无索引状态，直到再次重建。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleClean()}
              disabled={cleanMutation.isPending}
            >
              确认清空
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
