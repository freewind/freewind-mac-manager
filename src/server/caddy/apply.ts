import { execFile } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import {
  chmod,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import { get as httpGet } from "node:http"
import path from "node:path"
import { resolveCliBin } from "@server/common/cli"
import { PublicOperationError } from "@server/common/public-error"
import { CADDY_BACKUP_DIR } from "@server/env"
import type {
  CaddyApplyInput,
  CaddyApplyResult,
  CaddyApplyStatus,
  CaddyRule,
  TaskProgress,
} from "@shared/api-contract"
import {
  assertCaddyApplyReady,
  type CaddyProbes,
  type CaddyTargets,
  type CaddyValidateCommandResult,
  defaultCaddyProbes,
  defaultCaddyTargets,
  defaultValidateCaddyFile,
  validateCandidateConfig,
} from "./service"
import { type CaddyApplyRecord, type CaddyStore, getCaddyStore } from "./store"

/**
 * 把草稿规则应用到真实 Caddyfile：
 * 预检 → 校验 → 备份 → 原子写 →（若运行中则）平滑加载与核实 → 记录历史。
 */

const RELOAD_TIMEOUT_MS = 30_000
const VERIFY_TIMEOUT_MS = 5_000
const COMMAND_MAX_BUFFER = 1024 * 1024
const BACKUP_KEEP = 20

export type CaddyCommandResult = CaddyValidateCommandResult

export type CaddyCommands = {
  validate: (configFile: string) => Promise<CaddyCommandResult>
  reload: (configFile: string) => Promise<CaddyCommandResult>
}

export type CaddyApplyOutcome = {
  result: CaddyApplyResult
  message: string
  status: CaddyApplyStatus
}

export class CaddyUnknownResultError extends Error {
  constructor(
    readonly outcome: CaddyApplyOutcome,
    message: string
  ) {
    super(message)
    this.name = "CaddyUnknownResultError"
  }
}

export type CaddyApplyOptions = {
  input: CaddyApplyInput
  targets?: CaddyTargets
  probes?: CaddyProbes
  commands?: CaddyCommands
  readRunningConfig?: (adminUrl: string) => Promise<unknown>
  store?: CaddyStore
  backupDir?: string
  report?: (progress: TaskProgress) => void
}

const sha256 = (text: string): string =>
  createHash("sha256").update(text).digest("hex")

const runCaddy = (
  binaryPath: string,
  args: string[],
  timeout: number
): Promise<CaddyCommandResult> =>
  new Promise((resolve) => {
    execFile(
      resolveCliBin(binaryPath),
      args,
      { timeout, maxBuffer: COMMAND_MAX_BUFFER },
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

const firstOutputLine = (stderr: string, stdout: string): string => {
  for (const text of [stderr, stdout]) {
    for (const raw of text.split("\n")) {
      const line = raw.trim()
      if (line.length > 0) return line.slice(0, 300)
    }
  }
  return "caddy 未输出原因"
}

export const defaultCaddyCommands = (targets: CaddyTargets): CaddyCommands => ({
  validate: (configFile) =>
    defaultValidateCaddyFile(targets.binaryPath, configFile),
  reload: (configFile) =>
    runCaddy(
      targets.binaryPath,
      ["reload", "--config", configFile, "--adapter", "caddyfile"],
      RELOAD_TIMEOUT_MS
    ),
})

export const fetchRunningConfig = (adminUrl: string): Promise<unknown> =>
  new Promise((resolve, reject) => {
    let body = ""
    const req = httpGet(`${adminUrl.replace(/\/+$/, "")}/config/`, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`读取运行配置失败（HTTP ${res.statusCode}）`))
        return
      }
      res.on("data", (chunk: Buffer) => {
        body += chunk
      })
      res.on("end", () => {
        try {
          resolve(JSON.parse(body))
        } catch (error) {
          reject(error)
        }
      })
    })
    req.on("error", reject)
    req.setTimeout(VERIFY_TIMEOUT_MS, () => {
      req.destroy()
      reject(new Error("读取运行配置超时"))
    })
  })

