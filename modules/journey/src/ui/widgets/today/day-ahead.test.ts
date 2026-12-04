import { describe, expect, it } from "vitest"

import type { ItineraryItem } from "../../../model/Itinerary"
import { dayAhead } from "./day-ahead"

const item = (
  id: string,
  kind: ItineraryItem["kind"],
  start: string,
  end: string,
): ItineraryItem => ({
  end: new Date(end),
  id,
  kind,
  notes: [],
  plannedStart: new Date(start),
  start: new Date(start),
  title: id,
  units: ["avdelning-1"],
})

// A day's journey to the ferry, a night aboard, a day of activities in Riga with a night
// there, and two quiet days later with only a night each.
const items = [
  item("bus", "travel", "2027-07-21T07:00:00Z", "2027-07-21T15:00:00Z"),
  item("ferry", "travel", "2027-07-21T19:30:00Z", "2027-07-22T04:00:00Z"),
  item("aboard", "overnight", "2027-07-21T19:30:00Z", "2027-07-22T04:00:00Z"),
  item("hike", "activity", "2027-07-22T06:00:00Z", "2027-07-22T09:00:00Z"),
  item("bog", "activity", "2027-07-22T10:00:00Z", "2027-07-22T14:00:00Z"),
  item("riga", "overnight", "2027-07-22T18:00:00Z", "2027-07-23T04:00:00Z"),
  item("camp", "overnight", "2027-07-25T19:00:00Z", "2027-07-26T05:00:00Z"),
]

const ids = (list: readonly ItineraryItem[]): readonly string[] => list.map((entry) => entry.id)

describe("dayAhead", () => {
  it("shows today's items in order, with tonight's night apart", () => {
    const day = dayAhead(items, new Date("2027-07-22T12:00:00Z"))
    expect(day?.day).toBe("2027-07-22")
    expect(ids(day?.items ?? [])).toStrictEqual(["hike", "bog"])
    expect(day?.tonight?.id).toBe("riga")
  })

  it("keeps showing today once its items are over, until midnight in Sweden", () => {
    expect(dayAhead(items, new Date("2027-07-22T21:30:00Z"))?.day).toBe("2027-07-22")
  })

  it("shows the next planned day on a day with nothing starting", () => {
    const day = dayAhead(items, new Date("2027-07-24T09:00:00Z"))
    expect(day?.day).toBe("2027-07-25")
    expect(day?.items).toStrictEqual([])
    expect(day?.tonight?.id).toBe("camp")
  })

  it("shows the first day from a week before it, and nothing earlier", () => {
    expect(dayAhead(items, new Date("2027-07-15T09:00:00Z"))?.day).toBe("2027-07-21")
    expect(dayAhead(items, new Date("2027-07-14T06:00:00Z"))).toBeUndefined()
  })

  it("stands down once the last item is over, and without a plan", () => {
    expect(dayAhead(items, new Date("2027-07-26T05:00:00Z"))).toBeUndefined()
    expect(dayAhead([], new Date("2027-07-22T12:00:00Z"))).toBeUndefined()
  })
})
