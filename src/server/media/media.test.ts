import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import http from "node:http"
import type { AddressInfo } from "node:net"
import os from "node:os"
import path from "node:path"
import { getRequestListener } from "@hono/node-server"
import { createApp } from "@server/app"
import { FreewindFsIndexClient } from "@server/fs-index/client"
import { afterEach, describe, expect, it } from "vitest"
import { resolveMediaFolderPath } from "./handlers"
import { MediaStore } from "./store"

const tempDirs: string[] = []
const servers: http.Server[] = []

const createTempDir = (prefix: string): string => {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

const listenApp = (app: ReturnType<typeof createApp>): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = http.createServer(getRequestListener(app.fetch))
    servers.push(server)
    server.listen(0, "127.0.0.1", () => {
      resolve((server.address() as AddressInfo).port)
    })
    server.on("error", reject)
  })

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve())
        })
    )
  )
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe("media library endpoints", () => {
  it("支持统一配置目录并同时扫描图片/视频/音乐、Range 流式读取、上传与删除", async () => {
    const dbDir = createTempDir("cm-media-db-")
    const mediaDir = realpathSync(createTempDir("cm-media-files-"))
    mkdirSync(path.join(mediaDir, "sub"), { recursive: true })
    writeFileSync(path.join(mediaDir, "song.mp3"), "0123456789abcdef")
    writeFileSync(path.join(mediaDir, "sub", "nested.flac"), "nested-audio")
    writeFileSync(path.join(mediaDir, "movie.mp4"), "video-bytes")
    writeFileSync(
      path.join(mediaDir, "icon.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
    )

    const store = new MediaStore(
      path.join(dbDir, "settings.sqlite3"),
      path.join(dbDir, "cache.sqlite3")
    )
    const fsIndex = new FreewindFsIndexClient({
      dataDir: createTempDir("cm-media-fsidx-"),
    })
    const app = createApp({ initializeBusiness: false, media: store, fsIndex })
    const port = await listenApp(app)
    const base = `http://127.0.0.1:${port}`
    const headers = {
      "Content-Type": "application/json",
    }

    // 1. 统一添加媒体目录
    const addFolder = await fetch(`${base}/api/media/folders`, {
      method: "POST",
      headers,
      body: JSON.stringify({ path: mediaDir, label: "测试媒体库" }),
    })
    expect(addFolder.status).toBe(201)
    const folder = (await addFolder.json()) as { id: string }

    // 索引未建立时应拒绝直接扫盘并提示先重建索引
    const unreadyScanRes = await fetch(`${base}/api/media/scan`, {
      method: "POST",
      headers,
    })
    expect(unreadyScanRes.status).toBe(400)

    // 建立 freewind-fs-index 索引后，扫描一次找出三种媒体文件
    await fsIndex.updateConfig({
      roots: [mediaDir],
      exclude: "",
      fold: [],
      workers: 2,
      default_search_limit: 50,
    })
    await fsIndex.update({ full: true })

    const scanRes = await fetch(`${base}/api/media/scan`, {
      method: "POST",
      headers,
    })
    expect(scanRes.status).toBe(200)
    const scanBody = (await scanRes.json()) as {
      counts: { photos: number; videos: number; music: number }
      items: { id: string; name: string; kind: string }[]
    }
    expect(scanBody.counts).toEqual({ photos: 1, videos: 1, music: 2 })
    expect(scanBody.items.map((i) => i.name).sort()).toEqual([
      "icon.svg",
      "movie.mp4",
      "nested.flac",
      "song.mp3",
    ])

    // 1.5 验证「扫描全部」直接从 fs-index 返回目录树，且不修改已添加目录
    const discoverRes = await fetch(`${base}/api/media/discover`, {
      headers,
    })
    expect(discoverRes.status).toBe(200)
    const discoverBody = (await discoverRes.json()) as {
      totalFiles: number
      dirs: { path: string; totalCount: number; alreadyAdded: boolean }[]
    }
    expect(discoverBody.totalFiles).toBe(4)
    expect(
      discoverBody.dirs.some((d) => d.alreadyAdded && d.totalCount === 4)
    ).toBe(true)

    // 2. 验证 Range 分段流式响应（206 Partial Content）
    const songId = scanBody.items.find((i) => i.name === "song.mp3")?.id ?? ""
    const rangeRes = await fetch(`${base}/api/media/stream/${songId}`, {
      headers: {
        Range: "bytes=2-5",
      },
    })
    expect(rangeRes.status).toBe(206)
    expect(rangeRes.headers.get("content-range")).toBe("bytes 2-5/16")
    expect(await rangeRes.text()).toBe("2345")

    // 3. 上传一首新歌并删除
    const uploadRes = await fetch(
      `${base}/api/media/upload?folderId=${folder.id}&fileName=new.mp3`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
        },
        body: "new-audio-data",
      }
    )
    expect(uploadRes.status).toBe(201)
    const uploaded = (await uploadRes.json()) as {
      id: string
      name: string
      kind: string
    }
    expect(uploaded.name).toBe("new.mp3")
    expect(uploaded.kind).toBe("music")

    const delRes = await fetch(`${base}/api/media/items/delete`, {
      method: "POST",
      headers,
      body: JSON.stringify({ ids: [uploaded.id] }),
    })
    expect(delRes.status).toBe(200)
    const delBody = (await delRes.json()) as { deletedIds: string[] }
    expect(delBody.deletedIds).toEqual([uploaded.id])

    store.close()
  })

  it("resolveMediaFolderPath 正确展开 ~ 开头的目录路径", () => {
    expect(resolveMediaFolderPath("~", "/Users/tester")).toBe("/Users/tester")
    expect(resolveMediaFolderPath("~/Downloads/云下载", "/Users/tester")).toBe(
      "/Users/tester/Downloads/云下载"
    )
    expect(resolveMediaFolderPath("  ~/Pictures/  ", "/Users/tester")).toBe(
      "/Users/tester/Pictures"
    )
    expect(resolveMediaFolderPath("/Volumes/Media", "/Users/tester")).toBe(
      "/Volumes/Media"
    )
  })
})
