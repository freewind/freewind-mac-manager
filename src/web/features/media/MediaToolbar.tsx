import type { MediaFolder, MediaItem } from "@shared/api-contract"
import { mediaBatchDownloadUrl, mediaStreamUrl } from "@shared/client-api"
import {
  ALL_MEDIA_EXTENSIONS,
  clampGridColumns,
  MEDIA_GRID_LIMITS,
} from "@shared/media"
import { ActionButton } from "@web/components/custom/ActionButton"
import { Button } from "@web/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@web/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@web/components/ui/select"
import {
  CheckSquare,
  Download,
  FolderCog,
  FolderSearch,
  FolderTree,
  LayoutGrid,
  List,
  type LucideIcon,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { useRef, useState } from "react"
import { Badge } from "@/registry-reui/bases/base/reui/badge"
import { MediaIndexDiscoveryDialog } from "./MediaIndexDiscoveryDialog"

export type MediaViewMode = "grid" | "list" | "folders"
export type MediaSortBy =
  | "mtime-desc"
  | "mtime-asc"
  | "name-asc"
  | "name-desc"
  | "size-desc"
  | "size-asc"
  | "duration-desc"

const SORT_OPTIONS: readonly { key: MediaSortBy; label: string }[] = [
  { key: "mtime-desc", label: "最新修改" },
  { key: "mtime-asc", label: "最早修改" },
  { key: "name-asc", label: "名称 A-Z" },
  { key: "name-desc", label: "名称 Z-A" },
  { key: "size-desc", label: "文件最大" },
  { key: "size-asc", label: "文件最小" },
  { key: "duration-desc", label: "时长最长" },
]

const VIEW_MODE_OPTIONS: readonly {
  key: MediaViewMode
  label: string
  icon: LucideIcon
}[] = [
  { key: "grid", label: "多格", icon: LayoutGrid },
  { key: "list", label: "列表", icon: List },
  { key: "folders", label: "按目录分块", icon: FolderTree },
]

type MediaToolbarProps = {
  folders: MediaFolder[]
  folderId: string
  onFolderIdChange: (next: string) => void
  searchQuery: string
  onSearchQueryChange: (next: string) => void
  sortBy?: MediaSortBy
  onSortByChange?: (next: MediaSortBy) => void
  viewMode?: MediaViewMode
  onViewModeChange?: (next: MediaViewMode) => void
  columns?: number
  onColumnsChange?: (next: number) => void
  scanning: boolean
  onScan: () => void
  onOpenFolders: () => void
  uploading: boolean
  onUploadFiles: (folderId: string, files: File[]) => void
  selectedItems: MediaItem[]
  totalCount: number
  selectionMode: boolean
  onToggleSelectionMode: () => void
  onSelectAll: () => void
  onClearSelection: () => void
  onRequestDelete: () => void
}

const ALL_FOLDERS_VALUE = "__all__"
const ACCEPT_EXTENSIONS = ALL_MEDIA_EXTENSIONS.map((ext) => `.${ext}`).join(",")

export const MediaToolbar = ({
  folders,
  folderId,
  onFolderIdChange,
  searchQuery,
  onSearchQueryChange,
  sortBy = "mtime-desc",
  onSortByChange,
  viewMode = "grid",
  onViewModeChange,
  columns,
  onColumnsChange,
  scanning,
  onScan,
  onOpenFolders,
  uploading,
  onUploadFiles,
  selectedItems,
  totalCount,
  selectionMode,
  onToggleSelectionMode,
  onSelectAll,
  onClearSelection,
  onRequestDelete,
}: MediaToolbarProps) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [discoverOpen, setDiscoverOpen] = useState(false)
  const uploadTargetFolderId = folderId || folders[0]?.id || ""
  const activeFolderLabel = folderId
    ? (folders.find((f) => f.id === folderId)?.label ?? "指定目录")
    : "全部目录"

  const handleDownloadSelected = () => {
    if (selectedItems.length === 0) return
    const url =
      selectedItems.length === 1
        ? mediaStreamUrl(selectedItems[0].id, true)
        : mediaBatchDownloadUrl(selectedItems.map((item) => item.id))
    const link = document.createElement("a")
    link.href = url
    link.download =
      selectedItems.length === 1 ? selectedItems[0].name : "media-batch.zip"
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <InputGroup className="min-w-44 flex-1 sm:max-w-72">
          <InputGroupAddon>
            <Search aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="搜索文件名或路径…"
            aria-label="搜索媒体文件"
          />
          {searchQuery ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label="清空搜索"
                onClick={() => onSearchQueryChange("")}
              >
                <X aria-hidden="true" />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>

        <Select
          value={folderId || ALL_FOLDERS_VALUE}
          onValueChange={(value) => {
            if (value === null) return
            onFolderIdChange(value === ALL_FOLDERS_VALUE ? "" : value)
          }}
        >
          <SelectTrigger className="w-40" aria-label="按目录筛选">
            <SelectValue>{activeFolderLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_FOLDERS_VALUE}>全部目录</SelectItem>
            {folders.map((folder) => (
              <SelectItem key={folder.id} value={folder.id}>
                {folder.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {onSortByChange ? (
          <Select
            value={sortBy}
            onValueChange={(value) => {
              if (value) onSortByChange(value as MediaSortBy)
            }}
          >
            <SelectTrigger className="w-32" aria-label="排序方式">
              <SelectValue>
                {SORT_OPTIONS.find((o) => o.key === sortBy)?.label ??
                  "最新修改"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((option) => (
                <SelectItem key={option.key} value={option.key}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {onViewModeChange ? (
          <fieldset
            aria-label="显示方式"
            className="m-0 inline-flex items-center rounded-md border bg-muted/40 p-0.5"
          >
            {VIEW_MODE_OPTIONS.map((option) => {
              const Icon = option.icon
              const active = viewMode === option.key
              return (
                <Button
                  key={option.key}
                  type="button"
                  variant={active ? "secondary" : "ghost"}
                  size="xs"
                  aria-pressed={active}
                  onClick={() => onViewModeChange(option.key)}
                  className={
                    active
                      ? "bg-background text-foreground shadow-xs hover:bg-background"
                      : "text-muted-foreground hover:text-foreground"
                  }
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  <span>{option.label}</span>
                </Button>
              )
            })}
          </fieldset>
        ) : null}

        {typeof columns === "number" && onColumnsChange ? (
          <div className="flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs">
            <span className="hidden text-muted-foreground sm:inline">每行</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="减少每行数量"
              disabled={columns <= MEDIA_GRID_LIMITS.minCols}
              onClick={() => onColumnsChange(clampGridColumns(columns - 1))}
            >
              <Minus className="size-3" />
            </Button>
            <span className="w-5 text-center font-mono tabular-nums">
              {columns}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="增加每行数量"
              disabled={columns >= MEDIA_GRID_LIMITS.maxCols}
              onClick={() => onColumnsChange(clampGridColumns(columns + 1))}
            >
              <Plus className="size-3" />
            </Button>
          </div>
        ) : null}

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant={selectionMode ? "secondary" : "outline"}
            size="sm"
            onClick={onToggleSelectionMode}
          >
            <CheckSquare className="size-3.5" />
            {selectionMode ? "完成多选" : "多选"}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenFolders}
          >
            <FolderCog className="size-3.5" />
            目录 ({folders.length})
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setDiscoverOpen(true)}
          >
            <FolderSearch className="size-3.5" />
            扫描全部
          </Button>

          <ActionButton
            type="button"
            variant="outline"
            size="sm"
            busy={scanning}
            busyLabel="扫描中…"
            disabled={folders.length === 0}
            onClick={onScan}
          >
            <RefreshCw className="size-3.5" />
            扫描
          </ActionButton>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPT_EXTENSIONS}
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? [])
              e.target.value = ""
              if (files.length > 0 && uploadTargetFolderId) {
                onUploadFiles(uploadTargetFolderId, files)
              }
            }}
          />
          <ActionButton
            type="button"
            size="sm"
            busy={uploading}
            busyLabel="上传中…"
            disabled={!uploadTargetFolderId}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="size-3.5" />
            上传
          </ActionButton>
        </div>
      </div>

      {selectedItems.length > 0 || selectionMode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2">
            <Badge variant="secondary">已选 {selectedItems.length} 项</Badge>
            <span className="hidden text-muted-foreground sm:inline">
              支持 Shift 连选，桌面端可 Ctrl/Cmd 复选
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={totalCount === 0}
              onClick={onSelectAll}
            >
              全选 ({totalCount})
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={selectedItems.length === 0}
              onClick={onClearSelection}
            >
              取消选择
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={selectedItems.length === 0}
              onClick={handleDownloadSelected}
            >
              <Download className="size-3.5" />
              下载{selectedItems.length > 1 ? " (ZIP)" : ""}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={selectedItems.length === 0}
              onClick={onRequestDelete}
            >
              <Trash2 className="size-3.5" />
              删除
            </Button>
          </div>
        </div>
      ) : null}
      <MediaIndexDiscoveryDialog
        open={discoverOpen}
        onOpenChange={setDiscoverOpen}
      />
    </div>
  )
}
