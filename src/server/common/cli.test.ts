import { describe, expect, it } from "vitest"
import { findCliBin, resolveCliBin } from "./cli"

describe("cli binary resolver", () => {
  it("优先命中显式 candidates，其次查找 PATH，再兜底 ~/.cargo/bin 与 Homebrew 目录", () => {
    const existing = new Set([
      "/Users/tester/.cargo/bin/freewind-fs-index",
      "/opt/homebrew/bin/ffmpeg",
      "/custom/bin/caddy",
    ])
    const exists = (p: string) => existing.has(p)

    expect(
      findCliBin("caddy", {
        candidates: ["/missing/caddy", "/custom/bin/caddy"],
        envPath: "/usr/bin:/bin",
        homeDir: "/Users/tester",
        exists,
      })
    ).toBe("/custom/bin/caddy")

    expect(
      resolveCliBin("freewind-fs-index", {
        envPath: "/usr/bin:/bin",
        homeDir: "/Users/tester",
        exists,
      })
    ).toBe("/Users/tester/.cargo/bin/freewind-fs-index")

    expect(
      resolveCliBin("ffmpeg", {
        envPath: "/usr/bin:/bin",
        homeDir: "/Users/tester",
        exists,
      })
    ).toBe("/opt/homebrew/bin/ffmpeg")
  })

  it("找不到时 findCliBin 返回 null，resolveCliBin 回退原始命令名", () => {
    const exists = () => false
    expect(
      findCliBin("nonexistent-cli", {
        envPath: "/usr/bin",
        homeDir: "/Users/tester",
        exists,
      })
    ).toBeNull()
    expect(
      resolveCliBin("nonexistent-cli", {
        envPath: "/usr/bin",
        homeDir: "/Users/tester",
        exists,
      })
    ).toBe("nonexistent-cli")
  })

  it("绝对路径存在时直接返回，不存在时 findCliBin 返回 null", () => {
    const exists = (p: string) => p === "/usr/bin/zip"
    expect(findCliBin("/usr/bin/zip", { exists })).toBe("/usr/bin/zip")
    expect(findCliBin("/usr/bin/missing", { exists })).toBeNull()
  })
})
