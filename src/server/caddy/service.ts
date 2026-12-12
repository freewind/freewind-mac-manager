import { execFile } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { readFile, rm, writeFile } from "node:fs/promises"
import { get as httpGet } from "node:http"
import path from "node:path"
import { resolveCliBin } from "@server/common/cli"
import {
  bootoutPlist,
  bootstrapPlist,
  kickstart,
  kickstartRestart,
  readRuntime,
  setEnabled,
} from "@server/common/launchd"
import { PublicOperationError } from "@server/common/public-error"
import { resolveEffectiveCaddySettings } from "@server/server-config/service"
import { resolveServicePlist } from "@server/system-services/service"
import { actOnSystemdService } from "@server/system-services/systemd"
import type {
  CaddyApplyInput,
  CaddyCertificate,
  CaddyExternalRule,
  CaddyRule,
  CaddyRuleInput,
  CaddyRulesResponse,
  CaddyServiceAction,
  CaddyStatus,
  CaddyValidateInput,
  CaddyValidateResult,
} from "@shared/api-contract"
import {
  caddyMatcherName,
  extractManagedRegionBody,
  extractRulesFromCaddyConfigJson,
  extractTlsBindingsFromCaddyConfigJson,
  generateManagedRules,
  normalizeCaddyPathPrefix,
  type ParsedCaddyRule,
  parseManagedRegionRules,
  replaceManagedRegion,
  validateCaddyHost,
  validateCaddyPathPrefix,
  validateCaddyUpstream,
} from "@shared/caddy-format"
import { readCaddyCertificateDetails } from "./certificates"

/**
 * Caddy 配置管理：直接以 Caddyfile 为唯一来源，配合官方 `caddy adapt` 与
 * `caddy validate` 做只读解析、预检校验、证书读取与服务启停。
 */

const VERSION_TIMEOUT_MS = 3000
const ADAPT_TIMEOUT_MS = 5000
const VALIDATE_TIMEOUT_MS = 15_000
const ADMIN_TIMEOUT_MS = 2000
const COMMAND_MAX_BUFFER = 1024 * 1024
const UNSUPPORTED_SAMPLE_LIMIT = 20

export type CaddyAdaptResult =
  | { ok: true; config: unknown }
  | { ok: false; samples: string[]; reason: string }

export type CaddyValidateCommandResult = {
  ok: boolean
  timedOut: boolean
  firstLine: string
}

export type CaddyTargets = {
  configFile: string
  binaryPath: string
  adminUrl: string
  launchdLabel: string
}

export type CaddyProbes = {
  isProcessRunning: (label: string) => Promise<boolean>
  readVersion: (binaryPath: string) => Promise<string | null>
  isAdminReachable: (adminUrl: string) => Promise<boolean>
  adaptConfig?: (binaryPath: string, text: string) => Promise<CaddyAdaptResult>
  validateConfig?: (
    binaryPath: string,
    configFile: string
  ) => Promise<CaddyValidateCommandResult>
}

export const defaultCaddyTargets = (): CaddyTargets => {
  const settings = resolveEffectiveCaddySettings()
  return {
    configFile: settings.configFile,
    binaryPath: settings.binaryPath,
    adminUrl: settings.adminUrl,
    launchdLabel: settings.serviceName,
  }
}

export const sha256Text = (text: string): string =>
  createHash("sha256").update(text).digest("hex")

const runWithTimeout = (
  command: string,
  args: string[],
  timeout: number
): Promise<string> =>
  new Promise((resolve, reject) => {
    execFile(
      resolveCliBin(command),
      args,
      { timeout, maxBuffer: COMMAND_MAX_BUFFER },
      (error, stdout) => {
        if (error) {
          reject(error instanceof Error ? error : new Error(String(error)))
          return
        }
        resolve(stdout)
      }
    )
  })

