import type { MediaKind } from "@shared/media"
import { PageHeader } from "@web/components/custom/PageHeader"
import { Switch } from "@web/components/ui/switch"
import { Film, Images, type LucideIcon, Music } from "lucide-react"
import { MediaLibraryPanel } from "./MediaLibraryPanel"
import { MEDIA_FILTER_OPTIONS, useMediaKinds } from "./useMediaTab"

const KIND_ICONS: Record<MediaKind, LucideIcon> = {
  photos: Images,
  videos: Film,
  music: Music,
}

type MediaPageViewProps = {
  kinds: readonly MediaKind[]
  onChangeKinds: (next: readonly MediaKind[]) => void
}

export const MediaPageView = ({ kinds, onChangeKinds }: MediaPageViewProps) => (
  <div className="flex h-full flex-col overflow-hidden">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 sm:px-4">
      <div className="flex items-center gap-2">
        <PageHeader title="媒体库" />
      </div>
      <fieldset
        aria-label="筛选显示的媒体类型"
        className="m-0 flex flex-wrap items-center gap-3 border-0 p-0"
      >
        {MEDIA_FILTER_OPTIONS.map((item) => {
          const Icon = KIND_ICONS[item.key]
          const checked = kinds.includes(item.key)
          const id = `media-kind-switch-${item.key}`
          return (
            <label
              key={item.key}
              htmlFor={id}
              className="flex cursor-pointer items-center gap-1.5 text-xs font-medium select-none"
            >
              <Switch
                id={id}
                size="sm"
                aria-label={item.label}
                checked={checked}
                onCheckedChange={(nextChecked) => {
                  const next = nextChecked
                    ? [...kinds, item.key]
                    : kinds.filter((k) => k !== item.key)
                  if (next.length > 0) {
                    onChangeKinds(next)
                  }
                }}
              />
              <Icon
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </label>
          )
        })}
      </fieldset>
    </header>

    <div className="min-h-0 flex-1 overflow-hidden">
      <MediaLibraryPanel visibleKinds={kinds} />
    </div>
  </div>
)

export const MediaPage = () => {
  const { kinds, setKinds } = useMediaKinds()
  return <MediaPageView kinds={kinds} onChangeKinds={setKinds} />
}
