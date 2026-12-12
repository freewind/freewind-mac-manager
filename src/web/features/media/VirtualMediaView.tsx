import {
  type Rect,
  useVirtualizer,
  type Virtualizer,
} from "@tanstack/react-virtual"
import { Fragment, type ReactNode, useEffect, useRef } from "react"

const FALLBACK_VIEWPORT: Rect = { width: 800, height: 600 }

const readScrollRect = (element: HTMLElement): Rect => {
  const rect = element.getBoundingClientRect()
  const width = Math.round(rect.width)
  const height = Math.round(rect.height)
  if (width === 0 && height === 0) {
    return FALLBACK_VIEWPORT
  }
  return {
    width: width > 0 ? width : FALLBACK_VIEWPORT.width,
    height: height > 0 ? height : FALLBACK_VIEWPORT.height,
  }
}

/**
 * 监听滚动容器尺寸；在无真实布局的环境（如 jsdom）下回退到默认视口尺寸，
 * 并在容器宽度变化时触发重新测量，保证网格行高随列宽同步更新。
 */
const observeScrollElementRect = (
  instance: Virtualizer<HTMLDivElement, Element>,
  cb: (rect: Rect) => void
) => {
  const element = instance.scrollElement
  if (!element) return

  let lastWidth = -1
  const report = () => {
    const rect = readScrollRect(element)
    const widthChanged = lastWidth > 0 && lastWidth !== rect.width
    lastWidth = rect.width
    cb(rect)
    if (widthChanged) {
      instance.measure()
    }
  }

  report()

  const targetWindow = instance.targetWindow
  if (!targetWindow?.ResizeObserver) return

  const observer = new targetWindow.ResizeObserver(report)
  observer.observe(element, { box: "content-box" })
  return () => {
    observer.unobserve(element)
    observer.disconnect()
  }
}

type VirtualMediaGridProps<T> = {
  items: readonly T[]
  columns: number
  gap: number
  estimateRowHeight: (columnWidth: number) => number
  getItemKey: (item: T) => string
  renderItem: (item: T, index: number) => ReactNode
  overscan?: number
  scrollKey?: string
  layoutKey?: string
}

export const VirtualMediaGrid = <T,>({
  items,
  columns,
  gap,
  estimateRowHeight,
  getItemKey,
  renderItem,
  overscan = 3,
  scrollKey,
  layoutKey,
}: VirtualMediaGridProps<T>) => {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const safeColumns = Math.max(1, columns)
  const rowCount = Math.ceil(items.length / safeColumns)

  const computeEstimatedRowHeight = () => {
    const rawWidth = scrollRef.current?.clientWidth ?? 0
    const viewportWidth = rawWidth > 0 ? rawWidth : FALLBACK_VIEWPORT.width
    const innerWidth = Math.max(1, viewportWidth - 4)
    const columnWidth = Math.max(
      1,
      (innerWidth - gap * (safeColumns - 1)) / safeColumns
    )
    return Math.max(32, Math.ceil(estimateRowHeight(columnWidth)))
  }

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: computeEstimatedRowHeight,
    gap,
    overscan,
    paddingStart: 2,
    paddingEnd: 2,
    initialRect: FALLBACK_VIEWPORT,
    observeElementRect: observeScrollElementRect,
    measureElement: (element) => {
      const height = element.getBoundingClientRect().height
      return height > 0 ? height : computeEstimatedRowHeight()
    },
  })

  useEffect(() => {
    void safeColumns
    void layoutKey
    virtualizer.measure()
  }, [safeColumns, layoutKey, virtualizer])

  useEffect(() => {
    if (scrollKey !== undefined && scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [scrollKey])

  const virtualRows = virtualizer.getVirtualItems()

  return (
    <div
      ref={scrollRef}
      data-virtual-scroll="grid"
      className="min-h-0 flex-1 overflow-y-auto px-0.5"
    >
      <div
        className="relative w-full"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
        {virtualRows.map((virtualRow) => {
          const startIndex = virtualRow.index * safeColumns
          const rowItems = items.slice(startIndex, startIndex + safeColumns)
          return (
            <div
              key={virtualRow.key}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              className="grid"
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${virtualRow.start}px)`,
                gridTemplateColumns: `repeat(${safeColumns}, minmax(0, 1fr))`,
                gap: `${gap}px`,
              }}
            >
              {rowItems.map((item, colIndex) => (
                <Fragment key={getItemKey(item)}>
                  {renderItem(item, startIndex + colIndex)}
                </Fragment>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

type VirtualMediaListProps<T> = {
  items: readonly T[]
  estimateItemHeight: number
  getItemKey: (item: T) => string
  renderItem: (item: T, index: number) => ReactNode
  overscan?: number
  scrollKey?: string
}

export const VirtualMediaList = <T,>({
  items,
  estimateItemHeight,
  getItemKey,
  renderItem,
  overscan = 8,
  scrollKey,
}: VirtualMediaListProps<T>) => {
  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (scrollKey !== undefined && scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [scrollKey])

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimateItemHeight,
    overscan,
    initialRect: FALLBACK_VIEWPORT,
    observeElementRect: observeScrollElementRect,
    measureElement: (element) => {
      const height = element.getBoundingClientRect().height
      return height > 0 ? height : estimateItemHeight
    },
  })

  const virtualItems = virtualizer.getVirtualItems()

  return (
    <div
      ref={scrollRef}
      data-virtual-scroll="list"
      className="min-h-0 flex-1 overflow-y-auto"
    >
      <ul
        className="relative w-full overflow-hidden rounded-md border"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
        {virtualItems.map((virtualItem) => {
          const item = items[virtualItem.index]
          if (!item) return null
          return (
            <li
              key={getItemKey(item)}
              data-index={virtualItem.index}
              ref={virtualizer.measureElement}
              className={
                virtualItem.index < items.length - 1 ? "border-b" : undefined
              }
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${virtualItem.start}px)`,
              }}
            >
              {renderItem(item, virtualItem.index)}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
