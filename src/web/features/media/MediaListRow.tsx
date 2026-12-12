import type { MediaItem } from "@shared/api-contract"
import { mediaStreamUrl, mediaThumbUrl } from "@shared/client-api"
import { formatBytes } from "@shared/format"
import { formatDurationSec, MEDIA_KIND_LABELS } from "@shared/media"
import { Button } from "@web/components/ui/button"
import { Check, Download, Pause, Play } from "lucide-react"
import type { MouseEvent } from "react"
import { Badge } from "@/registry-reui/bases/base/reui/badge"

type MediaListRowProps = {
  item: MediaItem
  index: number
  selected: boolean
  isCurrentMusic: boolean
  playing: boolean
  showKindBadge: boolean
  onOpen: (event: MouseEvent) => void
  onPlayTrack: () => void
  onToggleSelect: (event: MouseEvent) => void
}

export const MediaListRow = ({
  item,
  index,
  selected,
  isCurrentMusic,
  playing,
  showKindBadge,
  onOpen,
  onPlayTrack,
  onToggleSelect,
}: MediaListRowProps) => (
  <div
    className={`flex items-center gap-2 px-2.5 py-2 text-sm transition hover:bg-muted/40 ${
      isCurrentMusic ? "bg-primary/5" : ""
    } ${selected ? "bg-muted/60" : ""}`}
  >
    <button
      type="button"
      aria-label={`选择 ${item.name}`}
      aria-pressed={selected}
      onClick={onToggleSelect}
      className={`flex size-5 shrink-0 items-center justify-center rounded border transition ${
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : "border-muted-foreground/40 text-transparent hover:border-foreground"
      }`}
    >
      <Check className="size-3" />
    </button>

    {item.kind === "music" ? (
      <Button
        type="button"
        variant={isCurrentMusic ? "default" : "ghost"}
        size="icon-xs"
        aria-label={
          isCurrentMusic && playing ? `暂停 ${item.name}` : `播放 ${item.name}`
        }
        onClick={onPlayTrack}
      >
        {isCurrentMusic && playing ? (
          <Pause className="size-3.5" />
        ) : (
          <Play className="size-3.5" />
        )}
      </Button>
    ) : (
      <button
        type="button"
        aria-label={
          item.kind === "photos" ? `预览 ${item.name}` : `播放 ${item.name}`
        }
        onClick={onOpen}
        className="relative size-10 shrink-0 cursor-pointer overflow-hidden rounded border bg-muted/30"
      >
        <img
          src={mediaThumbUrl(item.id)}
          alt={item.name}
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
        {item.kind === "videos" ? (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 text-white">
            <Play className="size-3.5 fill-current" />
          </span>
        ) : null}
      </button>
    )}

    <button
      type="button"
      className="min-w-0 flex-1 cursor-pointer text-left"
      onClick={onOpen}
    >
      <div className="flex items-center gap-2">
        <span className="hidden w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums sm:inline">
          {index + 1}
        </span>
        <span
          className={`truncate font-medium ${isCurrentMusic ? "text-primary" : ""}`}
        >
          {item.name}
        </span>
        {showKindBadge ? (
          <Badge variant="outline" className="text-[10px]">
            {MEDIA_KIND_LABELS[item.kind]}
          </Badge>
        ) : null}
        {isCurrentMusic ? (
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
        : item.width && item.height
          ? `${item.width}×${item.height}`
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
      render={<a href={mediaStreamUrl(item.id, true)} download={item.name} />}
    >
      <Download className="size-3.5" />
    </Button>
  </div>
)
