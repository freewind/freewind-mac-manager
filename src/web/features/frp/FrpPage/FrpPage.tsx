import type { FrpProxy, FrpProxyType } from "@shared/api-contract"
import { formatTimestamp } from "@shared/format"
import { ActionButton } from "@web/components/custom/ActionButton"
import { PageHeader } from "@web/components/custom/PageHeader"
import { Alert, AlertDescription, AlertTitle } from "@web/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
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
  CardAction,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@web/components/ui/dropdown-menu"
import { Field, FieldContent, FieldLabel } from "@web/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@web/components/ui/input-group"
import { Separator } from "@web/components/ui/separator"
import { ToggleGroup, ToggleGroupItem } from "@web/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@web/components/ui/tooltip"
import { useFrp } from "@web/features/frp/useFrp"
import { useEditProtection } from "@web/hooks/use-edit-protection"
import { useHistoryOverlay } from "@web/hooks/use-history-overlay"
import { useIsDesktop } from "@web/hooks/use-is-desktop"
import {
  CloudCheck,
  Copy,
  Link,
  Play,
  Plus,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  Trash2,
} from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/registry-reui/bases/base/reui/badge"
import { CodeBlock } from "@/registry-reui/bases/base/reui/code-block/code-block"
import { ProxyFormDialog } from "./ProxyFormDialog"
import { ProxyTable } from "./ProxyTable"

const TYPE_FILTERS: { key: "all" | FrpProxyType; label: string }[] = [
  { key: "all", label: "全部类型" },
  { key: "tcp", label: "TCP" },
  { key: "udp", label: "UDP" },
  { key: "http", label: "HTTP" },
  { key: "https", label: "HTTPS" },
]

const TYPE_FILTER_LABEL = (key: "all" | FrpProxyType): string =>
  TYPE_FILTERS.find((item) => item.key === key)?.label ?? "全部类型"

/**
 * 启动命令由服务端从 launchd plist 读出的可执行文件与 -c 配置路径还原，
 * 前端不补编造别处没有的参数；plist 里是否还有其它参数由后端决定。
 */
const launchCommandOf = (server: {
  binaryPath: string
  configPath: string
}): string => `${server.binaryPath} -c ${server.configPath}`

const InfoField = (props: { label: string; children: React.ReactNode }) => (
  <Field orientation="horizontal" className="gap-2 min-w-0">
    <FieldLabel className="w-24 shrink-0 text-muted-foreground lg:w-28">
      {props.label}
    </FieldLabel>
    <FieldContent className="text-xs min-w-0 overflow-x-auto whitespace-nowrap">
      {props.children}
    </FieldContent>
  </Field>
)

