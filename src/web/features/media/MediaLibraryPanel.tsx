import type { MediaItem } from "@shared/api-contract"
import { mediaStreamUrl, mediaThumbUrl } from "@shared/client-api"
import { formatBytes, formatTimestamp } from "@shared/format"
import {
  clampGridColumns,
  formatDurationSec,
  MEDIA_GRID_LIMITS,
  MEDIA_KIND_LABELS,
  type MediaKind,
  type MediaPlayMode,
  nextPlayIndex,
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
import {
  VirtualMediaGrid,
  VirtualMediaList,
} from "@web/features/media/VirtualMediaView"
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderPlus,
  Images,
  ListOrdered,
  Music,
  Pause,
  Play,
  RefreshCw,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Badge } from "@/registry-reui/bases/base/reui/badge"

const STORAGE_KEY = "media.grid.columns"

const readStoredColumns = (): number => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return MEDIA_GRID_LIMITS.defaultCols
    return clampGridColumns(Number(raw))
  } catch {
    return MEDIA_GRID_LIMITS.defaultCols
  }
}

const PLAY_MODE_ORDER: MediaPlayMode[] = ["sequence", "loop-one", "shuffle"]

const PLAY_MODE_LABEL: Record<MediaPlayMode, string> = {
  sequence: "顺序循环",
  "loop-one": "单曲循环",
  shuffle: "随机播放",
}

type MediaLibraryPanelProps = {
  visibleKinds: readonly MediaKind[]
  showFileName?: boolean
}

