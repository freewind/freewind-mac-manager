// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MediaLibraryPanel } from "@web/features/media/MediaLibraryPanel"
import { MediaPageView } from "@web/features/media/MediaPage"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mockClientApi = vi.hoisted(() => ({
  fetchMediaLibrary: vi.fn(),
  addMediaFolder: vi.fn(),
  deleteMediaFolder: vi.fn(),
  scanMediaLibrary: vi.fn(),
  deleteMediaItems: vi.fn(),
  uploadMediaFile: vi.fn(),
  mediaThumbUrl: (id: string, t?: number) =>
    typeof t === "number"
      ? `/api/media/thumb/${id}?t=${t}`
      : `/api/media/thumb/${id}`,
  mediaStreamUrl: (id: string, download = false) =>
    `/api/media/stream/${id}${download ? "?download=1" : ""}`,
  mediaBatchDownloadUrl: (ids: string[]) =>
    `/api/media/download?ids=${ids.join(",")}`,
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

  it("统一目录支持同时展示图片/视频/音乐，并支持列数调节、Shift 连选与图片预览", async () => {
    mockClientApi.fetchMediaLibrary.mockResolvedValue({
      lastScannedAt: 2000,
      folders: [
        {
          id: "f1",
          path: "/tmp/media",
          label: "媒体目录",
          createdAt: 1000,
        },
      ],
      items: [
        {
          id: "p1",
          folderId: "f1",
          kind: "photos",
          name: "alpha.jpg",
          path: "/tmp/media/alpha.jpg",
          ext: "jpg",
          size: 1024,
          mtimeMs: 3000,
          durationSec: null,
          width: 800,
          height: 600,
        },
        {
          id: "v1",
          folderId: "f1",
          kind: "videos",
          name: "clip.mp4",
          path: "/tmp/media/clip.mp4",
          ext: "mp4",
          size: 10240,
          mtimeMs: 2500,
          durationSec: 125,
          width: 1920,
          height: 1080,
        },
        {
          id: "p2",
          folderId: "f1",
          kind: "photos",
          name: "beta.png",
          path: "/tmp/media/beta.png",
          ext: "png",
          size: 2048,
          mtimeMs: 2000,
          durationSec: null,
          width: 1024,
          height: 768,
        },
      ],
    })

    renderWithQuery(
      <MediaLibraryPanel visibleKinds={["photos", "videos", "music"]} />
    )

    expect(
      await screen.findByText("共 3 项（图片 2 · 视频 1 · 音乐 0）")
    ).toBeTruthy()
    expect(screen.getByText("02:05")).toBeTruthy()

    // 调节每行数量（默认 5 列 -> 6 列）
    fireEvent.click(screen.getByRole("button", { name: "增加每行数量" }))
    expect(window.localStorage.getItem("media.grid.columns")).toBe("6")

    // Shift 连选 p1 -> p2
    fireEvent.click(screen.getByRole("button", { name: "选择 alpha.jpg" }))
    fireEvent.click(screen.getByRole("button", { name: "选择 beta.png" }), {
      shiftKey: true,
    })
    expect(await screen.findByText("已选 3 项")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "取消选择" }))

    // 点击图片打开大图预览并切换下一张
    fireEvent.click(screen.getByRole("button", { name: "预览 alpha.jpg" }))
    expect(
      await screen.findByRole("heading", { name: "alpha.jpg" })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "下一张" }))
    expect(
      await screen.findByRole("heading", { name: "beta.png" })
    ).toBeTruthy()
  })

  it("支持播放视频与仅显示音乐时的列表点播", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue()
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {})

    mockClientApi.fetchMediaLibrary.mockResolvedValue({
      lastScannedAt: 2000,
      folders: [
        {
          id: "f1",
          path: "/tmp/media",
          label: "媒体目录",
          createdAt: 1000,
        },
      ],
      items: [
        {
          id: "v1",
          folderId: "f1",
          kind: "videos",
          name: "clip.mp4",
          path: "/tmp/media/clip.mp4",
          ext: "mp4",
          size: 10240,
          mtimeMs: 4000,
          durationSec: 125,
          width: 1920,
          height: 1080,
        },
        {
          id: "m1",
          folderId: "f1",
          kind: "music",
          name: "song-one.mp3",
          path: "/tmp/media/song-one.mp3",
          ext: "mp3",
          size: 3000,
          mtimeMs: 3000,
          durationSec: 180,
          width: null,
          height: null,
        },
      ],
    })

    const { rerender } = renderWithQuery(
      <MediaLibraryPanel visibleKinds={["videos"]} />
    )
    expect(await screen.findByText("02:05")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "播放 clip.mp4" }))
    expect(
      await screen.findByRole("heading", { name: "clip.mp4" })
    ).toBeTruthy()
    await waitFor(() => {
      const videoEl = document.querySelector("video")
      expect(videoEl).not.toBeNull()
      expect(videoEl?.getAttribute("src")).toContain("/api/media/stream/v1")
    })

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    rerender(
      <QueryClientProvider client={client}>
        <MediaLibraryPanel visibleKinds={["music"]} />
      </QueryClientProvider>
    )

    await screen.findByText("共 1 项（音乐 1）")
    fireEvent.click(screen.getByRole("button", { name: "播放 song-one.mp3" }))
    expect(await screen.findByText("播放中")).toBeTruthy()
    const audioEl = document.querySelector("audio")
    expect(audioEl?.getAttribute("src")).toContain("/api/media/stream/m1")
  })

  it("MediaPageView 支持多选筛选显示的媒体类型", async () => {
    mockClientApi.fetchMediaLibrary.mockResolvedValue({
      lastScannedAt: 2000,
      folders: [],
      items: [],
    })

    const onChangeKinds = vi.fn()
    const onChangeShowFileName = vi.fn()
    renderWithQuery(
      <MediaPageView
        kinds={["photos", "videos", "music"]}
        onChangeKinds={onChangeKinds}
        showFileName={false}
        onChangeShowFileName={onChangeShowFileName}
      />
    )

    expect(screen.getByRole("heading", { name: "媒体库" })).toBeTruthy()
    expect(
      await screen.findByText("共 0 项（图片 0 · 视频 0 · 音乐 0）")
    ).toBeTruthy()

    fireEvent.click(screen.getByRole("switch", { name: "视频" }))
    expect(onChangeKinds).toHaveBeenCalledWith(["photos", "music"])

    fireEvent.click(screen.getByRole("switch", { name: "显示文件名" }))
    expect(onChangeShowFileName).toHaveBeenCalledWith(true)
  })

  it("大数量媒体项启用虚拟列表，只渲染可视区域附近节点", async () => {
    mockClientApi.fetchMediaLibrary.mockResolvedValueOnce({
      lastScannedAt: 2000,
      folders: [
        {
          id: "f1",
          path: "/tmp/media",
          label: "海量媒体",
          createdAt: 1000,
        },
      ],
      items: Array.from({ length: 200 }, (_, i) => ({
        id: `p-${i}`,
        folderId: "f1",
        kind: "photos" as const,
        name: `photo-${i}.jpg`,
        path: `/tmp/media/photo-${i}.jpg`,
        ext: "jpg",
        size: 1024,
        mtimeMs: 3000 - i,
        durationSec: null,
        width: 800,
        height: 600,
      })),
    })

    const gridView = renderWithQuery(
      <MediaLibraryPanel visibleKinds={["photos", "videos", "music"]} />
    )
    expect(
      await screen.findByText("共 200 项（图片 200 · 视频 0 · 音乐 0）")
    ).toBeTruthy()
    const renderedPhotos = gridView.container.querySelectorAll("img").length
    expect(renderedPhotos).toBeGreaterThan(0)
    expect(renderedPhotos).toBeLessThan(60)
    gridView.unmount()

    mockClientApi.fetchMediaLibrary.mockResolvedValueOnce({
      lastScannedAt: 2000,
      folders: [
        {
          id: "f1",
          path: "/tmp/media",
          label: "海量音乐",
          createdAt: 1000,
        },
      ],
      items: Array.from({ length: 200 }, (_, i) => ({
        id: `m-${i}`,
        folderId: "f1",
        kind: "music" as const,
        name: `track-${i}.mp3`,
        path: `/tmp/media/track-${i}.mp3`,
        ext: "mp3",
        size: 3000,
        mtimeMs: 3000 - i,
        durationSec: 180,
        width: null,
        height: null,
      })),
    })

    const listView = renderWithQuery(
      <MediaLibraryPanel visibleKinds={["music"]} />
    )
    expect(await screen.findByText("共 200 项（音乐 200）")).toBeTruthy()
    const renderedTracks = listView.container.querySelectorAll("li").length
    expect(renderedTracks).toBeGreaterThan(0)
    expect(renderedTracks).toBeLessThan(50)
  })

  it("支持多格/列表/按目录分块切换及常用排序方式", async () => {
    const user = userEvent.setup()
    mockClientApi.fetchMediaLibrary.mockResolvedValue({
      lastScannedAt: 2000,
      folders: [
        {
          id: "f1",
          path: "/tmp/media",
          label: "媒体根目录",
          createdAt: 1000,
        },
      ],
      items: [
        {
          id: "root-1",
          folderId: "f1",
          kind: "photos",
          name: "root-b.jpg",
          path: "/tmp/media/root-b.jpg",
          ext: "jpg",
          size: 500,
          mtimeMs: 1000,
          durationSec: null,
          width: 800,
          height: 600,
        },
        {
          id: "sub-1",
          folderId: "f1",
          kind: "photos",
          name: "sub-a.jpg",
          path: "/tmp/media/sub/sub-a.jpg",
          ext: "jpg",
          size: 3000,
          mtimeMs: 3000,
          durationSec: null,
          width: 800,
          height: 600,
        },
        {
          id: "deep-1",
          folderId: "f1",
          kind: "videos",
          name: "deep-c.mp4",
          path: "/tmp/media/sub/deep/deep-c.mp4",
          ext: "mp4",
          size: 2000,
          mtimeMs: 2000,
          durationSec: 60,
          width: 1920,
          height: 1080,
        },
      ],
    })

    const { container } = renderWithQuery(
      <MediaLibraryPanel visibleKinds={["photos", "videos", "music"]} />
    )
    expect(
      await screen.findByText("共 3 项（图片 2 · 视频 1 · 音乐 0）")
    ).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "列表" }))
    expect(window.localStorage.getItem("media.viewMode")).toBe("list")
    expect(
      container.querySelector('[data-virtual-scroll="list"]')
    ).not.toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "按目录分块" }))
    expect(window.localStorage.getItem("media.viewMode")).toBe("folders")
    expect(screen.getByText("媒体根目录")).toBeTruthy()
    expect(screen.getByText("sub")).toBeTruthy()
    expect(screen.getByText("sub/deep")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "列表" }))
    await user.click(screen.getByRole("combobox", { name: "排序方式" }))
    await user.click(await screen.findByRole("option", { name: "文件最大" }))
    expect(window.localStorage.getItem("media.sortBy")).toBe("size-desc")
    const listItems = Array.from(container.querySelectorAll("li")).map(
      (li) => li.textContent ?? ""
    )
    expect(listItems[0]).toContain("sub-a.jpg")
    expect(listItems[1]).toContain("deep-c.mp4")
    expect(listItems[2]).toContain("root-b.jpg")
  })

  it("视频弹窗嵌入同级及 samples 目录图片，点击可看大图并前后切换", async () => {
    mockClientApi.fetchMediaLibrary.mockResolvedValue({
      lastScannedAt: 2000,
      folders: [
        {
          id: "f1",
          path: "/tmp/media",
          label: "媒体目录",
          createdAt: 1000,
        },
      ],
      items: [
        {
          id: "v1",
          folderId: "f1",
          kind: "videos",
          name: "movie.mp4",
          path: "/tmp/media/movie.mp4",
          ext: "mp4",
          size: 10240,
          mtimeMs: 5000,
          durationSec: 120,
          width: 1920,
          height: 1080,
        },
        {
          id: "s1",
          folderId: "f1",
          kind: "photos",
          name: "cover.jpg",
          path: "/tmp/media/cover.jpg",
          ext: "jpg",
          size: 1000,
          mtimeMs: 4000,
          durationSec: null,
          width: 800,
          height: 600,
        },
        {
          id: "s2",
          folderId: "f1",
          kind: "photos",
          name: "movie.mp4-1.png",
          path: "/tmp/media/movie.mp4.samples/movie.mp4-1.png",
          ext: "png",
          size: 1000,
          mtimeMs: 3000,
          durationSec: null,
          width: 800,
          height: 600,
        },
        {
          id: "s3",
          folderId: "f1",
          kind: "photos",
          name: "movie.mp4-2.png",
          path: "/tmp/media/movie.mp4.samples/movie.mp4-2.png",
          ext: "png",
          size: 1000,
          mtimeMs: 2000,
          durationSec: null,
          width: 800,
          height: 600,
        },
        {
          id: "other-s",
          folderId: "f1",
          kind: "photos",
          name: "other.mp4-1.png",
          path: "/tmp/media/other.mp4.samples/other.mp4-1.png",
          ext: "png",
          size: 1000,
          mtimeMs: 1000,
          durationSec: null,
          width: 800,
          height: 600,
        },
      ],
    })

    renderWithQuery(<MediaLibraryPanel visibleKinds={["videos"]} />)
    expect(await screen.findByText("02:00")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "播放 movie.mp4" }))
    expect(await screen.findByText("Sample 图片（3）")).toBeTruthy()
    expect(screen.queryByLabelText("预览 other.mp4-1.png")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "预览 cover.jpg" }))
    expect(
      await screen.findByRole("heading", { name: "cover.jpg" })
    ).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "下一张" }))
    expect(
      await screen.findByRole("heading", { name: "movie.mp4-1.png" })
    ).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "上一张" }))
    expect(
      await screen.findByRole("heading", { name: "cover.jpg" })
    ).toBeTruthy()

    // 键盘左右键切换上下一张
    fireEvent.keyDown(window, { key: "ArrowRight" })
    expect(
      await screen.findByRole("heading", { name: "movie.mp4-1.png" })
    ).toBeTruthy()
    fireEvent.keyDown(window, { key: "ArrowLeft" })
    expect(
      await screen.findByRole("heading", { name: "cover.jpg" })
    ).toBeTruthy()

    // 关闭大图预览并测试视频弹窗放大/缩小/还原和 Sample 收起/展开
    const closeButtons = screen.getAllByRole("button", { name: "Close" })
    const topClose = closeButtons.at(-1)
    if (topClose) fireEvent.click(topClose)
    fireEvent.click(screen.getByRole("button", { name: "放大弹窗" }))
    expect(
      screen.getByRole("button", { name: "放大弹窗" }).hasAttribute("disabled")
    ).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: "缩小弹窗" }))
    expect(
      screen.getByRole("button", { name: "缩小弹窗" }).hasAttribute("disabled")
    ).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: "还原弹窗" }))
    expect(
      screen.getByRole("button", { name: "还原弹窗" }).hasAttribute("disabled")
    ).toBe(true)

    fireEvent.click(screen.getByRole("button", { name: "收起" }))
    expect(screen.queryByRole("button", { name: "预览 cover.jpg" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "展开" }))
    expect(screen.getByRole("button", { name: "预览 cover.jpg" })).toBeTruthy()
  })
})
