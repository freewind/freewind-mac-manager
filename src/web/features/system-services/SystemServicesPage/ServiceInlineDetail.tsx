import type { ServiceLogStream, SystemService } from "@shared/api-contract"
import { describeError, formatBytes, formatTimestamp } from "@shared/format"
import { Alert, AlertDescription, AlertTitle } from "@web/components/ui/alert"
import { Button } from "@web/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@web/components/ui/card"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@web/components/ui/input-group"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@web/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@web/components/ui/toggle-group"
import { useServiceLogsQuery } from "@web/features/system-services/queries"
import {
  domainShortLabel,
  formatIntervalHuman,
  formatUptime,
  fullCommandLine,
  plistFileName,
  policyBadges,
} from "@web/features/system-services/service-presentation"
import type { InspectorTab } from "@web/features/system-services/store"
import { ChevronUp, Copy, FolderOpen, RefreshCw, X } from "lucide-react"
import { useMemo, useState } from "react"
import { Badge } from "@/registry-reui/bases/base/reui/badge"
import { CodeBlock } from "@/registry-reui/bases/base/reui/code-block/code-block"

type Props = {
  service: SystemService
  tab: InspectorTab
  onTabChange: (tab: InspectorTab) => void
  onClose: () => void
  busy: boolean
  onReveal: (service: SystemService) => void
  onCopy: (text: string, what: string) => void
}

