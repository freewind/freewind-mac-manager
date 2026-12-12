import { describe, expect, it } from "vitest"
import { PublicOperationError, publicSystemError } from "./public-error"

describe("publicSystemError", () => {
  it("透传 PublicOperationError 的状态码和消息", () => {
    const res = publicSystemError(new PublicOperationError(400, "参数无效"))
    expect(res).toEqual({ status: 400, body: { message: "参数无效" } })
  })

  it("保留普通异常的详细 message、stderr 与 code", () => {
    const err = Object.assign(new Error("spawn freewind-fs-index ENOENT"), {
      stderr: "command not found",
    })
    const res = publicSystemError(err)
    expect(res.status).toBe(500)
    expect(res.body.message).toContain("spawn freewind-fs-index ENOENT")
    expect(res.body.message).toContain("command not found")
  })

  it("保留 ENOENT/EACCES 等系统错误码对应的状态码并附带详情", () => {
    const enoent = Object.assign(new Error("ENOENT: no such file /tmp/a"), {
      code: "ENOENT",
    })
    expect(publicSystemError(enoent)).toEqual({
      status: 404,
      body: { message: "目标不存在：ENOENT: no such file /tmp/a" },
    })
  })
})
