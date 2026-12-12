import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { buildServerCapabilities } from "./service"
import { defaultServerConfig, ServerConfigStore } from "./store"

const tempDirs: string[] = []

const createTempDir = (): string => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "cm-server-config-"))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe("ServerConfigStore & capability detection", () => {
  it("持久化每台主机独立配置并保护核心入口不被禁用", () => {
    const dir = createTempDir()
    const store = new ServerConfigStore(path.join(dir, "settings.sqlite3"))
    try {
      const initial = store.getConfig()
      expect(initial.disabledFeatures).toEqual([])

      const updated = store.updateConfig({
        ...initial,
        disabledFeatures: ["overview", "hosts", "media", "media"],
        flclash: {
          enabled: true,
          dataDir: "/home/freewind/.config/mihomo",
          controllerUrl: "http://127.0.0.1:9090",
          secret: "abc",
        },
      })

      expect(updated.disabledFeatures).toEqual(["media"])
      expect(store.getConfig().flclash.dataDir).toBe(
        "/home/freewind/.config/mihomo"
      )
    } finally {
      store.close()
    }
  })

  it("在 Linux 平台禁用 macOS 专属能力，并按配置自动启用 Mihomo", () => {
    const dir = createTempDir()
    writeFileSync(
      path.join(dir, "config.yaml"),
      "external-controller: 0.0.0.0:9090\n"
    )
    const config = {
      ...defaultServerConfig(),
      disabledFeatures: ["ai-call" as const],
      flclash: {
        enabled: null,
        dataDir: dir,
        controllerUrl: "",
        secret: "",
      },
    }

    const capabilities = buildServerCapabilities(config, "linux")
    const byKey = new Map(capabilities.map((item) => [item.key, item]))

    expect(byKey.get("overview")?.enabled).toBe(true)
    expect(byKey.get("hosts")?.enabled).toBe(true)
    expect(byKey.get("permissions")?.available).toBe(false)
    expect(byKey.get("permissions")?.enabled).toBe(false)
    expect(byKey.get("traffic")?.available).toBe(false)
    expect(byKey.get("traffic")?.enabled).toBe(false)
    expect(byKey.get("flclash")?.available).toBe(true)
    expect(byKey.get("flclash")?.enabled).toBe(true)
    expect(byKey.get("ai-call")?.enabled).toBe(false)
  })
})
