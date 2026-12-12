/**
 * 媒体库（图片 / 视频 / 音乐）公共纯规则（前后端共用）。
 */

export const MEDIA_KINDS = ["photos", "videos", "music"] as const
export type MediaKind = (typeof MEDIA_KINDS)[number]

export const MEDIA_KIND_LABELS: Readonly<Record<MediaKind, string>> = {
  photos: "图片",
  videos: "视频",
  music: "音乐",
}

export const MEDIA_EXTENSIONS: Readonly<Record<MediaKind, readonly string[]>> =
  {
    photos: [
      "jpg",
      "jpeg",
      "png",
      "webp",
      "gif",
      "heic",
      "heif",
      "avif",
      "bmp",
      "tiff",
      "tif",
      "svg",
    ],
    videos: ["mp4", "mov", "m4v", "webm", "mkv", "avi", "flv", "ts"],
    music: ["mp3", "flac", "wav", "m4a", "aac", "ogg", "opus", "aiff", "alac"],
  }

export const ALL_MEDIA_EXTENSIONS: readonly string[] = Array.from(
  new Set([
    ...MEDIA_EXTENSIONS.photos,
    ...MEDIA_EXTENSIONS.videos,
    ...MEDIA_EXTENSIONS.music,
  ])
)

export const MEDIA_GRID_LIMITS = {
  minCols: 2,
  maxCols: 10,
  defaultCols: 5,
} as const

export type MediaPlayMode = "sequence" | "loop-one" | "shuffle"

export const detectMediaKind = (filename: string): MediaKind | null => {
  const dot = filename.lastIndexOf(".")
  if (dot <= 0) return null
  const ext = filename.slice(dot + 1).toLowerCase()
  for (const kind of MEDIA_KINDS) {
    if (MEDIA_EXTENSIONS[kind].includes(ext)) {
      return kind
    }
  }
  return null
}

export const isMediaExtension = (kind: MediaKind, filename: string): boolean =>
  detectMediaKind(filename) === kind

export const clampGridColumns = (cols: number): number => {
  if (!Number.isInteger(cols)) return MEDIA_GRID_LIMITS.defaultCols
  return Math.min(
    MEDIA_GRID_LIMITS.maxCols,
    Math.max(MEDIA_GRID_LIMITS.minCols, cols)
  )
}

export const applyRangeSelection = (input: {
  orderedIds: readonly string[]
  selectedIds: readonly string[]
  anchorId: string | null
  targetId: string
  shiftKey: boolean
  toggleKey: boolean
}): {
  selectedIds: string[]
  anchorId: string
} => {
  const targetIdx = input.orderedIds.indexOf(input.targetId)
  if (targetIdx === -1) {
    return { selectedIds: [...input.selectedIds], anchorId: input.targetId }
  }

  if (input.shiftKey && input.anchorId) {
    const anchorIdx = input.orderedIds.indexOf(input.anchorId)
    if (anchorIdx !== -1) {
      const start = Math.min(anchorIdx, targetIdx)
      const end = Math.max(anchorIdx, targetIdx)
      const range = input.orderedIds.slice(start, end + 1)
      const merged = Array.from(new Set([...input.selectedIds, ...range]))
      return { selectedIds: merged, anchorId: input.anchorId }
    }
  }

  if (input.toggleKey) {
    const exists = input.selectedIds.includes(input.targetId)
    const next = exists
      ? input.selectedIds.filter((id) => id !== input.targetId)
      : [...input.selectedIds, input.targetId]
    return { selectedIds: next, anchorId: input.targetId }
  }

  return { selectedIds: [input.targetId], anchorId: input.targetId }
}

export const nextPlayIndex = (input: {
  total: number
  currentIndex: number
  direction: "next" | "prev"
  mode: MediaPlayMode
  randomUnit?: number
}): number => {
  if (input.total <= 0) return -1
  if (input.mode === "loop-one") {
    return input.currentIndex >= 0 && input.currentIndex < input.total
      ? input.currentIndex
      : 0
  }
  if (input.mode === "shuffle" && input.total > 1) {
    const candidate =
      Math.floor((input.randomUnit ?? Math.random()) * input.total) %
      input.total
    return candidate === input.currentIndex
      ? (candidate + 1) % input.total
      : candidate
  }
  if (input.direction === "next") {
    return (input.currentIndex + 1) % input.total
  }
  return (input.currentIndex - 1 + input.total) % input.total
}

export const formatDurationSec = (sec: number | null | undefined): string => {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) {
    return "--:--"
  }
  const total = Math.floor(sec)
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
}
