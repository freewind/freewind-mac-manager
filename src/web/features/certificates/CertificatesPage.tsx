import type { MachineCertificate } from "@shared/api-contract"
import { buildCertificateDownloadUrl } from "@shared/client-api"
import { describeError } from "@shared/format"
import { PageHeader } from "@web/components/custom/PageHeader"
import { Alert, AlertDescription, AlertTitle } from "@web/components/ui/alert"
import { Badge } from "@web/components/ui/badge"
import { Button, buttonVariants } from "@web/components/ui/button"
import { Checkbox } from "@web/components/ui/checkbox"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@web/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@web/components/ui/input-group"
import { Label } from "@web/components/ui/label"
import { Skeleton } from "@web/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@web/components/ui/toggle-group"
import { usePwaStatus } from "@web/hooks/use-pwa-status"
import {
  BadgeCheck,
  Download,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Upload,
} from "lucide-react"
import { useMemo, useState } from "react"
import { CertificateDetailSheet } from "./CertificateDetailSheet"
import {
  describeTrustDomain,
  formatCertDate,
  formatExpiryText,
  hasExplicitTrust,
  hasTrustWarning,
} from "./format"
import { GenerateCertificateDialog } from "./GenerateCertificateDialog"
import { ImportCertificateDialog } from "./ImportCertificateDialog"
import { useCertificatesQuery } from "./queries"

type CertFilter =
  | "all"
  | "login"
  | "system"
  | "system-roots"
  | "private-key"
  | "warning"

const matchesSearch = (cert: MachineCertificate, query: string): boolean => {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    cert.commonName.toLowerCase().includes(q) ||
    cert.label.toLowerCase().includes(q) ||
    (cert.issuerCommonName ?? "").toLowerCase().includes(q) ||
    cert.sha256.toLowerCase().includes(q) ||
    cert.subjectAltNames.some((san) => san.toLowerCase().includes(q))
  )
}

const matchesFilter = (
  cert: MachineCertificate,
  filter: CertFilter
): boolean => {
  switch (filter) {
    case "all":
      return true
    case "login":
    case "system":
    case "system-roots":
      return cert.keychain === filter
    case "private-key":
      return cert.hasPrivateKey
    case "warning":
      return cert.expiryStatus === "expiring_soon" || hasTrustWarning(cert)
  }
}

/**
 * 本机证书管理页：读取 macOS 登录/系统/（可选）系统自带根证书钥匙串，
 * 支持 X.509 详情查看、verify-cert 诊断、导出下载、导入、自签生成、信任调整与删除。
 */
