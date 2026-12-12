import type {
  FlClashClientKind,
  FlClashRuleEntry,
  FlClashRuleSet,
  FlClashRuleType,
} from "@shared/api-contract"
import {
  FLCLASH_RULE_TYPES,
  isValidRuleSetSlug,
  normalizeRuleSetSlug,
} from "@shared/flclash-rules"
import { describeError, formatTimestamp } from "@shared/format"
import { ActionButton } from "@web/components/custom/ActionButton"
import {
  TABLE_PAGE_SIZE,
  TablePagination,
} from "@web/components/custom/TablePagination"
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
import { Checkbox } from "@web/components/ui/checkbox"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@web/components/ui/combobox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@web/components/ui/dialog"
import { Input } from "@web/components/ui/input"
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
import { useDialogSubmit } from "@web/hooks/use-dialog-submit"
import {
  Copy,
  Download,
  FileCode2,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import { memo, useCallback, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/registry-reui/bases/base/reui/alert"
import { Badge } from "@/registry-reui/bases/base/reui/badge"
import {
  useDeleteFlClashRuleSet,
  useFlClashGeositeQuery,
  useFlClashRoutingQuery,
  useFlClashRuleSetsQuery,
  useUpsertFlClashRuleSet,
} from "./queries"
import { ExportReuseDialog, ImportRulesDialog } from "./RuleSetDialogs"

type EditableRow = FlClashRuleEntry & { id: string }
type GeositeChoice = { code: string; count: number }

const NO_RESOLVE_ALLOWED: ReadonlySet<FlClashRuleType> = new Set([
  "IP-CIDR",
  "IP-CIDR6",
  "GEOIP",
])

const RuleRow = memo(
  (props: {
    row: EditableRow
    index: number
    geositeChoices: GeositeChoice[]
    onChange: (id: string, patch: Partial<FlClashRuleEntry>) => void
    onRemove: (id: string) => void
  }) => {
    const picked =
      props.geositeChoices.find(
        (item) => item.code.toLowerCase() === props.row.value.toLowerCase()
      ) ?? null
    const usePicker =
      props.row.type === "GEOSITE" &&
      props.geositeChoices.length > 0 &&
      (props.row.value === "" || picked !== null)
    const allowNoResolve = NO_RESOLVE_ALLOWED.has(props.row.type)

    return (
      <TableRow>
        <TableCell className="text-left">
          <Select
            value={props.row.type}
            onValueChange={(next) => {
              if (!next) return
              props.onChange(props.row.id, {
                type: next as FlClashRuleType,
              })
            }}
          >
            <SelectTrigger aria-label={`第 ${props.index} 条规则类型`}>
              <SelectValue>{props.row.type}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {FLCLASH_RULE_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </TableCell>
        <TableCell className="text-left">
          {usePicker ? (
            <Combobox
              items={props.geositeChoices}
              value={picked}
              itemToStringLabel={(item) => item.code}
              itemToStringValue={(item) => item.code}
              onValueChange={(item) =>
                props.onChange(props.row.id, { value: item?.code ?? "" })
              }
            >
              <ComboboxInput
                placeholder="搜索 GEOSITE 分类"
                aria-label={`第 ${props.index} 条规则 GEOSITE 分类`}
                className="w-full"
                showClear
              />
              <ComboboxContent>
                <ComboboxEmpty>没有匹配的分类</ComboboxEmpty>
                <ComboboxList>
                  {(item) => (
                    <ComboboxItem key={item.code} value={item}>
                      {`${item.code}（${item.count}）`}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          ) : (
            <Input
              value={props.row.value}
              placeholder={
                props.row.type === "IP-CIDR"
                  ? "192.168.0.0/16"
                  : props.row.type === "GEOIP"
                    ? "CN"
                    : "example.com"
              }
              aria-label={`第 ${props.index} 条规则值`}
              onChange={(event) =>
                props.onChange(props.row.id, { value: event.target.value })
              }
            />
          )}
        </TableCell>
        <TableCell className="text-left">
          {allowNoResolve ? (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Checkbox
                id={`rule-no-resolve-${props.row.id}`}
                checked={props.row.noResolve === true}
                aria-label={`第 ${props.index} 条规则启用 no-resolve`}
                onCheckedChange={(checked) =>
                  props.onChange(props.row.id, { noResolve: checked })
                }
              />
              <label htmlFor={`rule-no-resolve-${props.row.id}`}>
                no-resolve
              </label>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </TableCell>
        <TableCell className="text-left">
          <Button
            variant="outline"
            size="sm"
            aria-label={`删除第 ${props.index} 条规则`}
            onClick={() => props.onRemove(props.row.id)}
          >
            删除
          </Button>
        </TableCell>
      </TableRow>
    )
  }
)

const RuleSetEditor = (props: {
  ruleSet: FlClashRuleSet
  geositeChoices: GeositeChoice[]
  onDeleted: () => void
  onOpenExport: () => void
}) => {
  const upsert = useUpsertFlClashRuleSet()
  const remove = useDeleteFlClashRuleSet()
  const [name, setName] = useState(props.ruleSet.name)
  const [description, setDescription] = useState(props.ruleSet.description)
  const [defaultTarget, setDefaultTarget] = useState(
    props.ruleSet.defaultTarget
  )
  const [rows, setRows] = useState<EditableRow[]>(() =>
    props.ruleSet.rules.map((rule, index) => ({
      ...rule,
      id: `${props.ruleSet.slug}-${index}`,
    }))
  )
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(TABLE_PAGE_SIZE)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const deleteConfirm = useDialogSubmit(
    () => setConfirmDelete(false),
    remove.isPending
  )

  const dirty = useMemo(() => {
    const cleanRows = rows
      .filter((row) => row.value.trim() !== "")
      .map((row) => ({
        type: row.type,
        value: row.value.trim(),
        ...(row.noResolve === true ? { noResolve: true } : {}),
      }))
    const savedRows = props.ruleSet.rules.map((row) => ({
      type: row.type,
      value: row.value,
      ...(row.noResolve === true ? { noResolve: true } : {}),
    }))
    return (
      name.trim() !== props.ruleSet.name ||
      description.trim() !== props.ruleSet.description ||
      defaultTarget.trim() !== props.ruleSet.defaultTarget ||
      JSON.stringify(cleanRows) !== JSON.stringify(savedRows)
    )
  }, [name, description, defaultTarget, rows, props.ruleSet])

  const keyword = search.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (keyword === "") return rows
    return rows.filter(
      (row) =>
        row.value.toLowerCase().includes(keyword) ||
        row.type.toLowerCase().includes(keyword)
    )
  }, [rows, keyword])

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageRows = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  const onChangeRow = useCallback(
    (id: string, patch: Partial<FlClashRuleEntry>) => {
      setRows((current) =>
        current.map((item) => (item.id === id ? { ...item, ...patch } : item))
      )
    },
    []
  )

  const onRemoveRow = useCallback((id: string) => {
    setRows((current) => current.filter((item) => item.id !== id))
  }, [])

  const addRow = () => {
    setRows((current) => [
      { id: crypto.randomUUID(), type: "DOMAIN-SUFFIX", value: "" },
      ...current,
    ])
    setSearch("")
    setPage(1)
  }

  const save = async () => {
    if (name.trim() === "") {
      toast.error("规则集名称不能为空")
      return
    }
    try {
      const saved = await upsert.mutateAsync({
        slug: props.ruleSet.slug,
        body: {
          name: name.trim(),
          description: description.trim(),
          defaultTarget: defaultTarget.trim() || "DIRECT",
          rules: rows
            .filter((row) => row.value.trim() !== "")
            .map((row) => ({
              type: row.type,
              value: row.value.trim(),
              ...(row.noResolve === true ? { noResolve: true } : {}),
            })),
        },
      })
      toast.success(
        `已保存「${saved.name}」（${saved.rules.length} 条），并同步更新 YAML 文件`
      )
    } catch (error) {
      toast.error(describeError(error))
    }
  }

  const executeDelete = async (): Promise<boolean> => {
    try {
      const result = await remove.mutateAsync(props.ruleSet.slug)
      toast.success(result.message)
      props.onDeleted()
      return true
    } catch (error) {
      toast.error(describeError(error))
      return false
    }
  }

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(props.ruleSet.localFilePath)
      toast.success("已复制本地 YAML 路径")
    } catch {
      toast.error("复制失败：浏览器拒绝了剪贴板访问")
    }
  }

  return (
    <Card size="sm" className="min-w-0">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <span>{props.ruleSet.name}</span>
            <Badge variant="secondary" className="font-mono font-normal">
              {props.ruleSet.slug}
            </Badge>
          </CardTitle>
          <CardDescription className="break-all">
            {`本地导出：${props.ruleSet.localFilePath} · 更新于 ${formatTimestamp(props.ruleSet.updatedAt)}`}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => void copyPath()}>
            <Copy aria-hidden="true" />
            复制路径
          </Button>
          <Button size="sm" variant="outline" onClick={props.onOpenExport}>
            <FileCode2 aria-hidden="true" />
            生成脚本 / YAML
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={upsert.isPending || remove.isPending}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 aria-hidden="true" />
            删除
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label htmlFor="ruleset-name" className="space-y-1">
            <span className="block text-xs text-muted-foreground">名称</span>
            <Input
              id="ruleset-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label htmlFor="ruleset-target" className="space-y-1">
            <span className="block text-xs text-muted-foreground">
              建议默认出口（导出时可自由改绑）
            </span>
            <Input
              id="ruleset-target"
              value={defaultTarget}
              placeholder="如 AI美国 / DIRECT / REJECT"
              onChange={(event) => setDefaultTarget(event.target.value)}
            />
          </label>
          <label htmlFor="ruleset-desc" className="space-y-1">
            <span className="block text-xs text-muted-foreground">备注</span>
            <Input
              id="ruleset-desc"
              value={description}
              placeholder="用途说明（可选）"
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <InputGroup className="w-full max-w-sm">
            <InputGroupInput
              value={search}
              placeholder="搜索域名、关键词、IP 或类型"
              aria-label="搜索规则条目"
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
          <Button variant="outline" size="sm" onClick={addRow}>
            <Plus aria-hidden="true" />
            添加规则
          </Button>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-[140px]">类型</TableHead>
              <TableHead className="w-full min-w-[220px]">匹配值</TableHead>
              <TableHead className="min-w-[110px]">选项</TableHead>
              <TableHead className="min-w-[70px]">
                <span className="sr-only">操作</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((row, index) => (
              <RuleRow
                key={row.id}
                row={row}
                index={(currentPage - 1) * pageSize + index + 1}
                geositeChoices={props.geositeChoices}
                onChange={onChangeRow}
                onRemove={onRemoveRow}
              />
            ))}
          </TableBody>
        </Table>

        {filtered.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {rows.length === 0
              ? "这个规则集还没有规则，点「添加规则」或「一键导入」开始"
              : "没有匹配的规则条目"}
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {`共 ${filtered.length} 条（总计 ${rows.length} 条）`}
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

        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <ActionButton
            variant={dirty ? "default" : "outline"}
            busy={upsert.isPending}
            busyLabel="保存中…"
            onClick={() => void save()}
          >
            {dirty ? "保存规则集（有改动）" : "保存规则集"}
          </ActionButton>
          <span className="text-xs text-muted-foreground">
            保存时自动去重，并原子更新本机 YAML 文件与局域网 HTTP 规则集接口
          </span>
        </div>
      </CardContent>

      <AlertDialog
        open={confirmDelete}
        onOpenChange={(open) => {
          if (!open && !deleteConfirm.busy) setConfirmDelete(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {`删除规则集「${props.ruleSet.name}」？`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {`会删除数据库记录（共 ${props.ruleSet.rules.length} 条规则）并移除导出的本地 YAML 文件（${props.ruleSet.slug}.yaml）。如果 FlClash 的脚本或配置仍在引用它，请同步更新。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteConfirm.busy}>
              取消
            </AlertDialogCancel>
            <ActionButton
              variant="destructive"
              busy={deleteConfirm.busy}
              busyLabel="删除中…"
              onClick={() => void deleteConfirm.submit(executeDelete)}
            >
              确认删除
            </ActionButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

const CreateRuleSetDialog = (props: {
  open: boolean
  onClose: () => void
  onCreated: (slug: string) => void
}) => {
  const upsert = useUpsertFlClashRuleSet()
  const [name, setName] = useState("")
  const [slugInput, setSlugInput] = useState("")
  const [defaultTarget, setDefaultTarget] = useState("DIRECT")
  const [description, setDescription] = useState("")

  const effectiveSlug = normalizeRuleSetSlug(slugInput || name)

  const create = async () => {
    if (name.trim() === "") {
      toast.error("请输入规则集名称")
      return
    }
    if (!isValidRuleSetSlug(effectiveSlug)) {
      toast.error("请填写合法的英文标识（小写字母、数字、连字符，如 ai-us）")
      return
    }
    try {
      const created = await upsert.mutateAsync({
        slug: effectiveSlug,
        body: {
          name: name.trim(),
          description: description.trim(),
          defaultTarget: defaultTarget.trim() || "DIRECT",
          rules: [],
        },
      })
      toast.success(`已新建规则集「${created.name}」`)
      setName("")
      setSlugInput("")
      setDescription("")
      props.onCreated(created.slug)
      props.onClose()
    } catch (error) {
      toast.error(describeError(error))
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open && !upsert.isPending) props.onClose()
      }}
    >
      <DialogContent className="w-[min(96vw,480px)]">
        <DialogHeader>
          <DialogTitle>新建可复用规则集</DialogTitle>
          <DialogDescription>
            规则集只存匹配条件（不写死出口组），可同时挂进 FlClash
            自定义配置、任意机场订阅（经由覆写脚本）或手机/路由器。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label htmlFor="new-ruleset-name" className="block space-y-1">
            <span className="block text-xs text-muted-foreground">名称</span>
            <Input
              id="new-ruleset-name"
              value={name}
              placeholder="例如：AI 专用"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label htmlFor="new-ruleset-slug" className="block space-y-1">
            <span className="block text-xs text-muted-foreground">
              英文标识（slug，用作导出文件名与 RULE-SET 名称）
            </span>
            <Input
              id="new-ruleset-slug"
              value={slugInput}
              placeholder="例如：ai-us"
              onChange={(event) => setSlugInput(event.target.value)}
            />
          </label>
          <label htmlFor="new-ruleset-target" className="block space-y-1">
            <span className="block text-xs text-muted-foreground">
              默认建议出口
            </span>
            <Input
              id="new-ruleset-target"
              value={defaultTarget}
              placeholder="AI美国 / DIRECT / REJECT"
              onChange={(event) => setDefaultTarget(event.target.value)}
            />
          </label>
          <label htmlFor="new-ruleset-desc" className="block space-y-1">
            <span className="block text-xs text-muted-foreground">
              说明（可选）
            </span>
            <Input
              id="new-ruleset-desc"
              value={description}
              placeholder="例如：Claude / OpenAI / Google AI 相关域名"
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={upsert.isPending}
            onClick={props.onClose}
          >
            取消
          </Button>
          <ActionButton
            busy={upsert.isPending}
            busyLabel="创建中…"
            onClick={() => void create()}
          >
            创建规则集
          </ActionButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export const RuleSetsPanel = (props: { clientKind?: FlClashClientKind }) => {
  const flclashEnabled = props.clientKind !== "mihomo"
  const query = useFlClashRuleSetsQuery()
  const routingQuery = useFlClashRoutingQuery()
  const geositeQuery = useFlClashGeositeQuery()
  const ruleSets = useMemo(() => query.data?.ruleSets ?? [], [query.data])

  const [selectedSlug, setSelectedSlug] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const activeSet = useMemo(() => {
    if (selectedSlug !== null) {
      const found = ruleSets.find((item) => item.slug === selectedSlug)
      if (found) return found
    }
    return ruleSets[0] ?? null
  }, [ruleSets, selectedSlug])

  const geositeChoices = useMemo<GeositeChoice[]>(
    () =>
      [...(geositeQuery.data?.categories ?? [])]
        .map((item) => ({ code: item.code, count: item.count }))
        .sort((left, right) => right.count - left.count),
    [geositeQuery.data]
  )

  const groupNames = useMemo(
    () => (routingQuery.data?.groups ?? []).map((group) => group.name),
    [routingQuery.data]
  )

  return (
    <section className="space-y-4" aria-label="可复用规则集">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium">可复用规则集（Rule Sets）</h2>
          <p className="text-xs text-muted-foreground">
            {flclashEnabled
              ? "维护与出口组解耦的通用规则集；导出 FlClash 覆写脚本可挂到任意机场订阅，导出 rule-providers YAML 可在自定义配置、手机与路由器复用"
              : "维护与出口组解耦的通用规则集；导出 rule-providers YAML 可直接挂载到 Mihomo config.yaml 或其他设备（纯 Mihomo 环境已隐藏 FlClash 脚本导出）"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setImportOpen(true)}
          >
            <Upload aria-hidden="true" />
            一键导入
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={ruleSets.length === 0}
            onClick={() => setExportOpen(true)}
          >
            <Download aria-hidden="true" />
            {flclashEnabled ? "导出脚本 / YAML" : "导出 YAML"}
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus aria-hidden="true" />
            新建规则集
          </Button>
        </div>
      </div>

      {query.isError ? (
        <Alert variant="destructive">
          <AlertTitle>读取规则集失败</AlertTitle>
          <AlertDescription>{describeError(query.error)}</AlertDescription>
        </Alert>
      ) : null}

      {query.isLoading ? (
        <p className="text-sm text-muted-foreground">正在加载规则集…</p>
      ) : ruleSets.length === 0 ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle>还没有可复用规则集</CardTitle>
            <CardDescription>
              你可以先点「一键导入」直接把当前运行时 config.yaml（例如
              AI美国）里的规则抽离成独立规则集
              {query.data?.hasLegacyMergeConfig
                ? `，或迁移历史 Clash Verge 中的 ${query.data.legacyCustomRuleCount} 条规则`
                : ""}
              ，也可以「新建规则集」从零编写。
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setImportOpen(true)}>
              <Upload aria-hidden="true" />
              从现有规则一键导入
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setCreateOpen(true)}
            >
              <Plus aria-hidden="true" />
              新建空白规则集
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <Card size="sm" className="h-fit min-w-0">
            <CardHeader>
              <CardTitle>{`规则集列表（${ruleSets.length}）`}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5">
              {ruleSets.map((set) => {
                const isActive = activeSet?.slug === set.slug
                return (
                  <button
                    key={set.slug}
                    type="button"
                    onClick={() => setSelectedSlug(set.slug)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition-colors ${
                      isActive
                        ? "border-primary bg-primary/5 font-medium"
                        : "hover:bg-muted/50"
                    }`}
                  >
                    <span className="min-w-0 truncate">{set.name}</span>
                    <Badge
                      variant="secondary"
                      className="shrink-0 tabular-nums"
                    >
                      {set.rules.length}
                    </Badge>
                  </button>
                )
              })}
            </CardContent>
          </Card>

          {activeSet ? (
            <RuleSetEditor
              key={`${activeSet.slug}:${activeSet.updatedAt}`}
              ruleSet={activeSet}
              geositeChoices={geositeChoices}
              onDeleted={() => setSelectedSlug(null)}
              onOpenExport={() => setExportOpen(true)}
            />
          ) : null}
        </div>
      )}

      <CreateRuleSetDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(slug) => setSelectedSlug(slug)}
      />

      <ExportReuseDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        ruleSets={ruleSets}
        groupNames={groupNames}
        flclashEnabled={flclashEnabled}
      />

      <ImportRulesDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(slug) => {
          if (slug) setSelectedSlug(slug)
        }}
        routing={routingQuery.data}
        hasLegacyMergeConfig={query.data?.hasLegacyMergeConfig ?? false}
        legacyCustomRuleCount={query.data?.legacyCustomRuleCount ?? 0}
        flclashEnabled={flclashEnabled}
      />
    </section>
  )
}
