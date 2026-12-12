import { invalidateCached } from "@server/common/collect"
import {
  type AppEnv,
  createDomainApp,
  respondPublicError,
  respondTaskOutcome,
} from "@server/common/hono"
import {
  type PublicErrorStatus,
  PublicOperationError,
  publicSystemError,
} from "@server/common/public-error"
import {
  COLIMA_ACTION_KIND,
  type ColimaActionPayload,
} from "@server/docker/colima-task"
import {
  DOCKER_ACTION_KIND,
  type DockerActionPayload,
  dockerActionTargetOf,
} from "@server/docker/task"
import type { TaskRuntime } from "@server/tasks/runtime"
import {
  type ActionResponse,
  type DockerContainerActionBody,
  type DockerContainerCreated,
  TASK_REQUEST_ID_HEADER,
} from "@shared/api-contract"
import { dockerRoutes } from "@shared/api-contract/routes/docker"
import { ActionResponseSchema } from "@shared/api-contract/schemas/common"
import { DockerContainerCreatedSchema } from "@shared/api-contract/schemas/docker"
import { dockerColimaTaskTarget } from "@shared/task-targets"
import type { Context } from "hono"
import {
  DockerCommandError,
  isMissingContainerError,
  markDockerWritePending,
} from "./cli"
import type { DockerService } from "./service"

const statusOf = (error: DockerCommandError): PublicErrorStatus => {
  if (error.kind === "invalid_input") return 400
  if (error.kind === "conflict") return 409
  if (isMissingContainerError(error)) return 404
  return 500
}

const messageOf = (error: DockerCommandError): string => {
  switch (error.kind) {
    case "invalid_input":
      return "容器标识不合法，请重新读取列表"
    case "not_installed":
      return "未安装 Docker 或 Colima，请先安装"
    case "daemon_unavailable":
      return "Docker 未运行，请先启动 Colima"
    case "conflict":
      return "该镜像被容器使用中，请先删除相关容器，或显式选择强制删除"
    case "timeout":
      return "Docker 命令执行超时，请稍后重试"
    default:
      return isMissingContainerError(error)
        ? "容器不存在，请重新读取列表"
        : `Docker 操作失败：${error.message || "未知错误"}`
  }
}

const normalizeDockerError = (error: unknown): unknown =>
  error instanceof DockerCommandError
    ? new PublicOperationError(statusOf(error), messageOf(error))
    : error

const failRead = (c: Context<AppEnv>, error: unknown) => {
  const mapped = publicSystemError(normalizeDockerError(error))
  switch (mapped.status) {
    case 400:
      return c.json(mapped.body, 400)
    case 403:
      return c.json(mapped.body, 403)
    case 404:
      return c.json(mapped.body, 404)
    case 409:
    case 500:
      return c.json(mapped.body, 500)
  }
}

const failWrite = (c: Context<AppEnv>, error: unknown) =>
  respondPublicError(c, normalizeDockerError(error))

const containerActionPayload = (
  body: DockerContainerActionBody
): DockerActionPayload => {
  switch (body.action) {
    case "start":
      return { action: "containerStart", containerId: body.containerId }
    case "stop":
      return {
        action: "containerStop",
        containerId: body.containerId,
        force: body.force,
      }
    case "restart":
      return {
        action: "containerRestart",
        containerId: body.containerId,
        force: body.force,
      }
    case "kill":
      return { action: "containerKill", containerId: body.containerId }
  }
}

const invalidateDockerReads = (): void => {
  invalidateCached("docker:")
  markDockerWritePending()
}

const actionResponseOf = (result: unknown): ActionResponse => {
  const parsed = ActionResponseSchema.safeParse(result)
  if (!parsed.success) {
    throw new Error("动作结果不符合契约，无法作为完成结果返回")
  }
  return parsed.data
}