const probeProcessRunning = async (label: string): Promise<boolean> => {
  if (process.platform === "linux") {
    try {
      const out = await runWithTimeout(
        "systemctl",
        ["is-active", label],
        VERSION_TIMEOUT_MS
      )
      return out.trim() === "active"
    } catch {
      return false
    }
  }
  const runtime = await readRuntime("user", label)
  return runtime.running
}

const probeVersion = async (binaryPath: string): Promise<string | null> => {
  try {
    const output = await runWithTimeout(
      binaryPath,
      ["version"],
      VERSION_TIMEOUT_MS
    )
    const version = output.trim().split(/\s+/)[0] ?? ""
    return version.length > 0 ? version : null
  } catch {
    return null
  }
}

const probeAdminReachable = (adminUrl: string): Promise<boolean> =>
  new Promise((resolve) => {
    const req = httpGet(`${adminUrl.replace(/\/+$/, "")}/config/`, (res) => {
      res.resume()
      resolve(res.statusCode === 200)
    })
    req.on("error", () => resolve(false))
    req.setTimeout(ADMIN_TIMEOUT_MS, () => {
      req.destroy()
      resolve(false)
    })
  })

const errorCode = (error: unknown): string | null => {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return null
  }
  const code = (error as { code?: unknown }).code
  return typeof code === "string" ? code : null
}

const formatAdaptErrorLines = (stderr: string, stdout: string): string[] => {
  const lines: string[] = []
  for (const text of [stderr, stdout]) {
    for (const raw of text.split("\n")) {
      const line = raw.trim()
      if (!line) continue
      const match = /^Error:\s*-:(\d+):\s*(.+)$/.exec(line)
      if (match !== null) {
        lines.push(`第 ${match[1]} 行：${match[2]}`)
      } else {
        lines.push(line.slice(0, 300))
      }
      if (lines.length >= UNSUPPORTED_SAMPLE_LIMIT) return lines
    }
  }
  return lines.length > 0 ? lines : ["caddy adapt 未输出具体错误原因"]
}

/**
 * 调用官方 `caddy adapt --config - --adapter caddyfile` 把 Caddyfile 编译为标准 JSON。
 * `WARN` 日志写进 stderr，因此成功时只把 stdout 当 JSON 解析，出错时才读 stderr。
 */
export const adaptCaddyConfig = (
  binaryPath: string,
  text: string
): Promise<CaddyAdaptResult> =>
  new Promise((resolve) => {
    const child = execFile(
      resolveCliBin(binaryPath),
      ["adapt", "--config", "-", "--adapter", "caddyfile"],
      { timeout: ADAPT_TIMEOUT_MS, maxBuffer: COMMAND_MAX_BUFFER },
      (error, stdout, stderr) => {
        if (!error) {
          try {
            resolve({ ok: true, config: JSON.parse(stdout) as unknown })
          } catch {
            resolve({
              ok: false,
              samples: ["caddy adapt 返回了无效的 JSON"],
              reason: "配置文件解析结果异常，无法安全应用变更",
            })
          }
          return
        }
        if (errorCode(error) === "ENOENT") {
          resolve({
            ok: false,
            samples: [`找不到 Caddy 可执行文件：${binaryPath}`],
            reason: `找不到 Caddy 可执行文件（${binaryPath}），无法解析配置`,
          })
          return
        }
        resolve({
          ok: false,
          samples: formatAdaptErrorLines(stderr, stdout),
          reason: "配置文件无法通过 caddy adapt 解析，请先修正语法",
        })
      }
    )
    child.stdin?.end(text)
  })

const firstOutputLine = (stderr: string, stdout: string): string => {
  for (const text of [stderr, stdout]) {
    for (const raw of text.split("\n")) {
      const line = raw.trim()
      if (line.length > 0) return line.slice(0, 300)
    }
  }
  return "caddy 未输出原因"
}

