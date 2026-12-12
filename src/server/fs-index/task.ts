import type {
  FsIndexRebuildResult,
  FsIndexRebuildScope,
} from "@shared/api-contract"
import { TASK_KINDS, type TaskProgress } from "@shared/api-contract"
import { z } from "zod"
import {
  type CliUpdateProgress,
  type FreewindFsIndexClient,
  getFsIndexClient,
} from "./client"

export const FS_INDEX_REBUILD_KIND = TASK_KINDS.fsIndexRebuild

export const FsIndexRebuildPayloadSchema = z.object({
  scope: z.enum(["incremental", "full", "directory"]).default("incremental"),
  path: z.string().optional(),
})

export type FsIndexRebuildOutcome = {
  result: FsIndexRebuildResult
  message: string
  incomplete: boolean
}

const phaseLabel = (phase: string, mode: string): string => {
  switch (phase) {
    case "checking":
      return "检查目录变更"
    case "scanning":
      return mode === "incremental"
        ? "增量扫描目录"
        : mode === "directory"
          ? "更新指定目录"
          : "全量扫描磁盘"
    case "aggregating":
      return "汇总目录大小"
    case "writing":
      return "写入索引文件"
    case "done":
      return "完成"
    default:
      return "更新索引"
  }
}

export const cliProgressToTaskProgress = (
  progress: CliUpdateProgress
): TaskProgress => {
  const hasChangedDirs =
    typeof progress.changed_dirs_total === "number" &&
    progress.changed_dirs_total > 0
  return {
    done: hasChangedDirs
      ? (progress.changed_dirs_done ?? 0)
      : progress.files + progress.dirs,
    total: hasChangedDirs ? (progress.changed_dirs_total ?? null) : null,
    bytesDone: progress.total_size,
    bytesTotal: null,
    stage: phaseLabel(progress.phase, progress.mode),
    currentTarget: progress.current_path ?? null,
  }
}

export const runFsIndexRebuildTask = async (options: {
  scope: FsIndexRebuildScope
  path?: string
  report: (progress: TaskProgress) => void
  client?: FreewindFsIndexClient
  signal?: AbortSignal
}): Promise<FsIndexRebuildOutcome> => {
  const client = options.client ?? getFsIndexClient()
  const scope = options.scope
  const targetPath = options.path?.trim()

  options.report({
    done: 0,
    total: null,
    bytesDone: 0,
    bytesTotal: null,
    stage:
      scope === "full"
        ? "准备全量重建"
        : scope === "directory"
          ? "准备更新目录"
          : "检查增量变更",
    currentTarget: targetPath ?? null,
  })

  const res = await client.update({
    full: scope === "full",
    noFullFallback: scope === "incremental",
    paths: scope === "directory" && targetPath ? [targetPath] : undefined,
    signal: options.signal,
    onProgress: (p) => {
      options.report(cliProgressToTaskProgress(p))
    },
  })

  const result: FsIndexRebuildResult = {
    scope,
    mode: res.mode,
    roots: res.roots,
    changedDirs: res.changed_dirs,
    fallbackReason: res.fallback_reason,
    dirCount: res.dir_count,
    fileCount: res.file_count,
    foldedCount: res.folded_count,
    totalSize: res.total_size,
    totalAllocatedSize: res.total_allocated_size,
    indexSizeBytes: res.index_size_bytes,
    skippedCount: res.skipped_count,
    updatedAt: Math.floor(res.updated_at_ms / 1000),
    elapsedMs: res.elapsed_ms,
  }

  const countSummary = `${res.dir_count} 个目录、${res.file_count} 个文件`
  const skippedSuffix =
    res.skipped_count > 0 ? `（跳过 ${res.skipped_count} 个无权限路径）` : ""

  let message: string
  if (res.mode === "requires_full_scan") {
    message = `需要全量重扫磁盘：${res.fallback_reason ?? "当前无法执行增量更新"}`
  } else if (scope === "directory" && targetPath) {
    message = `已更新目录 ${targetPath}（${countSummary}）${skippedSuffix}`
  } else if (res.mode === "incremental") {
    message =
      res.changed_dirs && res.changed_dirs > 0
        ? `已完成增量更新（更新 ${res.changed_dirs} 个变动目录，共 ${countSummary}）${skippedSuffix}`
        : `索引已是最新，无目录变动（共 ${countSummary}）`
  } else {
    message = `已完成全量重建（${countSummary}）${skippedSuffix}`
  }

  return {
    result,
    message,
    incomplete: res.skipped_count > 0,
  }
}