const submitDockerAction = async <TBody, TStatus extends 200 | 201>(
  c: Context<AppEnv>,
  runtime: TaskRuntime,
  options: {
    payload: DockerActionPayload
    requestId: string
    completedStatus: TStatus
    parseCompleted: (result: unknown) => TBody
  }
) => {
  const outcome = await runtime.runner.submit<TBody>({
    kind: DOCKER_ACTION_KIND,
    target: dockerActionTargetOf(options.payload),
    payload: options.payload,
    requestId: options.requestId,
    toCompletedResponse: (result) => ({
      status: options.completedStatus,
      body: options.parseCompleted(result.result),
    }),
  })
  return respondTaskOutcome(c, outcome, options.completedStatus)
}

const submitContainerAction = (
  c: Context<AppEnv>,
  runtime: TaskRuntime,
  options: { payload: DockerActionPayload; requestId: string }
) =>
  submitDockerAction(c, runtime, {
    ...options,
    completedStatus: 200,
    parseCompleted: actionResponseOf,
  })

const submitColimaAction = async (
  c: Context<AppEnv>,
  runtime: TaskRuntime,
  options: { payload: ColimaActionPayload; requestId: string }
) => {
  const outcome = await runtime.runner.submit<ActionResponse>({
    kind: COLIMA_ACTION_KIND,
    target: dockerColimaTaskTarget(),
    payload: options.payload,
    requestId: options.requestId,
    toCompletedResponse: (result) => ({
      status: 200,
      body: actionResponseOf(result.result),
    }),
  })
  return respondTaskOutcome(c, outcome, 200)
}

