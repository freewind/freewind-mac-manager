import type { MediaItem } from "@shared/api-contract"
import { mediaThumbUrl } from "@shared/client-api"
import { formatDurationSec } from "@shared/media"
import { Check, Music, Pause, Play } from "lucide-react"
import type { MouseEvent } from "react"

type MediaGridCardProps = {
  item: MediaItem
  selected: boolean
  isCurrentMusic: boolean
  playing: boolean
  showFileName: boolean
  onOpen: (event: MouseEvent) => void
  onToggleSelect: (event: MouseEvent) => void
}

export const MediaGridCard = ({
  item,
  selected,
  isCurrentMusic,
  playing,
  showFileName,
  onOpen,
  onToggleSelect,
}: MediaGridCardProps) => (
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
        onClick={onOpen}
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
          onToggleSelect(event)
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
