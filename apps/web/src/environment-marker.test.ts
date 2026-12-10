import { afterEach, describe, expect, it, vi } from "vitest"

const browserAgent = "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Safari/605.1.15"
const shellAgent = "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CampfireShell/1 (ios)"

/**
 * Re-evaluates the marker and the host it reads, because both settle once at module
 * evaluation. Every case therefore stubs the globals first and loads second.
 *
 * @param hostname the host name the page is served from
 * @param userAgent the User-Agent the page runs under
 * @returns The marker the freshly evaluated module settled on.
 */
async function markerOn(hostname: string, userAgent = browserAgent): Promise<unknown> {
  vi.stubGlobal("location", { hostname })
  vi.stubGlobal("navigator", { userAgent })
  vi.resetModules()
  const module = await import("./environment-marker")
  return module.marker
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("the environment marker", () => {
  it("is drawn in a browser on staging", async () => {
    await expect(markerOn("campfire.staging.wsj27.scouterna.net")).resolves.not.toBeNull()
  })

  it("is drawn in a browser on a developer's machine", async () => {
    await expect(markerOn("localhost")).resolves.not.toBeNull()
  })

  it("is never drawn on prod", async () => {
    await expect(markerOn("campfire.wsj27.se")).resolves.toBeNull()
  })

  it("is never drawn in a shell, which draws its own", async () => {
    await expect(markerOn("campfire.staging.wsj27.scouterna.net", shellAgent)).resolves.toBeNull()
  })
})