export const createDockerApp = (service: DockerService, runtime: TaskRuntime) =>
  createDomainApp()
    .openapi(dockerRoutes.getDockerOverview, async (c) => {
      try {
        return c.json(await service.getOverview(), 200)
      } catch (error) {
        return failRead(c, error)
      }
    })
    .openapi(dockerRoutes.listDockerContainers, async (c) => {
      try {
        return c.json(await service.listContainers(), 200)
      } catch (error) {
        return failRead(c, error)
      }
    })
    .openapi(dockerRoutes.getDockerContainerLogs, async (c) => {
      const query = c.req.valid("query")
      try {
        return c.json(await service.getContainerLogs(query), 200)
      } catch (error) {
        return failRead(c, error)
      }
    })
    .openapi(dockerRoutes.listDockerImages, async (c) => {
      try {
        return c.json(await service.listImages(), 200)
      } catch (error) {
        return failRead(c, error)
      }
    })
    .openapi(dockerRoutes.listDockerVolumes, async (c) => {
      try {
        return c.json(await service.listVolumes(), 200)
      } catch (error) {
        return failRead(c, error)
      }
    })
    .openapi(dockerRoutes.listDockerNetworks, async (c) => {
      try {
        return c.json(await service.listNetworks(), 200)
      } catch (error) {
        return failRead(c, error)
      }
    })
    .openapi(dockerRoutes.getDockerColimaStatus, async (c) => {
      try {
        return c.json(await service.getColimaStatus(), 200)
      } catch (error) {
        return failRead(c, error)
      }
    })
    .openapi(dockerRoutes.actOnDockerContainer, async (c) => {
      const headers = c.req.valid("header")
      const body = c.req.valid("json")
      try {
        invalidateDockerReads()
        if ((await service.findContainer(body.containerId)) === null) {
          return c.json({ message: "容器不存在，请重新读取列表" }, 404)
        }
        return await submitContainerAction(c, runtime, {
          payload: containerActionPayload(body),
          requestId: headers[TASK_REQUEST_ID_HEADER],
        })
      } catch (error) {
        return failWrite(c, error)
      }
    })
    .openapi(dockerRoutes.createDockerContainer, async (c) => {
      const headers = c.req.valid("header")
      const body = c.req.valid("json")
      try {
        invalidateDockerReads()
        if (!(await service.imageExists(body.image))) {
          return c.json(
            {
              message: "本地没有该镜像，请先在镜像页拉取",
              executionStatus: "not_started" as const,
            },
            409
          )
        }
        if (
          body.name !== undefined &&
          (await service.findContainer(body.name)) !== null
        ) {
          return c.json(
            {
              message: `容器名 ${body.name} 已被占用，请换一个名字`,
              executionStatus: "not_started" as const,
            },
            409
          )
        }
        return await submitDockerAction<DockerContainerCreated, 201>(
          c,
          runtime,
          {
            payload: { action: "containerCreate", container: body },
            requestId: headers[TASK_REQUEST_ID_HEADER],
            completedStatus: 201,
            parseCompleted: (result) => {
              const parsed = DockerContainerCreatedSchema.safeParse(result)
              if (!parsed.success) {
                throw new Error("新建容器结果不符合契约，无法作为完成结果返回")
              }
              return parsed.data
            },
          }
        )
      } catch (error) {
        return failWrite(c, error)
      }
    })
    .openapi(dockerRoutes.pullDockerImage, async (c) => {
      const headers = c.req.valid("header")
      const body = c.req.valid("json")
      try {
        invalidateDockerReads()
        return await submitDockerAction(c, runtime, {
          payload: { action: "imagePull", image: body.image },
          requestId: headers[TASK_REQUEST_ID_HEADER],
          completedStatus: 200,
          parseCompleted: actionResponseOf,
        })
      } catch (error) {
        return failWrite(c, error)
      }
    })
    .openapi(dockerRoutes.removeDockerImage, async (c) => {
      const headers = c.req.valid("header")
      const body = c.req.valid("json")
      try {
        invalidateDockerReads()
        return await submitDockerAction(c, runtime, {
          payload: {
            action: "imageRemove",
            imageId: body.imageId,
            force: body.force,
          },
          requestId: headers[TASK_REQUEST_ID_HEADER],
          completedStatus: 200,
          parseCompleted: actionResponseOf,
        })
      } catch (error) {
        return failWrite(c, error)
      }
    })
    .openapi(dockerRoutes.removeDockerVolume, async (c) => {
      const headers = c.req.valid("header")
      const body = c.req.valid("json")
      try {
        invalidateDockerReads()
        return await submitDockerAction(c, runtime, {
          payload: { action: "volumeRemove", name: body.name },
          requestId: headers[TASK_REQUEST_ID_HEADER],
          completedStatus: 200,
          parseCompleted: actionResponseOf,
        })
      } catch (error) {
        return failWrite(c, error)
      }
    })
    .openapi(dockerRoutes.removeDockerNetwork, async (c) => {
      const headers = c.req.valid("header")
      const body = c.req.valid("json")
      try {
        invalidateDockerReads()
        return await submitDockerAction(c, runtime, {
          payload: { action: "networkRemove", networkId: body.networkId },
          requestId: headers[TASK_REQUEST_ID_HEADER],
          completedStatus: 200,
          parseCompleted: actionResponseOf,
        })
      } catch (error) {
        return failWrite(c, error)
      }
    })
    .openapi(dockerRoutes.actOnDockerColima, async (c) => {
      const headers = c.req.valid("header")
      const body = c.req.valid("json")
      try {
        invalidateDockerReads()
        const status = await service.getColimaStatus()
        if (body.action === "start" && status.running) {
          return c.json(
            {
              message: "Colima 已在运行",
              executionStatus: "not_started" as const,
            },
            409
          )
        }
        if (body.action !== "start" && !status.running) {
          return c.json(
            {
              message: "Colima 未在运行",
              executionStatus: "not_started" as const,
            },
            409
          )
        }
        return await submitColimaAction(c, runtime, {
          payload: { action: body.action },
          requestId: headers[TASK_REQUEST_ID_HEADER],
        })
      } catch (error) {
        return failWrite(c, error)
      }
    })
    .openapi(dockerRoutes.removeDockerContainer, async (c) => {
      const headers = c.req.valid("header")
      const body = c.req.valid("json")
      try {
        invalidateDockerReads()
        const container = await service.findContainer(body.containerId)
        if (container === null) {
          return c.json({ message: "容器不存在，请重新读取列表" }, 404)
        }
        if (container.state === "running" && body.force !== true) {
          return c.json(
            {
              message: "容器正在运行，请先停止容器，或显式选择强制删除",
              executionStatus: "not_started" as const,
            },
            409
          )
        }
        return await submitContainerAction(c, runtime, {
          payload: {
            action: "containerRemove",
            containerId: body.containerId,
            force: body.force,
          },
          requestId: headers[TASK_REQUEST_ID_HEADER],
        })
      } catch (error) {
        return failWrite(c, error)
      }
    })
