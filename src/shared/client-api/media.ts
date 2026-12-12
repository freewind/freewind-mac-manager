import type {
  ActionResponse,
  AddMediaFolderBody,
  DeleteMediaItemsResponse,
  MediaDiscoverResponse,
  MediaFolder,
  MediaItem,
  MediaLibraryResponse,
  MediaScanResponse,
} from "@shared/api-contract"
import { MediaItemSchema } from "@shared/api-contract/schemas/media"
import { ApiPath } from "@shared/api-path"
import {
  ApiRequestError,
  assertWriteOnline,
  createDomainClient,
  unwrapResponse,
} from "./client"
import { resolveTargetApiPath } from "./host-target"
import { beginWrite } from "./write-activity"

const mediaApi = createDomainClient<"media">()

export const fetchMediaLibrary = async (options?: {
  signal?: AbortSignal
}): Promise<MediaLibraryResponse> =>
  unwrapResponse<MediaLibraryResponse>(
    await mediaApi.api.media.$get(
      undefined,
      options?.signal ? { init: { signal: options.signal } } : undefined
    )
  )

export const addMediaFolder = async (
  body: AddMediaFolderBody
): Promise<MediaFolder> =>
  unwrapResponse<MediaFolder>(
    await mediaApi.api.media.folders.$post({
      json: body,
    })
  )

export const deleteMediaFolder = async (
  folderId: string
): Promise<ActionResponse> =>
  unwrapResponse<ActionResponse>(
    await mediaApi.api.media.folders[":folderId"].$delete({
      param: { folderId },
    })
  )

export type MediaDiscoverProgress = {
  stage: "scanning" | "aggregating"
  scannedNodes: number
  totalNodes: number
  matchedFiles: number
  percent: number
}

export const discoverMediaFoldersStream = async (options?: {
  signal?: AbortSignal
  onProgress?: (progress: MediaDiscoverProgress) => void
}): Promise<MediaDiscoverResponse> => {
  const response = await fetch(
    resolveTargetApiPath(ApiPath.mediaDiscoverStream),
    {
      method: "GET",
      headers: {
        Accept: "text/event-stream",
      },
      signal: options?.signal,
    }
  )
  if (!response.ok || !response.body) {
    let message = `查找失败（HTTP ${response.status}）`
    try {
      const payload = (await response.json()) as { message?: unknown }
      if (typeof payload.message === "string" && payload.message.trim()) {
        message = payload.message
      }
    } catch {
      // 忽略非 JSON 错误体
    }
    throw new ApiRequestError(message, response.status)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let result: MediaDiscoverResponse | null = null

  const handleEvent = (rawBlock: string) => {
    const lines = rawBlock.split("\n")
    let eventName = "message"
    const dataLines: string[] = []
    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice("event:".length).trim()
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice("data:".length).trimStart())
      }
    }
    const rawData = dataLines.join("\n").trim()
    if (!rawData) return
    const parsed = JSON.parse(rawData) as unknown
    if (eventName === "progress") {
      options?.onProgress?.(parsed as MediaDiscoverProgress)
    } else if (eventName === "result") {
      result = parsed as MediaDiscoverResponse
    } else if (eventName === "error") {
      const msg =
        typeof parsed === "object" &&
        parsed !== null &&
        "message" in parsed &&
        typeof (parsed as { message: unknown }).message === "string"
          ? (parsed as { message: string }).message
          : "全盘索引查找失败"
      throw new ApiRequestError(msg, 500, parsed)
    }
  }

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let boundary = buffer.indexOf("\n\n")
    while (boundary !== -1) {
      const block = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 2)
      if (block.trim()) handleEvent(block)
      boundary = buffer.indexOf("\n\n")
    }
  }
  const tail = buffer.trim()
  if (tail) handleEvent(tail)
  if (!result) {
    throw new ApiRequestError("未收到全盘索引结果", 500)
  }
  return result
}

export const scanMediaLibrary = async (): Promise<MediaScanResponse> =>
  unwrapResponse<MediaScanResponse>(await mediaApi.api.media.scan.$post())

export const deleteMediaItems = async (
  ids: string[]
): Promise<DeleteMediaItemsResponse> =>
  unwrapResponse<DeleteMediaItemsResponse>(
    await mediaApi.api.media.items.delete.$post({
      json: { ids },
    })
  )

export const mediaThumbUrl = (itemId: string, timeSec?: number): string => {
  const base = ApiPath.mediaThumb.replace(":itemId", encodeURIComponent(itemId))
  const hasTime =
    typeof timeSec === "number" && Number.isFinite(timeSec) && timeSec >= 0
  return resolveTargetApiPath(
    hasTime ? `${base}?t=${Math.round(timeSec)}` : base
  )
}

export const mediaStreamUrl = (itemId: string, download = false): string => {
  const base = ApiPath.mediaStream.replace(
    ":itemId",
    encodeURIComponent(itemId)
  )
  return resolveTargetApiPath(download ? `${base}?download=1` : base)
}

export const mediaBatchDownloadUrl = (ids: readonly string[]): string => {
  const query = new URLSearchParams({ ids: ids.join(",") })
  return resolveTargetApiPath(`${ApiPath.mediaDownload}?${query}`)
}

export const uploadMediaFile = (
  folderId: string,
  file: File,
  options?: { onProgress?: (percent: number) => void }
): Promise<MediaItem> =>
  new Promise((resolve, reject) => {
    assertWriteOnline()
    const endWrite = beginWrite()
    const query = new URLSearchParams({
      folderId,
      fileName: file.name,
    })
    const uploadPath = `${ApiPath.mediaUpload}?${query}`
    const request = new XMLHttpRequest()
    request.open("POST", resolveTargetApiPath(uploadPath))
    request.setRequestHeader("content-type", "application/octet-stream")
    request.timeout = 10 * 60 * 1000

    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        options?.onProgress?.(Math.round((event.loaded / event.total) * 100))
      }
    })
    request.addEventListener("load", () => {
      endWrite()
      let body: unknown = null
      try {
        body = JSON.parse(request.responseText)
      } catch {
        body = null
      }
      const parsed = MediaItemSchema.safeParse(body)
      if (request.status >= 200 && request.status < 300 && parsed.success) {
        resolve(parsed.data)
        return
      }
      const message =
        typeof body === "object" &&
        body !== null &&
        "message" in body &&
        typeof (body as { message: unknown }).message === "string"
          ? (body as { message: string }).message
          : `上传失败（HTTP ${request.status}）`
      reject(new ApiRequestError(message, request.status, body))
    })
    request.addEventListener("error", () => {
      endWrite()
      reject(
        new ApiRequestError(
          "上传失败或连接中断",
          null,
          undefined,
          undefined,
          true
        )
      )
    })
    request.addEventListener("timeout", () => {
      endWrite()
      reject(
        new ApiRequestError(
          "上传超时，结果未知",
          null,
          undefined,
          undefined,
          true
        )
      )
    })
    request.send(file)
  })
