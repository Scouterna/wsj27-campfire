import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { currentMoment, pretendKey } from "./pretend"

/**
 * Stubs localStorage with one stored value, or a storage that throws.
 * @param stored The value under the pretend key, nothing for a miss, or a function standing
 * in for a storage that refuses.
 */
function storing(stored?: string | (() => never)): void {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => {
      expect(key).toBe(pretendKey)
      // eslint-disable-next-line unicorn/no-null -- the platform's getItem contract is null for a miss
      return typeof stored === "function" ? stored() : (stored ?? null)
    },
  })
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-10-18T10:00:00Z") })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("currentMoment", () => {
  it("is the real clock with nothing stored", () => {
    storing()
    expect(currentMoment().toISOString()).toBe("2026-10-18T10:00:00.000Z")
  })

  it("starts from the stored moment and runs on as the real clock does", () => {
    storing("2027-07-22T08:00:00Z")
    expect(currentMoment().toISOString()).toBe("2027-07-22T08:00:00.000Z")
    vi.advanceTimersByTime(90_000)
    expect(currentMoment().toISOString()).toBe("2027-07-22T08:01:30.000Z")
  })

  it("reads something that is not a moment, or a refusing storage, as the real clock", () => {
    storing("i morgon")
    expect(currentMoment().toISOString()).toBe("2026-10-18T10:00:00.000Z")
    storing(() => {
      throw new Error("denied")
    })
    expect(currentMoment().toISOString()).toBe("2026-10-18T10:00:00.000Z")
  })
})
