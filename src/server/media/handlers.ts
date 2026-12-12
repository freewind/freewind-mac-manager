import { existsSync, lstatSync, realpathSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  type AppHono,
  createDomainApp,
  respondPublicError,
} from "@server/common/hono"
import { PublicOperationError } from "@server/common/public-error"
import type { FreewindFsIndexClient } from "@server/fs-index/client"
import { mediaRoutes } from "@shared/api-contract/routes/media"
import { API_BASE } from "@shared/api-path"
import { MEDIA_KINDS, type MediaKind } from "@shared/media"
import { streamSSE } from "hono/streaming"
import {
  discoverMediaDirectoriesAsync,
  type MediaDiscoverProgress,
  scanKindLibrary,
} from "./scanner"
import type { MediaStore } from "./store"
import { deleteMediaItemsSafe } from "./transfer"

/** 展开开头的 ~ 为当前用户主目录并规范化为绝对路径。 */
export const resolveMediaFolderPath = (
  rawPath: string,
  homeDir: string = os.homedir()
): string => {
  const trimmed = rawPath.trim()
  if (trimmed === "~") return path.resolve(homeDir)
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.resolve(homeDir, trimmed.slice(2))
  }
  return path.resolve(trimmed)
}

export const createMediaApp = (
  store: MediaStore,
  fsIndex?: FreewindFsIndexClient
) =>
  createDomainApp()
    .openapi(mediaRoutes.getMediaLibrary, (c) => {
      const params = c.req.valid("param")
      try {
        const folders = store.listFolders(params.kind)
        const { items, lastScannedAt } = store.listItems(params.kind)
        return c.json(
          {
            kind: params.kind,
            folders,
            items,
            lastScannedAt,
          },
          200
        )
      } catch (error) {
        return respondPublicError(c, error)
      }
    })
    .openapi(mediaRoutes.addMediaFolder, (c) => {
      const params = c.req.valid("param")
      const body = c.req.valid("json")
      try {
        const resolved = resolveMediaFolderPath(body.path)
        if (!existsSync(resolved)) {
          throw new PublicOperationError(404, `目录不存在：${resolved}`)
        }
        const lst = lstatSync(resolved)
        if (lst.isSymbolicLink() || !lst.isDirectory()) {
          throw new PublicOperationError(400, "只支持添加真实存在的普通目录")
        }
        const real = realpathSync(resolved)
        if (store.findFolderByPath(params.kind, real)) {
          throw new PublicOperationError(409, `目录已添加：${real}`)
        }
        const label = body.label?.trim() || path.basename(real) || real
        const created = store.addFolder(params.kind, real, label)
        return c.json(created, 201)
      } catch (error) {
        return respondPublicError(c, error)
      }
    })
    .openapi(mediaRoutes.deleteMediaFolder, (c) => {
      const params = c.req.valid("param")
      try {
        const removed = store.deleteFolder(params.kind, params.folderId)
        if (!removed) {
          throw new PublicOperationError(404, "目录不存在")
        }
        return c.json({ message: "已移除目录及其缓存索引" }, 200)
      } catch (error) {
        return respondPublicError(c, error)
      }
    })
    .openapi(mediaRoutes.discoverMediaFolders, async (c) => {
      const params = c.req.valid("param")
      try {
        const result = await discoverMediaDirectoriesAsync(store, params.kind, {
          fsIndex,
        })
        return c.json(result, 200)
      } catch (error) {
        return respondPublicError(c, error)
      }
    })
    .openapi(mediaRoutes.scanMediaLibrary, async (c) => {
      const params = c.req.valid("param")
      try {
        const result = await scanKindLibrary(store, params.kind, { fsIndex })
        return c.json(
          {
            kind: params.kind,
            scannedCount: result.items.length,
            folderCount: result.folderCount,
            scannedAt: result.scannedAt,
            items: result.items,
          },
          200
        )
      } catch (error) {
        return respondPublicError(c, error)
      }
    })
    .openapi(mediaRoutes.deleteMediaItems, (c) => {
      const params = c.req.valid("param")
      const body = c.req.valid("json")
      try {
        return c.json(deleteMediaItemsSafe(store, params.kind, body.ids), 200)
      } catch (error) {
        return respondPublicError(c, error)
      }
    })

export const registerMediaDiscoverStreamEndpoint = (
  app: AppHono,
  store: MediaStore,
  fsIndex?: FreewindFsIndexClient
) => {
  app.get(`${API_BASE}/media/:kind/discover/stream`, (c) => {
    const rawKind = c.req.param("kind")
    if (!(MEDIA_KINDS as readonly string[]).includes(rawKind)) {
      return c.json({ message: "不支持的媒体类型" }, 400)
    }
    const kind = rawKind as MediaKind
    return streamSSE(c, async (stream) => {
      const controller = new AbortController()
      stream.onAbort(() => {
        controller.abort()
      })
      let lastEmit = 0
      let lastStage = ""
      const emitProgress = async (progress: MediaDiscoverProgress) => {
        const now = Date.now()
        if (
          progress.stage === lastStage &&
          progress.percent < 98 &&
          now - lastEmit < 80
        ) {
          return
        }
        lastEmit = now
        lastStage = progress.stage
        if (controller.signal.aborted) return
        await stream.writeSSE({
          event: "progress",
          data: JSON.stringify(progress),
        })
      }
      try {
        const result = await discoverMediaDirectoriesAsync(store, kind, {
          fsIndex,
          signal: controller.signal,
          onProgress: (p) => {
            void emitProgress(p)
          },
        })
        if (!controller.signal.aborted) {
          await stream.writeSSE({
            event: "result",
            data: JSON.stringify(result),
          })
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const message =
            error instanceof Error ? error.message : "全盘索引查找失败"
          await stream.writeSSE({
            event: "error",
            data: JSON.stringify({ message }),
          })
        }
      }
    })
  })
}
