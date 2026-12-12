import { MEDIA_KINDS } from "@shared/media"
import { z } from "zod"

export const MediaKindSchema = z.enum(MEDIA_KINDS)

export const MediaFolderPathParamsSchema = z.object({
  folderId: z.string().trim().min(1),
})

export const MediaFolderSchema = z.object({
  id: z.string(),
  path: z.string(),
  label: z.string(),
  createdAt: z.number(),
})

export const MediaItemSchema = z.object({
  id: z.string(),
  kind: MediaKindSchema,
  folderId: z.string(),
  path: z.string(),
  name: z.string(),
  ext: z.string(),
  size: z.number(),
  mtimeMs: z.number(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  durationSec: z.number().nullable(),
})

export const MediaLibraryResponseSchema = z.object({
  folders: z.array(MediaFolderSchema),
  items: z.array(MediaItemSchema),
  lastScannedAt: z.number().nullable(),
})

export const AddMediaFolderBodySchema = z.object({
  path: z.string().trim().min(1, "请输入目录路径"),
  label: z.string().trim().max(64).optional(),
})

export const MediaScanCountsSchema = z.object({
  photos: z.number().int(),
  videos: z.number().int(),
  music: z.number().int(),
})

export const MediaScanResponseSchema = z.object({
  scannedCount: z.number().int(),
  folderCount: z.number().int(),
  counts: MediaScanCountsSchema,
  scannedAt: z.number(),
  items: z.array(MediaItemSchema),
})

export const DeleteMediaItemsBodySchema = z.object({
  ids: z.array(z.string().trim().min(1)).min(1).max(200),
})

export const DeleteMediaItemsResponseSchema = z.object({
  deletedIds: z.array(z.string()),
  failed: z.array(
    z.object({
      id: z.string(),
      reason: z.string(),
    })
  ),
  message: z.string(),
})

export const MediaDiscoverDirSchema = z.object({
  path: z.string(),
  parentPath: z.string().nullable(),
  name: z.string(),
  directCount: z.number().int(),
  totalCount: z.number().int(),
  directSize: z.number(),
  totalSize: z.number(),
  alreadyAdded: z.boolean(),
})

export const MediaDiscoverResponseSchema = z.object({
  rootPath: z.string(),
  totalFiles: z.number().int(),
  totalDirs: z.number().int(),
  truncated: z.boolean(),
  indexedAt: z.number().nullable(),
  dirs: z.array(MediaDiscoverDirSchema),
})
