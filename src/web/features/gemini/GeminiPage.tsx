import type {
  GeminiConfigFileEntry,
  GeminiExportFormat,
  GeminiOverviewResponse,
  GeminiSessionSource,
} from "@shared/api-contract"
import { describeError, formatBytes } from "@shared/format"
import { PageHeader } from "@web/components/custom/PageHeader"
import { Badge } from "@web/components/ui/badge"
import { Button } from "@web/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@web/components/ui/card"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@web/components/ui/input-group"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@web/components/ui/tabs"
import { Textarea } from "@web/components/ui/textarea"
import { useIsDesktop } from "@web/hooks/use-is-desktop"
import {
  Download,
  FileText,
  Folder,
  FolderCog,
  Lock,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Terminal,
} from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import {
  useExportGeminiSession,
  useGeminiFile,
  useGeminiOverview,
  useGeminiSessions,
  useSaveGeminiFile,
} from "./queries"

type GeminiTab = "config" | GeminiSessionSource

const triggerTextDownload = (
  filename: string,
  mimeType: string,
  content: string
): void => {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

const formatWorkspace = (uris: string[]): string =>
  uris.map((uri) => uri.replace(/^file:\/\//, "")).join(", ")

const ConfigTabPanel = ({
  overview,
  isLoading,
}: {
  overview: GeminiOverviewResponse | undefined
  isLoading: boolean
}) => {
  const files = overview?.files ?? []
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [draftContent, setDraftContent] = useState<string | null>(null)

  const defaultPath =
    files.find((item) => item.relativePath === "GEMINI.md")?.relativePath ??
    files.find((item) => item.relativePath === "settings.json")?.relativePath ??
    files[0]?.relativePath ??
    null
  const activePath =
    selectedPath && files.some((item) => item.relativePath === selectedPath)
      ? selectedPath
      : defaultPath

  const fileQuery = useGeminiFile(activePath)
  const saveMutation = useSaveGeminiFile()
  const loadedFile = fileQuery.data
  const editorValue = draftContent ?? loadedFile?.content ?? ""
  const isDirty =
    draftContent !== null &&
    loadedFile !== undefined &&
    draftContent !== loadedFile.content

  const selectFile = (entry: GeminiConfigFileEntry): void => {
    setSelectedPath(entry.relativePath)
    setDraftContent(null)
  }

  const handleSaveFile = async (): Promise<void> => {
    if (!loadedFile?.editable || draftContent === null) return
    try {
      await saveMutation.mutateAsync({
        relativePath: loadedFile.relativePath,
        content: draftContent,
      })
      setDraftContent(null)
      toast.success(`已保存 ${loadedFile.relativePath}`)
    } catch (error) {
      toast.error(describeError(error))
    }
  }

  return (
    <Card className="flex min-h-0 flex-1 flex-col">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-base">配置目录与文件</CardTitle>
            <CardDescription className="truncate font-mono text-xs">
              {overview?.configDir ?? "~/.gemini"}
              {overview && !overview.exists ? "（目录不存在）" : ""}
            </CardDescription>
          </div>
          <Badge variant="secondary">{files.length} 个文件</Badge>
        </div>
      </CardHeader>
      <CardContent className="min-h-0 flex-1">
        {files.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {isLoading ? "正在扫描配置目录…" : "未找到配置文件"}
          </p>
        ) : (
          <div className="grid h-full gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
            <div className="max-h-[540px] space-y-1 overflow-y-auto rounded-lg border p-2">
              {files.map((entry) => {
                const active = entry.relativePath === activePath
                return (
                  <button
                    key={entry.relativePath}
                    type="button"
                    onClick={() => selectFile(entry)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                      active
                        ? "bg-accent font-medium text-accent-foreground"
                        : "hover:bg-muted/60"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      {entry.sensitive ? (
                        <Lock className="size-3.5 shrink-0 text-amber-500" />
                      ) : (
                        <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                      )}
                      <span className="truncate font-mono">
                        {entry.relativePath}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {formatBytes(entry.size)}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="flex min-w-0 flex-col gap-2">
              {activePath ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-mono text-xs font-medium">
                        {activePath}
                      </span>
                      {loadedFile?.sensitive ? (
                        <Badge variant="outline">凭据已脱敏</Badge>
                      ) : loadedFile && !loadedFile.editable ? (
                        <Badge variant="outline">只读</Badge>
                      ) : isDirty ? (
                        <Badge variant="default">未保存</Badge>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isDirty ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          disabled={saveMutation.isPending}
                          onClick={() => setDraftContent(null)}
                        >
                          <RotateCcw />
                          还原
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="xs"
                        disabled={
                          !loadedFile?.editable ||
                          !isDirty ||
                          saveMutation.isPending
                        }
                        onClick={() => void handleSaveFile()}
                      >
                        <Save />
                        {saveMutation.isPending ? "保存中…" : "保存"}
                      </Button>
                    </div>
                  </div>
                  <Textarea
                    aria-label="Gemini 配置文件内容"
                    value={fileQuery.isLoading ? "正在读取文件…" : editorValue}
                    readOnly={!loadedFile?.editable || fileQuery.isLoading}
                    spellCheck={false}
                    onChange={(event) => setDraftContent(event.target.value)}
                    className="min-h-[420px] flex-1 resize-y font-mono text-xs leading-relaxed"
                  />
                </>
              ) : (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  在左侧选择一个文件以查看或编辑
                </p>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

const SessionsTabPanel = ({
  source,
  title,
  dbPath,
  exists,
  sessionCount,
}: {
  source: GeminiSessionSource
  title: string
  dbPath: string
  exists: boolean
  sessionCount: number
}) => {
  const [searchInput, setSearchInput] = useState("")
  const [searchQuery, setSearchQuery] = useState("")
  const sessionsQuery = useGeminiSessions(source, searchQuery)
  const exportMutation = useExportGeminiSession()
  const [exportingKey, setExportingKey] = useState<string | null>(null)

  const sessions = sessionsQuery.data?.sessions ?? []

  const handleExport = async (
    conversationId: string,
    format: GeminiExportFormat
  ): Promise<void> => {
    const key = `${conversationId}:${format}`
    setExportingKey(key)
    try {
      const result = await exportMutation.mutateAsync({
        source,
        id: conversationId,
        format,
      })
      triggerTextDownload(result.filename, result.mimeType, result.content)
      toast.success(`已导出 ${result.filename}`)
    } catch (error) {
      toast.error(describeError(error))
    } finally {
      setExportingKey(null)
    }
  }

  return (
    <Card className="flex min-h-0 flex-1 flex-col">
      <CardHeader className="gap-2 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <CardTitle className="text-base">{title}</CardTitle>
            <Badge variant="secondary">{sessionCount} 个会话</Badge>
            {!exists ? <Badge variant="outline">未发现数据库</Badge> : null}
          </div>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={sessionsQuery.isFetching}
            onClick={() => void sessionsQuery.refetch()}
          >
            <RefreshCw
              className={sessionsQuery.isFetching ? "animate-spin" : undefined}
            />
            刷新
          </Button>
        </div>
        <CardDescription className="truncate font-mono text-xs" title={dbPath}>
          {dbPath}
        </CardDescription>
        <form
          className="flex items-center gap-2 pt-1"
          onSubmit={(event) => {
            event.preventDefault()
            setSearchQuery(searchInput)
          }}
        >
          <InputGroup className="min-w-0 flex-1">
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="搜索标题、摘要或工作区路径…"
            />
          </InputGroup>
          <Button type="submit" size="sm" variant="secondary">
            筛选
          </Button>
          {searchQuery ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setSearchInput("")
                setSearchQuery("")
              }}
            >
              清空
            </Button>
          ) : null}
        </form>
      </CardHeader>
      <CardContent className="min-h-0 flex-1">
        {sessionsQuery.isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            正在读取会话索引…
          </p>
        ) : sessionsQuery.isError ? (
          <p className="py-8 text-center text-sm text-destructive">
            读取失败：{describeError(sessionsQuery.error)}
          </p>
        ) : sessions.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {exists ? "没有匹配的会话记录" : "该数据源下暂无会话数据库"}
          </p>
        ) : (
          <div className="space-y-2">
            {sessions.map((session) => {
              const workspace = formatWorkspace(session.workspaceUris)
              const jsonBusy = exportingKey === `${session.conversationId}:json`
              const mdBusy =
                exportingKey === `${session.conversationId}:markdown`
              return (
                <div
                  key={session.conversationId}
                  className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium">
                        {session.title || session.conversationId}
                      </span>
                      <Badge variant="outline" className="text-[11px]">
                        {session.stepCount} 步
                      </Badge>
                      {session.hasDetailDb ? null : (
                        <Badge variant="secondary" className="text-[11px]">
                          仅索引
                        </Badge>
                      )}
                    </div>
                    {session.preview ? (
                      <p className="line-clamp-2 text-xs text-muted-foreground">
                        {session.preview}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                      <span>{session.lastModifiedTime}</span>
                      {workspace ? (
                        <span className="truncate" title={workspace}>
                          {workspace}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={Boolean(exportingKey)}
                      onClick={() =>
                        void handleExport(session.conversationId, "json")
                      }
                    >
                      <Download />
                      {jsonBusy ? "导出中…" : "JSON"}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={Boolean(exportingKey)}
                      onClick={() =>
                        void handleExport(session.conversationId, "markdown")
                      }
                    >
                      <Download />
                      {mdBusy ? "导出中…" : "Markdown"}
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export const GeminiPage = () => {
  const isDesktop = useIsDesktop()
  const [activeTab, setActiveTab] = useState<GeminiTab>("config")
  const overviewQuery = useGeminiOverview()
  const overview = overviewQuery.data
  const sources = overview?.sources ?? [
    {
      id: "antigravity" as const,
      title: "Antigravity (IDE)",
      dbPath: "~/.gemini/antigravity/conversation_summaries.db",
      exists: false,
      sessionCount: 0,
    },
    {
      id: "antigravity-cli" as const,
      title: "Antigravity CLI",
      dbPath: "~/.gemini/antigravity-cli/conversation_summaries.db",
      exists: false,
      sessionCount: 0,
    },
  ]
  const ideSource =
    sources.find((item) => item.id === "antigravity") ?? sources[0]
  const cliSource =
    sources.find((item) => item.id === "antigravity-cli") ?? sources[1]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <PageHeader title="Gemini" loading={overviewQuery.isLoading}>
          <div className="flex items-center gap-2">
            {overview?.configDir ? (
              <Badge
                variant="outline"
                className="hidden font-mono text-xs sm:inline-flex"
              >
                <Folder className="mr-1 size-3" />
                {overview.configDir}
              </Badge>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={overviewQuery.isFetching}
              onClick={() => void overviewQuery.refetch()}
            >
              <RefreshCw
                className={
                  overviewQuery.isFetching ? "animate-spin" : undefined
                }
              />
              刷新
            </Button>
          </div>
        </PageHeader>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <Tabs
          value={activeTab}
          orientation={isDesktop ? "vertical" : "horizontal"}
          onValueChange={(next) => setActiveTab(next as GeminiTab)}
          className="items-start gap-4"
        >
          <TabsList className="w-full overflow-x-auto md:sticky md:top-0 md:w-52 md:shrink-0 md:p-1.5">
            <TabsTrigger
              value="config"
              className="justify-between gap-2 px-2.5 py-2"
            >
              <span className="flex items-center gap-2">
                <FolderCog className="size-3.5 shrink-0" />
                <span>配置与文件</span>
              </span>
              <Badge variant="secondary" className="text-[10px]">
                {overview?.files.length ?? 0}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="antigravity"
              className="justify-between gap-2 px-2.5 py-2"
            >
              <span className="flex items-center gap-2">
                <MessageSquare className="size-3.5 shrink-0" />
                <span>{ideSource.title}</span>
              </span>
              <Badge variant="secondary" className="text-[10px]">
                {ideSource.sessionCount}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="antigravity-cli"
              className="justify-between gap-2 px-2.5 py-2"
            >
              <span className="flex items-center gap-2">
                <Terminal className="size-3.5 shrink-0" />
                <span>{cliSource.title}</span>
              </span>
              <Badge variant="secondary" className="text-[10px]">
                {cliSource.sessionCount}
              </Badge>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="config" className="min-w-0 w-full">
            <ConfigTabPanel
              overview={overview}
              isLoading={overviewQuery.isLoading}
            />
          </TabsContent>
          <TabsContent value="antigravity" className="min-w-0 w-full">
            <SessionsTabPanel
              source="antigravity"
              title={ideSource.title}
              dbPath={ideSource.dbPath}
              exists={ideSource.exists}
              sessionCount={ideSource.sessionCount}
            />
          </TabsContent>
          <TabsContent value="antigravity-cli" className="min-w-0 w-full">
            <SessionsTabPanel
              source="antigravity-cli"
              title={cliSource.title}
              dbPath={cliSource.dbPath}
              exists={cliSource.exists}
              sessionCount={cliSource.sessionCount}
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
