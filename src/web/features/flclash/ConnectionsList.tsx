import type { FlClashConnection } from "@shared/api-contract"
import { describeError, formatBytes } from "@shared/format"
import { ActionButton } from "@web/components/custom/ActionButton"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@web/components/ui/alert-dialog"
import { Button } from "@web/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@web/components/ui/card"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@web/components/ui/collapsible"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@web/components/ui/input-group"
import { useDialogSubmit } from "@web/hooks/use-dialog-submit"
import { Trash2, X } from "lucide-react"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import {
  useCloseAllFlClashConnections,
  useCloseFlClashConnection,
} from "./queries"

type ConnectionsListProps = {
  connections: FlClashConnection[]
  total: number
  truncated: boolean
  sampledAt: number | undefined
  limit?: number
  controllerAvailable: boolean
}

const DEFAULT_CONNECTION_LIMIT = 200

type PendingClose =
  | { kind: "single"; connection: FlClashConnection }
  | { kind: "all"; total: number }

export const ConnectionsList = ({
  connections,
  total,
  truncated,
  sampledAt,
  limit,
  controllerAvailable,
}: ConnectionsListProps) => {
  const cap = limit ?? DEFAULT_CONNECTION_LIMIT
  const [search, setSearch] = useState("")
  const [pending, setPending] = useState<PendingClose | null>(null)
  const closeSingle = useCloseFlClashConnection()
  const closeAll = useCloseAllFlClashConnections()

  const confirm = useDialogSubmit(
    () => setPending(null),
    closeSingle.isPending || closeAll.isPending
  )

  const keyword = search.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (keyword === "") return connections
    return connections.filter((item) => {
      const haystack = [
        item.destination,
        item.process,
        item.rule,
        item.rulePayload,
        ...item.chains,
      ]
        .filter((part): part is string => Boolean(part))
        .join(" ")
        .toLowerCase()
      return haystack.includes(keyword)
    })
  }, [connections, keyword])

  const executeClose = async (): Promise<boolean> => {
    if (!pending) return false
    try {
      const result =
        pending.kind === "single"
          ? await closeSingle.mutateAsync(pending.connection.id)
          : await closeAll.mutateAsync()
      toast.success(result.message)
      return true
    } catch (error) {
      toast.error(describeError(error))
      return false
    }
  }

  return (
    <Card size="sm" className="min-w-0">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <CardTitle>活动连接（{total}）</CardTitle>
          <CardDescription>
            {sampledAt
              ? `采集于 ${new Date(sampledAt).toLocaleTimeString()}`
              : "尚无成功采集"}
            {truncated ? ` · 仅显示前 ${cap} 条` : ` · 最多读取 ${cap} 条`}
          </CardDescription>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={!controllerAvailable || total === 0 || confirm.busy}
          onClick={() => setPending({ kind: "all", total })}
        >
          <Trash2 aria-hidden="true" />
          断开全部
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <InputGroup className="max-w-sm">
          <InputGroupInput
            value={search}
            placeholder="过滤目标域名、进程、规则或出口链"
            aria-label="过滤活动连接"
            onChange={(event) => setSearch(event.target.value)}
          />
          {search === "" ? null : (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label="清除搜索"
                onClick={() => setSearch("")}
              >
                <X aria-hidden="true" />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>

        {filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {connections.length === 0
              ? "当前没有活动连接"
              : "没有匹配搜索条件的连接"}
          </p>
        ) : (
          <div className="grid gap-2">
            {filtered.map((connection) => (
              <Collapsible key={connection.id}>
                <CollapsibleTrigger
                  render={
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm hover:bg-muted/40"
                    >
                      <span className="min-w-0 flex-1 break-all">
                        {connection.destination ?? "未知目标"}
                      </span>
                      <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                        {connection.process ?? "未知进程"}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {connection.chains.at(0) ?? connection.rule ?? "未知"}
                      </span>
                    </button>
                  }
                />
                <CollapsibleContent>
                  <div className="space-y-1.5 border-t px-3 py-3 text-xs text-muted-foreground">
                    <p className="break-all">
                      来源：{connection.source ?? "未知"} ·{" "}
                      {connection.network ?? "未知协议"}
                    </p>
                    <p className="break-all">
                      进程：{connection.process ?? "未知"}
                    </p>
                    <p className="break-all">
                      代理链：{connection.chains.join(" → ") || "直连/未知"}
                    </p>
                    <p className="break-all">
                      规则：{connection.rule ?? "未知"}
                      {connection.rulePayload
                        ? ` · ${connection.rulePayload}`
                        : ""}
                    </p>
                    <p>
                      上传 {formatBytes(connection.upload)} · 下载{" "}
                      {formatBytes(connection.download)}
                    </p>
                    <p>开始时间：{connection.startedAt || "未知"}</p>
                    <div className="pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!controllerAvailable || confirm.busy}
                        onClick={() =>
                          setPending({ kind: "single", connection })
                        }
                      >
                        断开此连接
                      </Button>
                    </div>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            ))}
          </div>
        )}
      </CardContent>

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !confirm.busy) setPending(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.kind === "all"
                ? `断开全部 ${pending.total} 条活动连接？`
                : `断开连接「${pending?.connection.destination ?? "未知目标"}」？`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.kind === "all"
                ? "会立即中断当前通过 FlClash 的所有活跃连接（包含正在进行的下载、终端或长连接）；如果当前正通过代理访问本页，页面请求可能会短暂中断。"
                : `进程：${pending?.connection.process ?? "未知"}。断开后该连接会立即终止，客户端通常会按最新规则重新发起连接。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={confirm.busy}>取消</AlertDialogCancel>
            <ActionButton
              variant="destructive"
              busy={confirm.busy}
              busyLabel="断开中…"
              onClick={() => void confirm.submit(executeClose)}
            >
              {pending?.kind === "all" ? "确认断开全部" : "确认断开"}
            </ActionButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
