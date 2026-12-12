import { execFile } from "node:child_process"
import { promises as fs } from "node:fs"
import path from "node:path"
import { promisify } from "node:util"
import { resolveCliBin } from "@server/common/cli"
import {
  type FreewindFsIndexClient,
  FreewindFsIndexError,
  getFsIndexClient,
} from "@server/fs-index/client"
import { resolveEffectiveFilesSettings } from "@server/server-config/service"
import type { FileSearchMatch, FileSearchResponse } from "@shared/api-contract"
import { isInside, resolveExistingDirectory } from "./service"

const execFileAsync = promisify(execFile)

/** 单次实时内容搜索的硬边界：命令超时、读文件上限与数量上限，避免拖垮服务。 */
export const SEARCH_TIMEOUT_MS = 10_000
export const SEARCH_SCANNED_FILE_LIMIT = 2000
export const SEARCH_MAX_FILE_BYTES = 2 * 1024 * 1024
export const SEARCH_SNIPPET_MAX_CHARS = 200
const FIND_MAX_BUFFER = 16 * 1024 * 1024

export type FileSearchInput = {
  root: string
  query: string
  mode: "fuzzy" | "substring" | "wildcard" | "exact"
  caseSensitive: boolean
  searchContent: boolean
  scope?: "current" | "subtree" | "global"
  maxDepth: number
  limit: number
  /** 测试可注入受控 CLI 客户端，避免读取宿主机真实索引。 */
  fsIndex?: FreewindFsIndexClient
}

const matchFuzzySubsequence = (haystack: string, needle: string): boolean => {
  if (needle.length === 0) return true
  let j = 0
  for (let i = 0; i < haystack.length && j < needle.length; i += 1) {
    if (haystack[i] === needle[j]) j += 1
  }
  return j === needle.length
}

/** 文件名匹配：支持子序列模糊（fuzzy）、子串、通配与精确匹配（用于实时扫描回退）。 */
export const matchFileName = (
  name: string,
  query: string,
  mode: FileSearchInput["mode"],
  caseSensitive: boolean
): boolean => {
  const haystack = caseSensitive ? name : name.toLowerCase()
  const needle = caseSensitive ? query : query.toLowerCase()

  if (mode === "fuzzy") return matchFuzzySubsequence(haystack, needle)
  if (mode === "exact") return haystack === needle
  if (mode === "substring") return haystack.includes(needle)
  const pattern = needle
    .split("")
    .map((char) => {
      if (char === "*") return ".*"
      if (char === "?") return "."
      return char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    })
    .join("")
  return new RegExp(`^${pattern}$`).test(haystack)
}

/** 内容匹配：返回首个命中行（截断）与行号，行号从 1 开始。 */
export const findSnippet = (
  content: string,
  query: string,
  caseSensitive: boolean
): { lineNumber: number; text: string } | null => {
  const needle = caseSensitive ? query : query.toLowerCase()
  const lines = content.split("\n")
  for (const [index, line] of lines.entries()) {
    const haystack = caseSensitive ? line : line.toLowerCase()
    if (haystack.includes(needle)) {
      return {
        lineNumber: index + 1,
        text: line.slice(0, SEARCH_SNIPPET_MAX_CHARS),
      }
    }
  }
  return null
}

/**
 * 用系统 `find` 列出候选文件（实时回退与内容搜索用）。
 */
export const listCandidateFiles = async (
  directory: string,
  maxDepth: number
): Promise<string[]> => {
  const findBin = resolveCliBin("find", {
    candidates: ["/usr/bin/find", "/bin/find"],
  })
  const { stdout } = await execFileAsync(
    findBin,
    [directory, "-maxdepth", String(maxDepth), "-type", "f", "-print"],
    { timeout: SEARCH_TIMEOUT_MS, maxBuffer: FIND_MAX_BUFFER }
  )
  return stdout.split("\n").filter((line) => line.length > 0)
}

