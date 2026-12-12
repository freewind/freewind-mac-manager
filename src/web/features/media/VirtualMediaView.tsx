import { useVirtualizer, type Virtualizer } from "@tanstack/react-virtual"
import { Folder } from "lucide-react"
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react"
import { Badge } from "@/registry-reui/bases/base/reui/badge"

const FALLBACK_VIEWPORT = { width: 800, height: 600 }

const observeScrollElementRect = <T extends Element>(
  instance: Virtualizer<T, Element>,
  cb: (rect: { width: number; height: number }) => void
) => {
  const el = instance.scrollElement
  if (!el) return

  let lastWidth = el.getBoundingClientRect().width
  const emit = () => {
    const rect = el.getBoundingClientRect()
    const widthChanged = Math.abs(rect.width - lastWidth) >= 1
    lastWidth = rect.width
    cb({
      width: rect.width > 0 ? rect.width : FALLBACK_VIEWPORT.width,
      height: rect.height > 0 ? rect.height : FALLBACK_VIEWPORT.height,
    })
    if (widthChanged) {
      instance.measure()
    }
  }

  emit()

  if (typeof ResizeObserver === "undefined") return
  const observer = new ResizeObserver(() => {
    emit()
  })
  observer.observe(el)
  return () => observer.disconnect()
}

type VirtualMediaGridProps<T> = {
  items: readonly T[]
  columns: number
  gap?: number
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
  gap = 8,
  estimateRowHeight,
  getItemKey,
  renderItem,
  overscan = 4,
  scrollKey,
  layoutKey,
}: VirtualMediaGridProps<T>) => {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const safeColumns = Math.max(1, columns)
  const rowCount = Math.ceil(items.length / safeColumns)

  const computeEstimatedRowHeight = useCallback(() => {
    const containerWidth = scrollRef.current?.clientWidth || 0
    const effectiveWidth =
      containerWidth > 0 ? containerWidth : FALLBACK_VIEWPORT.width
    const colWidth = Math.max(
      80,
      (effectiveWidth - gap * (safeColumns - 1)) / safeColumns
    )
    return estimateRowHeight(colWidth)
  }, [estimateRowHeight, gap, safeColumns])

  useEffect(() => {
    if (scrollKey !== undefined && scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [scrollKey])

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => computeEstimatedRowHeight() + gap,
    overscan,
    initialRect: FALLBACK_VIEWPORT,
    observeElementRect: observeScrollElementRect,
    measureElement: (element) => {
      const height = element.getBoundingClientRect().height
      return (height > 0 ? height : computeEstimatedRowHeight()) + gap
    },
  })

  useEffect(() => {
    void safeColumns
    void layoutKey
    virtualizer.measure()
  }, [layoutKey, safeColumns, virtualizer])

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

export type MediaDirectoryGroup<T> = {
  dirPath: string
  title: string
  subtitle: string
  items: readonly T[]
}

type VirtualDirectoryEntry<T> =
  | {
      type: "header"
      key: string
      title: string
      subtitle: string
      count: number
      isFirst: boolean
    }
  | {
      type: "row"
      key: string
      items: readonly T[]
    }

type VirtualMediaDirectoryGridProps<T> = {
  groups: readonly MediaDirectoryGroup<T>[]
  columns: number
  gap?: number
  estimateRowHeight: (columnWidth: number) => number
  getItemKey: (item: T) => string
  renderItem: (item: T) => ReactNode
  overscan?: number
  scrollKey?: string
  layoutKey?: string
}

export const VirtualMediaDirectoryGrid = <T,>({
  groups,
  columns,
  gap = 8,
  estimateRowHeight,
  getItemKey,
  renderItem,
  overscan = 4,
  scrollKey,
  layoutKey,
}: VirtualMediaDirectoryGridProps<T>) => {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const safeColumns = Math.max(1, columns)

  const entries = useMemo<VirtualDirectoryEntry<T>[]>(() => {
    const list: VirtualDirectoryEntry<T>[] = []
    for (const group of groups) {
      if (group.items.length === 0) continue
      list.push({
        type: "header",
        key: `header:${group.dirPath}`,
        title: group.title,
        subtitle: group.subtitle,
        count: group.items.length,
        isFirst: list.length === 0,
      })
      for (let i = 0; i < group.items.length; i += safeColumns) {
        list.push({
          type: "row",
          key: `row:${group.dirPath}:${i}`,
          items: group.items.slice(i, i + safeColumns),
        })
      }
    }
    return list
  }, [groups, safeColumns])

  const computeEstimatedRowHeight = useCallback(() => {
    const containerWidth = scrollRef.current?.clientWidth || 0
    const effectiveWidth =
      containerWidth > 0 ? containerWidth : FALLBACK_VIEWPORT.width
    const colWidth = Math.max(
      80,
      (effectiveWidth - gap * (safeColumns - 1)) / safeColumns
    )
    return estimateRowHeight(colWidth)
  }, [estimateRowHeight, gap, safeColumns])

  useEffect(() => {
    if (scrollKey !== undefined && scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
  }, [scrollKey])

  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => {
      const entry = entries[index]
      if (entry?.type === "header") {
        return entry.isFirst ? 44 : 56
      }
      return computeEstimatedRowHeight() + gap
    },
    overscan,
    initialRect: FALLBACK_VIEWPORT,
    observeElementRect: observeScrollElementRect,
    measureElement: (element) => {
      const index = Number(element.getAttribute("data-index"))
      const entry = entries[index]
      const height = element.getBoundingClientRect().height
      if (entry?.type === "header") {
        return height > 0 ? height : entry.isFirst ? 44 : 56
      }
      return (height > 0 ? height : computeEstimatedRowHeight()) + gap
    },
  })

  useEffect(() => {
    void safeColumns
    void layoutKey
    void entries.length
    virtualizer.measure()
  }, [entries.length, layoutKey, safeColumns, virtualizer])

  const virtualRows = virtualizer.getVirtualItems()

  return (
    <div
      ref={scrollRef}
      data-virtual-scroll="folders"
      className="min-h-0 flex-1 overflow-y-auto px-0.5"
    >
      <div
        className="relative w-full"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
        {virtualRows.map((virtualRow) => {
          const entry = entries[virtualRow.index]
          if (!entry) return null
          if (entry.type === "header") {
            return (
              <div
                key={entry.key}
                data-index={virtualRow.index}
                ref={virtualizer.measureElement}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  transform: `translateY(${virtualRow.start}px)`,
                }}
                className={entry.isFirst ? "pb-2" : "pt-4 pb-2"}
              >
                <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-1.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <Folder
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-semibold">
                      {entry.title}
                    </span>
                    {entry.subtitle !== entry.title ? (
                      <span className="hidden truncate font-mono text-[11px] text-muted-foreground sm:inline">
                        {entry.subtitle}
                      </span>
                    ) : null}
                  </div>
                  <Badge variant="secondary" className="shrink-0 text-[11px]">
                    {entry.count} 项
                  </Badge>
                </div>
              </div>
            )
          }

          return (
            <div
              key={entry.key}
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
              {entry.items.map((item) => (
                <Fragment key={getItemKey(item)}>{renderItem(item)}</Fragment>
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
