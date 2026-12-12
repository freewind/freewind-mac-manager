import type { MediaKind } from "@shared/media"
import { PageHeader } from "@web/components/custom/PageHeader"
import { ToggleGroup, ToggleGroupItem } from "@web/components/ui/toggle-group"
import { Film, Images, type LucideIcon, Music } from "lucide-react"
import { MusicPanel } from "./MusicPanel"
import { PhotosPanel } from "./PhotosPanel"
import { MEDIA_TABS, useMediaTab } from "./useMediaTab"
import { VideosPanel } from "./VideosPanel"

const TAB_ICONS: Record<MediaKind, LucideIcon> = {
  photos: Images,
  videos: Film,
  music: Music,
}

type MediaPageViewProps = {
  tab: MediaKind
  onSelectTab: (tab: MediaKind) => void
}

export const MediaPageView = ({ tab, onSelectTab }: MediaPageViewProps) => (
  <div className="flex h-full flex-col overflow-hidden">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 sm:px-4">
      <div className="flex items-center gap-2">
        <PageHeader title="媒体库" />
      </div>
      <ToggleGroup
        variant="outline"
        value={[tab]}
        onValueChange={(values) => {
          const next = values[0]
          if (next) onSelectTab(next as MediaKind)
        }}
      >
        {MEDIA_TABS.map((item) => {
          const Icon = TAB_ICONS[item.key]
          return (
            <ToggleGroupItem
              key={item.key}
              value={item.key}
              className="gap-1.5 px-3"
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {item.label}
            </ToggleGroupItem>
          )
        })}
      </ToggleGroup>
    </header>

    <div className="min-h-0 flex-1 overflow-hidden">
      {tab === "photos" ? <PhotosPanel /> : null}
      {tab === "videos" ? <VideosPanel /> : null}
      {tab === "music" ? <MusicPanel /> : null}
    </div>
  </div>
)

export const MediaPage = () => {
  const { tab, selectTab } = useMediaTab()
  return <MediaPageView tab={tab} onSelectTab={selectTab} />
}
