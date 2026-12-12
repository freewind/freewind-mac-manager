import { existsSync, readFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { findCliBin } from "@server/common/cli"
import {
  CADDY_ADMIN_URL,
  CADDY_BINARY,
  CADDY_CONFIG_FILE,
  CADDY_LAUNCHD_LABEL,
  env,
  FILE_ROOT,
  PI_AGENT_DIR,
} from "@server/env"
import type {
  FeatureCapability,
  ServerConfigResponse,
  ServerConfigSettings,
} from "@shared/api-contract"
import {
  ALWAYS_ENABLED_FEATURES,
  FEATURE_KEYS,
  FEATURE_LABELS,
  type FeatureKey,
} from "@shared/features"
import { getServerConfigStore, type ServerConfigStore } from "./store"

/** 在常见固定目录与 PATH 中查找可执行文件，找不到返回 null。 */
export const findExecutable = (
  candidates: readonly string[],
  commandName?: string
): string | null => findCliBin(commandName ?? "", { candidates })

export const resolveOsLabel = (
  platform: NodeJS.Platform = process.platform
): string => {
  if (platform === "linux") {
    try {
      const content = readFileSync("/etc/os-release", "utf8")
      const pretty = /^PRETTY_NAME=(?:"([^"]+)"|(\S+))/m.exec(content)
      if (pretty) return pretty[1] ?? pretty[2] ?? "Linux"
    } catch {
      // 读不到 os-release 时回退通用名称
    }
    return `Linux (${os.release()})`
  }
  if (platform === "darwin") return "macOS"
  return platform
}

export const detectDefaultFlClashDataDir = (
  platform: NodeJS.Platform = process.platform,
  home: string = os.homedir()
): string => {
  if (process.env.FLCLASH_DATA_DIR?.trim()) {
    return path.resolve(process.env.FLCLASH_DATA_DIR.trim())
  }
  if (platform === "darwin") {
    return path.join(home, "Library", "Application Support", "com.follow.clash")
  }
  const candidates = [
    path.join(home, ".config", "mihomo"),
    "/etc/mihomo",
    path.join(home, ".config", "flclash"),
    path.join(home, ".config", "clash"),
  ]
  for (const dir of candidates) {
    if (existsSync(path.join(dir, "config.yaml"))) return dir
  }
  for (const dir of candidates) {
    if (existsSync(dir)) return dir
  }
  return candidates[0]
}

export const resolveEffectiveFlClashSettings = (
  config: ServerConfigSettings = getServerConfigStore().getConfig()
) => {
  const dataDir = config.flclash.dataDir.trim()
    ? path.resolve(config.flclash.dataDir.trim())
    : detectDefaultFlClashDataDir()
  return {
    dataDir,
    controllerUrl:
      config.flclash.controllerUrl.trim() ||
      (env.FLCLASH_CONTROLLER_URL ?? "").trim(),
    secret: config.flclash.secret.trim() || (env.FLCLASH_SECRET ?? "").trim(),
  }
}

export const resolveEffectiveCaddySettings = (
  config: ServerConfigSettings = getServerConfigStore().getConfig()
) => {
  const home = os.homedir()
  const detectedBin = findExecutable(
    [
      "/usr/bin/caddy",
      "/usr/local/bin/caddy",
      "/opt/homebrew/bin/caddy",
      path.join(home, "bin", "caddy"),
    ],
    "caddy"
  )
  const detectedConfig = existsSync(CADDY_CONFIG_FILE)
    ? CADDY_CONFIG_FILE
    : existsSync("/etc/caddy/Caddyfile")
      ? "/etc/caddy/Caddyfile"
      : CADDY_CONFIG_FILE
  return {
    configFile: config.caddy.configFile.trim()
      ? path.resolve(config.caddy.configFile.trim())
      : detectedConfig,
    binaryPath: config.caddy.binaryPath.trim()
      ? path.resolve(config.caddy.binaryPath.trim())
      : (detectedBin ?? CADDY_BINARY),
    adminUrl: config.caddy.adminUrl.trim() || CADDY_ADMIN_URL,
    serviceName:
      config.caddy.serviceName.trim() ||
      (process.platform === "darwin" ? CADDY_LAUNCHD_LABEL : "caddy"),
  }
}

export const resolveEffectiveFrpSettings = (
  config: ServerConfigSettings = getServerConfigStore().getConfig()
) => {
  const detectedBin = findExecutable(
    ["/opt/homebrew/bin/frpc", "/usr/local/bin/frpc", "/usr/bin/frpc"],
    "frpc"
  )
  const detectedConfig = existsSync("/etc/frp/frpc.toml")
    ? "/etc/frp/frpc.toml"
    : existsSync(path.join(os.homedir(), ".config/frp/frpc.toml"))
      ? path.join(os.homedir(), ".config/frp/frpc.toml")
      : ""
  return {
    serviceName:
      config.frp.serviceName.trim() ||
      (process.platform === "darwin" ? "com.pengli.frpc-xianyu" : "frpc"),
    binaryPath: config.frp.binaryPath.trim() || detectedBin || "",
    configPath: config.frp.configPath.trim() || detectedConfig,
  }
}