export const defaultValidateCaddyFile = (
  binaryPath: string,
  configFile: string
): Promise<CaddyValidateCommandResult> =>
  new Promise((resolve) => {
    execFile(
      resolveCliBin(binaryPath),
      ["validate", "--config", configFile, "--adapter", "caddyfile"],
      { timeout: VALIDATE_TIMEOUT_MS, maxBuffer: COMMAND_MAX_BUFFER },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({ ok: true, timedOut: false, firstLine: "" })
          return
        }
        const killed = (error as { killed?: boolean }).killed === true
        const signal = (error as { signal?: string | null }).signal ?? null
        resolve({
          ok: false,
          timedOut: killed || signal !== null,
          firstLine: firstOutputLine(stderr, stdout),
        })
      }
    )
  })

export const defaultCaddyProbes: CaddyProbes = {
  isProcessRunning: probeProcessRunning,
  readVersion: probeVersion,
  isAdminReachable: probeAdminReachable,
  adaptConfig: adaptCaddyConfig,
  validateConfig: defaultValidateCaddyFile,
}

export const readCaddyConfigText = async (file: string): Promise<string> => {
  try {
    return await readFile(file, "utf8")
  } catch (error) {
    const code = errorCode(error)
    if (code === "ENOENT") {
      throw new PublicOperationError(404, `找不到 Caddy 配置文件：${file}`)
    }
    if (code === "EACCES" || code === "EPERM") {
      throw new PublicOperationError(
        403,
        `没有权限读取 Caddy 配置文件：${file}`
      )
    }
    throw new Error(`读取 Caddy 配置文件失败：${file}`, { cause: error })
  }
}

const collectStatus = async (
  targets: CaddyTargets,
  probes: CaddyProbes,
  managedRegionPresent: boolean
): Promise<CaddyStatus> => {
  const [processRunning, version, adminReachable] = await Promise.all([
    probes.isProcessRunning(targets.launchdLabel),
    probes.readVersion(targets.binaryPath),
    probes.isAdminReachable(targets.adminUrl),
  ])
  return {
    processRunning,
    version,
    configFile: targets.configFile,
    binaryPath: targets.binaryPath,
    launchdLabel: targets.launchdLabel,
    adminUrl: targets.adminUrl,
    adminReachable,
    managedRegionPresent,
    readAt: Date.now() / 1000,
  }
}

const toExternalRule = (rule: ParsedCaddyRule): CaddyExternalRule => ({
  id: rule.id,
  matchKind: rule.matchKind,
  host: rule.host,
  pathPrefix: rule.pathPrefix,
  stripPrefix: rule.stripPrefix,
  upstream: rule.upstream,
  line: rule.line,
})

type CaddyConfigInspection = {
  managedRegionPresent: boolean
  managedRules: CaddyRule[]
  externalRules: CaddyExternalRule[]
  certificates: CaddyCertificate[]
  unsupportedLines: number
  unsupportedSamples: string[]
  adaptFailureReason: string | null
}

/**
 * 分别解析「受管区域」与「受管区域外配置」：
 * - 外部用 `caddy adapt` 验证合法性、提取未接管 host/path 规则与 TLS 证书绑定；
 * - 受管区域用 `parseManagedRegionRules` 还原启用规则与 `# [disabled] ` 注释规则。
 */
