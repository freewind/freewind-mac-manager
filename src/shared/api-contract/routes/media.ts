import { ApiPath, toOpenApiPath } from "@shared/api-path"
import {
  createRoute,
  jsonBody,
  jsonContent,
  publicErrorResponses,
} from "../openapi"
import { ActionResponseSchema } from "../schemas/common"
import {
  AddMediaFolderBodySchema,
  DeleteMediaItemsBodySchema,
  DeleteMediaItemsResponseSchema,
  MediaDiscoverResponseSchema,
  MediaFolderPathParamsSchema,
  MediaFolderSchema,
  MediaLibraryResponseSchema,
  MediaScanResponseSchema,
} from "../schemas/media"

export const mediaRoutes = {
  getMediaLibrary: createRoute({
    method: "get",
    path: toOpenApiPath(ApiPath.mediaLibrary),
    responses: {
      200: jsonContent(MediaLibraryResponseSchema, "媒体库内容"),
      ...publicErrorResponses,
    },
  }),
  addMediaFolder: createRoute({
    method: "post",
    path: toOpenApiPath(ApiPath.mediaFolders),
    request: {
      body: jsonBody(AddMediaFolderBodySchema),
    },
    responses: {
      201: jsonContent(MediaFolderSchema, "已添加媒体目录"),
      ...publicErrorResponses,
    },
  }),
  deleteMediaFolder: createRoute({
    method: "delete",
    path: toOpenApiPath(ApiPath.mediaFolder),
    request: { params: MediaFolderPathParamsSchema },
    responses: {
      200: jsonContent(ActionResponseSchema, "已移除媒体目录"),
      ...publicErrorResponses,
    },
  }),
  scanMediaLibrary: createRoute({
    method: "post",
    path: toOpenApiPath(ApiPath.mediaScan),
    responses: {
      200: jsonContent(MediaScanResponseSchema, "媒体库扫描结果"),
      ...publicErrorResponses,
    },
  }),
  discoverMediaFolders: createRoute({
    method: "get",
    path: toOpenApiPath(ApiPath.mediaDiscover),
    responses: {
      200: jsonContent(
        MediaDiscoverResponseSchema,
        "从全盘文件索引发现的媒体目录树"
      ),
      ...publicErrorResponses,
    },
  }),
  deleteMediaItems: createRoute({
    method: "post",
    path: toOpenApiPath(ApiPath.mediaDeleteItems),
    request: {
      body: jsonBody(DeleteMediaItemsBodySchema),
    },
    responses: {
      200: jsonContent(DeleteMediaItemsResponseSchema, "媒体条目删除结果"),
      ...publicErrorResponses,
    },
  }),
} as const
