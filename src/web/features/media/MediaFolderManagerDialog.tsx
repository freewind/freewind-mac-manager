import type { MediaFolder } from "@shared/api-contract"
import { formatTimestamp } from "@shared/format"
import { ActionButton } from "@web/components/custom/ActionButton"
import { Button } from "@web/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@web/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@web/components/ui/field"
import { Input } from "@web/components/ui/input"
import {
  useAddMediaFolder,
  useDeleteMediaFolder,
  useScanMediaLibrary,
} from "@web/features/media/queries"
import { FolderPlus, RefreshCw, Trash2 } from "lucide-react"
import { type FormEvent, useState } from "react"

type MediaFolderManagerDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  folders: MediaFolder[]
  itemCountsByFolder: Readonly<Record<string, number>>
  lastScannedAt: number | null
}

export const MediaFolderManagerDialog = ({
  open,
  onOpenChange,
  folders,
  itemCountsByFolder,
  lastScannedAt,
}: MediaFolderManagerDialogProps) => {
  const [pathInput, setPathInput] = useState("")
  const [labelInput, setLabelInput] = useState("")
  const addMutation = useAddMediaFolder()
  const deleteMutation = useDeleteMediaFolder()
  const scanMutation = useScanMediaLibrary()

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = pathInput.trim()
    if (!trimmed) return
    addMutation.mutate(
      {
        path: trimmed,
        label: labelInput.trim() || undefined,
      },
      {
        onSuccess: () => {
          setPathInput("")
          setLabelInput("")
        },
      }
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>管理媒体库目录</DialogTitle>
          <DialogDescription>
            统一配置本机媒体文件夹，扫描时会自动识别其中的图片、视频和音乐。移除目录只取消索引，不会删除磁盘文件。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="media-folder-path">目录路径</FieldLabel>
              <Input
                id="media-folder-path"
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                placeholder="例如 ~/Pictures 或 /Users/name/Media"
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="media-folder-label">
                显示名称（可选）
              </FieldLabel>
              <Input
                id="media-folder-label"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="留空则使用目录名"
              />
            </Field>
          </FieldGroup>
          <div className="flex justify-end">
            <ActionButton
              type="submit"
              busy={addMutation.isPending}
              busyLabel="添加中…"
            >
              <FolderPlus className="size-4" />
              添加目录
            </ActionButton>
          </div>
        </form>

        <div className="space-y-2 border-t pt-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              已配置目录（{folders.length}）
              {lastScannedAt
                ? ` · 上次扫描 ${formatTimestamp(Math.floor(lastScannedAt / 1000))}`
                : ""}
            </span>
            {folders.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={scanMutation.isPending}
                onClick={() => scanMutation.mutate()}
              >
                <RefreshCw
                  className={`size-3.5 ${scanMutation.isPending ? "animate-spin" : ""}`}
                />
                立即扫描
              </Button>
            ) : null}
          </div>

          {folders.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
              还没有添加任何媒体目录。添加后点击“扫描”即可自动索引图片、视频与音乐。
            </p>
          ) : (
            <ul className="max-h-60 space-y-2 overflow-y-auto">
              {folders.map((folder) => (
                <li
                  key={folder.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{folder.label}</div>
                    <div className="break-all text-xs text-muted-foreground">
                      {folder.path}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      已索引 {itemCountsByFolder[folder.id] ?? 0} 项
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`移除 ${folder.label}`}
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(folder.id)}
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
