import { afterEach, describe, expect, it, vi } from "vitest"

import { buildOf, environmentOf, shortCommit } from "./host"
import type { Host } from "./index"

const plainAgent = "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15"
const shellAgent = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CampfireShell/1 (ios)"

/**
 * Re-evaluates the package, because the tier is computed once at module evaluation and
 * frozen. Every case therefore stubs the global first and loads second.
 *
 * @returns The host the freshly evaluated module settled on.
 */
async function loadHost(): Promise<Host> {
  vi.resetModules()
  const module = await import("./index")
  return module.host
}

/**
 * The tier alone, for the cases that ask nothing else.
 *
 * @returns The tier the freshly evaluated module settled on.
 */
async function loadTier(): Promise<Host["tier"]> {
  const loaded = await loadHost()
  return loaded.tier
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("the tier", () => {
  it("is the browser tier for an ordinary browser", async () => {
    vi.stubGlobal("navigator", { userAgent: plainAgent })

    await expect(loadTier()).resolves.toBe("browser")
  })

  it("is the shell tier when a shell announced itself in the User-Agent", async () => {
    vi.stubGlobal("navigator", { userAgent: shellAgent })

    await expect(loadTier()).resolves.toBe("shell")
  })

  it("is the browser tier where there is no navigator at all", async () => {
    vi.stubGlobal("navigator", undefined)

    await expect(loadTier()).resolves.toBe("browser")
  })

  it("names the platform the shell announced", async () => {
    vi.stubGlobal("navigator", { userAgent: shellAgent })

    await expect(loadHost()).resolves.toMatchObject({ platform: "ios", tier: "shell" })
  })

  it("is still the shell tier when the platform is missing", async () => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 CampfireShell" })

    await expect(loadHost()).resolves.toMatchObject({ platform: undefined, tier: "shell" })
  })
})

describe("the environment", () => {
  it.each([
    ["campfire.wsj27.se", "prod"],
    ["CAMPFIRE.WSJ27.SE.", "prod"],
    ["campfire.staging.wsj27.scouterna.net", "staging"],
    ["campfire.wsj27.scouterna.net", "dev"],
    ["campfire.example.org", "dev"],
    ["preview.wsj27.se", "dev"],
    ["staging-like.wsj27.se", "dev"],
    ["localhost", "local"],
    ["campfire.localhost", "local"],
    ["127.0.0.1", "local"],
    // A phone on the same network reaching a developer's machine by its address.
    // eslint-disable-next-line sonarjs/no-hardcoded-ip -- a host name to classify, not an address to reach
    ["192.168.1.20", "local"],
    ["[::1]", "local"],
    ["joakims-mac.local", "local"],
    ["", "local"],
  ] as const)("names %s as %s", (hostname, expected) => {
    expect(environmentOf(hostname)).toBe(expected)
  })

  it("reads the page's host name", async () => {
    vi.stubGlobal("location", { hostname: "campfire.staging.wsj27.scouterna.net" })
    vi.resetModules()
    const module = await import("./index")

    expect(module.host.environment).toBe("staging")
  })

  it("is local where there is no location at all", async () => {
    vi.stubGlobal("location", undefined)
    vi.resetModules()
    const module = await import("./index")

    expect(module.host.environment).toBe("local")
  })
})

describe("the build", () => {
  it("reads the version and the commit from the head", () => {
    const tags = new Map([
      ["campfire-commit", "545f7a5c0ffee"],
      ["campfire-version", "2026.22.0+3"],
    ])

    expect(buildOf((name) => tags.get(name))).toEqual({
      commit: "545f7a5c0ffee",
      version: "2026.22.0+3",
    })
  })

  it("is unknown for a tag that is missing or empty", () => {
    expect(buildOf((name) => (name === "campfire-version" ? " " : undefined))).toEqual({
      commit: "unknown",
      version: "unknown",
    })
  })

  it("reads the document's meta tags", async () => {
    const contents = new Map([
      ["campfire-commit", "abcdef0123456"],
      ["campfire-version", "2026.22.0"],
    ])
    vi.stubGlobal("document", {
      querySelectorAll: () => [...contents].map(([name, content]) => ({ content, name })),
    })
    vi.resetModules()
    const module = await import("./index")

    expect(module.host.build).toEqual({ commit: "abcdef0123456", version: "2026.22.0" })
  })

  it("is unknown where there is no document at all", async () => {
    vi.stubGlobal("document", undefined)
    vi.resetModules()
    const module = await import("./index")

    expect(module.host.build).toEqual({ commit: "unknown", version: "unknown" })
  })
})

describe("the short commit", () => {
  it("is the first seven characters of a full commit", () => {
    expect(shortCommit("545f7a5c3d2e1f0a9b8c7d6e5f4a3b2c1d0e9f8a")).toBe("545f7a5")
  })

  it("leaves an unknown commit as it is", () => {
    expect(shortCommit("unknown")).toBe("unknown")
  })
})
