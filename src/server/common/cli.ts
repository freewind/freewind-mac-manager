import { existsSync } from "node:fs"
import os from "node:os"
import path from "node:path"

/**
 * 常见 CLI 安装目录兜底清单。
 * launchd / Vite 等非登录 shell 进程往往只有精简 PATH，缺少 Homebrew / Cargo / 用户本地目录。
 */
export const defaultCliSearchDirs = (
  homeDir: string = os.homedir()
): string[] => [
  path.join(homeDir, ".cargo", "bin"),
  path.join(homeDir, ".local", "bin"),
  path.join(homeDir, "bin"),
  "/opt/homebrew/bin",
  "/opt/homebrew/sbin",
  "/usr/local/bin",
  "/usr/local/sbin",
  "/usr/bin",
  "/bin",
  "/usr/sbin",
  "/sbin",
]

export type ResolveCliBinOptions = {
  /** 优先检查的显式候选路径（如配置路径或已知固定安装路径）。 */
  candidates?: readonly string[]
  /** 覆盖 PATH（默认取 process.env.PATH），便于单测。 */
  envPath?: string
  /** 覆盖用户主目录（默认取 os.homedir()），便于单测。 */
  homeDir?: string
  /** 自定义存在性检查（默认 fs.existsSync），便于单测。 */
  exists?: (filePath: string) => boolean
}

/**
 * 查找外部 CLI 可执行文件的真实路径，找不到返回 null。
 * 查找顺序：显式 candidates -> 已带路径分隔符的 command -> PATH -> 常见目录兜底。
 */
export const findCliBin = (
  command: string,
  options?: ResolveCliBinOptions
): string | null => {
  const exists = options?.exists ?? existsSync
  const trimmed = command.trim()

  for (const candidate of options?.candidates ?? []) {
    const clean = candidate.trim()
    if (clean && exists(clean)) return clean
  }

  if (!trimmed) return null

  if (trimmed.includes("/") || trimmed.includes("\\")) {
    return exists(trimmed) ? trimmed : null
  }

  const pathDirs = (options?.envPath ?? process.env.PATH ?? "")
    .split(path.delimiter)
    .filter(Boolean)
  const searchDirs = [
    ...new Set([...pathDirs, ...defaultCliSearchDirs(options?.homeDir)]),
  ]
  for (const dir of searchDirs) {
    const full = path.join(dir, trimmed)
    if (exists(full)) return full
  }
  return null
}

/**
 * 解析外部 CLI 可执行文件路径：命中时返回绝对路径，未命中时回退原始命令名
 * （交由下游 spawn/execFile 按系统默认方式报错，不掩盖缺失事实）。
 */
export const resolveCliBin = (
  command: string,
  options?: ResolveCliBinOptions
): string => findCliBin(command, options) ?? command.trim()
