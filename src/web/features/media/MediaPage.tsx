import type { MediaKind } from "@shared/media"
import { PageHeader } from "@web/components/custom/PageHeader"
import { ToggleGroup, ToggleGroupItem } from "@web/components/ui/toggle-group"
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
      <ToggleGroup
        multiple
        variant="outline"
        aria-label="筛选显示的媒体类型"
        value={[...kinds]}
        onValueChange={(values) => {
          onChangeKinds(values as MediaKind[])
        }}
      >
        {MEDIA_FILTER_OPTIONS.map((item) => {
          const Icon = KIND_ICONS[item.key]
          return (
            <ToggleGroupItem
              key={item.key}
              value={item.key}
              className="gap-1.5 px-3 text-muted-foreground data-[pressed]:border-primary data-[pressed]:bg-primary data-[pressed]:text-primary-foreground data-[pressed]:hover:bg-primary/90 data-[pressed]:hover:text-primary-foreground"
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {item.label}
            </ToggleGroupItem>
          )
        })}
      </ToggleGroup>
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
