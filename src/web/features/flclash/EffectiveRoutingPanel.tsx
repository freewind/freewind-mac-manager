import { describeError, formatTimestamp } from "@shared/format"
import {
  TABLE_PAGE_SIZE,
  TablePagination,
} from "@web/components/custom/TablePagination"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@web/components/ui/table"
import { ChevronRight, X } from "lucide-react"
import { useMemo, useState } from "react"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/registry-reui/bases/base/reui/alert"
import { Badge } from "@/registry-reui/bases/base/reui/badge"
import { useFlClashRoutingQuery } from "./queries"

export const EffectiveRoutingPanel = () => {
  const query = useFlClashRoutingQuery()
  const data = query.data
  const [targetFilter, setTargetFilter] = useState("ALL")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(TABLE_PAGE_SIZE)

  const keyword = search.trim().toLowerCase()
  const filteredRules = useMemo(() => {
    const indexed = (data?.rules ?? []).map((rule, position) => ({
      ...rule,
      lineNo: position + 1,
    }))
    return indexed.filter((rule) => {
      if (targetFilter !== "ALL" && rule.target !== targetFilter) return false
      if (keyword === "") return true
      return (
        rule.raw.toLowerCase().includes(keyword) ||
        rule.value.toLowerCase().includes(keyword) ||
        rule.target.toLowerCase().includes(keyword)
      )
    })
  }, [data, targetFilter, keyword])

  const pageCount = Math.max(1, Math.ceil(filteredRules.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageRows = filteredRules.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  return (
    <section className="space-y-4" aria-label="生效分流与分组">
      <div>
        <h2 className="text-sm font-medium">当前生效分流与分组（只读排查）</h2>
        <p className="text-xs text-muted-foreground">
          直接解析运行时 config.yaml 中实际生效的 proxy-groups（含 use 与 filter
          命中预览、直列 proxies 成员）、rule-providers 与 rules
        </p>
      </div>

      {query.isLoading ? (
        <p className="text-sm text-muted-foreground">正在读取运行时分流配置…</p>
      ) : null}

      {query.isError ? (
        <Alert variant="destructive">
          <AlertTitle>读取生效分流失败</AlertTitle>
          <AlertDescription>{describeError(query.error)}</AlertDescription>
        </Alert>
      ) : null}

      {data !== undefined ? (
        <>
          <p className="text-xs break-all text-muted-foreground">
            {`${data.configPath} · 读取于 ${formatTimestamp(data.sampledAt)}`}
          </p>

          <Card size="sm" className="min-w-0">
            <CardHeader>
              <CardTitle>{`生效代理组（${data.groups.length}）`}</CardTitle>
              <CardDescription>
                展示每个组引用的订阅源（use）、正则过滤（filter）及实时命中的节点预览
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {data.groups.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  运行时配置中没有定义 proxy-groups
                </p>
              ) : (
                data.groups.map((group) => (
                  <div
                    key={group.name}
                    className="space-y-1.5 rounded-md border p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium">{group.name}</span>
                      <Badge variant="secondary">{group.type}</Badge>
                      {group.interval ? (
                        <span className="text-muted-foreground tabular-nums">
                          {`每 ${group.interval}s`}
                        </span>
                      ) : null}
                      {group.tolerance ? (
                        <span className="text-muted-foreground tabular-nums">
                          {`容差 ${group.tolerance}ms`}
                        </span>
                      ) : null}
                    </div>

                    {group.proxies.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-muted-foreground">proxies：</span>
                        {group.proxies.slice(0, 30).map((name) => (
                          <Badge key={name} variant="outline">
                            {name}
                          </Badge>
                        ))}
                        {group.proxies.length > 30 ? (
                          <span className="text-muted-foreground">
                            {`等 ${group.proxies.length} 项`}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {group.use.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-muted-foreground">use：</span>
                        {group.use.map((name) => (
                          <Badge key={name} variant="outline">
                            {name}
                          </Badge>
                        ))}
                      </div>
                    ) : null}

                    {group.filter ? (
                      <p className="font-mono break-all text-muted-foreground">
                        {`filter: ${group.filter}`}
                      </p>
                    ) : null}

                    {group.excludeFilter ? (
                      <p className="font-mono break-all text-muted-foreground">
                        {`exclude-filter: ${group.excludeFilter}`}
                      </p>
                    ) : null}

                    {group.proxies.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-muted-foreground">proxies：</span>
                        {group.proxies.slice(0, 30).map((name) => (
                          <Badge key={name} variant="outline">
                            {name}
                          </Badge>
                        ))}
                        {group.proxies.length > 30 ? (
                          <span className="text-muted-foreground">
                            {`等 ${group.proxies.length} 项`}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {group.use.length > 0 ? (
                      <Collapsible>
                        <CollapsibleTrigger
                          render={
                            <button
                              type="button"
                              className="flex items-center gap-1 text-primary underline-offset-4 hover:underline [&[aria-expanded=true]>svg]:rotate-90"
                            >
                              <ChevronRight
                                aria-hidden="true"
                                className="size-3 transition-transform"
                              />
                              {`命中 ${group.matchedCount} 个节点`}
                            </button>
                          }
                        />
                        <CollapsibleContent>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {group.matchedPreview.map((nodeName) => (
                              <span
                                key={nodeName}
                                className="rounded-md border px-1.5 py-0.5 text-xs break-all"
                              >
                                {nodeName}
                              </span>
                            ))}
                            {group.matchedCount >
                            group.matchedPreview.length ? (
                              <span className="rounded-md border border-dashed px-1.5 py-0.5 text-muted-foreground">
                                {`还有 ${group.matchedCount - group.matchedPreview.length} 个`}
                              </span>
                            ) : null}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {data.ruleProviders.length > 0 ? (
            <Card size="sm" className="min-w-0">
              <CardHeader>
                <CardTitle>{`已挂载 rule-providers（${data.ruleProviders.length}）`}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                {data.ruleProviders.map((provider) => (
                  <div
                    key={provider.name}
                    className="flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1.5"
                  >
                    <span className="font-mono font-medium">
                      {provider.name}
                    </span>
                    <Badge variant="secondary">{provider.type}</Badge>
                    {provider.behavior ? (
                      <Badge variant="outline">{provider.behavior}</Badge>
                    ) : null}
                    <span className="font-mono break-all text-muted-foreground">
                      {provider.url ?? provider.path ?? ""}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card size="sm" className="min-w-0">
            <CardHeader>
              <CardTitle>{`生效规则（${data.rules.length} 条）`}</CardTitle>
              <CardDescription>
                按匹配顺序排列（自上而下首条命中即停），可按出口目标或关键词快速排查
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant={targetFilter === "ALL" ? "default" : "outline"}
                  onClick={() => {
                    setTargetFilter("ALL")
                    setPage(1)
                  }}
                >
                  {`全部 (${data.rules.length})`}
                </Button>
                {data.targetCounts.map((item) => (
                  <Button
                    key={item.target}
                    size="sm"
                    variant={
                      targetFilter === item.target ? "default" : "outline"
                    }
                    onClick={() => {
                      setTargetFilter(item.target)
                      setPage(1)
                    }}
                  >
                    {`${item.target} (${item.count})`}
                  </Button>
                ))}
              </div>

              <InputGroup className="max-w-sm">
                <InputGroupInput
                  value={search}
                  placeholder="搜索域名、IP、规则类型或出口"
                  aria-label="搜索生效规则"
                  onChange={(event) => {
                    setSearch(event.target.value)
                    setPage(1)
                  }}
                />
                {search === "" ? null : (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      aria-label="清除搜索"
                      onClick={() => {
                        setSearch("")
                        setPage(1)
                      }}
                    >
                      <X aria-hidden="true" />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[56px]">#</TableHead>
                    <TableHead className="min-w-[130px]">类型</TableHead>
                    <TableHead className="w-full min-w-[200px]">
                      匹配值
                    </TableHead>
                    <TableHead className="min-w-[110px]">出口</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRows.map((rule) => (
                    <TableRow key={`${rule.lineNo}-${rule.raw}`}>
                      <TableCell className="text-left text-xs text-muted-foreground tabular-nums">
                        {rule.lineNo}
                      </TableCell>
                      <TableCell className="text-left font-mono text-xs">
                        {rule.type}
                      </TableCell>
                      <TableCell className="w-full text-left font-mono text-xs break-all">
                        {rule.value || "—"}
                        {rule.noResolve ? (
                          <span className="ml-1 text-muted-foreground">
                            (no-resolve)
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-left text-xs">
                        <Badge variant="outline">{rule.target}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {filteredRules.length === 0 ? (
                <p className="text-xs text-muted-foreground">没有匹配的规则</p>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {`共 ${filteredRules.length} 条`}
                  </span>
                  <TablePagination
                    page={currentPage}
                    pageCount={pageCount}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(next) => {
                      setPageSize(next)
                      setPage(1)
                    }}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </section>
  )
}
