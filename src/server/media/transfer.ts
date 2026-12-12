import { execFile } from "node:child_process"
import {
  createReadStream,
  createWriteStream,
  existsSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
} from "node:fs"
import os from "node:os"
import path from "node:path"
import { pipeline } from "node:stream/promises"
import { promisify } from "node:util"
import { resolveCliBin } from "@server/common/cli"
import {
  type AppEnv,
  type AppHono,
  streamToWebResponse,
  webBodyToReadable,
} from "@server/common/hono"
import { PublicOperationError } from "@server/common/public-error"
import { DATA_DIR } from "@server/env"
import { triggerDirectoryRefreshBestEffort } from "@server/fs-index/client"
import { API_BASE } from "@shared/api-path"
import { detectMediaKind, type MediaKind } from "@shared/media"
import type { Context } from "hono"
import { mediaItemIdFor } from "./scanner"
import type { MediaStore } from "./store"

const execFileAsync = promisify(execFile)
const THUMB_CACHE_DIR = path.join(DATA_DIR, "media-thumbs")
const MAX_MEDIA_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  avif: "image/avif",
  bmp: "image/bmp",
  tiff: "image/tiff",
  tif: "image/tiff",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4v: "video/x-m4v",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  flv: "video/x-flv",
  ts: "video/mp2t",
  wmv: "video/x-ms-wmv",
  mp3: "audio/mpeg",
  flac: "audio/flac",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  opus: "audio/opus",
  aiff: "audio/aiff",
  alac: "audio/mp4",
}

export const isPathInsideConfiguredFolders = (
  store: MediaStore,
  targetPath: string
): boolean => {
  let realTarget: string
  try {
    const lst = lstatSync(targetPath)
    if (lst.isSymbolicLink() || !lst.isFile()) return false
    realTarget = realpathSync(targetPath)
  } catch {
    return false
  }
  const folders = store.listFolders()
  return folders.some((folder) => {
    try {
      const realRoot = realpathSync(folder.path)
      return (
        realTarget === realRoot ||
        realTarget.startsWith(`${realRoot}${path.sep}`)
      )
    } catch {
      return false
    }
  })
}

const generateThumbFile = async (
  kind: MediaKind,
  itemId: string,
  filePath: string,
  mtimeMs: number,
  timeSec?: number
): Promise<string | null> => {
  mkdirSync(THUMB_CACHE_DIR, { recursive: true })
  const hasSeekTime =
    kind === "videos" &&
    typeof timeSec === "number" &&
    Number.isFinite(timeSec) &&
    timeSec >= 0
  const seekBucket = hasSeekTime ? Math.max(0, Math.round(timeSec)) : null
  const thumbPath = path.join(
    THUMB_CACHE_DIR,
    seekBucket !== null
      ? `${kind}-${itemId}-${Math.floor(mtimeMs)}-t${seekBucket}.jpg`
      : `${kind}-${itemId}-${Math.floor(mtimeMs)}.jpg`
  )
  if (existsSync(thumbPath)) return thumbPath

  if (kind === "photos") {
    if (process.platform === "darwin") {
      try {
        await execFileAsync(
          "/usr/bin/sips",
          ["-s", "format", "jpeg", "-Z", "480", filePath, "--out", thumbPath],
          { timeout: 8_000 }
        )
        if (existsSync(thumbPath)) return thumbPath
      } catch {
        // 回落 ffmpeg
      }
    }
    try {
      await execFileAsync(
        resolveCliBin("ffmpeg"),
        [
          "-y",
          "-i",
          filePath,
          "-vf",
          "scale='min(480,iw)':-2",
          "-frames:v",
          "1",
          thumbPath,
        ],
        { timeout: 10_000 }
      )
      if (existsSync(thumbPath)) return thumbPath
    } catch {
      return null
    }
    return null
  }

  if (kind === "videos") {
    const seekPoints = seekBucket !== null ? [String(seekBucket)] : ["1", "0"]
    const scaleExpr =
      seekBucket !== null ? "scale='min(320,iw)':-2" : "scale='min(480,iw)':-2"
    for (const seek of seekPoints) {
      try {
        await execFileAsync(
          resolveCliBin("ffmpeg"),
          [
            "-y",
            "-ss",
            seek,
            "-i",
            filePath,
            "-frames:v",
            "1",
            "-vf",
            scaleExpr,
            thumbPath,
          ],
          { timeout: 12_000 }
        )
        if (existsSync(thumbPath)) return thumbPath
      } catch {
        // 尝试下一时间点
      }
    }
  }
  return null
}