export const MediaLibraryPanel = ({
  visibleKinds,
  showFileName = false,
}: MediaLibraryPanelProps) => {
  const [folderId, setFolderId] = useState("")
  const [searchQuery, setSearchQuery] = useState("")
  const [columns, setColumns] = useState(readStoredColumns)
  const [foldersOpen, setFoldersOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const [previewPhotoId, setPreviewPhotoId] = useState<string | null>(null)
  const [zoomed, setZoomed] = useState(false)
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null)

  const [currentMusicId, setCurrentMusicId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [playMode, setPlayMode] = useState<MediaPlayMode>("sequence")
  const [currentTime, setCurrentTime] = useState(0)
  const [audioDuration, setAudioDuration] = useState(0)
  const [volume, setVolume] = useState(0.85)
  const [muted, setMuted] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const query = useMediaLibraryQuery()
  const scanMutation = useScanMediaLibrary()
  const deleteMutation = useDeleteMediaItems()
  const { uploading, uploadFiles } = useMediaUpload()

  const folders = query.data?.folders ?? []
  const allItems = query.data?.items ?? []

  const itemCountsByFolder = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const item of allItems) {
      counts[item.folderId] = (counts[item.folderId] ?? 0) + 1
    }
    return counts
  }, [allItems])

  const visibleKindSet = useMemo(() => new Set(visibleKinds), [visibleKinds])

  const items = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase()
    return allItems.filter((item) => {
      if (!visibleKindSet.has(item.kind)) return false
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
  }, [allItems, folderId, searchQuery, visibleKindSet])

  const countsByKind = useMemo(() => {
    const counts: Record<MediaKind, number> = {
      photos: 0,
      videos: 0,
      music: 0,
    }
    for (const item of items) {
      counts[item.kind] += 1
    }
    return counts
  }, [items])

  const photoItems = useMemo(
    () => items.filter((item) => item.kind === "photos"),
    [items]
  )
  const videoItems = useMemo(
    () => items.filter((item) => item.kind === "videos"),
    [items]
  )
  const musicItems = useMemo(
    () => items.filter((item) => item.kind === "music"),
    [items]
  )
  const allMusicItems = useMemo(
    () => allItems.filter((item) => item.kind === "music"),
    [allItems]
  )

  const orderedIds = useMemo(() => items.map((item) => item.id), [items])
  const selection = useMediaSelection(orderedIds)
  const selectedItems = useMemo(
    () => items.filter((item) => selection.selectedSet.has(item.id)),
    [items, selection.selectedSet]
  )

  const previewPhotoIndex = useMemo(
    () =>
      previewPhotoId
        ? photoItems.findIndex((item) => item.id === previewPhotoId)
        : -1,
    [photoItems, previewPhotoId]
  )
  const previewPhoto: MediaItem | null =
    previewPhotoIndex >= 0 ? (photoItems[previewPhotoIndex] ?? null) : null

  const activeVideoIndex = useMemo(
    () =>
      activeVideoId
        ? videoItems.findIndex((item) => item.id === activeVideoId)
        : -1,
    [videoItems, activeVideoId]
  )
  const activeVideo: MediaItem | null =
    activeVideoIndex >= 0 ? (videoItems[activeVideoIndex] ?? null) : null

  const musicPlaylist = musicItems.length > 0 ? musicItems : allMusicItems
  const currentMusicIndex = useMemo(() => {
    if (!currentMusicId) return -1
    return musicPlaylist.findIndex((item) => item.id === currentMusicId)
  }, [currentMusicId, musicPlaylist])
  const currentTrack: MediaItem | null =
    currentMusicIndex >= 0 ? (musicPlaylist[currentMusicIndex] ?? null) : null

  const handleColumnsChange = (next: number) => {
    const clamped = clampGridColumns(next)
    setColumns(clamped)
    try {
      window.localStorage.setItem(STORAGE_KEY, String(clamped))
    } catch {
      // 忽略存储限制
    }
  }

  const stepPhotoPreview = useCallback(
    (delta: number) => {
      if (previewPhotoIndex < 0 || photoItems.length === 0) return
      const nextIndex =
        (previewPhotoIndex + delta + photoItems.length) % photoItems.length
      const next = photoItems[nextIndex]
      if (next) {
        setZoomed(false)
        setPreviewPhotoId(next.id)
      }
    },
    [photoItems, previewPhotoIndex]
  )

  useEffect(() => {
    if (!previewPhoto) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault()
        stepPhotoPreview(-1)
      } else if (event.key === "ArrowRight") {
        event.preventDefault()
        stepPhotoPreview(1)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [previewPhoto, stepPhotoPreview])

  const stepVideo = (delta: number) => {
    if (activeVideoIndex < 0 || videoItems.length === 0) return
    const nextIndex =
      (activeVideoIndex + delta + videoItems.length) % videoItems.length
    const next = videoItems[nextIndex]
    if (next) setActiveVideoId(next.id)
  }

  const playTrack = (item: MediaItem) => {
    if (currentMusicId === item.id && audioRef.current) {
      if (playing) {
        audioRef.current.pause()
        setPlaying(false)
      } else {
        void audioRef.current.play()
        setPlaying(true)
      }
      return
    }
    setCurrentMusicId(item.id)
    setCurrentTime(0)
    setAudioDuration(item.durationSec ?? 0)
    setPlaying(true)
  }

  const handleTogglePlayPause = () => {
    if (!currentTrack) {
      const first = musicPlaylist[0]
      if (first) playTrack(first)
      return
    }
    if (!audioRef.current) return
    if (playing) {
      audioRef.current.pause()
      setPlaying(false)
    } else {
      void audioRef.current.play()
      setPlaying(true)
    }
  }

  const handleStepTrack = (direction: "prev" | "next") => {
    if (musicPlaylist.length === 0) return
    const idx = nextPlayIndex({
      total: musicPlaylist.length,
      currentIndex: Math.max(0, currentMusicIndex),
      mode: playMode,
      direction,
    })
    if (idx < 0) return
    const next = musicPlaylist[idx]
    if (next) {
      setCurrentMusicId(next.id)
      setCurrentTime(0)
      setAudioDuration(next.durationSec ?? 0)
      setPlaying(true)
      if (
        playMode === "loop-one" &&
        currentMusicId === next.id &&
        audioRef.current
      ) {
        audioRef.current.currentTime = 0
        void audioRef.current.play()
      }
    }
  }

  const cyclePlayMode = () => {
    const idx = PLAY_MODE_ORDER.indexOf(playMode)
    const next = PLAY_MODE_ORDER[(idx + 1) % PLAY_MODE_ORDER.length]
    if (next) setPlayMode(next)
  }

  const isMusicOnly = visibleKinds.length === 1 && visibleKinds[0] === "music"
  const effectiveDuration =
    audioDuration > 0 ? audioDuration : (currentTrack?.durationSec ?? 0)
  const showMusicPlayer = currentTrack !== null || musicItems.length > 0
  const scrollKey = `${visibleKinds.join(",")}\0${folderId}\0${searchQuery}`

  const summaryText = useMemo(() => {
    const parts = visibleKinds.map(
      (kind) => `${MEDIA_KIND_LABELS[kind]} ${countsByKind[kind]}`
    )
    return `共 ${items.length} 项（${parts.join(" · ")}）`
  }, [countsByKind, items.length, visibleKinds])

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3 sm:p-4">
        <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          <span>{summaryText}</span>
          {query.isFetching ? <Spinner aria-label="媒体库 加载中" /> : null}
        </div>

        <div className="shrink-0">
          <MediaToolbar
            folders={folders}
            folderId={folderId}
            onFolderIdChange={setFolderId}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            columns={isMusicOnly ? undefined : columns}
            onColumnsChange={isMusicOnly ? undefined : handleColumnsChange}
            scanning={scanMutation.isPending}
            onScan={() => scanMutation.mutate()}
            onOpenFolders={() => setFoldersOpen(true)}
            uploading={uploading}
            onUploadFiles={(targetId, files) =>
              void uploadFiles(targetId, files)
            }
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
            加载媒体库失败：{query.error.message}
          </div>
        ) : folders.length === 0 && !query.isLoading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center">
            <Images className="size-10 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-sm font-medium">尚未配置媒体库目录</p>
              <p className="text-xs text-muted-foreground">
                统一添加一个或多个本机目录，扫描时会自动识别其中的图片、视频和音乐。
              </p>
            </div>
            <Button type="button" onClick={() => setFoldersOpen(true)}>
              <FolderPlus className="size-4" />
              添加媒体目录
            </Button>
          </div>
        ) : items.length === 0 && !query.isLoading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center">
            <Images className="size-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {searchQuery.trim()
                ? "没有匹配搜索关键词的媒体文件"
                : allItems.length > 0
                  ? "当前筛选类型下没有媒体文件"
                  : "当前目录还没有扫描到媒体索引"}
            </p>
            {!searchQuery.trim() && allItems.length === 0 ? (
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
        ) : isMusicOnly ? (
          <VirtualMediaList
            items={items}
            estimateItemHeight={56}
            getItemKey={(item) => item.id}
            scrollKey={scrollKey}
            renderItem={(item, idx) => {
              const selected = selection.selectedSet.has(item.id)
              const isCurrent = currentMusicId === item.id
              return (
                <div
                  className={`flex items-center gap-2 px-2.5 py-2 text-sm transition hover:bg-muted/40 ${
                    isCurrent ? "bg-primary/5" : ""
                  } ${selected ? "bg-muted/60" : ""}`}
                >
                  <button
                    type="button"
                    aria-label={`选择 ${item.name}`}
                    aria-pressed={selected}
                    onClick={(event) => {
                      selection.toggleItem(item.id, {
                        shiftKey: event.shiftKey,
                        metaOrCtrlKey: event.metaKey || event.ctrlKey,
                        forceMulti: true,
                      })
                    }}
                    className={`flex size-5 shrink-0 items-center justify-center rounded border transition ${
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/40 text-transparent hover:border-foreground"
                    }`}
                  >
                    <Check className="size-3" />
                  </button>

                  <Button
                    type="button"
                    variant={isCurrent ? "default" : "ghost"}
                    size="icon-xs"
                    aria-label={
                      isCurrent && playing
                        ? `暂停 ${item.name}`
                        : `播放 ${item.name}`
                    }
                    onClick={() => playTrack(item)}
                  >
                    {isCurrent && playing ? (
                      <Pause className="size-3.5" />
                    ) : (
                      <Play className="size-3.5" />
                    )}
                  </Button>

                  <button
                    type="button"
                    className="min-w-0 flex-1 cursor-pointer text-left"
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
                      playTrack(item)
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span className="hidden w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums sm:inline">
                        {idx + 1}
                      </span>
                      <span
                        className={`truncate font-medium ${
                          isCurrent ? "text-primary" : ""
                        }`}
                      >
                        {item.name}
                      </span>
                      {isCurrent ? (
                        <Badge variant="secondary" className="text-[10px]">
                          {playing ? "播放中" : "已暂停"}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="truncate text-xs text-muted-foreground sm:pl-8">
                      {item.path}
                    </div>
                  </button>

                  <span className="hidden font-mono text-xs text-muted-foreground tabular-nums sm:inline">
                    {item.durationSec !== null
                      ? formatDurationSec(item.durationSec)
                      : "—"}
                  </span>
                  <span className="hidden w-16 text-right text-xs text-muted-foreground md:inline">
                    {formatBytes(item.size)}
                  </span>

                  <Button
                    nativeButton={false}
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`下载 ${item.name}`}
                    render={
                      <a
                        href={mediaStreamUrl(item.id, true)}
                        download={item.name}
                      />
                    }
                  >
                    <Download className="size-3.5" />
                  </Button>
                </div>
              )
            }}
          />
        ) : (
          <VirtualMediaGrid
            items={items}
            columns={columns}
            gap={8}
            estimateRowHeight={(columnWidth) =>
              columnWidth + (showFileName ? 30 : 0)
            }
            getItemKey={(item) => item.id}
            scrollKey={scrollKey}
            layoutKey={String(showFileName)}
            renderItem={(item) => {
              const selected = selection.selectedSet.has(item.id)
              const isCurrentMusic =
                item.kind === "music" && currentMusicId === item.id

              const handleOpenItem = (event: React.MouseEvent) => {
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
                if (item.kind === "photos") {
                  setZoomed(false)
                  setPreviewPhotoId(item.id)
                } else if (item.kind === "videos") {
                  setActiveVideoId(item.id)
                } else {
                  playTrack(item)
                }
              }

              return (
                <div
                  className={`group flex flex-col overflow-hidden rounded-md border bg-card transition ${
                    selected ? "ring-2 ring-primary ring-offset-1" : ""
                  } ${isCurrentMusic ? "ring-2 ring-primary" : ""}`}
                >
                  <div className="relative aspect-square overflow-hidden bg-muted/30">
                    <button
                      type="button"
                      aria-label={
                        item.kind === "photos"
                          ? `预览 ${item.name}`
                          : item.kind === "music" && isCurrentMusic && playing
                            ? `暂停 ${item.name}`
                            : `播放 ${item.name}`
                      }
                      className="block size-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={handleOpenItem}
                    >
                      {item.kind === "music" ? (
                        <div className="flex size-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-muted/80 to-muted p-3">
                          <span
                            className={`flex size-12 items-center justify-center rounded-full shadow ${
                              isCurrentMusic
                                ? "bg-primary text-primary-foreground"
                                : "bg-background/85 text-foreground"
                            }`}
                          >
                            {isCurrentMusic && playing ? (
                              <Pause className="size-5" />
                            ) : (
                              <Music className="size-5" />
                            )}
                          </span>
                          {showFileName ? null : (
                            <span className="line-clamp-2 text-center text-xs font-medium">
                              {item.name}
                            </span>
                          )}
                        </div>
                      ) : (
                        <>
                          <img
                            src={mediaThumbUrl(item.id)}
                            alt={item.name}
                            loading="lazy"
                            decoding="async"
                            className="size-full object-cover transition duration-200 group-hover:scale-[1.03]"
                          />
                          {item.kind === "videos" ? (
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                              <span className="flex size-10 items-center justify-center rounded-full bg-black/55 text-white shadow">
                                <Play className="size-5 fill-current" />
                              </span>
                            </span>
                          ) : null}
                        </>
                      )}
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

                    {showFileName ? null : (
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 py-1 text-[11px] text-white opacity-0 transition group-hover:opacity-100">
                        <div className="truncate">{item.name}</div>
                      </div>
                    )}
                  </div>
                  {showFileName ? (
                    <div
                      className="border-t px-2 py-1.5 text-center text-xs font-medium"
                      title={item.name}
                    >
                      <div className="truncate">{item.name}</div>
                    </div>
                  ) : null}
                </div>
              )
            }}
          />
        )}
      </div>

      {/* 底部音乐播放控制栏 */}
      {showMusicPlayer ? (
        <div className="shrink-0 border-t bg-background/95 px-3 py-2.5 backdrop-blur sm:px-4">
          <audio
            ref={audioRef}
            src={currentTrack ? mediaStreamUrl(currentTrack.id) : undefined}
            autoPlay={playing}
            muted={muted}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onLoadedMetadata={(event) => {
              const duration = event.currentTarget.duration
              if (Number.isFinite(duration)) setAudioDuration(duration)
              event.currentTarget.volume = volume
            }}
            onTimeUpdate={(event) => {
              setCurrentTime(event.currentTarget.currentTime)
            }}
            onEnded={() => handleStepTrack("next")}
          />

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                <Music className="size-4 text-muted-foreground" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">
                  {currentTrack ? currentTrack.name : "选择一首歌曲开始播放"}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {currentTrack
                    ? currentTrack.path
                    : `共 ${musicPlaylist.length} 首`}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`切换播放模式：当前${PLAY_MODE_LABEL[playMode]}`}
                title={PLAY_MODE_LABEL[playMode]}
                onClick={cyclePlayMode}
              >
                {playMode === "loop-one" ? (
                  <Repeat1 className="size-4" />
                ) : playMode === "shuffle" ? (
                  <Shuffle className="size-4" />
                ) : (
                  <ListOrdered className="size-4" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="上一首"
                disabled={musicPlaylist.length === 0}
                onClick={() => handleStepTrack("prev")}
              >
                <SkipBack className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                aria-label={playing ? "暂停" : "播放"}
                disabled={musicPlaylist.length === 0}
                onClick={handleTogglePlayPause}
              >
                {playing ? (
                  <Pause className="size-4" />
                ) : (
                  <Play className="size-4" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="下一首"
                disabled={musicPlaylist.length === 0}
                onClick={() => handleStepTrack("next")}
              >
                <SkipForward className="size-4" />
              </Button>
            </div>

            <div className="flex flex-1 items-center gap-2 text-xs">
              <span className="w-10 text-right font-mono text-muted-foreground tabular-nums">
                {formatDurationSec(currentTime)}
              </span>
              <input
                type="range"
                aria-label="播放进度"
                min={0}
                max={Math.max(1, effectiveDuration)}
                step={0.5}
                value={Math.min(currentTime, Math.max(1, effectiveDuration))}
                disabled={!currentTrack}
                onChange={(event) => {
                  const next = Number(event.target.value)
                  setCurrentTime(next)
                  if (audioRef.current) {
                    audioRef.current.currentTime = next
                  }
                }}
                className="h-1.5 flex-1 cursor-pointer accent-primary"
              />
              <span className="w-10 font-mono text-muted-foreground tabular-nums">
                {formatDurationSec(effectiveDuration)}
              </span>
            </div>

            <div className="hidden items-center gap-1.5 md:flex">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={muted ? "取消静音" : "静音"}
                onClick={() => setMuted((prev) => !prev)}
              >
                {muted || volume === 0 ? (
                  <VolumeX className="size-4" />
                ) : (
                  <Volume2 className="size-4" />
                )}
              </Button>
              <input
                type="range"
                aria-label="音量"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(event) => {
                  const next = Number(event.target.value)
                  setMuted(false)
                  setVolume(next)
                  if (audioRef.current) {
                    audioRef.current.volume = next
                  }
                }}
                className="h-1.5 w-20 cursor-pointer accent-primary"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* 图片大图预览弹窗 */}
      <Dialog
        open={previewPhoto !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewPhotoId(null)
            setZoomed(false)
          }
        }}
      >
        <DialogContent className="max-w-5xl p-3 sm:p-4">
          {previewPhoto ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                <DialogTitle className="min-w-0 truncate text-sm font-medium">
                  {previewPhoto.name}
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
                        href={mediaStreamUrl(previewPhoto.id, true)}
                        download={previewPhoto.name}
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
                    src={mediaStreamUrl(previewPhoto.id)}
                    alt={previewPhoto.name}
                    className={
                      zoomed
                        ? "max-h-none max-w-none cursor-zoom-out"
                        : "max-h-[68vh] max-w-full cursor-zoom-in object-contain"
                    }
                  />
                </button>
                {photoItems.length > 1 ? (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      aria-label="上一张"
                      className="absolute top-1/2 left-2 -translate-y-1/2 opacity-85"
                      onClick={() => stepPhotoPreview(-1)}
                    >
                      <ChevronLeft className="size-5" />
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      aria-label="下一张"
                      className="absolute top-1/2 right-2 -translate-y-1/2 opacity-85"
                      onClick={() => stepPhotoPreview(1)}
                    >
                      <ChevronRight className="size-5" />
                    </Button>
                  </>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="break-all">{previewPhoto.path}</span>
                <span>
                  {formatBytes(previewPhoto.size)}
                  {previewPhoto.width && previewPhoto.height
                    ? ` · ${previewPhoto.width}×${previewPhoto.height}`
                    : ""}
                  {` · ${formatTimestamp(Math.floor(previewPhoto.mtimeMs / 1000))}`}
                  {` · ${previewPhotoIndex + 1} / ${photoItems.length}`}
                </span>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* 视频播放弹窗 */}
      <Dialog
        open={activeVideo !== null}
        onOpenChange={(open) => {
          if (!open) setActiveVideoId(null)
        }}
      >
        <DialogContent className="max-w-5xl p-3 sm:p-4">
          {activeVideo ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                <DialogTitle className="min-w-0 truncate text-sm font-medium">
                  {activeVideo.name}
                </DialogTitle>
                <div className="flex items-center gap-1.5">
                  {videoItems.length > 1 ? (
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
                        href={mediaStreamUrl(activeVideo.id, true)}
                        download={activeVideo.name}
                      />
                    }
                  >
                    <Download className="size-4" />
                    下载
                  </Button>
                </div>
              </div>

              <video
                key={activeVideo.id}
                src={mediaStreamUrl(activeVideo.id)}
                controls
                autoPlay
                playsInline
                className="max-h-[70vh] w-full rounded-md bg-black"
              >
                <track kind="captions" label="无内置字幕" />
              </video>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="break-all">{activeVideo.path}</span>
                <span>
                  {formatBytes(activeVideo.size)}
                  {activeVideo.durationSec !== null
                    ? ` · ${formatDurationSec(activeVideo.durationSec)}`
                    : ""}
                  {` · ${activeVideoIndex + 1} / ${videoItems.length}`}
                </span>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <MediaFolderManagerDialog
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
