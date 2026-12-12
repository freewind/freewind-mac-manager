import { MEDIA_KINDS, type MediaKind } from "@shared/media"
import { useUrlTab } from "@web/hooks/use-url-tab"

export const MEDIA_TABS: readonly { key: MediaKind; label: string }[] = [
  { key: "photos", label: "图片" },
  { key: "videos", label: "视频" },
  { key: "music", label: "音乐" },
]

export const DEFAULT_MEDIA_TAB: MediaKind = "photos"

export const useMediaTab = (): {
  tab: MediaKind
  selectTab: (tab: MediaKind) => void
} => useUrlTab("mediaTab", MEDIA_KINDS, DEFAULT_MEDIA_TAB)