const streamFileWithRange = (
  c: Context<AppEnv>,
  filePath: string,
  ext: string,
  fileName: string,
  download: boolean
): Response => {
  const stat = statSync(filePath)
  const total = stat.size
  const mime = MIME_BY_EXT[ext.toLowerCase()] ?? "application/octet-stream"

  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Content-Type": mime,
  })
  if (download) {
    headers.set(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`
    )
  }

  const rangeHeader = c.req.header("range")
  if (rangeHeader?.startsWith("bytes=") && total > 0) {
    const [startRaw, endRaw] = rangeHeader.slice("bytes=".length).split("-")
    const start = startRaw ? Number(startRaw) : 0
    const end = endRaw ? Math.min(total - 1, Number(endRaw)) : total - 1
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end >= total ||
      start > end
    ) {
      headers.set("Content-Range", `bytes */${total}`)
      return new Response(null, { status: 416, headers })
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${total}`)
    headers.set("Content-Length", String(end - start + 1))
    return streamToWebResponse(
      createReadStream(filePath, { start, end }),
      206,
      headers
    )
  }

  headers.set("Content-Length", String(total))
  return streamToWebResponse(createReadStream(filePath), 200, headers)
}

export const registerMediaTransferEndpoints = (
  app: AppHono,
  store: MediaStore
): void => {
  app.get(`${API_BASE}/media/thumb/:itemId`, async (c) => {
    const itemId = c.req.param("itemId") ?? ""
    const item = store.getItemById(itemId)
    if (!item || !isPathInsideConfiguredFolders(store, item.path)) {
      return c.json({ message: "媒体文件不存在" }, 404)
    }
    if (item.kind === "photos" && item.ext === "svg") {
      const stat = statSync(item.path)
      return streamToWebResponse(createReadStream(item.path), 200, {
        "Cache-Control": "private, max-age=3600",
        "Content-Type": "image/svg+xml",
        "Content-Length": String(stat.size),
      })
    }
    const rawTime = c.req.query("t")
    const parsedTime = rawTime !== undefined ? Number(rawTime) : Number.NaN
    const timeSec =
      item.kind === "videos" && Number.isFinite(parsedTime) && parsedTime >= 0
        ? parsedTime
        : undefined
    const thumbPath = await generateThumbFile(
      item.kind,
      item.id,
      item.path,
      item.mtimeMs,
      timeSec
    )
    if (thumbPath) {
      const stat = statSync(thumbPath)
      return streamToWebResponse(createReadStream(thumbPath), 200, {
        "Cache-Control": "private, max-age=3600",
        "Content-Type": "image/jpeg",
        "Content-Length": String(stat.size),
      })
    }
    if (item.kind === "photos") {
      const stat = statSync(item.path)
      const mime =
        MIME_BY_EXT[item.ext.toLowerCase()] ?? "application/octet-stream"
      return streamToWebResponse(createReadStream(item.path), 200, {
        "Cache-Control": "private, max-age=3600",
        "Content-Type": mime,
        "Content-Length": String(stat.size),
      })
    }
    return c.json({ message: "无法生成缩略图" }, 404)
  })

  app.get(`${API_BASE}/media/stream/:itemId`, (c) => {
    const itemId = c.req.param("itemId") ?? ""
    const item = store.getItemById(itemId)
    if (!item || !isPathInsideConfiguredFolders(store, item.path)) {
      return c.json({ message: "媒体文件不存在" }, 404)
    }
    const download = c.req.query("download") === "1"
    return streamFileWithRange(c, item.path, item.ext, item.name, download)
  })

  app.get(`${API_BASE}/media/download`, async (c) => {
    const rawIds = c.req.query("ids") ?? ""
    const ids = rawIds
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
    if (ids.length === 0) {
      return c.json({ message: "缺少下载条目 ID" }, 400)
    }
    const items = store
      .getItemsByIds(ids)
      .filter((item) => isPathInsideConfiguredFolders(store, item.path))
    if (items.length === 0) {
      return c.json({ message: "没有可下载的媒体文件" }, 404)
    }
    if (items.length === 1 && items[0]) {
      return streamFileWithRange(
        c,
        items[0].path,
        items[0].ext,
        items[0].name,
        true
      )
    }

    const tmpZip = path.join(
      os.tmpdir(),
      `cm-media-${Date.now()}-${Math.random().toString(16).slice(2)}.zip`
    )
    try {
      await execFileAsync(
        resolveCliBin("zip", { candidates: ["/usr/bin/zip"] }),
        ["-j", "-q", tmpZip, ...items.map((item) => item.path)],
        { timeout: 120_000 }
      )
      const stat = statSync(tmpZip)
      return streamToWebResponse(
        createReadStream(tmpZip),
        200,
        {
          "Content-Type": "application/zip",
          "Content-Length": String(stat.size),
          "Content-Disposition": `attachment; filename="media-batch-${items.length}.zip"`,
        },
        () => rmSync(tmpZip, { force: true })
      )
    } catch (error) {
      rmSync(tmpZip, { force: true })
      return c.json(
        {
          message: `打包下载失败：${error instanceof Error ? error.message : "未知错误"}`,
        },
        500
      )
    }
  })

  app.post(`${API_BASE}/media/upload`, async (c) => {
    const folderId = c.req.query("folderId") ?? ""
    const rawFileName = c.req.query("fileName") ?? ""
    const safeName = path.basename(rawFileName).trim()
    if (!folderId || !safeName) {
      return c.json({ message: "缺少目标目录或文件名" }, 400)
    }
    const kind = detectMediaKind(safeName)
    if (!kind) {
      return c.json({ message: `不支持的文件格式：${safeName}` }, 400)
    }
    const folder = store.getFolder(folderId)
    if (!folder || !existsSync(folder.path)) {
      return c.json({ message: "目标目录不存在" }, 404)
    }
    const contentLength = Number(c.req.header("content-length") ?? 0)
    if (contentLength > MAX_MEDIA_UPLOAD_BYTES) {
      return c.json({ message: "上传文件超过 2 GiB 上限" }, 413)
    }

    const destPath = path.join(folder.path, safeName)
    const partPath = path.join(
      folder.path,
      `.${safeName}.${Date.now()}.uploading.part`
    )
    const source = webBodyToReadable(c)

    try {
      let received = 0
      source.on("data", (chunk: Buffer) => {
        received += chunk.length
        if (received > MAX_MEDIA_UPLOAD_BYTES) {
          source.destroy(
            new PublicOperationError(400, "上传文件超过 2 GiB 上限")
          )
        }
      })
      await pipeline(source, createWriteStream(partPath))
      renameSync(partPath, destPath)
      const realPath = realpathSync(destPath)
      const stat = statSync(realPath)
      const item = {
        id: mediaItemIdFor(kind, realPath),
        kind,
        folderId: folder.id,
        path: realPath,
        name: safeName,
        ext: path.extname(safeName).slice(1).toLowerCase(),
        size: stat.size,
        mtimeMs: Math.floor(stat.mtimeMs),
        width: null,
        height: null,
        durationSec: null,
      }
      store.upsertItem(item, Date.now())
      return c.json(item, 201)
    } catch (error) {
      rmSync(partPath, { force: true })
      const status = error instanceof PublicOperationError ? error.status : 500
      return c.json(
        {
          message: error instanceof Error ? error.message : "上传失败",
        },
        status
      )
    }
  })
}

