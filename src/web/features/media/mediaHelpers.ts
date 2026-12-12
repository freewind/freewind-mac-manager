import type { MediaFolder, MediaItem } from "@shared/api-contract"
import type { MediaSortBy } from "./MediaToolbar"
import type { MediaDirectoryGroup } from "./VirtualMediaView"

const normalizeDirPath = (rawPath: string): string => {
  const slashNormalized = rawPath.replace(/\\/g, "/")
  if (slashNormalized === "/") return "/"
  return slashNormalized.replace(/\/+$/, "")
}

export const getParentDir = (filePath: string): string => {
  const normalized = normalizeDirPath(filePath)
  const lastSlash = normalized.lastIndexOf("/")
  if (lastSlash < 0) return ""
  if (lastSlash === 0) return "/"
  return normalized.slice(0, lastSlash)
}

export const getBaseName = (dirPath: string): string => {
  const normalized = normalizeDirPath(dirPath)
  const lastSlash = normalized.lastIndexOf("/")
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized
}

const compareNatural = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })

export const sortMediaItems = (
  items: readonly MediaItem[],
  sortBy: MediaSortBy
): MediaItem[] => {
  const copy = [...items]
  copy.sort((a, b) => {
    switch (sortBy) {
      case "mtime-asc":
        return a.mtimeMs - b.mtimeMs || compareNatural(a.name, b.name)
      case "name-asc":
        return compareNatural(a.name, b.name)
      case "name-desc":
        return compareNatural(b.name, a.name)
      case "size-desc":
        return b.size - a.size || compareNatural(a.name, b.name)
      case "size-asc":
        return a.size - b.size || compareNatural(a.name, b.name)
      case "duration-desc":
        return (
          (b.durationSec ?? -1) - (a.durationSec ?? -1) || b.mtimeMs - a.mtimeMs
        )
      default:
        return b.mtimeMs - a.mtimeMs || compareNatural(a.name, b.name)
    }
  })
  return copy
}

export const groupMediaByDirectory = (
  items: readonly MediaItem[],
  folders: readonly MediaFolder[]
): MediaDirectoryGroup<MediaItem>[] => {
  const folderMap = new Map<string, MediaFolder>()
  for (const folder of folders) {
    folderMap.set(folder.id, folder)
  }

  const grouped = new Map<string, MediaItem[]>()
  for (const item of items) {
    const dirPath = getParentDir(item.path) || "/"
    const bucket = grouped.get(dirPath)
    if (bucket) {
      bucket.push(item)
    } else {
      grouped.set(dirPath, [item])
    }
  }

  const groups: MediaDirectoryGroup<MediaItem>[] = []
  for (const [dirPath, groupItems] of grouped.entries()) {
    const first = groupItems[0]
    const folder = first ? folderMap.get(first.folderId) : undefined
    const folderRoot = folder ? normalizeDirPath(folder.path) : ""

    let title = getBaseName(dirPath) || dirPath
    if (folder && folderRoot) {
      if (dirPath === folderRoot) {
        title = folder.label
      } else if (dirPath.startsWith(`${folderRoot}/`)) {
        title = dirPath.slice(folderRoot.length + 1)
      }
    }

    groups.push({
      dirPath,
      title,
      subtitle: dirPath,
      items: groupItems,
    })
  }

  groups.sort((a, b) => compareNatural(a.dirPath, b.dirPath))
  return groups
}

export const findVideoSamples = (
  video: MediaItem,
  allItems: readonly MediaItem[]
): MediaItem[] => {
  const videoDir = getParentDir(video.path)
  const videoStem = video.name.replace(/\.[^.]+$/, "")

  const samples = allItems.filter((item) => {
    if (item.kind !== "photos") return false
    const imgDir = getParentDir(item.path)
    if (imgDir === videoDir) return true

    const imgParentDir = getParentDir(imgDir)
    if (imgParentDir !== videoDir) return false

    const imgDirName = getBaseName(imgDir)
    if (!imgDirName.toLowerCase().endsWith("samples")) return false

    return (
      imgDirName.startsWith(video.name) ||
      (videoStem.length > 0 && imgDirName.startsWith(videoStem))
    )
  })

  samples.sort((a, b) => compareNatural(a.name, b.name))
  return samples
}
