import type { MediaItem } from "@shared/api-contract"
import { mediaStreamUrl, mediaThumbUrl } from "@shared/client-api"
import { formatBytes, formatTimestamp } from "@shared/format"
import { clampGridColumns, MEDIA_GRID_LIMITS } from "@shared/media"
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
  FolderPlus,
  Image as ImageIcon,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"

const STORAGE_KEY = "media.photos.columns"

const readStoredColumns = (): number => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return MEDIA_GRID_LIMITS.photos.defaultCols
    return clampGridColumns("photos", Number(raw))
  } catch {
    return MEDIA_GRID_LIMITS.photos.defaultCols
  }
}

export const PhotosPanel = () => {
  const [folderId, setFolderId] = useState("")
  const [searchQuery, setSearchQuery] = useState("")
  const [columns, setColumns] = useState(readStoredColumns)
  const [foldersOpen, setFoldersOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [zoomed, setZoomed] = useState(false)

  const query = useMediaLibraryQuery("photos")
  const scanMutation = useScanMediaLibrary("photos")
  const deleteMutation = useDeleteMediaItems("photos")
  const { uploading, uploadFiles } = useMediaUpload("photos")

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

  const previewIndex = useMemo(
    () => (previewId ? items.findIndex((item) => item.id === previewId) : -1),
    [items, previewId]
  )
  const previewItem: MediaItem | null =
    previewIndex >= 0 ? (items[previewIndex] ?? null) : null

  const handleColumnsChange = (next: number) => {
    const clamped = clampGridColumns("photos", next)
    setColumns(clamped)
    try {
      window.localStorage.setItem(STORAGE_KEY, String(clamped))
    } catch {
      // 忽略存储限制
    }
  }

  const stepPreview = useCallback(
    (delta: number) => {
      if (previewIndex < 0 || items.length === 0) return
      const nextIndex = (previewIndex + delta + items.length) % items.length
      const next = items[nextIndex]
      if (next) {
        setZoomed(false)
        setPreviewId(next.id)
      }
    },
    [items, previewIndex]
  )

  useEffect(() => {
    if (!previewItem) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault()
        stepPreview(-1)
      } else if (event.key === "ArrowRight") {
        event.preventDefault()
        stepPreview(1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [previewItem, stepPreview])

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden p-3 sm:p-4">
      <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        <span>{items.length} 张图片</span>
        {query.isFetching ? <Spinner aria-label="图片相册 加载中" /> : null}
      </div>

      <div className="shrink-0">
        <MediaToolbar
          kind="photos"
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
          加载图片库失败：{query.error.message}
        </div>
      ) : folders.length === 0 && !query.isLoading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center">
          <ImageIcon className="size-10 text-muted-foreground" />
          <div className="space-y-1">
            <p className="text-sm font-medium">尚未配置图片目录</p>
            <p className="text-xs text-muted-foreground">
              指定一个或多个本机照片目录，点击扫描后即可生成缩略图并按相册网格浏览。
            </p>
          </div>
          <Button type="button" onClick={() => setFoldersOpen(true)}>
            <FolderPlus className="size-4" />
            添加图片目录
          </Button>
        </div>
      ) : items.length === 0 && !query.isLoading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center">
          <ImageIcon className="size-10 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            {searchQuery.trim()
              ? "没有匹配搜索关键词的图片"
              : "当前目录还没有扫描到图片索引"}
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
          gap={8}
          estimateRowHeight={(columnWidth) => columnWidth}
          getItemKey={(item) => item.id}
          scrollKey={`${folderId}\n${searchQuery}`}
          renderItem={(item) => {
            const selected = selection.selectedSet.has(item.id)
            return (
              <div
                className={`group relative aspect-square overflow-hidden rounded-md border bg-muted/30 transition ${
                  selected ? "ring-2 ring-primary ring-offset-1" : ""
                }`}
              >
                <button
                  type="button"
                  aria-label={`预览 ${item.name}`}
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
                    setZoomed(false)
                    setPreviewId(item.id)
                  }}
                >
                  <img
                    src={mediaThumbUrl("photos", item.id)}
                    alt={item.name}
                    loading="lazy"
                    decoding="async"
                    className="size-full object-cover transition duration-200 group-hover:scale-[1.03]"
                  />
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

                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-2 py-1 text-[11px] text-white opacity-0 transition group-hover:opacity-100">
                  <div className="truncate">{item.name}</div>
                </div>
              </div>
            )
          }}
        />
      )}

      <Dialog
        open={previewItem !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewId(null)
            setZoomed(false)
          }
        }}
      >
        <DialogContent className="max-w-5xl p-3 sm:p-4">
          {previewItem ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                <DialogTitle className="min-w-0 truncate text-sm font-medium">
                  {previewItem.name}
                </DialogTitle>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setZoomed((prev) => !prev)}
                  >
                    {zoomed ? (
                      <ZoomOut className="size-4" />
                    ) : (
                      <ZoomIn className="size-4" />
                    )}
                    {zoomed ? "适应窗口" : "放大"}
                  </Button>
                  <Button
                    nativeButton={false}
                    variant="outline"
                    size="sm"
                    render={
                      <a
                        href={mediaStreamUrl("photos", previewItem.id, true)}
                        download={previewItem.name}
                      />
                    }
                  >
                    <Download className="size-4" />
                    下载原图
                  </Button>
                </div>
              </div>

              <div className="relative flex max-h-[72vh] min-h-64 items-center justify-center overflow-auto rounded-md bg-black/90 p-2">
                <button
                  type="button"
                  aria-label={zoomed ? "缩小至适应窗口" : "放大预览图片"}
                  onClick={() => setZoomed((prev) => !prev)}
                  className="flex items-center justify-center border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <img
                    src={mediaStreamUrl("photos", previewItem.id)}
                    alt={previewItem.name}
                    className={
                      zoomed
                        ? "max-h-none max-w-none cursor-zoom-out"
                        : "max-h-[68vh] max-w-full cursor-zoom-in object-contain"
                    }
                  />
                </button>
                {items.length > 1 ? (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      aria-label="上一张"
                      className="absolute top-1/2 left-2 -translate-y-1/2 opacity-85"
                      onClick={() => stepPreview(-1)}
                    >
                      <ChevronLeft className="size-5" />
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      aria-label="下一张"
                      className="absolute top-1/2 right-2 -translate-y-1/2 opacity-85"
                      onClick={() => stepPreview(1)}
                    >
                      <ChevronRight className="size-5" />
                    </Button>
                  </>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="break-all">{previewItem.path}</span>
                <span>
                  {formatBytes(previewItem.size)}
                  {previewItem.width && previewItem.height
                    ? ` · ${previewItem.width}×${previewItem.height}`
                    : ""}
                  {` · ${formatTimestamp(Math.floor(previewItem.mtimeMs / 1000))}`}
                  {` · ${previewIndex + 1} / ${items.length}`}
                </span>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <MediaFolderManagerDialog
        kind="photos"
        kindLabel="图片"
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
