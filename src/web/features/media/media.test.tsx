// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { MediaPageView } from "@web/features/media/MediaPage"
import { MusicPanel } from "@web/features/media/MusicPanel"
import { PhotosPanel } from "@web/features/media/PhotosPanel"
import { VideosPanel } from "@web/features/media/VideosPanel"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mockClientApi = vi.hoisted(() => ({
  fetchMediaLibrary: vi.fn(),
  addMediaFolder: vi.fn(),
  deleteMediaFolder: vi.fn(),
  scanMediaLibrary: vi.fn(),
  deleteMediaItems: vi.fn(),
  uploadMediaFile: vi.fn(),
  mediaThumbUrl: (kind: string, id: string) => `/api/media/${kind}/thumb/${id}`,
  mediaStreamUrl: (kind: string, id: string, download = false) =>
    `/api/media/${kind}/stream/${id}${download ? "?download=1" : ""}`,
  mediaBatchDownloadUrl: (kind: string, ids: string[]) =>
    `/api/media/${kind}/download?ids=${ids.join(",")}`,
}))

vi.mock("@shared/client-api", () => mockClientApi)

const renderWithQuery = (ui: ReactNode) => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

describe("media feature pages", () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it("PhotosPanel 支持调节列数、Shift 连选与大图预览切换", async () => {
    mockClientApi.fetchMediaLibrary.mockResolvedValue({
      kind: "photos",
      lastScannedAt: 2000,
      folders: [
        {
          id: "f1",
          kind: "photos",
          path: "/tmp/photos",
          label: "相册",
          createdAt: 1000,
        },
      ],
      items: [
        {
          id: "p1",
          folderId: "f1",
          kind: "photos",
          name: "alpha.jpg",
          path: "/tmp/photos/alpha.jpg",
          ext: "jpg",
          size: 1024,
          mtimeMs: 3000,
          durationSec: null,
          width: 800,
          height: 600,
        },
        {
          id: "p2",
          folderId: "f1",
          kind: "photos",
          name: "beta.png",
          path: "/tmp/photos/beta.png",
          ext: "png",
          size: 2048,
          mtimeMs: 2000,
          durationSec: null,
          width: 1024,
          height: 768,
        },
        {
          id: "p3",
          folderId: "f1",
          kind: "photos",
          name: "gamma.webp",
          path: "/tmp/photos/gamma.webp",
          ext: "webp",
          size: 4096,
          mtimeMs: 1000,
          durationSec: null,
          width: 640,
          height: 480,
        },
      ],
    })

    renderWithQuery(<PhotosPanel />)

    expect(await screen.findByText("3 张图片")).toBeTruthy()

    // 调节每行数量（默认 5 列 -> 6 列）
    fireEvent.click(screen.getByRole("button", { name: "增加每行数量" }))
    expect(window.localStorage.getItem("media.photos.columns")).toBe("6")

    // Shift 连选 p1 -> p3
    fireEvent.click(screen.getByRole("button", { name: "选择 alpha.jpg" }))
    fireEvent.click(screen.getByRole("button", { name: "选择 gamma.webp" }), {
      shiftKey: true,
    })
    expect(await screen.findByText("已选 3 项")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "取消选择" }))

    // 点击卡片打开大图预览并切换下一张
    fireEvent.click(screen.getByRole("button", { name: "预览 alpha.jpg" }))
    expect(
      await screen.findByRole("heading", { name: "alpha.jpg" })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "下一张" }))
    expect(
      await screen.findByRole("heading", { name: "beta.png" })
    ).toBeTruthy()
  })

  it("VideosPanel 展示时长角标并打开视频播放弹窗", async () => {
    mockClientApi.fetchMediaLibrary.mockResolvedValue({
      kind: "videos",
      lastScannedAt: 2000,
      folders: [
        {
          id: "v-dir",
          kind: "videos",
          path: "/tmp/videos",
          label: "电影",
          createdAt: 1000,
        },
      ],
      items: [
        {
          id: "v1",
          folderId: "v-dir",
          kind: "videos",
          name: "clip.mp4",
          path: "/tmp/videos/clip.mp4",
          ext: "mp4",
          size: 10240,
          mtimeMs: 2000,
          durationSec: 125,
          width: 1920,
          height: 1080,
        },
      ],
    })

    renderWithQuery(<VideosPanel />)

    expect(await screen.findByText("02:05")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "播放 clip.mp4" }))
    expect(
      await screen.findByRole("heading", { name: "clip.mp4" })
    ).toBeTruthy()
    await waitFor(() => {
      const videoEl = document.querySelector("video")
      expect(videoEl).not.toBeNull()
      expect(videoEl?.getAttribute("src")).toContain(
        "/api/media/videos/stream/v1"
      )
    })
  })

  it("MusicPanel 支持歌曲点播与播放模式切换", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue()
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {})

    mockClientApi.fetchMediaLibrary.mockResolvedValue({
      kind: "music",
      lastScannedAt: 2000,
      folders: [
        {
          id: "m-dir",
          kind: "music",
          path: "/tmp/music",
          label: "音乐",
          createdAt: 1000,
        },
      ],
      items: [
        {
          id: "m1",
          folderId: "m-dir",
          kind: "music",
          name: "song-one.mp3",
          path: "/tmp/music/song-one.mp3",
          ext: "mp3",
          size: 3000,
          mtimeMs: 3000,
          durationSec: 180,
          width: null,
          height: null,
        },
        {
          id: "m2",
          folderId: "m-dir",
          kind: "music",
          name: "song-two.flac",
          path: "/tmp/music/song-two.flac",
          ext: "flac",
          size: 8000,
          mtimeMs: 2000,
          durationSec: 210,
          width: null,
          height: null,
        },
      ],
    })

    renderWithQuery(<MusicPanel />)

    await screen.findByText("2 首歌曲")
    fireEvent.click(screen.getByRole("button", { name: "播放 song-one.mp3" }))

    expect(await screen.findByText("播放中")).toBeTruthy()
    const audioEl = document.querySelector("audio")
    expect(audioEl?.getAttribute("src")).toContain("/api/media/music/stream/m1")

    fireEvent.click(
      screen.getByRole("button", { name: "切换播放模式：当前顺序循环" })
    )
    expect(
      screen.getByRole("button", { name: "切换播放模式：当前单曲循环" })
    ).toBeTruthy()
  })
  it("MediaPageView 支持在图片、视频、音乐标签间切换", async () => {
    mockClientApi.fetchMediaLibrary.mockImplementation(
      async (kind: string) => ({
        kind,
        lastScannedAt: 2000,
        folders: [],
        items: [],
      })
    )

    const onSelectTab = vi.fn()
    const { rerender } = renderWithQuery(
      <MediaPageView tab="photos" onSelectTab={onSelectTab} />
    )

    expect(screen.getByRole("heading", { name: "媒体库" })).toBeTruthy()
    expect(await screen.findByText("0 张图片")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "视频" }))
    expect(onSelectTab).toHaveBeenCalledWith("videos")

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    rerender(
      <QueryClientProvider client={client}>
        <MediaPageView tab="music" onSelectTab={onSelectTab} />
      </QueryClientProvider>
    )
    expect(await screen.findByText("0 首歌曲")).toBeTruthy()
  })
  it("大数量媒体项启用虚拟列表，只渲染可视区域附近节点", async () => {
    mockClientApi.fetchMediaLibrary.mockResolvedValueOnce({
      kind: "photos",
      lastScannedAt: 2000,
      folders: [
        {
          id: "f1",
          kind: "photos",
          path: "/tmp/photos",
          label: "海量相册",
          createdAt: 1000,
        },
      ],
      items: Array.from({ length: 200 }, (_, i) => ({
        id: `p-${i}`,
        folderId: "f1",
        kind: "photos",
        name: `photo-${i}.jpg`,
        path: `/tmp/photos/photo-${i}.jpg`,
        ext: "jpg",
        size: 1024,
        mtimeMs: 3000 - i,
        durationSec: null,
        width: 800,
        height: 600,
      })),
    })

    const photosView = renderWithQuery(<PhotosPanel />)
    expect(await screen.findByText("200 张图片")).toBeTruthy()
    const renderedPhotos = photosView.container.querySelectorAll("img").length
    expect(renderedPhotos).toBeGreaterThan(0)
    expect(renderedPhotos).toBeLessThan(60)
    photosView.unmount()

    mockClientApi.fetchMediaLibrary.mockResolvedValueOnce({
      kind: "videos",
      lastScannedAt: 2000,
      folders: [
        {
          id: "v1",
          kind: "videos",
          path: "/tmp/videos",
          label: "海量视频",
          createdAt: 1000,
        },
      ],
      items: Array.from({ length: 120 }, (_, i) => ({
        id: `v-${i}`,
        folderId: "v1",
        kind: "videos",
        name: `video-${i}.mp4`,
        path: `/tmp/videos/video-${i}.mp4`,
        ext: "mp4",
        size: 10240,
        mtimeMs: 3000 - i,
        durationSec: 60,
        width: 1920,
        height: 1080,
      })),
    })

    const videosView = renderWithQuery(<VideosPanel />)
    expect(await screen.findByText("120 个视频")).toBeTruthy()
    const renderedVideos = videosView.container.querySelectorAll("img").length
    expect(renderedVideos).toBeGreaterThan(0)
    expect(renderedVideos).toBeLessThan(50)
    videosView.unmount()

    mockClientApi.fetchMediaLibrary.mockResolvedValueOnce({
      kind: "music",
      lastScannedAt: 2000,
      folders: [
        {
          id: "m1",
          kind: "music",
          path: "/tmp/music",
          label: "海量音乐",
          createdAt: 1000,
        },
      ],
      items: Array.from({ length: 200 }, (_, i) => ({
        id: `m-${i}`,
        folderId: "m1",
        kind: "music",
        name: `track-${i}.mp3`,
        path: `/tmp/music/track-${i}.mp3`,
        ext: "mp3",
        size: 3000,
        mtimeMs: 3000 - i,
        durationSec: 180,
        width: null,
        height: null,
      })),
    })

    const musicView = renderWithQuery(<MusicPanel />)
    expect(await screen.findByText("200 首歌曲")).toBeTruthy()
    const renderedTracks = musicView.container.querySelectorAll("li").length
    expect(renderedTracks).toBeGreaterThan(0)
    expect(renderedTracks).toBeLessThan(50)
  })
})
