import type { MediaItem } from "@shared/api-contract"
import { mediaStreamUrl, mediaThumbUrl } from "@shared/client-api"
import { formatBytes, formatTimestamp } from "@shared/format"
import {
  clampGridColumns,
  formatDurationSec,
  MEDIA_GRID_LIMITS,
} from "@shared/media"
import { Button } from "@web/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@web/components/ui/dialog"
import { Spinner } from "@web/components/ui/spinner"
import { MediaDeleteDialog } from "@web/features/media/MediaDeleteDialog"
import { MediaFolderManagerDialog } from "@web/features/media/MediaFolderManagerDialog"
import { MediaToolbar } from "@web/features/media/MediaToolbar"
import {
  useDeleteMediaItems,
  useMediaLibraryQuery,
  useMediaUpload,
  useScanMediaLibrary,
} from "@web/features/media/queries"
import { useMediaSelection } from "@web/features/media/useMediaSelection"
import { VirtualMediaGrid } from "@web/features/media/VirtualMediaView"
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  FolderPlus,
  Play,
  RefreshCw,
} from "lucide-react"
import { useMemo, useState } from "react"

const STORAGE_KEY = "media.videos.columns"

const readStoredColumns = (): number => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return MEDIA_GRID_LIMITS.videos.defaultCols
    return clampGridColumns("videos", Number(raw))
  } catch {
    return MEDIA_GRID_LIMITS.videos.defaultCols
  }
}