const FieldBlock = (props: {
  label: string
  value: string
  onCopy: () => void
  onReveal?: () => void
}) => (
  <div className="min-w-0 space-y-1">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">{props.label}</span>
      <div className="flex shrink-0 items-center gap-1">
        {props.onReveal ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={props.onReveal}
          >
            <FolderOpen aria-hidden="true" className="size-3" />
            Finder
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-xs"
          onClick={props.onCopy}
        >
          <Copy aria-hidden="true" className="size-3" />
          复制
        </Button>
      </div>
    </div>
    <p className="rounded-md border bg-background/80 px-2.5 py-2 font-mono text-xs break-all whitespace-pre-wrap">
      {props.value}
    </p>
  </div>
)

const ServiceLogsPane = (props: {
  service: SystemService
  active: boolean
  onCopy: (text: string, what: string) => void
}) => {
  const defaultStream: ServiceLogStream = props.service.stderrPath
    ? "stderr"
    : "stdout"
  const [stream, setStream] = useState<ServiceLogStream>(defaultStream)
  const [filter, setFilter] = useState("")

  const target = useMemo(
    () => ({
      label: props.service.label,
      domain: props.service.domain,
      fileName: plistFileName(props.service.filePath),
    }),
    [props.service.label, props.service.domain, props.service.filePath]
  )
  const query = useServiceLogsQuery(target, stream, props.active)
  const data = query.data

  const keyword = filter.trim().toLowerCase()
  const displayedContent = useMemo(() => {
    const raw = data?.content ?? ""
    if (keyword === "") return raw
    return raw
      .split("\n")
      .filter((line) => line.toLowerCase().includes(keyword))
      .join("\n")
  }, [data?.content, keyword])

  return (
    <div className="min-w-0 space-y-3 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          variant="outline"
          size="sm"
          value={[stream]}
          onValueChange={(values) => {
            const next = values[0] as ServiceLogStream | undefined
            if (next) setStream(next)
          }}
        >
          <ToggleGroupItem value="stderr">
            错误日志 (stderr)
            {props.service.stderrPath ? "" : " · 未配"}
          </ToggleGroupItem>
          <ToggleGroupItem value="stdout">
            标准输出 (stdout)
            {props.service.stdoutPath ? "" : " · 未配"}
          </ToggleGroupItem>
        </ToggleGroup>

        <div className="ml-auto flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            刷新
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!displayedContent}
            onClick={() => props.onCopy(displayedContent, "日志内容")}
          >
            <Copy aria-hidden="true" className="size-3.5" />
            复制
          </Button>
        </div>
      </div>

      {query.isError ? (
        <Alert variant="destructive">
          <AlertTitle>读取日志失败</AlertTitle>
          <AlertDescription>{describeError(query.error)}</AlertDescription>
        </Alert>
      ) : query.isLoading ? (
        <p className="text-xs text-muted-foreground">正在读取末尾日志…</p>
      ) : data && data.path === null ? (
        <div className="rounded-md border bg-background/60 p-4 text-xs text-muted-foreground">
          {`该服务的 plist 未配置 ${stream === "stderr" ? "StandardErrorPath" : "StandardOutPath"}，无法直接读取日志。`}
        </div>
      ) : data && !data.exists ? (
        <div className="space-y-1 rounded-md border bg-background/60 p-4 text-xs text-muted-foreground">
          <p>日志文件尚未生成或已被移除：</p>
          <p className="font-mono break-all">{data.path}</p>
        </div>
      ) : data ? (
        <>
          <p className="min-w-0 text-xs break-all text-muted-foreground">
            {`${data.path} · ${formatBytes(data.size)}${data.modified ? ` · 更新于 ${formatTimestamp(data.modified)}` : ""}${data.truncated ? " · 仅展示末尾 300 行" : ""}`}
          </p>
          <InputGroup>
            <InputGroupInput
              value={filter}
              placeholder="在当前日志中过滤关键词（如 error、timeout、EADDRINUSE）"
              aria-label="过滤日志关键词"
              onChange={(event) => setFilter(event.target.value)}
            />
            {filter === "" ? null : (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label="清除日志过滤"
                  onClick={() => setFilter("")}
                >
                  <X aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
          {displayedContent.trim() === "" ? (
            <p className="rounded-md border bg-background/60 p-4 text-xs text-muted-foreground">
              {keyword ? "没有匹配关键词的日志行" : "日志文件当前为空"}
            </p>
          ) : (
            <CodeBlock code={displayedContent} language="text" wrap />
          )}
        </>
      ) : null}
    </div>
  )
}

/** 行内正下方展开的服务详情面板（全程单列布局，替代右侧抽屉）。 */
export const ServiceInlineDetail = ({
  service,
  tab,
  onTabChange,
  onClose,
  busy,
  onReveal,
  onCopy,
}: Props) => {
  const uptime = formatUptime(service.startedAt)
  const envEntries = Object.entries(service.environment)
  const policies = policyBadges(service)

  return (
    <div className="min-w-0 border-l-2 border-primary/50 bg-muted/20 p-3 md:p-4">
      <div className="min-w-0 space-y-3">
        <Tabs
          value={tab}
          onValueChange={(next) => onTabChange(next as InspectorTab)}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="overview">概览</TabsTrigger>
              <TabsTrigger value="logs">
                日志
                {service.stderrPath || service.stdoutPath ? "" : "（未配）"}
              </TabsTrigger>
              <TabsTrigger value="plist">plist 原文</TabsTrigger>
            </TabsList>

            <Button size="sm" variant="ghost" onClick={onClose}>
              <ChevronUp aria-hidden="true" className="size-3.5" />
              收起
            </Button>
          </div>

          <TabsContent value="overview" className="space-y-3 pt-3">
            {/* 严格单列：运行摘要与策略 -> 启动命令与路径 -> 环境变量 */}
            <Card size="sm">
              <CardHeader>
                <CardTitle>运行摘要与策略</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline">
                    {`${domainShortLabel(service.domain)}域 · ${service.loaded ? "已加载" : "未加载"}`}
                  </Badge>
                  {service.requiresRoot ? (
                    <Badge variant="outline">系统只读（修改需 root）</Badge>
                  ) : null}
                  {service.pid !== null ? (
                    <Badge variant="outline" className="font-mono tabular-nums">
                      {`PID ${service.pid}${uptime ? ` · 已运行 ${uptime}` : ""}`}
                    </Badge>
                  ) : null}
                  {service.listeningPorts.map((port) => (
                    <Badge
                      key={port}
                      variant="secondary"
                      className="font-mono tabular-nums"
                    >
                      {`端口 :${port}`}
                    </Badge>
                  ))}
                  {policies.map((tag) => (
                    <Badge key={tag} variant="secondary">
                      {tag}
                    </Badge>
                  ))}
                  {service.processType ? (
                    <Badge variant="outline">
                      {`进程类型：${service.processType}`}
                    </Badge>
                  ) : null}
                  {service.throttleInterval !== null ? (
                    <Badge variant="outline">
                      {`重启节流：${service.throttleInterval}s`}
                    </Badge>
                  ) : null}
                  {service.startInterval !== null ? (
                    <Badge variant="outline">
                      {`周期：${formatIntervalHuman(service.startInterval)}`}
                    </Badge>
                  ) : null}
                </div>
                {service.lastExitCode !== null ? (
                  <p className="text-xs text-muted-foreground">
                    {`最近一次退出码：${service.lastExitCode}${service.lastExitCode === 0 ? "（正常退出）" : "（异常退出，可切到「日志」查看报错）"}`}
                  </p>
                ) : null}
              </CardContent>
            </Card>

            <Card size="sm">
              <CardHeader>
                <CardTitle>启动命令与文件位置</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <FieldBlock
                  label="启动命令"
                  value={fullCommandLine(service)}
                  onCopy={() => onCopy(fullCommandLine(service), "启动命令")}
                />
                {service.workingDirectory ? (
                  <FieldBlock
                    label="工作目录"
                    value={service.workingDirectory}
                    onCopy={() =>
                      onCopy(service.workingDirectory ?? "", "工作目录")
                    }
                  />
                ) : null}
                <FieldBlock
                  label="plist 文件"
                  value={service.filePath}
                  onCopy={() => onCopy(service.filePath, "plist 路径")}
                  onReveal={() => onReveal(service)}
                />
                {service.stderrPath ? (
                  <FieldBlock
                    label="错误日志路径（stderr）"
                    value={service.stderrPath}
                    onCopy={() =>
                      onCopy(service.stderrPath ?? "", "stderr 路径")
                    }
                  />
                ) : null}
                {service.stdoutPath &&
                service.stdoutPath !== service.stderrPath ? (
                  <FieldBlock
                    label="标准输出路径（stdout）"
                    value={service.stdoutPath}
                    onCopy={() =>
                      onCopy(service.stdoutPath ?? "", "stdout 路径")
                    }
                  />
                ) : null}
              </CardContent>
            </Card>

            {envEntries.length > 0 ? (
              <Card size="sm">
                <CardHeader>
                  <CardTitle>{`环境变量（${envEntries.length}）`}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {envEntries.map(([key, value]) => (
                    <div
                      key={key}
                      className="space-y-0.5 rounded-md border bg-background/80 px-2.5 py-1.5 font-mono text-xs"
                    >
                      <p className="font-medium text-foreground">{key}</p>
                      <p className="break-all text-muted-foreground">{value}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : null}
          </TabsContent>

          <TabsContent value="logs">
            <ServiceLogsPane
              key={service.filePath}
              service={service}
              active={tab === "logs"}
              onCopy={onCopy}
            />
          </TabsContent>

          <TabsContent value="plist" className="space-y-3 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs break-all text-muted-foreground">
                {service.filePath}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onReveal(service)}
                >
                  <FolderOpen aria-hidden="true" className="size-3.5" />
                  Finder
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onCopy(service.plist, "plist 原文")}
                >
                  <Copy aria-hidden="true" className="size-3.5" />
                  复制原文
                </Button>
              </div>
            </div>
            <CodeBlock code={service.plist} language="xml" wrap />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
