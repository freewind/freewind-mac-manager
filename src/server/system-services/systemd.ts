import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"
import { resolveCliBin } from "@server/common/cli"
import { moveToTrash } from "@server/common/file-actions"
import { PublicOperationError } from "@server/common/public-error"
import type {
  ServiceDomain,
  ServiceLogStream,
  ServiceLogsResponse,
  ServiceState,
  ServicesResponse,
  SystemService,
} from "@shared/api-contract"

const execFileAsync = promisify(execFile)
const MAX_BUFFER = 8 * 1024 * 1024

const runSystemctl = async (args: string[]): Promise<string> => {
  const bin = existsSync("/usr/bin/systemctl")
    ? "/usr/bin/systemctl"
    : "systemctl"
  const { stdout } = await execFileAsync(resolveCliBin(bin), args, {
    maxBuffer: MAX_BUFFER,
    timeout: 15_000,
  })
  return stdout
}

const runJournalctl = async (args: string[]): Promise<string> => {
  const bin = existsSync("/usr/bin/journalctl")
    ? "/usr/bin/journalctl"
    : "journalctl"
  const { stdout } = await execFileAsync(resolveCliBin(bin), args, {
    maxBuffer: MAX_BUFFER,
    timeout: 15_000,
  })
  return stdout
}

const isRootUser = (): boolean => (process.getuid?.() ?? 1000) === 0

const parseEnvironmentLine = (raw: string): Record<string, string> => {
  const env: Record<string, string> = {}
  for (const token of raw.split(/\s+/)) {
    const eq = token.indexOf("=")
    if (eq > 0) {
      env[token.slice(0, eq)] = token.slice(eq + 1)
    }
  }
  return env
}

const parseExecStart = (raw: string): { program: string; args: string[] } => {
  const pathMatch = /path=([^;\s}]+)/.exec(raw)
  const argvMatch = /argv\[\]=([^;\n}]+)/.exec(raw)
  const program = pathMatch?.[1] ?? ""
  const argsText = argvMatch?.[1]?.trim() ?? ""
  const parts = argsText ? argsText.split(/\s+/) : []
  return {
    program: program || parts[0] || "",
    args: parts,
  }
}

const mapSystemdState = (
  activeState: string,
  unitFileState: string
): ServiceState => {
  if (activeState === "active" || activeState === "activating") return "running"
  if (activeState === "failed") return "failed"
  if (unitFileState === "disabled" || unitFileState === "masked") {
    return "disabled"
  }
  return "stopped"
}

const collectUnitNames = async (
  domain: "system" | "user"
): Promise<string[]> => {
  const prefix = domain === "user" ? ["--user"] : []
  const [unitFilesRes, unitsRes] = await Promise.all([
    runSystemctl([
      ...prefix,
      "list-unit-files",
      "--type=service",
      "--no-pager",
      "--no-legend",
    ]).catch(() => ""),
    runSystemctl([
      ...prefix,
      "list-units",
      "--type=service",
      "--all",
      "--no-pager",
      "--no-legend",
    ]).catch(() => ""),
  ])

  const names = new Set<string>()
  for (const line of unitFilesRes.split("\n")) {
    const token = line.trim().split(/\s+/)[0]
    if (token?.endsWith(".service") && !token.includes("@")) {
      names.add(token)
    }
  }
  for (const line of unitsRes.split("\n")) {
    const cleaned = line.replace(/^●\s*/, "").trim()
    const token = cleaned.split(/\s+/)[0]
    if (token?.endsWith(".service")) {
      names.add(token)
    }
  }
  return [...names]
}

const SHOW_PROPERTIES = [
  "Id",
  "LoadState",
  "ActiveState",
  "SubState",
  "UnitFileState",
  "MainPID",
  "ExecMainStatus",
  "ExecStart",
  "WorkingDirectory",
  "FragmentPath",
  "Environment",
  "Restart",
  "Type",
].join(",")

