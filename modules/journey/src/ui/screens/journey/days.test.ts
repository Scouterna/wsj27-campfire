import { describe, expect, it } from "vitest"

import { onSlider, sliderSpan } from "./days"

describe("the trip's slider", () => {
  const span = sliderSpan(["2027-07-26", "2027-07-27", "2027-08-10"])

  it("covers every day on the strip, midnight to the last quarter, in Swedish time", () => {
    expect(span?.start.toISOString()).toBe("2027-07-25T22:00:00.000Z")
    expect(span?.end.toISOString()).toBe("2027-08-10T21:45:00.000Z")
  })

  it("covers nothing for a trip with no days", () => {
    expect(sliderSpan([])).toBeUndefined()
  })

  it("puts a moment on its nearest quarter of an hour", () => {
    if (span === undefined) {
      throw new Error("No span")
    }
    expect(onSlider(new Date("2027-07-30T12:07:00Z"), span).toISOString()).toBe(
      "2027-07-30T12:00:00.000Z",
    )
    expect(onSlider(new Date("2027-07-30T12:08:00Z"), span).toISOString()).toBe(
      "2027-07-30T12:15:00.000Z",
    )
  })

  it("holds a moment before or after the trip at the slider's ends", () => {
    if (span === undefined) {
      throw new Error("No span")
    }
    expect(onSlider(new Date("2026-10-17T09:00:00Z"), span)).toEqual(span.start)
    expect(onSlider(new Date("2027-09-01T09:00:00Z"), span)).toEqual(span.end)
  })
})