const inspectCaddyConfig = async (
  text: string,
  targets: CaddyTargets,
  probes: CaddyProbes
): Promise<CaddyConfigInspection> => {
  const managedRegion = extractManagedRegionBody(text)
  const externalText =
    managedRegion !== null ? replaceManagedRegion(text, "").text : text
  const adaptFn = probes.adaptConfig ?? adaptCaddyConfig
  const externalAdapted = await adaptFn(targets.binaryPath, externalText)

  const externalRules = externalAdapted.ok
    ? extractRulesFromCaddyConfigJson(
        externalAdapted.config,
        externalText,
        "external"
      ).map(toExternalRule)
    : []
  const unsupportedSamples = externalAdapted.ok
    ? []
    : externalAdapted.samples.slice(0, UNSUPPORTED_SAMPLE_LIMIT)
  const unsupportedLines = unsupportedSamples.length
  const adaptFailureReason = externalAdapted.ok ? null : externalAdapted.reason

  const certificates = externalAdapted.ok
    ? await readCaddyCertificateDetails(
        extractTlsBindingsFromCaddyConfigJson(externalAdapted.config)
      )
    : []

  if (managedRegion === null) {
    return {
      managedRegionPresent: false,
      managedRules: [],
      externalRules,
      certificates,
      unsupportedLines,
      unsupportedSamples,
      adaptFailureReason,
    }
  }

  const parsedManaged = parseManagedRegionRules(
    managedRegion.bodyText,
    managedRegion.startLine
  )
  const managedRules: CaddyRule[] = parsedManaged.rules.map((rule) => ({
    id: rule.id,
    name: rule.name,
    note: rule.note,
    matchKind: rule.matchKind,
    host: rule.host,
    pathPrefix: rule.pathPrefix,
    stripPrefix: rule.stripPrefix,
    upstream: rule.upstream,
    enabled: rule.enabled,
    sortOrder: rule.sortOrder,
  }))

  return {
    managedRegionPresent: true,
    managedRules,
    externalRules,
    certificates,
    unsupportedLines,
    unsupportedSamples,
    adaptFailureReason,
  }
}

export const readCaddyStatus = async (
  targets: CaddyTargets = defaultCaddyTargets(),
  probes: CaddyProbes = defaultCaddyProbes
): Promise<CaddyStatus> => {
  const text = await readCaddyConfigText(targets.configFile)
  return collectStatus(targets, probes, extractManagedRegionBody(text) !== null)
}

export const readCaddyRules = async (
  targets: CaddyTargets = defaultCaddyTargets(),
  probes: CaddyProbes = defaultCaddyProbes
): Promise<CaddyRulesResponse> => {
  const text = await readCaddyConfigText(targets.configFile)
  const inspected = await inspectCaddyConfig(text, targets, probes)
  const status = await collectStatus(
    targets,
    probes,
    inspected.managedRegionPresent
  )

  const blockedReason = !inspected.managedRegionPresent
    ? "现有配置尚未建立受管区域标记（# hostdeck:rules:start / end），无法按规则编辑；可先在「配置文件」标签页直接编辑"
    : (inspected.adaptFailureReason ??
      (inspected.externalRules.length > 0
        ? "受管区域外还存在 host/path 转发规则，请先在「配置文件」里清理或移入受管区域"
        : null))

  return {
    status,
    rules: inspected.managedRules,
    externalRules: inspected.externalRules,
    certificates: inspected.certificates,
    unsupportedLines: inspected.unsupportedLines,
    unsupportedSamples: inspected.unsupportedSamples,
    rawContent: text,
    fileFingerprint: sha256Text(text),
    previewText: generateManagedRules(inspected.managedRules),
    writable: blockedReason === null,
    blockedReason,
  }
}

const prefixesOverlap = (left: string, right: string): boolean => {
  if (left === "/" || right === "/") return true
  return (
    left === right ||
    left.startsWith(`${right}/`) ||
    right.startsWith(`${left}/`)
  )
}

const matchKeyOf = (rule: CaddyRuleInput): string =>
  rule.matchKind === "host"
    ? `host:${rule.host ?? ""}`
    : `path:${rule.pathPrefix ?? ""}`