const parseShowBlocks = (raw: string): Map<string, string>[] => {
  const blocks: Map<string, string>[] = []
  let current = new Map<string, string>()
  for (const line of raw.split("\n")) {
    if (line.trim() === "") {
      if (current.size > 0) {
        blocks.push(current)
        current = new Map<string, string>()
      }
      continue
    }
    const eq = line.indexOf("=")
    if (eq > 0) {
      current.set(line.slice(0, eq), line.slice(eq + 1))
    }
  }
  if (current.size > 0) blocks.push(current)
  return blocks
}

const readUnitFileQuiet = async (filePath: string): Promise<string> => {
  if (!filePath) return ""
  try {
    return await readFile(filePath, "utf8")
  } catch {
    return ""
  }
}

export const listSystemdServices = async (helpers: {
  collectStartTimes: () => Promise<Map<number, number>>
  collectPortsByPid: () => Promise<Map<number, number[]>>
}): Promise<ServicesResponse> => {
  const [startTimes, portsByPid, systemUnits, userUnits] = await Promise.all([
    helpers.collectStartTimes(),
    helpers.collectPortsByPid(),
    collectUnitNames("system"),
    collectUnitNames("user"),
  ])

  const services: SystemService[] = []
  const skipped: { path: string; reason: string }[] = []

  const loadDomain = async (
    domain: "system" | "user",
    units: string[]
  ): Promise<void> => {
    if (units.length === 0) return
    const chunkSize = 80
    for (let i = 0; i < units.length; i += chunkSize) {
      const slice = units.slice(i, i + chunkSize)
      const args = [
        ...(domain === "user" ? ["--user"] : []),
        "show",
        ...slice,
        `--property=${SHOW_PROPERTIES}`,
      ]
      let output = ""
      try {
        output = await runSystemctl(args)
      } catch (error) {
        skipped.push({
          path: `systemd:${domain}`,
          reason: error instanceof Error ? error.message : String(error),
        })
        continue
      }

      const blocks = parseShowBlocks(output)
      const unitTexts = await Promise.all(
        blocks.map((block) =>
          readUnitFileQuiet(block.get("FragmentPath") ?? "")
        )
      )

      for (let idx = 0; idx < blocks.length; idx++) {
        const block = blocks[idx]
        if (!block) continue
        const id = block.get("Id") ?? ""
        if (!id) continue
        const label = id.replace(/\.service$/, "")
        const fragmentPath = block.get("FragmentPath") ?? ""
        const loadState = block.get("LoadState") ?? ""
        const activeState = block.get("ActiveState") ?? ""
        const unitFileState = block.get("UnitFileState") ?? ""
        const rawPid = Number(block.get("MainPID") ?? "0")
        const pid = Number.isInteger(rawPid) && rawPid > 0 ? rawPid : null
        const rawExit = Number(block.get("ExecMainStatus") ?? "")
        const lastExitCode = Number.isFinite(rawExit) ? rawExit : null
        const exec = parseExecStart(block.get("ExecStart") ?? "")
        const restart = (block.get("Restart") ?? "").toLowerCase()
        const disabled =
          unitFileState === "disabled" || unitFileState === "masked"

        // 只保留系统级自定义单元、已启用/运行/失败的常用服务，减少数百个静态内核/一次性单元的噪声
        const isCustomPath =
          fragmentPath.startsWith("/etc/systemd/") ||
          fragmentPath.includes("/.config/systemd/")
        if (
          !isCustomPath &&
          activeState !== "active" &&
          activeState !== "failed" &&
          unitFileState !== "enabled"
        ) {
          continue
        }

        services.push({
          label,
          domain,
          filePath: fragmentPath || `${id}`,
          exists: Boolean(fragmentPath && existsSync(fragmentPath)),
          loaded: loadState === "loaded",
          disabled,
          state: mapSystemdState(activeState, unitFileState),
          pid,
          lastExitCode,
          startedAt: pid !== null ? (startTimes.get(pid) ?? null) : null,
          program: exec.program,
          args: exec.args,
          runAtLoad: unitFileState === "enabled",
          keepAlive: restart === "always" || restart === "on-failure",
          startInterval: null,
          workingDirectory: block.get("WorkingDirectory") || null,
          stdoutPath: null,
          stderrPath: null,
          environment: parseEnvironmentLine(block.get("Environment") ?? ""),
          processType: block.get("Type") || null,
          throttleInterval: null,
          requiresRoot: domain === "system" && !isRootUser(),
          listeningPorts: pid !== null ? (portsByPid.get(pid) ?? []) : [],
          plist: unitTexts[idx] ?? "",
        })
      }
    }
  }

  await Promise.all([
    loadDomain("system", systemUnits),
    loadDomain("user", userUnits),
  ])

  services.sort((left, right) => {
    const leftCustom =
      left.filePath.startsWith("/etc/systemd/") ||
      left.filePath.includes("/.config/systemd/")
        ? 0
        : 1
    const rightCustom =
      right.filePath.startsWith("/etc/systemd/") ||
      right.filePath.includes("/.config/systemd/")
        ? 0
        : 1
    if (leftCustom !== rightCustom) return leftCustom - rightCustom
    return left.label.localeCompare(right.label)
  })
  return { services, skipped }
}

