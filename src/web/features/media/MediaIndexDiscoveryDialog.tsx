import type { MediaDiscoverDir } from "@shared/api-contract"
import { addMediaFolder, scanMediaLibrary } from "@shared/client-api"
import { describeError, formatBytes, formatTimestamp } from "@shared/format"
import { useQueryClient } from "@tanstack/react-query"
import { ActionButton } from "@web/components/custom/ActionButton"
import { Alert, AlertDescription, AlertTitle } from "@web/components/ui/alert"
import { Badge } from "@web/components/ui/badge"
import { Button } from "@web/components/ui/button"
import { Checkbox } from "@web/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@web/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@web/components/ui/empty"
import { Input } from "@web/components/ui/input"
import { Progress } from "@web/components/ui/progress"
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderSearch,
  RefreshCw,
} from "lucide-react"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { mediaKeys, useDiscoverMediaFoldersQuery } from "./queries"

type MediaIndexDiscoveryDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export const MediaIndexDiscoveryDialog = ({
  open,
  onOpenChange,
}: MediaIndexDiscoveryDialogProps) => {
  const queryClient = useQueryClient()
  const query = useDiscoverMediaFoldersQuery(open)
  const [filterText, setFilterText] = useState("")
  const [selectedPaths, setSelectedPaths] = useState<string[]>([])
  const [toggledExpanded, setToggledExpanded] = useState<
    Record<string, boolean>
  >({})
  const [submitting, setSubmitting] = useState(false)

  const dirs = query.data?.dirs ?? []
  const filter = filterText.trim().toLowerCase()

  const { childrenByParent, visibleSet, dirByPath } = useMemo(() => {
    const map = new Map<string, MediaDiscoverDir>()
    const children = new Map<string | null, MediaDiscoverDir[]>()
    for (const dir of dirs) {
      map.set(dir.path, dir)
      const list = children.get(dir.parentPath) ?? []
      list.push(dir)
      children.set(dir.parentPath, list)
    }
    if (!filter) {
      return { childrenByParent: children, visibleSet: null, dirByPath: map }
    }
    const visible = new Set<string>()
    for (const dir of dirs) {
      if (dir.path.toLowerCase().includes(filter)) {
        let cursor: string | null = dir.path
        while (cursor !== null) {
          visible.add(cursor)
          cursor = map.get(cursor)?.parentPath ?? null
        }
      }
    }
    return { childrenByParent: children, visibleSet: visible, dirByPath: map }
  }, [dirs, filter])

  const selectedSet = useMemo(() => new Set(selectedPaths), [selectedPaths])

  const isExpanded = (dirPath: string, depth: number): boolean => {
    if (filter) return true
    const explicit = toggledExpanded[dirPath]
    if (explicit !== undefined) return explicit
    return depth < 2
  }

  const toggleExpand = (dirPath: string, depth: number): void => {
    const current = isExpanded(dirPath, depth)
    setToggledExpanded((prev) => ({ ...prev, [dirPath]: !current }))
  }

  const toggleSelect = (dirPath: string): void => {
    setSelectedPaths((prev) =>
      prev.includes(dirPath)
        ? prev.filter((p) => p !== dirPath)
        : [...prev, dirPath]
    )
  }

  const handleAddSelected = async (scanAfterAdd: boolean) => {
    const targets = selectedPaths.filter((p) => !dirByPath.get(p)?.alreadyAdded)
    if (targets.length === 0) return
    setSubmitting(true)
    let added = 0
    try {
      for (const targetPath of targets) {
        await addMediaFolder({ path: targetPath })
        added += 1
      }
      if (scanAfterAdd && added > 0) {
        const result = await scanMediaLibrary()
        toast.success(
          `已添加 ${added} 个目录并完成扫描（共 ${result.scannedCount} 项）`
        )
      } else {
        toast.success(`已添加 ${added} 个媒体目录`)
      }
      setSelectedPaths([])
      void queryClient.invalidateQueries({ queryKey: mediaKeys.all })
      onOpenChange(false)
    } catch (error) {
      toast.error(describeError(error))
      if (added > 0) {
        void queryClient.invalidateQueries({ queryKey: mediaKeys.all })
      }
    } finally {
      setSubmitting(false)
    }
  }

  const renderBranch = (
    node: MediaDiscoverDir,
    depth: number
  ): React.ReactNode => {
    if (visibleSet && !visibleSet.has(node.path)) return null
    const rawChildren = childrenByParent.get(node.path) ?? []
    const children = visibleSet
      ? rawChildren.filter((c) => visibleSet.has(c.path))
      : rawChildren
    const hasChildren = children.length > 0
    const expanded = hasChildren && isExpanded(node.path, depth)
    const checked = node.alreadyAdded || selectedSet.has(node.path)

    return (
      <div key={node.path}>
        <div
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent/50"
          style={{ paddingLeft: `${depth * 18 + 8}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              aria-label={expanded ? `折叠 ${node.name}` : `展开 ${node.name}`}
              className="flex size-5 shrink-0 items-center justify-center rounded hover:bg-accent"
              onClick={() => toggleExpand(node.path, depth)}
            >
              {expanded ? (
                <ChevronDown className="size-3.5 text-muted-foreground" />
              ) : (
                <ChevronRight className="size-3.5 text-muted-foreground" />
              )}
            </button>
          ) : (
            <span className="size-5 shrink-0" />
          )}

          <Checkbox
            checked={checked}
            disabled={node.alreadyAdded || node.path === "/"}
            aria-label={`选择目录 ${node.path}`}
            onCheckedChange={() => toggleSelect(node.path)}
          />

          {expanded ? (
            <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
          ) : (
            <Folder className="size-4 shrink-0 text-muted-foreground" />
          )}

          <button
            type="button"
            className="min-w-0 flex-1 truncate text-left font-mono text-xs"
            onClick={() => {
              if (hasChildren) toggleExpand(node.path, depth)
            }}
            title={node.path}
          >
            {node.name}
          </button>

          <div className="flex shrink-0 items-center gap-1.5 text-xs">
            {node.alreadyAdded ? (
              <Badge variant="secondary">已添加</Badge>
            ) : null}
            <Badge variant="outline" className="font-mono tabular-nums">
              {node.directCount > 0 && node.directCount !== node.totalCount
                ? `${node.directCount} / ${node.totalCount}`
                : node.totalCount}{" "}
              项
            </Badge>
            <span className="hidden w-16 text-right font-mono text-muted-foreground tabular-nums sm:inline">
              {formatBytes(node.totalSize)}
            </span>
          </div>
        </div>
        {expanded
          ? children.map((child) => renderBranch(child, depth + 1))
          : null}
      </div>
    )
  }

  const rootNodes = childrenByParent.get(null) ?? []

  return (
    <Dialog
      open={open}
      disablePointerDismissal
      onOpenChange={(nextOpen, details) => {
        if (
          !nextOpen &&
          (details?.reason === "outside-press" ||
            details?.reason === "escape-key")
        ) {
          return
        }
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="flex! max-h-[85vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>从全盘索引发现媒体目录</DialogTitle>
          <DialogDescription>
            直接从统一文件索引（fs-index）中筛选包含图片、视频或音乐文件的目录，勾选需要纳入媒体库的目录，不会自动加入全部文件。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="筛选目录路径…"
            className="flex-1"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw
              className={`size-3.5 ${query.isFetching ? "animate-spin" : ""}`}
            />
            重新查找
          </Button>
        </div>

        {query.data ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              共发现 {query.data.totalFiles.toLocaleString()} 个媒体文件，分布在{" "}
              {query.data.totalDirs} 个目录
              {query.data.truncated ? "（已达单次展示上限）" : ""}
            </span>
            {query.data.indexedAt ? (
              <span>索引更新于 {formatTimestamp(query.data.indexedAt)}</span>
            ) : null}
          </div>
        ) : null}

        {query.isFetching && !query.isLoading ? (
          <div className="space-y-1.5 rounded-md border bg-muted/30 p-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">
                {query.progress?.stage === "aggregating"
                  ? "正在汇总目录树…"
                  : "正在重新扫描全盘文件索引…"}
              </span>
              <span className="font-mono text-muted-foreground tabular-nums">
                {query.progress?.percent ?? 0}%
              </span>
            </div>
            <Progress value={query.progress?.percent ?? 0} className="h-2" />
          </div>
        ) : null}

        <div className="min-h-60 flex-1 overflow-y-auto rounded-md border p-2">
          {query.isLoading ? (
            <div className="flex h-full min-h-52 flex-col items-center justify-center gap-3 px-6">
              <div className="flex w-full max-w-md items-center justify-between text-xs">
                <span className="font-medium">
                  {query.progress?.stage === "aggregating"
                    ? "正在汇总目录树…"
                    : "正在扫描全盘文件索引…"}
                </span>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {query.progress?.percent ?? 0}%
                </span>
              </div>
              <Progress
                value={query.progress?.percent ?? 0}
                className="h-2 w-full max-w-md"
              />
              <p className="font-mono text-xs text-muted-foreground tabular-nums">
                {query.progress && query.progress.totalNodes > 0
                  ? `已扫描 ${query.progress.scannedNodes.toLocaleString()} / ${query.progress.totalNodes.toLocaleString()} 个索引节点 · 已发现 ${query.progress.matchedFiles.toLocaleString()} 个媒体文件`
                  : "正在读取索引元数据，请稍候…"}
              </p>
            </div>
          ) : query.isError ? (
            <Alert variant="destructive" className="m-2">
              <AlertTriangle className="size-4" />
              <AlertTitle>无法从全盘索引查找</AlertTitle>
              <AlertDescription>{describeError(query.error)}</AlertDescription>
            </Alert>
          ) : rootNodes.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FolderSearch />
                </EmptyMedia>
                <EmptyTitle>索引中未找到媒体文件</EmptyTitle>
                <EmptyDescription>
                  请确认全盘索引已重建，或媒体文件不在索引排除路径内。
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            rootNodes.map((root) => renderBranch(root, 0))
          )}
        </div>

        <DialogFooter className="flex-wrap items-center justify-between gap-2 sm:justify-between">
          <span className="text-xs text-muted-foreground">
            已选 {selectedPaths.length} 个新目录
          </span>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <ActionButton
              type="button"
              variant="outline"
              busy={submitting}
              disabled={selectedPaths.length === 0}
              onClick={() => void handleAddSelected(false)}
            >
              添加选中目录
            </ActionButton>
            <ActionButton
              type="button"
              busy={submitting}
              disabled={selectedPaths.length === 0}
              onClick={() => void handleAddSelected(true)}
            >
              添加并扫描
            </ActionButton>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
