import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import path from "node:path"
import { promisify } from "node:util"
import { resolveCliBin } from "@server/common/cli"
import { PublicOperationError } from "@server/common/public-error"
import {
  type FreewindFsIndexClient,
  getFsIndexClient,
} from "@server/fs-index/client"
import type {
  MediaDiscoverDir,
  MediaDiscoverResponse,
  MediaItem,
} from "@shared/api-contract"
import {
  ALL_MEDIA_EXTENSIONS,
  detectMediaKind,
  type MediaKind,
} from "@shared/media"
import type { MediaStore } from "./store"

const execFileAsync = promisify(execFile)

const MAX_SCAN_DEPTH = 12
const MAX_MEDIA_ITEMS = 30_000
const SKIP_DIR_NAMES = [".git", "node_modules", ".Trash", "$RECYCLE.BIN"]

export const mediaItemIdFor = (kind: MediaKind, realFilePath: string): string =>
  createHash("sha256")
    .update(`${kind}:${realFilePath}`)
    .digest("hex")
    .slice(0, 24)

const probeVideoOrAudio = async (
  filePath: string
): Promise<{
  width: number | null
  height: number | null
  durationSec: number | null
}> => {
  try {
    const { stdout } = await execFileAsync(
      resolveCliBin("ffprobe"),
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration:stream=width,height,codec_type",
        "-of",
        "json",
        filePath,
      ],
      { timeout: 3000 }
    )
    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string }
      streams?: { width?: number; height?: number; codec_type?: string }[]
    }
    const durationRaw = Number(parsed.format?.duration)
    const durationSec =
      Number.isFinite(durationRaw) && durationRaw > 0
        ? Math.round(durationRaw)
        : null
    const videoStream = parsed.streams?.find((s) => s.codec_type === "video")
    const width =
      typeof videoStream?.width === "number" ? videoStream.width : null
    const height =
      typeof videoStream?.height === "number" ? videoStream.height : null
    return { width, height, durationSec }
  } catch {
    return { width: null, height: null, durationSec: null }
  }
}

export type ScanLibraryResult = {
  items: MediaItem[]
  folderCount: number
  counts: Record<MediaKind, number>
  scannedAt: number
}

/**
 * 扫描所有已配置媒体目录，统一通过 `freewind-fs-index search --jsonl` 一次检索
 * 图片、视频与音乐三种格式并按扩展名归类。
 */
export const scanMediaLibrary = async (
  store: MediaStore,
  options?: { fsIndex?: FreewindFsIndexClient; signal?: AbortSignal }
): Promise<ScanLibraryResult> => {
  const folders = store.listFolders()
  const client = options?.fsIndex ?? getFsIndexClient()
  const status = await client.status(options?.signal)
  if (!status.ready) {
    throw new PublicOperationError(
      400,
      "尚未建立文件索引，请先在「文件索引」页执行全量重建"
    )
  }

  const existingMap = new Map<string, MediaItem>()
  for (const existing of store.listItems().items) {
    existingMap.set(existing.id, existing)
  }

  const discovered: MediaItem[] = []
  const seenIds = new Set<string>()
  const needProbe: MediaItem[] = []
  const counts: Record<MediaKind, number> = {
    photos: 0,
    videos: 0,
    music: 0,
  }

  const pushCandidate = (
    folderId: string,
    filePath: string,
    entryName: string,
    size: number,
    mtimeMs: number
  ): void => {
    if (discovered.length >= MAX_MEDIA_ITEMS) return
    const kind = detectMediaKind(entryName)
    if (!kind) return

    const realPath = filePath
    const id = mediaItemIdFor(kind, realPath)
    if (seenIds.has(id)) return
    seenIds.add(id)

    const ext = path.extname(entryName).slice(1).toLowerCase()
    const cached = existingMap.get(id)
    const mtimeSec = Math.floor(mtimeMs / 1000)
    const unchanged =
      cached &&
      cached.size === size &&
      Math.floor(cached.mtimeMs / 1000) === mtimeSec

    const item: MediaItem = {
      id,
      kind,
      folderId,
      path: realPath,
      name: entryName,
      ext,
      size,
      mtimeMs: mtimeSec * 1000,
      width: unchanged ? cached.width : null,
      height: unchanged ? cached.height : null,
      durationSec: unchanged ? cached.durationSec : null,
    }
    discovered.push(item)
    counts[kind] += 1
    if (!unchanged && (kind === "videos" || kind === "music")) {
      needProbe.push(item)
    }
  }

  const extensions = [...ALL_MEDIA_EXTENSIONS]
  const excludeRules = SKIP_DIR_NAMES.map((name) => `${name}/`)

  for (const folder of folders) {
    if (discovered.length >= MAX_MEDIA_ITEMS) break
    await client.searchStream({
      roots: [folder.path],
      kind: "file",
      noHidden: true,
      ext: extensions,
      exclude: excludeRules,
      maxDepth: MAX_SCAN_DEPTH,
      limit: MAX_MEDIA_ITEMS - discovered.length,
      signal: options?.signal,
      onItem: (file) => {
        pushCandidate(folder.id, file.path, file.name, file.size, file.mtime_ms)
      },
    })
  }

  // 有界的并发元信息探测（ffprobe 缺失时自动回落 null）
  let cursor = 0
  const probeLimit = Math.min(4, needProbe.length)
  await Promise.all(
    Array.from({ length: probeLimit }, async () => {
      while (cursor < needProbe.length) {
        const target = needProbe[cursor++]
        if (!target) break
        const meta = await probeVideoOrAudio(target.path)
        target.width = meta.width
        target.height = meta.height
        target.durationSec = meta.durationSec
      }
    })
  )

  discovered.sort((a, b) =>
    b.mtimeMs !== a.mtimeMs
      ? b.mtimeMs - a.mtimeMs
      : a.name.localeCompare(b.name)
  )
  const scannedAt = Date.now()
  store.replaceAllItems(discovered, scannedAt)
  return {
    items: discovered,
    folderCount: folders.length,
    counts,
    scannedAt,
  }
}