export const readSystemdServiceLogs = async (options: {
  label: string
  domain: ServiceDomain
  stream: ServiceLogStream
  lines: number
}): Promise<ServiceLogsResponse> => {
  const unitName = `${options.label}.service`
  const args = [
    ...(options.domain === "user" ? ["--user"] : []),
    "-u",
    unitName,
    "-n",
    String(options.lines),
    "--no-pager",
    "-o",
    "short-iso",
  ]
  const content = await runJournalctl(args).catch((error) => {
    throw new PublicOperationError(
      500,
      `读取 journald 日志失败：${error instanceof Error ? error.message : String(error)}`
    )
  })
  return {
    label: options.label,
    domain: options.domain,
    stream: options.stream,
    path: `journald:${unitName}`,
    exists: true,
    size: Buffer.byteLength(content, "utf8"),
    modified: Math.floor(Date.now() / 1000),
    truncated: false,
    content,
  }
}

const assertSystemdWritable = (domain: ServiceDomain, label: string): void => {
  if (domain !== "user" && !isRootUser()) {
    throw new PublicOperationError(
      403,
      `${label} 是系统级 systemd 服务，当前进程以普通用户运行，无权限执行修改操作。`
    )
  }
}

export const actOnSystemdService = async (
  action:
    | "start"
    | "stop"
    | "restart"
    | "load"
    | "unload"
    | "trash"
    | "enable"
    | "disable"
    | "reveal",
  target: { label: string; domain: ServiceDomain }
): Promise<string> => {
  if (action === "reveal") {
    throw new PublicOperationError(400, "Linux 无桌面访达，不支持定位服务文件")
  }
  assertSystemdWritable(target.domain, target.label)
  const unit = `${target.label}.service`
  const prefix = target.domain === "user" ? ["--user"] : []

  switch (action) {
    case "start":
      await runSystemctl([...prefix, "start", unit])
      return `已启动 ${target.label}`
    case "stop":
      await runSystemctl([...prefix, "stop", unit])
      return `已停止 ${target.label}`
    case "restart":
      await runSystemctl([...prefix, "restart", unit])
      return `已重启 ${target.label}`
    case "load":
      await runSystemctl([...prefix, "daemon-reload"])
      await runSystemctl([...prefix, "start", unit])
      return `已重载并启动 ${target.label}`
    case "enable":
      await runSystemctl([...prefix, "enable", unit])
      return `已启用 ${target.label}`
    case "disable":
      await runSystemctl([...prefix, "disable", unit])
      return `已禁用 ${target.label}`
    case "unload":
    case "trash": {
      const userUnitFile = path.join(os.homedir(), ".config/systemd/user", unit)
      if (!existsSync(userUnitFile)) {
        throw new PublicOperationError(
          404,
          `找不到用户单元文件：${userUnitFile}`
        )
      }
      if (action === "unload") {
        await runSystemctl([...prefix, "stop", unit]).catch(() => {})
        await runSystemctl([...prefix, "disable", unit]).catch(() => {})
      }
      const msg = await moveToTrash(userUnitFile)
      return `已处理 ${target.label}：${msg}`
    }
  }
}
