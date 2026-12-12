import { spawn } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import { createInterface } from "node:readline"
import { resolveCliBin } from "@server/common/cli"
import { PublicOperationError } from "@server/common/public-error"
import { stringify as stringifyToml } from "smol-toml"

export type CliSkippedPath = {
  path: string
  reason: string
}

export type CliStatusResponse = {
  ready: boolean
  data_dir: string
  index_path: string
  config_path: string
  platform: string
  built_at_ms: number | null
  updated_at_ms: number | null
  roots: string[]
  dir_count: number
  file_count: number
  folded_count: number
  total_size: number
  total_allocated_size: number
  index_size_bytes: number
  incremental_capable: boolean
  incremental_reason: string | null
  skipped_count: number
  skipped_paths: CliSkippedPath[]
}

export type CliUpdateProgress = {
  event?: string
  phase: string
  mode: string
  dirs: number
  files: number
  folded: number
  skipped: number
  total_size: number
  changed_dirs_done?: number | null
  changed_dirs_total?: number | null
  current_path?: string | null
  elapsed_ms: number
}

export type CliUpdateResponse = {
  mode: string
  roots: string[]
  changed_dirs: number | null
  fallback_reason: string | null
  dir_count: number
  file_count: number
  folded_count: number
  total_size: number
  total_allocated_size: number
  index_size_bytes: number
  skipped_count: number
  updated_at_ms: number
  elapsed_ms: number
}

export type CliEntryItem = {
  path: string
  name: string
  kind: "file" | "dir"
  size: number
  allocated_size: number
  file_count?: number
  dir_count?: number
  mtime_ms: number
  birthtime_ms?: number
  dev?: number
  inode?: number
  nlink?: number
  hidden: boolean
  readonly?: boolean
  folded: boolean
  score?: number
}

export type CliSearchResponse = {
  roots: string[]
  keyword: string | null
  mode: string
  items: CliEntryItem[]
  total_matches: number
  limit: number
  truncated: boolean
  indexed_at_ms: number | null
  elapsed_ms: number
  debug?: Record<string, unknown>
}

export type CliBrowseResponse = {
  path: string
  items: CliEntryItem[]
  total_count: number
  truncated: boolean
  indexed_at_ms: number | null
}

export type CliConfig = {
  roots: string[]
  exclude: string
  fold: string[]
  workers: number
  default_search_limit: number
}

export type CliCleanResponse = {
  removed: boolean
}

export type FsIndexSearchOptions = {
  keyword?: string
  roots?: string[]
  mode?: "fuzzy" | "substring" | "wildcard" | "exact"
  caseSensitive?: boolean
  kind?: "all" | "file" | "dir"
  ext?: string[]
  glob?: string
  exclude?: string[]
  maxDepth?: number
  noHidden?: boolean
  minSize?: number
  sort?:
    | "score"
    | "name"
    | "size"
    | "allocated"
    | "mtime"
    | "path"
    | "path-length"
  order?: "asc" | "desc"
  limit?: number
  signal?: AbortSignal
}

export type FsIndexBrowseOptions = {
  path: string
  kind?: "all" | "file" | "dir"
  sort?:
    | "score"
    | "name"
    | "size"
    | "allocated"
    | "mtime"
    | "path"
    | "path-length"
  order?: "asc" | "desc"
  limit?: number
  signal?: AbortSignal
}

export type FsIndexUpdateOptions = {
  full?: boolean
  noFullFallback?: boolean
  paths?: string[]
  onProgress?: (progress: CliUpdateProgress) => void
  signal?: AbortSignal
}

export class FreewindFsIndexError extends Error {
  constructor(
    message: string,
    readonly exitCode: number | null,
    readonly stderr: string
  ) {
    super(message)
    this.name = "FreewindFsIndexError"
  }

  get isNotReady(): boolean {
    return /index not found|not built/i.test(this.stderr || this.message)
  }

  get isLockConflict(): boolean {
    return /lock|already running|busy/i.test(this.stderr || this.message)
  }
}

export type FreewindFsIndexClientOptions = {
  bin?: string
  dataDir?: string
}

const DEFAULT_REFRESH_DEBOUNCE_MS = 500