/** 校验整组草稿规则：字段格式、重复匹配、路径重叠，并返回规范化后的完整规则数组。 */
export const normalizeAndValidateDraftRules = (
  inputs: CaddyRuleInput[]
): { ok: true; rules: CaddyRule[] } | { ok: false; errors: string[] } => {
  const errors: string[] = []
  const normalizedList: CaddyRule[] = []
  const seenMatches = new Map<string, string>()
  const pathEntries: { name: string; raw: string; normalized: string }[] = []

  inputs.forEach((raw, index) => {
    const label = raw.name.trim() || `第 ${index + 1} 条规则`
    const name = raw.name.trim()
    if (name.length === 0 || name.length > 60) {
      errors.push(`${label}：名称长度须在 1 到 60 个字符之间`)
    }

    const host = raw.matchKind === "host" ? (raw.host ?? "").trim() : null
    const pathPrefix =
      raw.matchKind === "path" ? (raw.pathPrefix ?? "").trim() : null
    if (raw.matchKind === "host") {
      if (raw.pathPrefix !== null && raw.pathPrefix !== "") {
        errors.push(`${label}：host 匹配不能同时填写路径前缀`)
      }
      const hostErr = validateCaddyHost(host ?? "")
      if (hostErr !== null) errors.push(`${label}：${hostErr}`)
    } else {
      if (raw.host !== null && raw.host !== "") {
        errors.push(`${label}：路径匹配不能同时填写域名`)
      }
      const pathErr = validateCaddyPathPrefix(pathPrefix ?? "")
      if (pathErr !== null) errors.push(`${label}：${pathErr}`)
    }

    const upstream = raw.upstream.trim()
    const upstreamErr = validateCaddyUpstream(upstream)
    if (upstreamErr !== null) errors.push(`${label}：${upstreamErr}`)

    const item: CaddyRule = {
      id: raw.id ?? `draft_${index}_${caddyMatcherName(`${index}_${label}`)}`,
      name: name || label,
      note: raw.note.trim(),
      matchKind: raw.matchKind,
      host,
      pathPrefix,
      stripPrefix: raw.matchKind === "path" ? raw.stripPrefix : false,
      upstream,
      enabled: raw.enabled,
      sortOrder: index,
    }

    const key = matchKeyOf(item)
    const duplicate = seenMatches.get(key)
    if (duplicate !== undefined) {
      errors.push(`${label}：与「${duplicate}」使用了相同的匹配条件`)
    } else {
      seenMatches.set(key, item.name)
    }

    if (item.matchKind === "path" && item.pathPrefix !== null) {
      const normalized = normalizeCaddyPathPrefix(item.pathPrefix)
      for (const existing of pathEntries) {
        if (prefixesOverlap(normalized, existing.normalized)) {
          errors.push(
            `${label}：路径前缀 ${item.pathPrefix} 与「${existing.name}」（${existing.raw}）重叠`
          )
        }
      }
      pathEntries.push({
        name: item.name,
        raw: item.pathPrefix,
        normalized,
      })
    }

    normalizedList.push(item)
  })

  return errors.length > 0
    ? { ok: false, errors }
    : { ok: true, rules: normalizedList }
}

/** 写临时文件跑 `caddy validate`（无副作用，结束后删除临时文件）。 */
export const validateCandidateConfig = async (
  validateConfig: NonNullable<CaddyProbes["validateConfig"]>,
  binaryPath: string,
  configFile: string,
  candidate: string
): Promise<CaddyValidateCommandResult> => {
  const temp = path.join(
    path.dirname(configFile),
    `.${path.basename(configFile)}.${randomUUID().slice(0, 8)}.validate.tmp`
  )
  try {
    await writeFile(temp, candidate, "utf8")
    return await validateConfig(binaryPath, temp)
  } finally {
    await rm(temp, { force: true })
  }
}

/**
 * 预检页面编辑中的草稿规则：
 * 1. 校验每条规则的格式、唯一性与路径重叠；
 * 2. 核对当前 Caddyfile 受管区域与外部配置；
 * 3. 生成候选 Caddyfile 并调用官方 `caddy validate`。
 */