const VERIFY_KEYS = ["dial", "host", "path"] as const
type VerifyKey = (typeof VERIFY_KEYS)[number]
type CaddyRunningValues = Record<VerifyKey, Set<string>>

const collectRunningValues = (
  node: unknown,
  values: CaddyRunningValues
): void => {
  if (Array.isArray(node)) {
    for (const item of node) collectRunningValues(item, values)
    return
  }
  if (typeof node !== "object" || node === null) return
  for (const [key, value] of Object.entries(node)) {
    if ((VERIFY_KEYS as readonly string[]).includes(key)) {
      const items = Array.isArray(value) ? value : [value]
      for (const item of items) {
        if (typeof item === "string") values[key as VerifyKey].add(item)
      }
    }
    collectRunningValues(value, values)
  }
}

const readRunningValues = (node: unknown): CaddyRunningValues => {
  const values: CaddyRunningValues = {
    dial: new Set(),
    host: new Set(),
    path: new Set(),
  }
  collectRunningValues(node, values)
  return values
}

const missingTargets = (
  rules: CaddyRule[],
  values: CaddyRunningValues
): string[] => {
  const missing: string[] = []
  for (const rule of rules.filter((item) => item.enabled)) {
    // caddy adapt / running config 把 https://host:port 的拨号存成 host:port。
    const expectedDial = rule.upstream.replace(/^https?:\/\//, "")
    if (!values.dial.has(expectedDial)) missing.push(`上游 ${rule.upstream}`)
    if (
      rule.matchKind === "host" &&
      rule.host !== null &&
      !values.host.has(rule.host)
    ) {
      missing.push(`域名 ${rule.host}`)
    }
    if (
      rule.matchKind === "path" &&
      rule.pathPrefix !== null &&
      !values.path.has(rule.pathPrefix)
    ) {
      missing.push(`路径 ${rule.pathPrefix}`)
    }
  }
  return missing
}

const runningFingerprintOf = (values: CaddyRunningValues): string =>
  sha256(
    JSON.stringify({
      dial: [...values.dial].sort(),
      host: [...values.host].sort(),
      path: [...values.path].sort(),
    })
  )

const pad = (value: number): string => String(value).padStart(2, "0")

const backupStamp = (date: Date): string =>
  [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join("")

const writeBackup = async (
  backupDir: string,
  text: string
): Promise<string> => {
  await mkdir(backupDir, { recursive: true })
  const file = path.join(backupDir, `${backupStamp(new Date())}-Caddyfile`)
  await writeFile(file, text, "utf8")
  try {
    const entries = (await readdir(backupDir))
      .filter((name) => name.endsWith("-Caddyfile"))
      .sort()
    for (const name of entries.slice(
      0,
      Math.max(0, entries.length - BACKUP_KEEP)
    )) {
      await rm(path.join(backupDir, name), { force: true })
    }
  } catch {
    // 清理旧备份失败不影响本次应用。
  }
  return file
}

const atomicWrite = async (target: string, content: string): Promise<void> => {
  const directory = path.dirname(target)
  const temp = path.join(
    directory,
    `.${path.basename(target)}.${randomUUID().slice(0, 8)}.tmp`
  )
  try {
    const mode = (await stat(target)).mode & 0o7777
    await writeFile(temp, content, { encoding: "utf8", mode })
    await chmod(temp, mode)
    await rename(temp, target)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

const restoreFromBackup = async (
  target: string,
  backupFile: string
): Promise<void> => {
  await atomicWrite(target, await readFile(backupFile, "utf8"))
}

const noProgress = (): void => {}

export const applyCaddyRules = async (
  options: CaddyApplyOptions
): Promise<CaddyApplyOutcome> => {
  const targets = options.targets ?? defaultCaddyTargets()
  const probes = options.probes ?? defaultCaddyProbes
  const commands = options.commands ?? defaultCaddyCommands(targets)
  const readRunningConfig = options.readRunningConfig ?? fetchRunningConfig
  const store = options.store ?? getCaddyStore()
  const backupDir = options.backupDir ?? CADDY_BACKUP_DIR
  const report = options.report ?? noProgress

  const progress = (done: number, stage: string, target: string | null) =>
    report({
      done,
      total: 5,
      bytesDone: null,
      bytesTotal: null,
      stage,
      currentTarget: target,
    })

  // 1 预检与官方语法校验：到这一步为止失败不改文件、不留记录。
  progress(0, "校验配置", targets.configFile)
  const ready = await assertCaddyApplyReady(options.input, targets, probes)
  const validated = await validateCandidateConfig(
    (_bin, file) => commands.validate(file),
    targets.binaryPath,
    targets.configFile,
    ready.candidate
  )
  if (!validated.ok) {
    throw new PublicOperationError(
      400,
      `配置校验未通过：${validated.firstLine}`
    )
  }

  const record = (
    status: CaddyApplyStatus,
    message: string,
    verified: boolean,
    runningFingerprint: string | null,
    backupFile: string | null
  ): CaddyApplyResult => {
    const entry: CaddyApplyRecord = {
      id: randomUUID(),
      appliedAt: Math.floor(Date.now() / 1000),
      status,
      message,
      rules: ready.rules,
      generatedText: ready.candidate,
      configFingerprint: sha256(ready.candidate),
      runningFingerprint,
    }
    store.insertApplyRecord(entry)
    return {
      message,
      versionId: entry.id,
      appliedAt: entry.appliedAt,
      ruleCount: ready.rules.length,
      verified,
      backupFile,
    }
  }

  // 2 备份
  progress(1, "备份", backupDir)
  const backupFile = await writeBackup(backupDir, ready.text)

  // 3 原子写
  progress(2, "写入文件", targets.configFile)
  await atomicWrite(targets.configFile, ready.candidate)

  // 4 若管理接口可达则平滑加载并核实；若服务当前已停则仅保存配置文件，启动时即生效。
  const adminReachable = await probes.isAdminReachable(targets.adminUrl)
  if (!adminReachable) {
    progress(5, "完成", null)
    const message = `已校验并写入 ${ready.rules.length} 条规则到 Caddyfile（Caddy 当前未运行或管理接口不可达，启动后生效）`
    const result = record("success", message, false, null, backupFile)
    return { result, message, status: "success" }
  }

  progress(3, "加载配置", targets.configFile)
  const reloaded = await commands.reload(targets.configFile)
  if (!reloaded.ok) {
    if (reloaded.timedOut) {
      const message =
        "加载配置超时或中断，无法确认是否已生效；文件未被还原，请核实运行配置后再决定是否恢复"
      const result = record("unknown", message, false, null, backupFile)
      progress(5, "完成", null)
      throw new CaddyUnknownResultError(
        { result, message, status: "unknown" },
        message
      )
    }
    await restoreFromBackup(targets.configFile, backupFile)
    const message = `配置未生效，文件已还原；运行中的配置仍是旧版本：${reloaded.firstLine}`
    record("failed", message, false, null, backupFile)
    progress(5, "完成", null)
    throw new PublicOperationError(500, message)
  }

  progress(4, "核实", targets.adminUrl)
  let runningValues: CaddyRunningValues | null = null
  try {
    runningValues = readRunningValues(await readRunningConfig(targets.adminUrl))
  } catch {
    runningValues = null
  }
  progress(5, "完成", null)

  if (runningValues === null) {
    const message =
      "配置已写入并已加载，但无法确认运行配置是否已生效；请核实后再决定是否恢复上一版本"
    const result = record("unknown", message, false, null, backupFile)
    return { result, message, status: "unknown" }
  }

  const missing = missingTargets(ready.rules, runningValues)
  if (missing.length > 0) {
    const message = `文件已写入并已加载，但运行配置里未核实到全部规则（${missing.join(
      "、"
    )}），请检查或恢复上一版本`
    const result = record("failed", message, false, null, backupFile)
    return { result, message, status: "failed" }
  }

  const message = `已保存并应用 ${ready.rules.length} 条规则，且在运行配置里核实生效`
  const result = record(
    "success",
    message,
    true,
    runningFingerprintOf(runningValues),
    backupFile
  )
  return { result, message, status: "success" }
}