/**
 * 统一搜索入口：
 * - 仅搜文件名（searchContent = false）时，优先调用 `freewind-fs-index search --json`，
 *   支持全盘/子树/当前目录的 fuzzy / substring / wildcard / exact 毫秒级检索，同时命中目录与文件；
 * - 若尚未建立索引，自动回退到实时 `find` 扫描，不阻塞开箱使用；
 * - 开启搜文件内容时，仍走有界实时读取。
 */
export const searchFiles = async (
  input: FileSearchInput
): Promise<FileSearchResponse> => {
  const effectiveSettings = resolveEffectiveFilesSettings()
  const scope = input.scope ?? (input.maxDepth <= 1 ? "current" : "subtree")
  const root =
    scope === "global"
      ? await resolveExistingDirectory(effectiveSettings.rootPath)
      : await resolveExistingDirectory(input.root)

  if (!input.searchContent) {
    const client = input.fsIndex ?? getFsIndexClient()
    try {
      const res = await client.search({
        keyword: input.query,
        roots: [root],
        mode: input.mode,
        caseSensitive: input.caseSensitive,
        maxDepth: scope === "current" ? 1 : undefined,
        kind: "all",
        limit: input.limit,
      })

      const matches: FileSearchMatch[] = res.items
        .filter((item) => isInside(root, item.path))
        .map((item) => ({
          path: item.path,
          name: item.name,
          kind: item.kind,
          size: item.size,
          modified: Math.floor(item.mtime_ms / 1000),
          source: "name",
          snippet: null,
          lineNumber: null,
        }))

      const scannedCandidates =
        typeof res.debug?.scanned_candidates === "number"
          ? res.debug.scanned_candidates
          : res.total_matches

      return {
        root,
        query: input.query,
        matches,
        scannedFiles: scannedCandidates,
        truncated: res.truncated,
        engine: "index",
        indexedAt:
          res.indexed_at_ms !== null
            ? Math.floor(res.indexed_at_ms / 1000)
            : null,
        debug: res.debug,
      }
    } catch (error) {
      // 未建索引或 CLI 暂不可用时回退到实时 find 扫描
      if (!(error instanceof FreewindFsIndexError && error.isNotReady)) {
        console.warn(
          "[files/search] freewind-fs-index 检索失败，回退实时扫描:",
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  }

  // 无索引或需要搜文件内容：回退到有界实时扫描
  const liveMaxDepth =
    scope === "global" ? Math.min(input.maxDepth, 4) : input.maxDepth
  const candidates = await listCandidateFiles(root, liveMaxDepth)
  const matches: FileSearchMatch[] = []
  let scannedFiles = 0
  let truncated = false

  for (const filePath of candidates) {
    if (matches.length >= input.limit) {
      truncated = true
      break
    }
    if (scannedFiles >= SEARCH_SCANNED_FILE_LIMIT) {
      truncated = true
      break
    }
    if (!isInside(root, filePath)) continue

    const info = await fs.stat(filePath).catch(() => null)
    if (!info?.isFile()) continue
    scannedFiles += 1

    const base = {
      path: filePath,
      name: path.basename(filePath),
      kind: "file" as const,
      size: info.size,
      modified: Math.floor(info.mtimeMs / 1000),
    }

    if (
      matchFileName(base.name, input.query, input.mode, input.caseSensitive)
    ) {
      matches.push({ ...base, source: "name", snippet: null, lineNumber: null })
      continue
    }
    if (!input.searchContent) continue
    if (info.size > SEARCH_MAX_FILE_BYTES) continue

    const content = await fs.readFile(filePath, "utf8").catch(() => null)
    if (content === null) continue
    const hit = findSnippet(content, input.query, input.caseSensitive)
    if (hit) {
      matches.push({
        ...base,
        source: "content",
        snippet: hit.text,
        lineNumber: hit.lineNumber,
      })
    }
  }

  return {
    root,
    query: input.query,
    matches,
    scannedFiles,
    truncated,
    engine: "live",
    indexedAt: null,
  }
}