export const validateCaddyDraft = async (
  input: CaddyValidateInput,
  targets: CaddyTargets = defaultCaddyTargets(),
  probes: CaddyProbes = defaultCaddyProbes
): Promise<CaddyValidateResult> => {
  const text = await readCaddyConfigText(targets.configFile)
  if (
    input.expectedFingerprint !== undefined &&
    sha256Text(text) !== input.expectedFingerprint
  ) {
    return {
      valid: false,
      message: "Caddyfile 在本地已被外部修改，请先重新读取后再检查",
      errors: ["文件指纹已变化，请刷新后再试"],
      previewText: "",
    }
  }

  const validateFn = probes.validateConfig ?? defaultValidateCaddyFile
  const adaptFn = probes.adaptConfig ?? adaptCaddyConfig

  if (input.mode === "raw") {
    if (input.rawContent.trim() === "") {
      return {
        valid: false,
        message: "配置文件内容不能为空",
        errors: ["请输入有效的 Caddyfile 配置内容"],
        previewText: "",
      }
    }
    const adapted = await adaptFn(targets.binaryPath, input.rawContent)
    if (!adapted.ok) {
      return {
        valid: false,
        message: adapted.reason,
        errors: adapted.samples,
        previewText: "",
      }
    }
    const validated = await validateCandidateConfig(
      validateFn,
      targets.binaryPath,
      targets.configFile,
      input.rawContent
    )
    if (!validated.ok) {
      return {
        valid: false,
        message: `Caddy 官方校验未通过：${validated.firstLine}`,
        errors: [validated.firstLine],
        previewText: "",
      }
    }
    return {
      valid: true,
      message: "校验通过：Caddyfile 语法与配置有效",
      errors: [],
      previewText: "",
    }
  }

  const checked = normalizeAndValidateDraftRules(input.rules)
  if (!checked.ok) {
    return {
      valid: false,
      message: `发现 ${checked.errors.length} 处规则配置问题`,
      errors: checked.errors,
      previewText: "",
    }
  }

  const previewText = generateManagedRules(checked.rules)
  const inspected = await inspectCaddyConfig(text, targets, probes)
  if (!inspected.managedRegionPresent) {
    return {
      valid: false,
      message: "Caddyfile 中缺少受管区域标记",
      errors: ["找不到成对的 # hostdeck:rules:start / # hostdeck:rules:end"],
      previewText,
    }
  }
  if (inspected.adaptFailureReason !== null) {
    return {
      valid: false,
      message: inspected.adaptFailureReason,
      errors: inspected.unsupportedSamples,
      previewText,
    }
  }

  const replaced = replaceManagedRegion(text, previewText)
  if (!replaced.replaced) {
    return {
      valid: false,
      message: "配置文件里找不到成对的受管区域标记",
      errors: ["找不到成对的 # hostdeck:rules:start / # hostdeck:rules:end"],
      previewText,
    }
  }

  const validated = await validateCandidateConfig(
    validateFn,
    targets.binaryPath,
    targets.configFile,
    replaced.text
  )
  if (!validated.ok) {
    return {
      valid: false,
      message: `Caddy 官方校验未通过：${validated.firstLine}`,
      errors: [validated.firstLine],
      previewText,
    }
  }

  return {
    valid: true,
    message: `校验通过：共 ${checked.rules.length} 条规则，Caddyfile 语法与配置有效`,
    errors: [],
    previewText,
  }
}

export type CaddyApplyReadiness = {
  text: string
  candidate: string
  rules: CaddyRule[]
}

/**
 * 应用前的快速拒绝（全部只读预检，不写盘、不留任务记录）。
 */
