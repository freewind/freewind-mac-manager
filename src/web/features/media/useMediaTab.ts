import { MEDIA_KINDS, type MediaKind } from "@shared/media"
import { useNavigate, useSearch } from "@tanstack/react-router"

export const MEDIA_FILTER_OPTIONS: readonly {
  key: MediaKind
  label: string
}[] = [
  { key: "photos", label: "图片" },
  { key: "videos", label: "视频" },
  { key: "music", label: "音乐" },
]

export const DEFAULT_MEDIA_KINDS: readonly MediaKind[] = MEDIA_KINDS

const parseMediaKinds = (raw: unknown): MediaKind[] => {
  if (typeof raw !== "string" || !raw.trim()) {
    return [...DEFAULT_MEDIA_KINDS]
  }
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is MediaKind =>
      (MEDIA_KINDS as readonly string[]).includes(s)
    )
  const unique = MEDIA_KINDS.filter((kind) => parts.includes(kind))
  return unique.length > 0 ? unique : [...DEFAULT_MEDIA_KINDS]
}

export const useMediaKinds = (): {
  kinds: MediaKind[]
  setKinds: (next: readonly MediaKind[]) => void
} => {
  const search = useSearch({ strict: false }) as Record<
    string,
    string | undefined
  >
  const navigate = useNavigate()
  const kinds = parseMediaKinds(search.mediaKinds)

  return {
    kinds,
    setKinds: (next: readonly MediaKind[]) => {
      const normalized = MEDIA_KINDS.filter((kind) => next.includes(kind))
      // 至少保留一种媒体类型，避免全取消导致界面空白
      if (normalized.length === 0) return
      const isAll = normalized.length === MEDIA_KINDS.length
      void navigate({
        to: ".",
        search: (prev: Record<string, string | undefined>) => ({
          ...prev,
          mediaKinds: isAll ? undefined : normalized.join(","),
        }),
      })
    },
  }
}