export const VideosPanel = () => {
  const [folderId, setFolderId] = useState("")
  const [searchQuery, setSearchQuery] = useState("")
  const [columns, setColumns] = useState(readStoredColumns)
  const [foldersOpen, setFoldersOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)

  const query = useMediaLibraryQuery("videos")
  const scanMutation = useScanMediaLibrary("videos")
  const deleteMutation = useDeleteMediaItems("videos")
  const { uploading, uploadFiles } = useMediaUpload("videos")

  const folders = query.data?.folders ?? []
  const allItems = query.data?.items ?? []

  const itemCountsByFolder = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const item of allItems) {
      counts[item.folderId] = (counts[item.folderId] ?? 0) + 1
    }
    return counts
  }, [allItems])

  const items = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase()
    return allItems.filter((item) => {
      if (folderId && item.folderId !== folderId) return false
      if (
        keyword &&
        !item.name.toLowerCase().includes(keyword) &&
        !item.path.toLowerCase().includes(keyword)
      ) {
        return false
      }
      return true
    })
  }, [allItems, folderId, searchQuery])
  const orderedIds = useMemo(() => items.map((item) => item.id), [items])

  const selection = useMediaSelection(orderedIds)
  const selectedItems = useMemo(
    () => items.filter((item) => selection.selectedSet.has(item.id)),
    [items, selection.selectedSet]
  )

  const activeIndex = useMemo(
    () => (activeId ? items.findIndex((item) => item.id === activeId) : -1),
    [items, activeId]
  )
  const activeItem: MediaItem | null =
    activeIndex >= 0 ? (items[activeIndex] ?? null) : null

  const handleColumnsChange = (next: number) => {
    const clamped = clampGridColumns("videos", next)
    setColumns(clamped)
    try {
      window.localStorage.setItem(STORAGE_KEY, String(clamped))
    } catch {
      // 忽略存储限制
    }
  }

  const stepVideo = (delta: number) => {
    if (activeIndex < 0 || items.length === 0) return
    const nextIndex = (activeIndex + delta + items.length) % items.length
    const next = items[nextIndex]
    if (next) setActiveId(next.id)
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden p-3 sm:p-4">
      <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        <span>{items.length} 个视频</span>
        {query.isFetching ? <Spinner aria-label="视频库 加载中" /> : null}
      </div>

      <div className="shrink-0">
        <MediaToolbar
          kind="videos"
          folders={folders}
          folderId={folderId}
          onFolderIdChange={setFolderId}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          columns={columns}
          onColumnsChange={handleColumnsChange}
          scanning={scanMutation.isPending}
          onScan={() => scanMutation.mutate()}
          onOpenFolders={() => setFoldersOpen(true)}
          uploading={uploading}
          onUploadFiles={(targetId, files) => void uploadFiles(targetId, files)}
          selectedItems={selectedItems}
          totalCount={items.length}
          selectionMode={selection.selectionMode}
          onToggleSelectionMode={selection.toggleSelectionMode}
          onSelectAll={selection.selectAll}
          onClearSelection={selection.clearSelection}
          onRequestDelete={() => setDeleteOpen(true)}
        />
      </div>

      {query.isError ? (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
          加载视频库失败：{query.error.message}
        </div>
      ) : folders.length === 0 && !query.isLoading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center">
          <Film className="size-10 text-muted-foreground" />
          <div className="space-y-1">
            <p className="text-sm font-medium">尚未配置视频目录</p>
            <p className="text-xs text-muted-foreground">
              添加视频文件夹后点击扫描，即可生成缩略图封面并在浏览器内流式播放（支持拖动进度条）。
            </p>
          </div>
          <Button type="button" onClick={() => setFoldersOpen(true)}>
            <FolderPlus className="size-4" />
            添加视频目录
          </Button>
        </div>
      ) : items.length === 0 && !query.isLoading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center">
          <Film className="size-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {searchQuery.trim()
              ? "没有匹配搜索关键词的视频"
              : "当前目录还没有扫描到视频索引"}
          </p>
          {!searchQuery.trim() ? (
            <Button
              type="button"
              variant="outline"
              disabled={scanMutation.isPending}
              onClick={() => scanMutation.mutate()}
            >
              <RefreshCw className="size-4" />
              立即扫描
            </Button>
          ) : null}
        </div>
      ) : (
        <VirtualMediaGrid
          items={items}
          columns={columns}
          gap={10}
          estimateRowHeight={(columnWidth) => columnWidth * (9 / 16) + 52}
          getItemKey={(item) => item.id}
          scrollKey={`${folderId}\n${searchQuery}`}
          renderItem={(item) => {
            const selected = selection.selectedSet.has(item.id)
            return (
              <div
                className={`group flex flex-col overflow-hidden rounded-md border bg-card transition ${
                  selected ? "ring-2 ring-primary ring-offset-1" : ""
                }`}
              >
                <div className="relative aspect-video bg-black/85">
                  <button
                    type="button"
                    aria-label={`播放 ${item.name}`}
                    className="block size-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={(event) => {
                      if (
                        selection.selectionMode ||
                        event.shiftKey ||
                        event.metaKey ||
                        event.ctrlKey
                      ) {
                        selection.toggleItem(item.id, {
                          shiftKey: event.shiftKey,
                          metaOrCtrlKey: event.metaKey || event.ctrlKey,
                        })
                        return
                      }
                      setActiveId(item.id)
                    }}
                  >
                    <img
                      src={mediaThumbUrl("videos", item.id)}
                      alt={item.name}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition duration-200 group-hover:opacity-90"
                    />
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <span className="flex size-10 items-center justify-center rounded-full bg-black/55 text-white shadow">
                        <Play className="size-5 fill-current" />
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label={`选择 ${item.name}`}
                    aria-pressed={selected}
                    onClick={(event) => {
                      event.stopPropagation()
                      selection.toggleItem(item.id, {
                        shiftKey: event.shiftKey,
                        metaOrCtrlKey: event.metaKey || event.ctrlKey,
                        forceMulti: true,
                      })
                    }}
                    className={`absolute top-1.5 left-1.5 flex size-6 items-center justify-center rounded-full border shadow-sm transition ${
                      selected
                        ? "border-primary bg-primary text-primary-foreground opacity-100"
                        : "border-white/80 bg-black/45 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100"
                    }`}
                  >
                    <Check className="size-3.5" />
                  </button>

                  {item.durationSec !== null ? (
                    <span className="pointer-events-none absolute right-1.5 bottom-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[11px] text-white tabular-nums">
                      {formatDurationSec(item.durationSec)}
                    </span>
                  ) : null}
                </div>

                <div className="space-y-0.5 p-2">
                  <div className="truncate text-xs font-medium">
                    {item.name}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{formatBytes(item.size)}</span>
                    <span>
                      {formatTimestamp(Math.floor(item.mtimeMs / 1000))}
                    </span>
                  </div>
                </div>
              </div>
            )
          }}
        />
      )}

      <Dialog
        open={activeItem !== null}
        onOpenChange={(open) => {
          if (!open) setActiveId(null)
        }}
      >
        <DialogContent className="max-w-5xl p-3 sm:p-4">
          {activeItem ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                <DialogTitle className="min-w-0 truncate text-sm font-medium">
                  {activeItem.name}
                </DialogTitle>
                <div className="flex items-center gap-1.5">
                  {items.length > 1 ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => stepVideo(-1)}
                      >
                        <ChevronLeft className="size-4" />
                        上一个
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => stepVideo(1)}
                      >
                        下一个
                        <ChevronRight className="size-4" />
                      </Button>
                    </>
                  ) : null}
                  <Button
                    nativeButton={false}
                    variant="outline"
                    size="sm"
                    render={
                      <a
                        href={mediaStreamUrl("videos", activeItem.id, true)}
                        download={activeItem.name}
                      />
                    }
                  >
                    <Download className="size-4" />
                    下载
                  </Button>
                </div>
              </div>

              <video
                key={activeItem.id}
                src={mediaStreamUrl("videos", activeItem.id)}
                controls
                autoPlay
                playsInline
                className="max-h-[70vh] w-full rounded-md bg-black"
              >
                <track kind="captions" label="无内置字幕" />
              </video>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="break-all">{activeItem.path}</span>
                <span>
                  {formatBytes(activeItem.size)}
                  {activeItem.durationSec !== null
                    ? ` · ${formatDurationSec(activeItem.durationSec)}`
                    : ""}
                  {` · ${activeIndex + 1} / ${items.length}`}
                </span>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <MediaFolderManagerDialog
        kind="videos"
        kindLabel="视频"
        open={foldersOpen}
        onOpenChange={setFoldersOpen}
        folders={folders}
        itemCountsByFolder={itemCountsByFolder}
        lastScannedAt={query.data?.lastScannedAt ?? null}
      />

      <MediaDeleteDialog
        open={deleteOpen}
        items={selectedItems}
        onOpenChange={setDeleteOpen}
        busy={deleteMutation.isPending}
        onConfirm={async () => {
          await deleteMutation.mutateAsync(selectedItems.map((i) => i.id))
          selection.clearSelection()
          setDeleteOpen(false)
        }}
      />
    </div>
  )
}