export const deleteMediaItemsSafe = (
  store: MediaStore,
  ids: readonly string[]
): {
  deletedIds: string[]
  failed: { id: string; reason: string }[]
  message: string
} => {
  const items = store.getItemsByIds(ids)
  const itemById = new Map(items.map((item) => [item.id, item]))
  const deletedIds: string[] = []
  const deletedPaths: string[] = []
  const failed: { id: string; reason: string }[] = []

  for (const id of ids) {
    const item = itemById.get(id)
    if (!item) {
      failed.push({ id, reason: "记录不存在" })
      continue
    }
    if (!isPathInsideConfiguredFolders(store, item.path)) {
      failed.push({ id, reason: "文件不在已配置目录内或已不存在" })
      continue
    }
    try {
      unlinkSync(item.path)
      deletedIds.push(id)
      deletedPaths.push(item.path)
    } catch (error) {
      failed.push({
        id,
        reason: error instanceof Error ? error.message : "删除失败",
      })
    }
  }

  store.deleteItemsByIds(deletedIds)
  if (deletedPaths.length > 0) triggerDirectoryRefreshBestEffort(deletedPaths)
  return {
    deletedIds,
    failed,
    message:
      deletedIds.length > 0
        ? `已删除 ${deletedIds.length} 个文件${failed.length > 0 ? `，${failed.length} 个失败` : ""}`
        : "没有文件被删除",
  }
}
