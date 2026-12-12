import type { SystemService } from "@shared/api-contract"
import { ActionButton } from "@web/components/custom/ActionButton"
import { PageHeader } from "@web/components/custom/PageHeader"
import { Alert, AlertDescription, AlertTitle } from "@web/components/ui/alert"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@web/components/ui/alert-dialog"
import { Badge } from "@web/components/ui/badge"
import { Button } from "@web/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@web/components/ui/dropdown-menu"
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@web/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@web/components/ui/toggle-group"
import type { ServiceAction } from "@web/features/system-services/actions"
import {
  commandSummary,
  formatUptime,
  hasAnyLogFile,
  isPersonalService,
  plistFileName,
  policyBadges,
  shortServiceName,
} from "@web/features/system-services/service-presentation"
import type {
  ScopeFilter,
  ServiceSortBy,
  StateFilter,
} from "@web/features/system-services/store"
import { useSystemServices } from "@web/features/system-services/useSystemServices"
import { useDialogSubmit } from "@web/hooks/use-dialog-submit"
import {
  ChevronDown,
  ChevronRight,
  FileText,
  FolderOpen,
  MoreHorizontal,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Shield,
  Square,
  Trash2,
  X,
} from "lucide-react"
import { Fragment } from "react"
import { ServiceInlineDetail } from "./ServiceInlineDetail"

const STATE_META: Record<
  SystemService["state"],
  { label: string; dot: string; text: string }
> = {
  running: {
    label: "运行中",
    dot: "bg-emerald-500",
    text: "text-emerald-700 dark:text-emerald-400",
  },
  failed: {
    label: "异常",
    dot: "bg-red-500",
    text: "text-red-700 dark:text-red-400",
  },
  stopped: {
    label: "已停止",
    dot: "bg-zinc-400",
    text: "text-muted-foreground",
  },
  disabled: {
    label: "已禁用",
    dot: "bg-amber-500",
    text: "text-amber-700 dark:text-amber-400",
  },
}

const CONFIRM_COPY: Record<
  ServiceAction,
  { title: string; description: string; confirmLabel: string; danger: boolean }
> = {
  start: {
    title: "启动服务",
    description: "将立即通过 launchctl 启动该服务。",
    confirmLabel: "确认启动",
    danger: false,
  },
  stop: {
    title: "停止服务",
    description:
      "将终止当前运行的进程。若该服务开启了「崩溃保活（KeepAlive）」，launchd 可能会自动再次拉起。",
    confirmLabel: "确认停止",
    danger: true,
  },
  restart: {
    title: "重启服务",
    description:
      "会中断该服务当前进程并立即重新拉起（若正在使用该服务提供的网页或代理，连接会短暂中断）。",
    confirmLabel: "确认重启",
    danger: false,
  },
  load: {
    title: "重新加载服务",
    description: "将重新读取 plist 并启动服务。",
    confirmLabel: "确认加载",
    danger: false,
  },
  unload: {
    title: "卸载并移到废纸篓",
    description:
      "会先从 launchd 卸载该服务，再把它的 plist 文件移入系统废纸篓。此操作会影响开机自启，请确认目标无误。",
    confirmLabel: "确认卸载",
    danger: true,
  },
  trash: {
    title: "移入回收站",
    description:
      "仅将该 plist 文件移入系统回收站，不执行 launchctl 停止或卸载操作。",
    confirmLabel: "确认移入回收站",
    danger: true,
  },
  disable: {
    title: "禁用服务",
    description: "会标记该服务为禁用，下次开机将不再自动启动。",
    confirmLabel: "确认禁用",
    danger: true,
  },
  enable: {
    title: "启用服务",
    description: "会恢复该服务的开机自启状态。",
    confirmLabel: "确认启用",
    danger: false,
  },
}

const SORT_LABELS: Record<ServiceSortBy, string> = {
  smart: "推荐排序（异常/自建优先）",
  name: "按名称排序",
  state: "按状态排序",
}