const buildSearchArgs = (
  opts: FsIndexSearchOptions,
  format: "json" | "jsonl"
): string[] => {
  const args: string[] = ["search", format === "json" ? "--json" : "--jsonl"]
  if (opts.roots) {
    for (const root of opts.roots) {
      if (root.trim().length > 0) {
        args.push("--root", root)
      }
    }
  }
  if (opts.mode) args.push("--mode", opts.mode)
  if (opts.caseSensitive) args.push("--case-sensitive")
  if (opts.kind) args.push("--kind", opts.kind)
  if (opts.ext && opts.ext.length > 0) {
    args.push("--ext", opts.ext.join(","))
  }
  if (opts.glob) args.push("--glob", opts.glob)
  if (opts.exclude) {
    for (const rule of opts.exclude) {
      if (rule.trim().length > 0) {
        args.push("--exclude", rule)
      }
    }
  }
  if (opts.maxDepth !== undefined) {
    args.push("--max-depth", String(opts.maxDepth))
  }
  if (opts.noHidden) args.push("--no-hidden")
  if (opts.minSize !== undefined && opts.minSize > 0) {
    args.push("--min-size", String(Math.floor(opts.minSize)))
  }
  if (opts.sort) args.push("--sort", opts.sort)
  if (opts.order) args.push("--order", opts.order)
  if (opts.limit !== undefined) {
    args.push("--limit", String(opts.limit))
  }
  const keyword = opts.keyword?.trim()
  if (keyword) {
    args.push("--", keyword)
  }
  return args
}

export class FreewindFsIndexClient {
  readonly bin: string
  readonly dataDir?: string
  private pendingRefreshDirs = new Set<string>()
  private refreshTimer: ReturnType<typeof setTimeout> | null = null
  private refreshRunning = false

  constructor(options?: FreewindFsIndexClientOptions) {
    this.bin =
      options?.bin ??
      process.env.FREEWIND_FS_INDEX_BIN ??
      resolveCliBin("freewind-fs-index")
    this.dataDir = options?.dataDir ?? process.env.FREEWIND_FS_INDEX_HOME
  }

  private withBaseArgs(args: string[]): string[] {
    if (this.dataDir) {
      return ["--data-dir", this.dataDir, ...args]
    }
    return args
  }

  private spawnCli(
    args: string[],
    signal?: AbortSignal
  ): ReturnType<typeof spawn> {
    const child = spawn(this.bin, this.withBaseArgs(args), {
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    })
    if (signal) {
      if (signal.aborted) {
        child.kill("SIGTERM")
      } else {
        const onAbort = () => {
          child.kill("SIGTERM")
        }
        signal.addEventListener("abort", onAbort, { once: true })
        child.once("close", () => {
          signal.removeEventListener("abort", onAbort)
        })
      }
    }
    return child
  }

