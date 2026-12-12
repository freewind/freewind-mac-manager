import {
  addMediaFolder,
  deleteMediaFolder,
  deleteMediaItems,
  discoverMediaFoldersStream,
  fetchMediaLibrary,
  type MediaDiscoverProgress,
  scanMediaLibrary,
  uploadMediaFile,
} from "@shared/client-api"
import { describeError } from "@shared/format"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"

export const mediaKeys = {
  all: ["media"] as const,
  library: () => ["media", "library"] as const,
  discover: () => ["media", "discover"] as const,
}

export const useMediaLibraryQuery = () =>
  useQuery({
    queryKey: mediaKeys.library(),
    queryFn: ({ signal }) => fetchMediaLibrary({ signal }),
  })

export const useDiscoverMediaFoldersQuery = (enabled: boolean) => {
  const [progress, setProgress] = useState<MediaDiscoverProgress | null>(null)
  const query = useQuery({
    queryKey: mediaKeys.discover(),
    queryFn: ({ signal }) => {
      setProgress(null)
      return discoverMediaFoldersStream({
        signal,
        onProgress: setProgress,
      })
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  })
  return { ...query, progress }
}

export const useAddMediaFolder = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { path: string; label?: string }) =>
      addMediaFolder({ path: input.path, label: input.label }),
    onSuccess: (folder) => {
      void queryClient.invalidateQueries({ queryKey: mediaKeys.all })
      toast.success(`已添加目录：${folder.label || folder.path}`)
    },
    onError: (error) => {
      toast.error(describeError(error))
    },
  })
}

export const useDeleteMediaFolder = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (folderId: string) => deleteMediaFolder(folderId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: mediaKeys.all })
      toast.success("已移除媒体目录配置")
    },
    onError: (error) => {
      toast.error(describeError(error))
    },
  })
}

export const useScanMediaLibrary = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => scanMediaLibrary(),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: mediaKeys.all })
      toast.success(
        `扫描完成：共 ${result.scannedCount} 项（图片 ${result.counts.photos} · 视频 ${result.counts.videos} · 音乐 ${result.counts.music}）`
      )
    },
    onError: (error) => {
      toast.error(describeError(error))
    },
  })
}

export const useDeleteMediaItems = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (ids: string[]) => deleteMediaItems(ids),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: mediaKeys.all })
      if (result.failed.length > 0) {
        toast.warning(
          `已删除 ${result.deletedIds.length} 项，失败 ${result.failed.length} 项`
        )
      } else {
        toast.success(
          result.message || `已从磁盘删除 ${result.deletedIds.length} 个文件`
        )
      }
    },
    onError: (error) => {
      toast.error(describeError(error))
    },
  })
}

export const useMediaUpload = () => {
  const queryClient = useQueryClient()
  const [uploading, setUploading] = useState(false)

  const uploadFiles = async (folderId: string, files: File[]) => {
    if (files.length === 0) return
    setUploading(true)
    let uploaded = 0
    try {
      for (const file of files) {
        await uploadMediaFile(folderId, file)
        uploaded += 1
      }
      void queryClient.invalidateQueries({ queryKey: mediaKeys.all })
      toast.success(`已上传 ${uploaded} 个文件`)
    } catch (error) {
      if (uploaded > 0) {
        void queryClient.invalidateQueries({ queryKey: mediaKeys.all })
      }
      toast.error(`上传中断（已成功 ${uploaded} 个）：${describeError(error)}`)
    } finally {
      setUploading(false)
    }
  }

  return { uploading, uploadFiles }
}