export const CertificatesPage = () => {
  const { online } = usePwaStatus()
  const offline = !online
  const [includeSystemRoots, setIncludeSystemRoots] = useState(false)
  const [searchText, setSearchText] = useState("")
  const [filter, setFilter] = useState<CertFilter>("all")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)

  const query = useCertificatesQuery(includeSystemRoots)
  const data = query.data ?? null

  const filtered = useMemo(() => {
    if (!data) return []
    return data.certificates.filter(
      (cert) => matchesFilter(cert, filter) && matchesSearch(cert, searchText)
    )
  }, [data, filter, searchText])

  const selectedCert = useMemo(
    () => data?.certificates.find((item) => item.id === selectedId) ?? null,
    [data, selectedId]
  )

  const handleToggleRoots = (checked: boolean) => {
    setIncludeSystemRoots(checked)
    if (!checked && filter === "system-roots") {
      setFilter("all")
    }
  }

  if (query.isLoading) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <PageHeader title="本机证书" titleClassName="text-base" loading />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }

  if (query.isError || !data) {
    return (
      <div className="p-4">
        <Alert variant="destructive">
          <AlertTitle>读取本机证书失败</AlertTitle>
          <AlertDescription className="space-y-2 text-xs">
            <p>{describeError(query.error) || "无法连接证书服务"}</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void query.refetch()}
            >
              重新读取
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  if (!data.supported) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <PageHeader title="本机证书" titleClassName="text-base" />
        <Alert>
          <AlertTitle>当前主机不支持本机钥匙串证书管理</AlertTitle>
          <AlertDescription className="text-xs">
            {data.unsupportedReason ?? "该功能仅在 macOS 主机上可用。"}
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  const readAtText = new Date(data.readAt * 1000).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PageHeader title="本机证书" titleClassName="text-base">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void query.refetch()}
                  disabled={query.isFetching}
                >
                  <RefreshCw
                    className={`size-3.5 ${query.isFetching ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  刷新
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offline}
                  onClick={() => setImportOpen(true)}
                >
                  <Upload className="size-3.5" aria-hidden="true" />
                  导入
                </Button>
                <Button
                  size="sm"
                  disabled={offline}
                  onClick={() => setGenerateOpen(true)}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  生成证书
                </Button>
              </div>
            </PageHeader>
          </div>
          <p className="text-xs text-muted-foreground">
            登录 {data.summary.loginCount} · 系统 {data.summary.systemCount}
            {data.includeSystemRoots
              ? ` · 自带根 ${data.summary.systemRootsCount}`
              : ""}
            {" · "}读取于 {readAtText}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-lg border p-2.5">
            <div className="text-[11px] text-muted-foreground">
              当前显示总数
            </div>
            <div className="mt-0.5 text-lg font-semibold tabular-nums">
              {data.summary.total}
            </div>
          </div>
          <div className="rounded-lg border p-2.5">
            <div className="text-[11px] text-muted-foreground">含私钥身份</div>
            <div className="mt-0.5 text-lg font-semibold tabular-nums">
              {data.summary.withPrivateKeyCount}
            </div>
          </div>
          <div className="rounded-lg border p-2.5">
            <div className="text-[11px] text-muted-foreground">
              已设自定义信任
            </div>
            <div className="mt-0.5 text-lg font-semibold tabular-nums">
              {data.summary.trustedCount}
            </div>
          </div>
          <div className="rounded-lg border p-2.5">
            <div className="text-[11px] text-muted-foreground">
              已过期 / 30 天内到期
            </div>
            <div className="mt-0.5 text-lg font-semibold tabular-nums">
              <span
                className={
                  data.summary.expiredCount > 0 ? "text-destructive" : ""
                }
              >
                {data.summary.expiredCount}
              </span>
              <span className="text-muted-foreground">
                {" "}
                / {data.summary.expiringSoonCount}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <InputGroup className="flex-1">
              <InputGroupAddon>
                <Search aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="搜索名称、SAN 域名/IP、颁发者或 SHA-256 指纹…"
                aria-label="搜索证书"
              />
            </InputGroup>

            <div className="flex items-center gap-2">
              <Checkbox
                id="toggle-system-roots"
                checked={includeSystemRoots}
                onCheckedChange={(v) => handleToggleRoots(v === true)}
              />
              <Label
                htmlFor="toggle-system-roots"
                className="cursor-pointer text-xs select-none"
              >
                显示系统自带根证书
              </Label>
            </div>
          </div>

          <ToggleGroup
            value={[filter]}
            onValueChange={(values) => {
              const next = values.find((v) => v !== filter) ?? values[0]
              if (next) setFilter(next as CertFilter)
            }}
            className="flex flex-wrap justify-start gap-1"
          >
            <ToggleGroupItem value="all" size="sm">
              全部 ({data.certificates.length})
            </ToggleGroupItem>
            <ToggleGroupItem value="login" size="sm">
              登录 ({data.summary.loginCount})
            </ToggleGroupItem>
            <ToggleGroupItem value="system" size="sm">
              系统 ({data.summary.systemCount})
            </ToggleGroupItem>
            {data.includeSystemRoots ? (
              <ToggleGroupItem value="system-roots" size="sm">
                自带根 ({data.summary.systemRootsCount})
              </ToggleGroupItem>
            ) : null}
            <ToggleGroupItem value="private-key" size="sm">
              含私钥 ({data.summary.withPrivateKeyCount})
            </ToggleGroupItem>
            <ToggleGroupItem value="warning" size="sm">
              异常/到期
            </ToggleGroupItem>
          </ToggleGroup>
        </div>

        {filtered.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BadgeCheck className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>没有匹配的证书</EmptyTitle>
              <EmptyDescription>
                尝试清空搜索条件、切换筛选，或开启「显示系统自带根证书」。
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-2">
            {filtered.map((cert) => {
              const trustLabel = cert.userTrust.configured
                ? `用户：${describeTrustDomain(cert.userTrust, cert.keychain)}`
                : cert.adminTrust.configured
                  ? `系统：${describeTrustDomain(cert.adminTrust, cert.keychain)}`
                  : describeTrustDomain(cert.userTrust, cert.keychain)

              return (
                <div
                  key={cert.id}
                  className="flex flex-col gap-2 rounded-lg border bg-card p-3 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center sm:justify-between"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(cert.id)}
                    className="flex min-w-0 flex-1 flex-col items-start gap-1.5 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium break-all text-xs sm:text-sm">
                        {cert.commonName}
                      </span>
                      <Badge variant="secondary">{cert.keychainLabel}</Badge>
                      {cert.isCa ? <Badge variant="outline">CA</Badge> : null}
                      {cert.hasPrivateKey ? (
                        <Badge variant="secondary" className="gap-1">
                          <KeyRound className="size-3" aria-hidden="true" />
                          含私钥
                        </Badge>
                      ) : null}
                      {hasExplicitTrust(cert) ? (
                        <Badge variant="outline">{trustLabel}</Badge>
                      ) : null}
                      {hasTrustWarning(cert) ||
                      cert.expiryStatus === "expiring_soon" ? (
                        <Badge
                          variant={
                            cert.expiryStatus === "expired" ||
                            cert.identityIssues.length > 0
                              ? "destructive"
                              : "secondary"
                          }
                          className="gap-1"
                        >
                          <ShieldAlert className="size-3" aria-hidden="true" />
                          {cert.identityIssues.length > 0
                            ? cert.identityIssues[0]
                            : formatExpiryText(cert)}
                        </Badge>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                      <span>
                        颁发者：{cert.issuerCommonName ?? (cert.issuer || "—")}
                      </span>
                      <span>有效期至：{formatCertDate(cert.validTo)}</span>
                      <span className="font-mono">
                        SHA-256：{cert.sha256.slice(0, 12)}…
                      </span>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <a
                      href={buildCertificateDownloadUrl(
                        cert.keychain,
                        cert.sha256
                      )}
                      download
                      title="下载 .crt 证书"
                      aria-label={`下载 ${cert.commonName}`}
                      className={buttonVariants({
                        variant: "ghost",
                        size: "sm",
                      })}
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      <span className="sm:hidden">下载</span>
                    </a>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedId(cert.id)}
                    >
                      详情 / 管理
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <CertificateDetailSheet
        certificate={selectedCert}
        onClose={() => setSelectedId(null)}
      />
      <ImportCertificateDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
      />
      <GenerateCertificateDialog
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
      />
    </div>
  )
}