  private execJson<T>(args: string[], signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const child = this.spawnCli(args, signal)
      const stdoutChunks: Buffer[] = []
      const stderrChunks: Buffer[] = []

      child.stdout?.on("data", (chunk: Buffer) => stdoutChunks.push(chunk))
      child.stderr?.on("data", (chunk: Buffer) => stderrChunks.push(chunk))

      child.once("error", (error) => {
        reject(
          new FreewindFsIndexError(
            `启动 freewind-fs-index 失败: ${error.message}`,
            null,
            error.message
          )
        )
      })

      child.once("close", (code) => {
        const stdout = Buffer.concat(stdoutChunks).toString("utf8").trim()
        const stderr = Buffer.concat(stderrChunks).toString("utf8").trim()
        if (signal?.aborted) {
          reject(new Error("已取消"))
          return
        }
        if (code !== 0) {
          reject(
            new FreewindFsIndexError(
              stderr || stdout || `freewind-fs-index 退出码 ${code}`,
              code,
              stderr || stdout
            )
          )
          return
        }
        try {
          resolve(JSON.parse(stdout) as T)
        } catch (error) {
          reject(
            new FreewindFsIndexError(
              `解析 freewind-fs-index JSON 输出失败: ${error instanceof Error ? error.message : String(error)}`,
              code,
              stderr || stdout
            )
          )
        }
      })
    })
  }

  status(signal?: AbortSignal): Promise<CliStatusResponse> {
    return this.execJson<CliStatusResponse>(["status", "--json"], signal)
  }

  update(options: FsIndexUpdateOptions = {}): Promise<CliUpdateResponse> {
    const args: string[] = ["update", "--progress", "--json"]
    if (options.full) args.push("--full")
    if (options.noFullFallback) args.push("--no-full-fallback")
    if (options.paths && options.paths.length > 0) {
      args.push("--", ...options.paths)
    }

    return new Promise<CliUpdateResponse>((resolve, reject) => {
      const child = this.spawnCli(args, options.signal)
      const stdoutChunks: Buffer[] = []
      const stderrLines: string[] = []

      child.stdout?.on("data", (chunk: Buffer) => stdoutChunks.push(chunk))

      if (child.stderr) {
        const rl = createInterface({ input: child.stderr, crlfDelay: Infinity })
        rl.on("line", (line) => {
          const trimmed = line.trim()
          if (!trimmed) return
          try {
            const parsed = JSON.parse(trimmed) as CliUpdateProgress
            if (
              parsed &&
              typeof parsed === "object" &&
              typeof parsed.phase === "string"
            ) {
              options.onProgress?.(parsed)
              return
            }
          } catch {
            // 非 JSONL 进度行作为错误日志保留
          }
          stderrLines.push(trimmed)
        })
      }

      child.once("error", (error) => {
        reject(
          new FreewindFsIndexError(
            `启动 freewind-fs-index 失败: ${error.message}`,
            null,
            error.message
          )
        )
      })

      child.once("close", (code) => {
        const stdout = Buffer.concat(stdoutChunks).toString("utf8").trim()
        const stderr = stderrLines.join("\n").trim()
        if (options.signal?.aborted) {
          reject(new Error("已取消"))
          return
        }
        if (code !== 0) {
          reject(
            new FreewindFsIndexError(
              stderr || stdout || `freewind-fs-index update 退出码 ${code}`,
              code,
              stderr || stdout
            )
          )
          return
        }
        try {
          resolve(JSON.parse(stdout) as CliUpdateResponse)
        } catch (error) {
          reject(
            new FreewindFsIndexError(
              `解析 update 输出失败: ${error instanceof Error ? error.message : String(error)}`,
              code,
              stderr || stdout
            )
          )
        }
      })
    })
  }

  search(options: FsIndexSearchOptions = {}): Promise<CliSearchResponse> {
    return this.execJson<CliSearchResponse>(
      buildSearchArgs(options, "json"),
      options.signal
    )
  }

  async searchStream(
    options: FsIndexSearchOptions & {
      onItem: (item: CliEntryItem) => void | Promise<void>
    }
  ): Promise<{ count: number }> {
    const args = buildSearchArgs(options, "jsonl")
    const child = this.spawnCli(args, options.signal)
    const stderrChunks: Buffer[] = []
    child.stderr?.on("data", (chunk: Buffer) => stderrChunks.push(chunk))

    const exitPromise = new Promise<number | null>((resolve, reject) => {
      child.once("error", (error) => {
        reject(
          new FreewindFsIndexError(
            `启动 freewind-fs-index 失败: ${error.message}`,
            null,
            error.message
          )
        )
      })
      child.once("close", (code) => resolve(code))
    })

    let count = 0
    if (child.stdout) {
      const rl = createInterface({ input: child.stdout, crlfDelay: Infinity })
      try {
        for await (const line of rl) {
          if (options.signal?.aborted) break
          const trimmed = line.trim()
          if (!trimmed) continue
          const item = JSON.parse(trimmed) as CliEntryItem
          count += 1
          await options.onItem(item)
        }
      } finally {
        rl.close()
      }
    }

    const code = await exitPromise
    if (options.signal?.aborted) {
      throw new Error("已取消")
    }
    if (code !== 0) {
      const stderr = Buffer.concat(stderrChunks).toString("utf8").trim()
      throw new FreewindFsIndexError(
        stderr || `freewind-fs-index search 退出码 ${code}`,
        code,
        stderr
      )
    }
    return { count }
  }

  browse(options: FsIndexBrowseOptions): Promise<CliBrowseResponse> {
    const args: string[] = ["browse", "--json"]
    if (options.kind) args.push("--kind", options.kind)
    if (options.sort) args.push("--sort", options.sort)
    if (options.order) args.push("--order", options.order)
    if (options.limit !== undefined) args.push("--limit", String(options.limit))
    args.push("--", options.path)
    return this.execJson<CliBrowseResponse>(args, options.signal)
  }

  getConfig(signal?: AbortSignal): Promise<CliConfig> {
    return this.execJson<CliConfig>(["config", "show", "--json"], signal)
  }

  async getConfigPath(signal?: AbortSignal): Promise<string> {
    const res = await this.execJson<{ path: string }>(
      ["config", "path", "--json"],
      signal
    )
    return res.path
  }

  async updateConfig(cfg: CliConfig): Promise<CliConfig> {
    const configPath = await this.getConfigPath()
    const normalized: CliConfig = {
      roots: Array.from(
        new Set(cfg.roots.map((s) => s.trim()).filter((s) => s.length > 0))
      ),
      exclude: cfg.exclude,
      fold: Array.from(
        new Set(cfg.fold.map((s) => s.trim()).filter((s) => s.length > 0))
      ),
      workers: Math.max(0, Math.floor(cfg.workers)),
      default_search_limit: Math.max(1, Math.floor(cfg.default_search_limit)),
    }

    const hadPrevious = existsSync(configPath)
    const previousContent = hadPrevious
      ? readFileSync(configPath, "utf8")
      : null

    mkdirSync(path.dirname(configPath), { recursive: true })
    const tomlContent = stringifyToml(normalized)
    const tmpPath = `${configPath}.${process.pid}.${Date.now()}.tmp`
    writeFileSync(tmpPath, tomlContent, "utf8")
    renameSync(tmpPath, configPath)

    try {
      const checked = await this.execJson<{
        valid: boolean
        config?: CliConfig
        error?: string
      }>(["config", "check", "--json"])
      if (!checked.valid) {
        throw new Error(checked.error || "配置文件校验未通过")
      }
      return checked.config ?? normalized
    } catch (error) {
      if (previousContent !== null) {
        writeFileSync(configPath, previousContent, "utf8")
      }
      const message = error instanceof Error ? error.message : String(error)
      throw new PublicOperationError(
        400,
        `索引配置校验失败（${configPath}）: ${message}`
      )
    }
  }

  clean(signal?: AbortSignal): Promise<CliCleanResponse> {
    return this.execJson<CliCleanResponse>(["clean", "--json"], signal)
  }

  /**
   * 提取受影响路径的父目录并去重，防抖后异步触发 `freewind-fs-index update <dirs...>`。
   * 写锁冲突或失败时静默记日志，不阻断主请求。
   */
  triggerDirectoryRefreshBestEffort(
    paths: readonly string[],
    debounceMs = DEFAULT_REFRESH_DEBOUNCE_MS
  ): void {
    for (const raw of paths) {
      const trimmed = raw.trim()
      if (!trimmed) continue
      const resolved = path.resolve(trimmed)
      const parent = path.dirname(resolved)
      if (parent) this.pendingRefreshDirs.add(parent)
    }
    if (this.pendingRefreshDirs.size === 0) return

    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer)
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null
      void this.flushPendingRefresh()
    }, debounceMs)
    if (typeof this.refreshTimer.unref === "function") {
      this.refreshTimer.unref()
    }
  }

  private async flushPendingRefresh(): Promise<void> {
    if (this.refreshRunning || this.pendingRefreshDirs.size === 0) return
    const dirs = Array.from(this.pendingRefreshDirs)
    this.pendingRefreshDirs.clear()
    this.refreshRunning = true
    try {
      await this.update({ paths: dirs })
    } catch (error) {
      if (error instanceof FreewindFsIndexError && error.isLockConflict) {
        // 已有更新进程持有写锁，宽容忽略
      } else if (error instanceof FreewindFsIndexError && error.isNotReady) {
        // 尚未建索引，忽略后台局部刷新
      } else {
        console.warn(
          "[fs-index] 后台目录刷新失败（已忽略）:",
          error instanceof Error ? error.message : String(error)
        )
      }
    } finally {
      this.refreshRunning = false
      if (this.pendingRefreshDirs.size > 0 && !this.refreshTimer) {
        this.refreshTimer = setTimeout(() => {
          this.refreshTimer = null
          void this.flushPendingRefresh()
        }, DEFAULT_REFRESH_DEBOUNCE_MS)
        if (typeof this.refreshTimer.unref === "function") {
          this.refreshTimer.unref()
        }
      }
    }
  }
}

let sharedClient: FreewindFsIndexClient | null = null

export const getFsIndexClient = (): FreewindFsIndexClient => {
  sharedClient ??= new FreewindFsIndexClient()
  return sharedClient
}

export const triggerDirectoryRefreshBestEffort = (
  paths: readonly string[],
  client: FreewindFsIndexClient = getFsIndexClient()
): void => {
  client.triggerDirectoryRefreshBestEffort(paths)
}
