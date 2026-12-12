export type PublicErrorStatus = 400 | 403 | 404 | 409 | 500

export class PublicOperationError extends Error {
  constructor(
    readonly status: PublicErrorStatus,
    message: string
  ) {
    super(message)
    this.name = "PublicOperationError"
  }
}

const readStringField = (error: unknown, key: string): string => {
  if (typeof error !== "object" || error === null || !(key in error)) {
    return ""
  }
  const value = (error as Record<string, unknown>)[key]
  return typeof value === "string" ? value.trim() : ""
}

/** 提取尽量完整的错误详情（message / stderr / code / cause），避免前端只看到笼统提示。 */
export const describeDetailedError = (error: unknown): string => {
  if (typeof error === "string") return error.trim()
  if (typeof error !== "object" || error === null) {
    return error == null ? "" : String(error)
  }

  const parts: string[] = []
  const message =
    error instanceof Error
      ? error.message.trim()
      : readStringField(error, "message")
  if (message) parts.push(message)

  const stderr = readStringField(error, "stderr")
  if (stderr && !message.includes(stderr)) {
    parts.push(stderr)
  }

  const code = readStringField(error, "code")
  if (code && !parts.some((p) => p.includes(code))) {
    parts.push(`[${code}]`)
  }

  if ("cause" in error && error.cause !== undefined && error.cause !== error) {
    const causeText = describeDetailedError(error.cause)
    if (causeText && !parts.some((p) => p.includes(causeText))) {
      parts.push(`原因：${causeText}`)
    }
  }

  return parts.join(" | ")
}

/** 映射系统异常为 HTTP 状态码并透传详细错误信息，便于本机排查。 */
export const publicSystemError = (
  error: unknown
): { status: PublicErrorStatus; body: { message: string } } => {
  if (error instanceof PublicOperationError)
    return { status: error.status, body: { message: error.message } }
  const detail = describeDetailedError(error)
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : null
  switch (code) {
    case "ENOENT":
      return {
        status: 404,
        body: { message: detail ? `目标不存在：${detail}` : "目标不存在" },
      }
    case "EACCES":
    case "EPERM":
      return {
        status: 403,
        body: { message: detail ? `没有操作权限：${detail}` : "没有操作权限" },
      }
    case "EEXIST":
    case "EBUSY":
      return {
        status: 409,
        body: {
          message: detail
            ? `目标存在冲突或正被占用：${detail}`
            : "目标存在冲突或正被占用",
        },
      }
    default:
      return {
        status: 500,
        body: { message: detail || "操作未能完成（未知错误）" },
      }
  }
}
