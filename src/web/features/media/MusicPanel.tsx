import type { MediaItem } from "@shared/api-contract"
import { mediaStreamUrl } from "@shared/client-api"
import { formatBytes } from "@shared/format"
import {
  formatDurationSec,
  type MediaPlayMode,
  nextPlayIndex,
} from "@shared/media"
import { Button } from "@web/components/ui/button"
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
import { VirtualMediaList } from "@web/features/media/VirtualMediaView"
import {
  Check,
  Download,
  FolderPlus,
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
} from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { Badge } from "@/registry-reui/bases/base/reui/badge"

const PLAY_MODE_ORDER: MediaPlayMode[] = ["sequence", "loop-one", "shuffle"]

const PLAY_MODE_LABEL: Record<MediaPlayMode, string> = {
  sequence: "顺序循环",
  "loop-one": "单曲循环",
  shuffle: "随机播放",
}

export const MusicPanel = () => {
  const [folderId, setFolderId] = useState("")
  const [searchQuery, setSearchQuery] = useState("")
  const [foldersOpen, setFoldersOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const [currentId, setCurrentId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [playMode, setPlayMode] = useState<MediaPlayMode>("sequence")
  const [currentTime, setCurrentTime] = useState(0)
  const [audioDuration, setAudioDuration] = useState(0)
  const [volume, setVolume] = useState(0.85)
  const [muted, setMuted] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const query = useMediaLibraryQuery("music")
  const scanMutation = useScanMediaLibrary("music")
  const deleteMutation = useDeleteMediaItems("music")
  const { uploading, uploadFiles } = useMediaUpload("music")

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

  const currentIndex = useMemo(() => {
    if (!currentId) return -1
    return items.findIndex((item) => item.id === currentId)
  }, [currentId, items])

  const currentTrack: MediaItem | null =
    currentIndex >= 0 ? (items[currentIndex] ?? null) : null

  const playTrack = (item: MediaItem) => {
    if (currentId === item.id && audioRef.current) {
      if (playing) {
        audioRef.current.pause()
        setPlaying(false)
      } else {
        void audioRef.current.play()
        setPlaying(true)
      }
      return
    }
    setCurrentId(item.id)
    setCurrentTime(0)
    setAudioDuration(item.durationSec ?? 0)
    setPlaying(true)
  }

  const handleTogglePlayPause = () => {
    if (!currentTrack) {
      const first = items[0]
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
    if (items.length === 0) return
    const idx = nextPlayIndex({
      total: items.length,
      currentIndex: Math.max(0, currentIndex),
      mode: playMode,
      direction,
    })
    if (idx < 0) return
    const next = items[idx]
    if (next) {
      setCurrentId(next.id)
      setCurrentTime(0)
      setAudioDuration(next.durationSec ?? 0)
      setPlaying(true)
      if (
        playMode === "loop-one" &&
        currentId === next.id &&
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

  const effectiveDuration =
    audioDuration > 0 ? audioDuration : (currentTrack?.durationSec ?? 0)

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3 sm:p-4">
        <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          <span>{items.length} 首歌曲</span>
          {query.isFetching ? <Spinner aria-label="音乐播放器 加载中" /> : null}
        </div>

        <div className="shrink-0">
          <MediaToolbar
            kind="music"
            folders={folders}
            folderId={folderId}
            onFolderIdChange={setFolderId}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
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
            加载音乐库失败：{query.error.message}
          </div>
        ) : folders.length === 0 && !query.isLoading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center">
            <Music className="size-10 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-sm font-medium">尚未配置音乐目录</p>
              <p className="text-xs text-muted-foreground">
                指定一个或多个本机音乐目录并扫描，即可在此列表点歌、顺序/单曲/随机播放。
              </p>
            </div>
            <Button type="button" onClick={() => setFoldersOpen(true)}>
              <FolderPlus className="size-4" />
              添加音乐目录
            </Button>
          </div>
        ) : items.length === 0 && !query.isLoading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center">
            <Music className="size-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {searchQuery.trim()
                ? "没有匹配搜索关键词的歌曲"
                : "当前目录还没有扫描到音频索引"}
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
          <VirtualMediaList
            items={items}
            estimateItemHeight={56}
            getItemKey={(item) => item.id}
            scrollKey={`${folderId}\n${searchQuery}`}
            renderItem={(item, idx) => {
              const selected = selection.selectedSet.has(item.id)
              const isCurrent = currentId === item.id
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
                        href={mediaStreamUrl("music", item.id, true)}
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
        )}
      </div>

      {/* 底部音乐播放控制栏 */}
      {items.length > 0 ? (
        <div className="shrink-0 border-t bg-background/95 px-3 py-2.5 backdrop-blur sm:px-4">
          <audio
            ref={audioRef}
            src={
              currentTrack
                ? mediaStreamUrl("music", currentTrack.id)
                : undefined
            }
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
                  {currentTrack ? currentTrack.path : `共 ${items.length} 首`}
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
                disabled={items.length === 0}
                onClick={() => handleStepTrack("prev")}
              >
                <SkipBack className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                aria-label={playing ? "暂停" : "播放"}
                disabled={items.length === 0}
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
                disabled={items.length === 0}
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

      <MediaFolderManagerDialog
        kind="music"
        kindLabel="音乐"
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
