// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import {
  AppSidebar,
  AppSidebarLayout,
  clampSidebarWidthPx,
  readStoredSidebarWidth,
  saveStoredSidebarWidth,
} from "@web/components/custom/app-sidebar/AppSidebar"
import { SidebarInset, SidebarProvider } from "@web/components/ui/sidebar"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

describe("AppSidebar", () => {
  beforeEach(() => {
    window.localStorage.clear()
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })
  })

  afterEach(() => {
    cleanup()
  })

  it("支持分组展示、顶部搜索命中高亮与关闭按钮", () => {
    const onSelect = vi.fn()

    render(
      <SidebarProvider>
        <AppSidebar active="overview" onSelect={onSelect} />
      </SidebarProvider>
    )

    // 分组标题与合并后的媒体库入口存在，不再拆成三个独立页面
    expect(screen.getByText("常用")).toBeTruthy()
    expect(screen.getByText("媒体库")).toBeTruthy()
    expect(screen.queryByText("图片相册")).toBeNull()
    expect(screen.queryByText("视频库")).toBeNull()
    expect(screen.queryByText("音乐播放器")).toBeNull()

    // 搜索过滤与命中高亮（<mark>）
    const searchInput = screen.getByPlaceholderText("搜索功能…")
    fireEvent.change(searchInput, { target: { value: "媒体" } })

    const marks = document.querySelectorAll("mark")
    expect(marks.length).toBeGreaterThan(0)
    expect(marks[0]?.textContent).toBe("媒体")
    expect(screen.queryByText("FRP 内网穿透")).toBeNull()

    // 点选命中项触发回调
    fireEvent.click(screen.getByRole("button", { name: /媒体库/ }))
    expect(onSelect).toHaveBeenCalledWith("media")

    // 清空搜索恢复展示（常用与分组标题可见），关闭按钮可点击
    fireEvent.click(screen.getByRole("button", { name: "清空搜索" }))
    expect(screen.getByText("文件管理")).toBeTruthy()
    expect(screen.getByText("网络与服务")).toBeTruthy()
    expect(screen.getByRole("button", { name: "关闭侧边栏" })).toBeTruthy()
  })

  it("按 enabledFeatures 过滤未启用功能并隐藏空分组", () => {
    render(
      <SidebarProvider>
        <AppSidebar
          active="overview"
          onSelect={vi.fn()}
          enabledFeatures={new Set(["overview", "files", "flclash", "hosts"])}
        />
      </SidebarProvider>
    )

    expect(screen.getByText("概览")).toBeTruthy()
    expect(screen.getByText("文件管理")).toBeTruthy()
    expect(screen.getByText("网络与服务")).toBeTruthy()
    fireEvent.click(screen.getByText("网络与服务"))
    expect(screen.getByText("Mihomo/FLClash")).toBeTruthy()
    expect(screen.getByText("系统与运维")).toBeTruthy()
    fireEvent.click(screen.getByText("系统与运维"))
    expect(screen.getByText("主机设置")).toBeTruthy()
    expect(screen.queryByText("权限矩阵")).toBeNull()
    expect(screen.queryByText("Docker")).toBeNull()
    // 未启用的媒体库与全组被禁用的 AI 与模型不再展示
    expect(screen.queryByText("媒体库")).toBeNull()
    expect(screen.queryByText("AI 与模型")).toBeNull()
  })
  it("桌面端使用 Resizable 分栏渲染拖拽手柄且不再挂载 SidebarRail", () => {
    render(
      <SidebarProvider defaultOpen>
        <AppSidebarLayout
          sidebar={<AppSidebar active="overview" onSelect={vi.fn()} />}
        >
          <SidebarInset>
            <div>主内容</div>
          </SidebarInset>
        </AppSidebarLayout>
      </SidebarProvider>
    )

    expect(
      document.querySelector('[data-slot="resizable-panel-group"]')
    ).toBeTruthy()
    expect(
      document.querySelectorAll('[data-slot="resizable-panel"]')
    ).toHaveLength(2)
    expect(
      screen.getByRole("separator", { name: "调整侧边栏宽度" })
    ).toBeTruthy()
    expect(document.querySelector('[data-sidebar="rail"]')).toBeNull()
    expect(document.querySelector('[data-slot="sidebar-container"]')).toBeNull()
    expect(screen.getByText("主内容")).toBeTruthy()
  })

  it("侧边栏宽度读取与保存会自动约束在 200-480px 之间", () => {
    expect(readStoredSidebarWidth()).toBe(256)
    expect(clampSidebarWidthPx(100)).toBe(200)
    expect(clampSidebarWidthPx(600)).toBe(480)
    saveStoredSidebarWidth(320)
    expect(readStoredSidebarWidth()).toBe(320)
  })
})