export const assertCaddyApplyReady = async (
  input: CaddyApplyInput,
  targets: CaddyTargets = defaultCaddyTargets(),
  probes: CaddyProbes = defaultCaddyProbes
): Promise<CaddyApplyReadiness> => {
  const text = await readCaddyConfigText(targets.configFile)
  if (
    input.expectedFingerprint !== undefined &&
    sha256Text(text) !== input.expectedFingerprint
  ) {
    throw new PublicOperationError(
      409,
      `Caddyfile 已被其他程序修改，请重新读取后再应用：${targets.configFile}`
    )
  }

  if (input.mode === "raw") {
    if (input.rawContent.trim() === "") {
      throw new PublicOperationError(400, "配置文件内容不能为空")
    }
    const adaptFn = probes.adaptConfig ?? adaptCaddyConfig
    const adapted = await adaptFn(targets.binaryPath, input.rawContent)
    if (!adapted.ok) {
      throw new PublicOperationError(400, adapted.samples[0] ?? adapted.reason)
    }
    const extracted = extractRulesFromCaddyConfigJson(
      adapted.config,
      input.rawContent,
      "managed"
    ).map((rule, index) => ({
      id: rule.id,
      name:
        rule.matchKind === "host" ? (rule.host ?? "") : (rule.pathPrefix ?? ""),
      note: "",
      matchKind: rule.matchKind,
      host: rule.host,
      pathPrefix: rule.pathPrefix,
      stripPrefix: rule.stripPrefix,
      upstream: rule.upstream,
      enabled: true,
      sortOrder: index,
    }))
    return { text, candidate: input.rawContent, rules: extracted }
  }

  const checked = normalizeAndValidateDraftRules(input.rules)
  if (!checked.ok) {
    throw new PublicOperationError(400, checked.errors[0] ?? "规则配置无效")
  }

  const inspected = await inspectCaddyConfig(text, targets, probes)
  if (!inspected.managedRegionPresent) {
    throw new PublicOperationError(
      409,
      `现有配置尚未建立受管区域标记（# hostdeck:rules:start / end）：${targets.configFile}`
    )
  }
  if (inspected.adaptFailureReason !== null) {
    throw new PublicOperationError(
      409,
      `Caddyfile 解析失败（${targets.configFile}）：${inspected.adaptFailureReason}`
    )
  }
  if (inspected.externalRules.length > 0) {
    throw new PublicOperationError(
      409,
      `受管区域外还存在 host/path 转发规则，请先在「配置文件」里清理或移入受管区域：${targets.configFile}`
    )
  }

  const replaced = replaceManagedRegion(
    text,
    generateManagedRules(checked.rules)
  )
  if (!replaced.replaced) {
    throw new PublicOperationError(
      409,
      `配置文件里找不到成对的受管区域标记，无法安全替换：${targets.configFile}`
    )
  }
  return { text, candidate: replaced.text, rules: checked.rules }
}

/** 一键启动、停止或重启整个 Caddy 服务进程。 */
export const controlCaddyService = async (
  action: CaddyServiceAction["action"],
  targets: CaddyTargets = defaultCaddyTargets()
): Promise<string> => {
  const label = targets.launchdLabel
  if (process.platform === "linux") {
    return actOnSystemdService(action, { domain: "user", label })
  }

  const { filePath } = await resolveServicePlist({ domain: "user", label })
  const runtime = await readRuntime("user", label)

  if (action === "start") {
    if (!runtime.loaded) {
      await bootstrapPlist("user", filePath)
    }
    await setEnabled("user", label, true)
    await kickstart("user", label)
    return `已启动 Caddy 服务（${label}）`
  }

  if (action === "stop") {
    if (!runtime.loaded) {
      return `Caddy 服务当前未运行（${label}）`
    }
    // KeepAlive 为 true 时 kill 会被 launchd 立即拉起，使用 bootout 才能真正停止而不删 plist。
    await bootoutPlist("user", filePath)
    return `已停止 Caddy 服务（${label}）`
  }

  if (!runtime.loaded) {
    await bootstrapPlist("user", filePath)
    await setEnabled("user", label, true)
    await kickstart("user", label)
  } else {
    await kickstartRestart("user", label)
  }
  return `已重启 Caddy 服务（${label}）`
}