export const FrpPage = () => {
  const model = useFrp()
  const isDesktop = useIsDesktop()
  const [formOpen, setFormOpen] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [stopConfirmOpen, setStopConfirmOpen] = useState(false)
  const [editing, setEditing] = useState<FrpProxy | null>(null)
  const [pendingDelete, setPendingDelete] = useState<FrpProxy | null>(null)
  // 服务端详情与配置预览默认收起：首屏留给隧道列表
  const [serverOpen, setServerOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  useEditProtection(model.dirty || formOpen)

  useHistoryOverlay(
    formOpen || pendingDelete !== null || discardOpen || stopConfirmOpen,
    () => {
      setDiscardOpen(false)
      setStopConfirmOpen(false)
      setFormOpen(false)
      setEditing(null)
      setPendingDelete(null)
    }
  )

  const server = model.server
  const launchCommand = server ? launchCommandOf(server) : ""

  const confirmStopService = async (): Promise<void> => {
    const ok = await model.controlService("stop")
    if (ok) setStopConfirmOpen(false)
  }

  const openCreate = () => {
    if (model.saving) return
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (proxy: FrpProxy) => {
    if (model.saving) return
    setEditing(proxy)
    setFormOpen(true)
  }

  const copyToml = async () => {
    try {
      await navigator.clipboard.writeText(model.toml)
      toast.success("已复制 frpc 配置内容")
    } catch {
      toast.error("复制失败：浏览器拒绝了剪贴板访问")
    }
  }

  /** 启动命令是服务级的（所有隧道共用一份 frpc 配置），复制入口只有这一处。 */
  const copyLaunchCommand = async () => {
    try {
      await navigator.clipboard.writeText(launchCommand)
      toast.success("已复制 frpc 启动命令")
    } catch {
      toast.error("复制失败：浏览器拒绝了剪贴板访问")
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex flex-col gap-3 border-b px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link className="size-4" />
          <PageHeader title="FRP 内网穿透" loading={model.isLoading} />
          {server ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {server.serverAddr}:{server.serverPort}
              <Badge
                variant={server.state === "running" ? "secondary" : "outline"}
              >
                {server.state === "running" ? "运行中" : "已停止"}
              </Badge>
            </span>
          ) : null}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={model.saving}
              onClick={openCreate}
            >
              <Plus />
              新增隧道
            </Button>
            <ActionButton
              variant="outline"
              size="sm"
              busy={model.probing}
              busyLabel="探测中…"
              onClick={() => void model.probeAll()}
            >
              <Radar />
              探测全部
            </ActionButton>
            {server ? (
              server.state === "running" ? (
                <>
                  <ActionButton
                    variant="outline"
                    size="sm"
                    busy={model.serviceBusy}
                    busyLabel="处理中…"
                    disabled={model.saving}
                    onClick={() => void model.controlService("restart")}
                  >
                    <RotateCcw />
                    重启服务
                  </ActionButton>
                  <ActionButton
                    variant="outline"
                    size="sm"
                    className="text-destructive"
                    busy={model.serviceBusy}
                    busyLabel="停止中…"
                    disabled={model.saving}
                    onClick={() => setStopConfirmOpen(true)}
                  >
                    <Square />
                    停止服务
                  </ActionButton>
                </>
              ) : (
                <ActionButton
                  variant="outline"
                  size="sm"
                  busy={model.serviceBusy}
                  busyLabel="启动中…"
                  disabled={model.saving}
                  onClick={() => void model.controlService("start")}
                >
                  <Play />
                  启动服务
                </ActionButton>
              )
            ) : null}
            <ActionButton
              variant="outline"
              size="sm"
              busy={model.isFetching}
              busyLabel="读取中…"
              onClick={model.refresh}
              disabled={model.saving}
            >
              <RefreshCw />
              重新读取
            </ActionButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <InputGroup className="w-full md:w-80">
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              value={model.search}
              onChange={(event) => model.setSearch(event.target.value)}
              placeholder="搜索隧道名、本地或远程端口"
            />
          </InputGroup>
          {isDesktop ? (
            <ToggleGroup
              value={[model.typeFilter]}
              onValueChange={(values) =>
                model.setTypeFilter(
                  (values[0] ?? "all") as "all" | FrpProxyType
                )
              }
            >
              {TYPE_FILTERS.map((item) => (
                <ToggleGroupItem key={item.key} value={item.key}>
                  {item.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`类型筛选：${TYPE_FILTER_LABEL(model.typeFilter)}`}
                  >
                    类型：{TYPE_FILTER_LABEL(model.typeFilter)}
                  </Button>
                }
              />
              <DropdownMenuContent align="start">
                {TYPE_FILTERS.map((item) => (
                  <DropdownMenuItem
                    key={item.key}
                    onClick={() => model.setTypeFilter(item.key)}
                  >
                    {item.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <span className="text-xs text-muted-foreground">
            显示 {model.visibleProxies.length} / {model.summary.total} 条
          </span>
          {model.dirty ? (
            <Badge variant="outline" className="text-amber-600">
              有未保存的改动
            </Badge>
          ) : model.hasConfig ? (
            <Badge variant="outline">已保存</Badge>
          ) : (
            <Badge variant="outline" className="text-muted-foreground">
              配置未读到
            </Badge>
          )}
        </div>
      </header>

      <div className="min-h-0 min-w-0 flex-1 overflow-auto">
        <div className="flex flex-col gap-4 p-4">
          {model.error ? (
            <Alert variant="destructive">
              <AlertTitle>读取 frpc 配置失败</AlertTitle>
              <AlertDescription>{model.error}</AlertDescription>
            </Alert>
          ) : null}
          {server ? (
            <Collapsible open={serverOpen} onOpenChange={setServerOpen}>
              <Card className="gap-0 py-0">
                <CardHeader className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-sm">服务端</CardTitle>
                    <span className="font-mono text-xs">
                      {server.serverAddr}:{server.serverPort}
                    </span>
                    <Badge
                      variant={
                        server.state === "running" ? "secondary" : "destructive"
                      }
                    >
                      {server.state === "running" ? <Play /> : <Square />}
                      {server.state === "running" ? "运行中" : "已停止"}
                    </Badge>
                    {/* 启动命令常驻折叠首行：收起后也能一眼看到并复制 */}
                    <span className="flex min-w-0 items-center gap-1">
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <span className="min-w-0 truncate font-mono text-xs">
                              {launchCommand}
                            </span>
                          }
                        />
                        <TooltipContent className="max-w-lg break-all">
                          {launchCommand}
                        </TooltipContent>
                      </Tooltip>
                      <Button
                        aria-label="复制 frpc 启动命令"
                        className="shrink-0"
                        onClick={() => void copyLaunchCommand()}
                        size="icon-xs"
                        variant="ghost"
                      >
                        <Copy />
                      </Button>
                    </span>
                    <CollapsibleTrigger
                      render={
                        <Button variant="outline" size="sm" className="ml-auto">
                          {serverOpen ? "收起服务端详情" : "展开服务端详情"}
                        </Button>
                      }
                    />
                  </div>
                </CardHeader>
                <CollapsibleContent>
                  <CardContent className="grid grid-cols-1 gap-x-6 gap-y-3 border-t px-4 py-3 lg:grid-cols-2">
                    <InfoField label="服务地址">
                      <span className="font-mono">
                        {server.serverAddr}:{server.serverPort}
                      </span>
                    </InfoField>
                    <InfoField label="鉴权方式">
                      {server.authMethod} /{" "}
                      <span className="font-mono">******</span>
                    </InfoField>
                    <InfoField label="配置文件">
                      <span className="font-mono">{server.configPath}</span>
                    </InfoField>
                    <InfoField label="frpc 路径">
                      <span className="font-mono">{server.binaryPath}</span>
                    </InfoField>
                    <InfoField label="launchd">
                      <span className="font-mono">{server.launchdLabel}</span>
                    </InfoField>
                    <InfoField label="PID">
                      {server.pid === null ? "—" : server.pid}
                    </InfoField>
                    <InfoField label="启动时间">
                      {server.startedAt === null
                        ? "—"
                        : formatTimestamp(server.startedAt)}
                    </InfoField>
                    <InfoField label="探测结果">
                      可达 {model.summary.reachable} · 不可达{" "}
                      {model.summary.unreachable}
                    </InfoField>
                  </CardContent>
                </CollapsibleContent>
              </Card>
            </Collapsible>
          ) : null}

          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="px-4 py-3">
              <CardTitle className="text-sm">隧道列表</CardTitle>
              <CardDescription>
                每条隧道把本机端口映射到公网远程端口
              </CardDescription>
              <p className="text-xs text-muted-foreground md:hidden">
                手机上可左右滑动查看远程端口与操作
              </p>
            </CardHeader>
            <Separator />
            <ProxyTable
              model={model}
              onEdit={openEdit}
              onDelete={setPendingDelete}
            />
          </Card>

          <Collapsible open={previewOpen} onOpenChange={setPreviewOpen}>
            <Card className="gap-0 overflow-hidden py-0">
              <CardHeader className="px-4 py-3">
                <CardTitle className="text-sm">frpc 配置预览</CardTitle>
                <CardDescription>
                  保存时写入 {server?.configPath ?? "配置文件"}
                </CardDescription>
                <CardAction className="flex items-center gap-1.5">
                  <Button variant="outline" size="xs" onClick={copyToml}>
                    <Copy />
                    复制
                  </Button>
                  <CollapsibleTrigger
                    render={
                      <Button variant="outline" size="sm">
                        {previewOpen ? "收起预览" : "打开预览"}
                      </Button>
                    }
                  />
                </CardAction>
              </CardHeader>
              <CollapsibleContent>
                <Separator />
                <section
                  aria-label="frpc 配置预览"
                  className="max-h-72 min-w-0 overflow-auto"
                >
                  <CodeBlock code={model.toml} language="toml" />
                </section>
              </CollapsibleContent>
            </Card>
          </Collapsible>
        </div>
      </div>

      {/* 保存入口常驻：长列表滚动时也一直可见 */}
      <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
        {model.dirty ? (
          <Badge variant="outline" className="text-amber-600">
            有未保存的改动
          </Badge>
        ) : (
          <Badge variant="outline">已保存</Badge>
        )}
        {model.dirty ? (
          <Button
            variant="outline"
            size="sm"
            disabled={model.saving}
            onClick={() => setDiscardOpen(true)}
          >
            放弃草稿
          </Button>
        ) : null}
        <ActionButton
          className="ml-auto"
          busy={model.saving}
          busyLabel="保存中…"
          disabled={!model.dirty || formOpen || pendingDelete !== null}
          onClick={model.save}
        >
          <CloudCheck />
          保存
        </ActionButton>
      </div>

      {formOpen ? (
        <ProxyFormDialog
          key={editing?.name ?? "__new__"}
          onOpenChange={setFormOpen}
          editing={editing}
          existingNames={model.existingNames}
          onSubmit={(proxy) => {
            if (editing) {
              model.update(editing.name, proxy)
            } else {
              model.create(proxy)
            }
          }}
        />
      ) : null}

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>放弃未保存的 FRP 改动？</AlertDialogTitle>
            <AlertDialogDescription>
              重新读取磁盘配置，当前草稿将丢弃；读取失败则保留草稿。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>保留草稿</AlertDialogCancel>
            <AlertDialogAction onClick={() => void model.discardDraft()}>
              放弃并重新读取
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              删除隧道 {pendingDelete?.name}？
            </AlertDialogTitle>
            <AlertDialogDescription>
              删除后该映射从配置中移除；需保存并重载 frpc
              才会生效，删除不可恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (pendingDelete) model.remove(pendingDelete.name)
                setPendingDelete(null)
              }}
            >
              <Trash2 />
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={stopConfirmOpen} onOpenChange={setStopConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>停止 FRP 服务？</AlertDialogTitle>
            <AlertDialogDescription>
              将停止服务 {server?.launchdLabel}
              ，所有通过 frpc 映射的公网隧道会立即中断，直到再次启动。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={model.serviceBusy}>
              取消
            </AlertDialogCancel>
            <ActionButton
              variant="destructive"
              busy={model.serviceBusy}
              busyLabel="停止中…"
              onClick={() => void confirmStopService()}
            >
              停止服务
            </ActionButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