export const resolveEffectiveFilesSettings = (
  config: ServerConfigSettings = getServerConfigStore().getConfig()
) => ({
  rootPath: config.files.rootPath.trim()
    ? path.resolve(config.files.rootPath.trim())
    : FILE_ROOT,
  defaultPath: config.files.defaultPath.trim()
    ? path.resolve(config.files.defaultPath.trim())
    : "",
})

export const resolveEffectivePiAgentDir = (
  config: ServerConfigSettings = getServerConfigStore().getConfig()
): string =>
  config.pi.agentDir.trim()
    ? path.resolve(config.pi.agentDir.trim())
    : PI_AGENT_DIR

type ProbeResult = {
  available: boolean
  reason: string | null
  explicitEnabled?: boolean | null
}

const probeFeature = (
  key: FeatureKey,
  config: ServerConfigSettings,
  platform: NodeJS.Platform
): ProbeResult => {
  switch (key) {
    case "permissions":
      return platform === "darwin"
        ? { available: true, reason: null }
        : {
            available: false,
            reason: "仅支持 macOS（依赖系统 TCC 权限数据库）",
          }
    case "certificates":
      return platform === "darwin"
        ? { available: true, reason: null }
        : {
            available: false,
            reason: "仅支持 macOS（依赖系统钥匙串）",
          }
    case "traffic":
      return platform === "darwin"
        ? { available: true, reason: null }
        : {
            available: false,
            reason: "Linux 暂不支持进程级流量采样（可在概览查看网卡实时速率）",
          }
    case "docker": {
      const dockerBin = findExecutable(
        [
          "/usr/local/bin/docker",
          "/opt/homebrew/bin/docker",
          "/usr/bin/docker",
        ],
        "docker"
      )
      return dockerBin
        ? { available: true, reason: null }
        : { available: false, reason: "当前主机未检测到 docker 命令" }
    }
    case "flclash": {
      const effective = resolveEffectiveFlClashSettings(config)
      const hasConfig = existsSync(path.join(effective.dataDir, "config.yaml"))
      const available = Boolean(effective.controllerUrl || hasConfig)
      return {
        available,
        explicitEnabled: config.flclash.enabled,
        reason: available
          ? null
          : `未检测到代理配置文件（${path.join(effective.dataDir, "config.yaml")}）或控制器地址`,
      }
    }
    case "frp": {
      const effective = resolveEffectiveFrpSettings(config)
      const macPlist = path.join(
        os.homedir(),
        "Library/LaunchAgents",
        `${effective.serviceName}.plist`
      )
      const hasMacPlist = platform === "darwin" && existsSync(macPlist)
      const hasConfigFile = Boolean(
        effective.configPath && existsSync(effective.configPath)
      )
      const available = hasMacPlist || hasConfigFile
      return {
        available,
        explicitEnabled: config.frp.enabled,
        reason: available ? null : "未检测到 frpc 服务配置或配置文件",
      }
    }
    case "caddy": {
      const effective = resolveEffectiveCaddySettings(config)
      const available =
        existsSync(effective.configFile) || existsSync(effective.binaryPath)
      return {
        available,
        explicitEnabled: config.caddy.enabled,
        reason: available ? null : "未检测到 Caddy 可执行文件或 Caddyfile",
      }
    }
    default:
      return { available: true, reason: null }
  }
}

export const buildServerCapabilities = (
  config: ServerConfigSettings,
  platform: NodeJS.Platform = process.platform
): FeatureCapability[] => {
  const alwaysEnabled = new Set<FeatureKey>(ALWAYS_ENABLED_FEATURES)
  const disabledSet = new Set<FeatureKey>(config.disabledFeatures)

  return FEATURE_KEYS.map((key) => {
    const probed = probeFeature(key, config, platform)
    if (alwaysEnabled.has(key)) {
      return {
        key,
        label: FEATURE_LABELS[key],
        available: true,
        enabled: true,
        reason: null,
      }
    }
    if (disabledSet.has(key) || probed.explicitEnabled === false) {
      return {
        key,
        label: FEATURE_LABELS[key],
        available: probed.available,
        enabled: false,
        reason: "已在当前主机配置中关闭",
      }
    }
    // 仅当平台本身可支持该能力时，允许用户显式开启可配置服务页以便检查/调整配置
    const platformSupports =
      platform === "darwin" || (key !== "permissions" && key !== "traffic")
    if (probed.explicitEnabled === true && platformSupports) {
      return {
        key,
        label: FEATURE_LABELS[key],
        available: probed.available,
        enabled: true,
        reason: probed.reason,
      }
    }
    return {
      key,
      label: FEATURE_LABELS[key],
      available: probed.available,
      enabled: probed.available,
      reason: probed.reason,
    }
  })
}

export const buildServerConfigResponse = (
  store: ServerConfigStore = getServerConfigStore(),
  platform: NodeJS.Platform = process.platform
): ServerConfigResponse => {
  const config = store.getConfig()
  return {
    platform,
    osLabel: resolveOsLabel(platform),
    hostname: os.hostname(),
    homeDir: os.homedir(),
    features: buildServerCapabilities(config, platform),
    config,
  }
}
