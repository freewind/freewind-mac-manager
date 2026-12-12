import type { MediaKind } from "@shared/media"
import { PageHeader } from "@web/components/custom/PageHeader"
import { Switch } from "@web/components/ui/switch"
import { FileText, Film, Images, type LucideIcon, Music } from "lucide-react"
import { useState } from "react"
import { MediaLibraryPanel } from "./MediaLibraryPanel"
import { MEDIA_FILTER_OPTIONS, useMediaKinds } from "./useMediaTab"

const SHOW_FILENAME_STORAGE_KEY = "media.showFileName"

const readStoredShowFileName = (): boolean => {
  try {
    return window.localStorage.getItem(SHOW_FILENAME_STORAGE_KEY) === "1"
  } catch {
    return false
  }
}

const KIND_ICONS: Record<MediaKind, LucideIcon> = {
  photos: Images,
  videos: Film,
  music: Music,
}

type MediaPageViewProps = {
  kinds: readonly MediaKind[]
  onChangeKinds: (next: readonly MediaKind[]) => void
  showFileName?: boolean
  onChangeShowFileName?: (next: boolean) => void
}

export const MediaPageView = ({
  kinds,
  onChangeKinds,
  showFileName = false,
  onChangeShowFileName,
}: MediaPageViewProps) => (
  <div className="flex h-full flex-col overflow-hidden">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 sm:px-4">
      <div className="flex items-center gap-2">
        <PageHeader title="媒体库" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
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
        {onChangeShowFileName ? (
          <>
            <span className="h-4 w-px bg-border" aria-hidden="true" />
            <label
              htmlFor="media-show-filename-switch"
              className="flex cursor-pointer items-center gap-1.5 text-xs font-medium select-none"
            >
              <Switch
                id="media-show-filename-switch"
                size="sm"
                aria-label="显示文件名"
                checked={showFileName}
                onCheckedChange={(checked) => onChangeShowFileName(checked)}
              />
              <FileText
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <span>显示文件名</span>
            </label>
          </>
        ) : null}
      </div>
    </header>

    <div className="min-h-0 flex-1 overflow-hidden">
      <MediaLibraryPanel visibleKinds={kinds} showFileName={showFileName} />
    </div>
  </div>
)

export const MediaPage = () => {
  const { kinds, setKinds } = useMediaKinds()
  const [showFileName, setShowFileName] = useState(readStoredShowFileName)

  const handleShowFileNameChange = (next: boolean) => {
    setShowFileName(next)
    try {
      window.localStorage.setItem(SHOW_FILENAME_STORAGE_KEY, next ? "1" : "0")
    } catch {
      // 忽略存储限制
    }
  }

  return (
    <MediaPageView
      kinds={kinds}
      onChangeKinds={setKinds}
      showFileName={showFileName}
      onChangeShowFileName={handleShowFileNameChange}
    />
  )
}
