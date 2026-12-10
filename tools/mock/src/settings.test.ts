import { afterEach, describe, expect, it, vi } from "vitest"

import { origin, settings, settingsAt } from "./settings.ts"

// A worktree answers over plain http at a name under .localhost, which the rule takes
// for an address that should be https.
/* eslint-disable unicorn/prefer-https */

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe("the auth service's settings", () => {
  it("are the main checkout's when the mock is told no origin", () => {
    expect(origin).toBe("http://localhost:8000")
    expect(settings.publicUrl).toBe("http://localhost:8000/api/auth/")
    expect(settings.allowedRedirectDomains).toEqual(["localhost:8000"])
  })

  it("name a worktree's own address, so its sign-in returns there", () => {
    const worktree = settingsAt("http://campfire-44-poll.localhost")

    expect(worktree.publicUrl).toBe("http://campfire-44-poll.localhost/api/auth/")
    expect(worktree.allowedRedirectDomains).toEqual(["campfire-44-poll.localhost"])
    expect({ ...worktree, allowedRedirectDomains: [], publicUrl: "" }).toEqual({
      ...settings,
      allowedRedirectDomains: [],
      publicUrl: "",
    })
  })

  it("allow a return to the shared front door's port where the address carries one", () => {
    expect(settingsAt("http://campfire-44-poll.localhost:8080").allowedRedirectDomains).toEqual([
      "campfire-44-poll.localhost:8080",
    ])
  })

  it("follow the origin the mock was started for", async () => {
    vi.stubEnv("CAMPFIRE_ORIGIN", "http://campfire-44-poll.localhost/")
    vi.resetModules()

    const started = await import("./settings.ts")
    const standIn = await import("./scoutid/provider.ts")

    expect(started.origin).toBe("http://campfire-44-poll.localhost")
    expect(started.settings.publicUrl).toBe("http://campfire-44-poll.localhost/api/auth/")
    expect(standIn.scoutIdUrl).toBe("http://campfire-44-poll.localhost/__mock__/scoutid/")
  })
})