const DISCOVER_MAX_FILES = 100_000

export type MediaDiscoverProgress = {
  stage: "scanning" | "aggregating"
  scannedNodes: number
  totalNodes: number
  matchedFiles: number
  percent: number
}

/**
 * 通过 `freewind-fs-index search --jsonl` 流式筛选全盘匹配图片、视频或音乐的目录并聚合成目录树。
 */
export const discoverMediaDirectoriesAsync = async (
  store: MediaStore,
  options?: {
    fsIndex?: FreewindFsIndexClient
    signal?: AbortSignal
    onProgress?: (progress: MediaDiscoverProgress) => void
  }
): Promise<MediaDiscoverResponse> => {
  const client = options?.fsIndex ?? getFsIndexClient()
  const status = await client.status(options?.signal)
  if (!status.ready) {
    throw new PublicOperationError(
      400,
      "尚未建立文件索引，请先在「文件索引」页执行全量重建"
    )
  }

  const totalNodes = status.dir_count + status.file_count
  const existingFolderPaths = new Set(
    store.listFolders().map((folder) => folder.path)
  )

  const dirMap = new Map<string, MediaDiscoverDir>()
  const ensureDirNode = (dirPath: string): MediaDiscoverDir => {
    const existing = dirMap.get(dirPath)
    if (existing) return existing
    const parent =
      dirPath === "/"
        ? null
        : path.posix.dirname(dirPath) === "."
          ? "/"
          : path.posix.dirname(dirPath)
    const node: MediaDiscoverDir = {
      path: dirPath,
      parentPath: parent,
      name: dirPath === "/" ? "/" : path.posix.basename(dirPath),
      directCount: 0,
      totalCount: 0,
      directSize: 0,
      totalSize: 0,
      alreadyAdded: existingFolderPaths.has(dirPath),
    }
    dirMap.set(dirPath, node)
    if (parent !== null) ensureDirNode(parent)
    return node
  }

  let matchedFiles = 0
  let lastProgressAt = 0

  options?.onProgress?.({
    stage: "scanning",
    scannedNodes: 0,
    totalNodes,
    matchedFiles: 0,
    percent: 5,
  })

  await client.searchStream({
    kind: "file",
    noHidden: true,
    ext: [...ALL_MEDIA_EXTENSIONS],
    exclude: SKIP_DIR_NAMES.map((name) => `${name}/`),
    maxDepth: 64,
    limit: DISCOVER_MAX_FILES,
    signal: options?.signal,
    onItem: (file) => {
      matchedFiles += 1
      const dirPath = path.posix.dirname(file.path) || "/"
      const leaf = ensureDirNode(dirPath)
      leaf.directCount += 1
      leaf.directSize += file.size

      let cursor: string | null = dirPath
      while (cursor !== null) {
        const node = ensureDirNode(cursor)
        node.totalCount += 1
        node.totalSize += file.size
        cursor = node.parentPath
      }

      const now = Date.now()
      if (now - lastProgressAt >= 150) {
        lastProgressAt = now
        options?.onProgress?.({
          stage: "scanning",
          scannedNodes: Math.min(totalNodes, matchedFiles),
          totalNodes,
          matchedFiles,
          percent: Math.min(
            90,
            10 + Math.round((matchedFiles / DISCOVER_MAX_FILES) * 80)
          ),
        })
      }
    },
  })

  options?.onProgress?.({
    stage: "aggregating",
    scannedNodes: totalNodes,
    totalNodes,
    matchedFiles,
    percent: 98,
  })

  const dirs = [...dirMap.values()].sort((a, b) => a.path.localeCompare(b.path))
  return {
    rootPath: "/",
    totalFiles: matchedFiles,
    totalDirs: dirs.length,
    truncated: matchedFiles >= DISCOVER_MAX_FILES,
    indexedAt:
      status.updated_at_ms !== null
        ? Math.floor(status.updated_at_ms / 1000)
        : null,
    dirs,
  }
}