const ServiceRowActions = (props: {
  service: SystemService
  fileName: string
  busy: boolean
  onAction: (action: ServiceAction, service: SystemService) => void
  onReveal: (service: SystemService) => void
}) => {
  const { service, fileName, busy, onAction, onReveal } = props
  const displayName = shortServiceName(service.label)

  return (
    <>
      {!service.requiresRoot && service.state === "running" ? (
        <>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            aria-label={`重启 ${displayName}`}
            onClick={(event) => {
              event.stopPropagation()
              onAction("restart", service)
            }}
          >
            <RotateCw aria-hidden="true" className="size-3.5" />
            重启
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            aria-label={`停止 ${displayName}`}
            onClick={(event) => {
              event.stopPropagation()
              onAction("stop", service)
            }}
          >
            <Square aria-hidden="true" className="size-3.5" />
            停止
          </Button>
        </>
      ) : !service.requiresRoot ? (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          aria-label={`启动 ${displayName}`}
          onClick={(event) => {
            event.stopPropagation()
            onAction(service.loaded ? "start" : "load", service)
          }}
        >
          <Play aria-hidden="true" className="size-3.5" />
          启动
        </Button>
      ) : null}

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              aria-label={`更多操作：${fileName}`}
              onClick={(event) => event.stopPropagation()}
            >
              <MoreHorizontal aria-hidden="true" className="size-4" />
            </Button>
          }
        />
        <DropdownMenuContent
          align="end"
          onClick={(event) => event.stopPropagation()}
        >
          <DropdownMenuItem onClick={() => onReveal(service)}>
            <FolderOpen aria-hidden="true" className="size-3.5" />
            Finder 显示
          </DropdownMenuItem>
          {service.requiresRoot ? null : (
            <>
              <DropdownMenuItem
                onClick={() =>
                  onAction(service.disabled ? "enable" : "disable", service)
                }
              >
                <Power aria-hidden="true" className="size-3.5" />
                {service.disabled ? "启用开机自启" : "禁用开机自启"}
              </DropdownMenuItem>
              {service.loaded ? (
                <DropdownMenuItem onClick={() => onAction("load", service)}>
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                  重新加载 plist
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => onAction("unload", service)}
              >
                <Trash2 aria-hidden="true" className="size-3.5" />
                卸载
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => onAction("trash", service)}
              >
                <Trash2 aria-hidden="true" className="size-3.5" />
                移入回收站
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}

export const SystemServicesPage = () => {
  const model = useSystemServices()
  const confirm = useDialogSubmit(model.cancelPending, model.isPending)

  const statePills: { key: StateFilter; label: string; count: number }[] = [
    { key: "all", label: "全部", count: model.stats.total },
    { key: "failed", label: "异常", count: model.stats.failed },
    { key: "running", label: "运行中", count: model.stats.running },
    { key: "stopped", label: "已停止", count: model.stats.stopped },
    { key: "disabled", label: "已禁用", count: model.stats.disabled },
  ]

  const scopePills: { key: ScopeFilter; label: string; count: number }[] = [
    { key: "all", label: "全部归属", count: model.stats.total },
    { key: "mine", label: "我的服务", count: model.stats.mine },
    { key: "writable", label: "可操作", count: model.stats.writable },
    { key: "system", label: "系统只读", count: model.stats.system },
  ]

  const pendingCopy = model.pending ? CONFIRM_COPY[model.pending.action] : null

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="space-y-3 border-b px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <PageHeader title="系统服务" loading={model.isLoading} />
          <span className="text-xs text-muted-foreground">
            {`显示 ${model.filtered.length} / ${model.stats.total} 个 launchd 服务`}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            disabled={model.isFetching}
            onClick={model.refresh}
          >
            <RefreshCw aria-hidden="true" />
            刷新
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            variant="outline"
            size="sm"
            className="flex-wrap"
            value={[model.stateFilter]}
            onValueChange={(values) => {
              const next = values[0] as StateFilter | undefined
              if (next) model.setStateFilter(next)
            }}
          >
            {statePills.map((item) => (
              <ToggleGroupItem
                key={item.key}
                value={item.key}
                className={
                  item.key === "failed" && item.count > 0
                    ? "text-red-600 dark:text-red-400"
                    : undefined
                }
              >
                {`${item.label} ${item.count}`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <ToggleGroup
            variant="outline"
            size="sm"
            className="flex-wrap"
            value={[model.scopeFilter]}
            onValueChange={(values) => {
              const next = values[0] as ScopeFilter | undefined
              if (next) model.setScopeFilter(next)
            }}
          >
            {scopePills.map((item) => (
              <ToggleGroupItem key={item.key} value={item.key}>
                {`${item.label} ${item.count}`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <InputGroup className="min-w-[200px] flex-1 sm:max-w-sm">
            <InputGroupInput
              value={model.keyword}
              placeholder="搜索服务名、命令、端口或路径…"
              aria-label="搜索系统服务"
              onChange={(event) => model.setKeyword(event.target.value)}
            />
            {model.keyword === "" ? null : (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label="清除搜索"
                  onClick={() => model.setKeyword("")}
                >
                  <X aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>

          <Select
            value={model.sortBy}
            onValueChange={(next) => {
              if (next) model.setSortBy(next as ServiceSortBy)
            }}
          >
            <SelectTrigger aria-label="服务排序方式" className="w-full sm:w-56">
              <SelectValue>{SORT_LABELS[model.sortBy]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SORT_LABELS) as ServiceSortBy[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {SORT_LABELS[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </header>

      <div className="min-h-0 min-w-0 flex-1 overflow-auto p-4">
        {model.error ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>读取系统服务失败</AlertTitle>
            <AlertDescription>{model.error}</AlertDescription>
          </Alert>
        ) : null}

        {model.skipped.length > 0 ? (
          <Alert className="mb-4">
            <AlertTitle>{`有 ${model.skipped.length} 个 plist 未能解析`}</AlertTitle>
            <AlertDescription className="text-xs">
              {model.skipped
                .slice(0, 3)
                .map((item) => `${item.path}（${item.reason}）`)
                .join("；")}
            </AlertDescription>
          </Alert>
        ) : null}

        {model.isLoading ? (
          <p className="text-sm text-muted-foreground">
            正在扫描 launchd 服务与运行状态…
          </p>
        ) : model.filtered.length === 0 ? (
          <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
            没有符合当前筛选条件的服务
          </div>
        ) : (
          <>
            {/* 桌面端：全宽信息表格；每个 plist 单独占一行，点击行直接在正下方展开详情 */}
            <div className="hidden rounded-lg border md:block">
              <Table className="min-w-[760px] table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[27%]">服务 / plist 文件</TableHead>
                    <TableHead className="w-[15%]">状态</TableHead>
                    <TableHead className="w-[14%]">运行方式</TableHead>
                    <TableHead className="w-[18%]">执行内容</TableHead>
                    <TableHead className="w-[10%]">端口 / 日志</TableHead>
                    <TableHead className="w-[16%] text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {model.filtered.map((service) => {
                    const state = STATE_META[service.state]
                    const uptime = formatUptime(service.startedAt)
                    const policies = policyBadges(service)
                    const cmd = commandSummary(service)
                    const hasLogs = hasAnyLogFile(service)
                    const mine = isPersonalService(service)
                    const duplicateCount = model.duplicateCountOf(service)
                    const fileName = plistFileName(service.filePath)
                    const showFileName =
                      duplicateCount > 1 ||
                      fileName !== `${service.label}.plist`
                    const expanded =
                      model.inspected?.filePath === service.filePath
                    const target = {
                      filePath: service.filePath,
                      label: service.label,
                      domain: service.domain,
                    }

                    return (
                      <Fragment key={service.filePath}>
                        <TableRow
                          data-state={expanded ? "selected" : undefined}
                          className="cursor-pointer"
                          onClick={() => model.toggleInspector(target)}
                        >
                          <TableCell className="align-top">
                            <div className="flex min-w-0 items-start gap-1.5">
                              <span className="mt-0.5 shrink-0 text-muted-foreground">
                                {expanded ? (
                                  <ChevronDown
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                ) : (
                                  <ChevronRight
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                )}
                              </span>
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-expanded={expanded}
                                    className="truncate text-left text-sm font-medium hover:underline"
                                    onClick={(event) => {
                                      event.stopPropagation()
                                      model.toggleInspector(target)
                                    }}
                                  >
                                    {shortServiceName(service.label)}
                                  </button>
                                  {mine ? (
                                    <Badge
                                      variant="secondary"
                                      className="shrink-0 text-[10px]"
                                    >
                                      自建
                                    </Badge>
                                  ) : null}
                                  {duplicateCount > 1 ? (
                                    <Badge
                                      variant="outline"
                                      className="shrink-0 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-400"
                                    >
                                      重复
                                    </Badge>
                                  ) : null}
                                  {service.requiresRoot ? (
                                    <Badge
                                      variant="outline"
                                      className="shrink-0 gap-0.5 text-[10px]"
                                    >
                                      <Shield
                                        aria-hidden="true"
                                        className="size-2.5"
                                      />
                                      只读
                                    </Badge>
                                  ) : null}
                                </div>
                                <p className="truncate font-mono text-[11px] text-muted-foreground">
                                  {service.label}
                                </p>
                                {showFileName ? (
                                  <p
                                    title={service.filePath}
                                    className="truncate font-mono text-[11px] text-amber-700 dark:text-amber-400"
                                  >
                                    {`文件：${fileName}`}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          </TableCell>

                          <TableCell className="align-top">
                            <div className="space-y-0.5">
                              <span
                                className={`inline-flex items-center gap-1.5 text-xs font-medium ${state.text}`}
                              >
                                <span
                                  className={`size-1.5 shrink-0 rounded-full ${state.dot}`}
                                />
                                {state.label}
                                {uptime ? ` · ${uptime}` : ""}
                              </span>
                              <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                {service.pid !== null
                                  ? `PID ${service.pid}`
                                  : service.lastExitCode !== null &&
                                      service.lastExitCode !== 0
                                    ? `exit ${service.lastExitCode}`
                                    : service.loaded
                                      ? "已加载"
                                      : "未加载"}
                              </p>
                            </div>
                          </TableCell>

                          <TableCell className="align-top">
                            <div className="flex flex-wrap gap-1">
                              {policies.map((tag) => (
                                <Badge
                                  key={tag}
                                  variant="secondary"
                                  className="text-[11px] font-normal"
                                >
                                  {tag}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>

                          <TableCell className="align-top">
                            <p
                              title={cmd}
                              className="truncate font-mono text-xs text-muted-foreground"
                            >
                              {cmd}
                            </p>
                          </TableCell>

                          <TableCell className="align-top">
                            <div className="flex flex-wrap items-center gap-1">
                              {service.listeningPorts.map((port) => (
                                <Badge
                                  key={port}
                                  variant="outline"
                                  className="font-mono text-[11px] tabular-nums"
                                >
                                  {`:${port}`}
                                </Badge>
                              ))}
                              {hasLogs ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 px-1.5 text-xs"
                                  aria-label={`查看 ${shortServiceName(service.label)} 日志`}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    model.openInspector(target, "logs")
                                  }}
                                >
                                  <FileText
                                    aria-hidden="true"
                                    className="size-3"
                                  />
                                  日志
                                </Button>
                              ) : service.listeningPorts.length === 0 ? (
                                <span className="text-xs text-muted-foreground">
                                  —
                                </span>
                              ) : null}
                            </div>
                          </TableCell>

                          <TableCell className="align-top text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <ServiceRowActions
                                service={service}
                                fileName={fileName}
                                busy={model.isPending}
                                onAction={model.requestAction}
                                onReveal={model.reveal}
                              />
                            </div>
                          </TableCell>
                        </TableRow>

                        {expanded ? (
                          <TableRow className="bg-transparent hover:bg-transparent">
                            <TableCell
                              colSpan={6}
                              className="p-0 whitespace-normal"
                            >
                              <ServiceInlineDetail
                                service={service}
                                tab={model.inspected?.tab ?? "overview"}
                                onTabChange={model.setInspectorTab}
                                onClose={model.closeInspector}
                                busy={model.isPending}
                                onReveal={model.reveal}
                                onCopy={model.copy}
                              />
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </Fragment>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            {/* 手机端：单列卡片，点击卡片直接在底部向下展开单列详情 */}
            <div className="space-y-2.5 md:hidden">
              {model.filtered.map((service) => {
                const state = STATE_META[service.state]
                const uptime = formatUptime(service.startedAt)
                const policies = policyBadges(service)
                const cmd = commandSummary(service)
                const hasLogs = hasAnyLogFile(service)
                const duplicateCount = model.duplicateCountOf(service)
                const fileName = plistFileName(service.filePath)
                const showFileName =
                  duplicateCount > 1 || fileName !== `${service.label}.plist`
                const expanded = model.inspected?.filePath === service.filePath
                const target = {
                  filePath: service.filePath,
                  label: service.label,
                  domain: service.domain,
                }

                return (
                  <div
                    key={service.filePath}
                    className="overflow-hidden rounded-lg border"
                  >
                    <div className="space-y-2 p-3">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        className="block w-full space-y-1.5 text-left"
                        onClick={() => model.toggleInspector(target)}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1 text-sm font-medium">
                            {expanded ? (
                              <ChevronDown
                                aria-hidden="true"
                                className="size-4 shrink-0 text-muted-foreground"
                              />
                            ) : (
                              <ChevronRight
                                aria-hidden="true"
                                className="size-4 shrink-0 text-muted-foreground"
                              />
                            )}
                            <span className="truncate">
                              {shortServiceName(service.label)}
                            </span>
                          </span>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${state.text}`}
                          >
                            <span
                              className={`size-1.5 rounded-full ${state.dot}`}
                            />
                            {state.label}
                          </span>
                        </div>

                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {`${service.label}${uptime ? ` · ${uptime}` : ""}${service.pid !== null ? ` · PID ${service.pid}` : ""}`}
                        </p>

                        {showFileName ? (
                          <p className="truncate font-mono text-[11px] text-amber-700 dark:text-amber-400">
                            {`文件：${fileName}`}
                          </p>
                        ) : null}

                        <p className="truncate font-mono text-xs text-muted-foreground">
                          {cmd}
                        </p>

                        <div className="flex flex-wrap gap-1">
                          {isPersonalService(service) ? (
                            <Badge variant="secondary" className="text-[10px]">
                              自建
                            </Badge>
                          ) : null}
                          {duplicateCount > 1 ? (
                            <Badge
                              variant="outline"
                              className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-400"
                            >
                              重复
                            </Badge>
                          ) : null}
                          {service.requiresRoot ? (
                            <Badge variant="outline" className="text-[10px]">
                              系统只读
                            </Badge>
                          ) : null}
                          {policies.map((tag) => (
                            <Badge
                              key={tag}
                              variant="outline"
                              className="text-[10px] font-normal"
                            >
                              {tag}
                            </Badge>
                          ))}
                          {service.listeningPorts.map((port) => (
                            <Badge
                              key={port}
                              variant="secondary"
                              className="font-mono text-[10px]"
                            >
                              {`:${port}`}
                            </Badge>
                          ))}
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5 border-t pt-2">
                        <ServiceRowActions
                          service={service}
                          fileName={fileName}
                          busy={model.isPending}
                          onAction={model.requestAction}
                          onReveal={model.reveal}
                        />
                        {hasLogs ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => model.openInspector(target, "logs")}
                          >
                            <FileText aria-hidden="true" className="size-3.5" />
                            日志
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ml-auto"
                          onClick={() => model.toggleInspector(target)}
                        >
                          {expanded ? "收起" : "详情"}
                        </Button>
                      </div>
                    </div>

                    {expanded ? (
                      <div className="border-t">
                        <ServiceInlineDetail
                          service={service}
                          tab={model.inspected?.tab ?? "overview"}
                          onTabChange={model.setInspectorTab}
                          onClose={model.closeInspector}
                          busy={model.isPending}
                          onReveal={model.reveal}
                          onCopy={model.copy}
                        />
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

      <AlertDialog
        open={model.pending !== null}
        onOpenChange={(open) => {
          if (!open && !confirm.busy) model.cancelPending()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingCopy && model.pending
                ? `${pendingCopy.title}「${shortServiceName(model.pending.label)}」？`
                : ""}
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-1.5">
              <span className="block">{pendingCopy?.description ?? ""}</span>
              {model.pending ? (
                <span className="block font-mono text-xs break-all">
                  {model.pending.action === "unload" ||
                  model.pending.action === "trash"
                    ? model.pending.filePath
                    : `${model.pending.label} (${plistFileName(model.pending.filePath)})`}
                </span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={confirm.busy}>取消</AlertDialogCancel>
            <ActionButton
              variant={pendingCopy?.danger ? "destructive" : "default"}
              busy={confirm.busy}
              busyLabel="执行中…"
              onClick={() => void confirm.submit(model.confirmPending)}
            >
              {pendingCopy?.confirmLabel ?? "确认"}
            </ActionButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
