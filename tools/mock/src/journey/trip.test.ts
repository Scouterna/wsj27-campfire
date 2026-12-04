import { afterEach, describe, expect, it, vi } from "vitest"

import { roleClaims } from "../claims.ts"
import { encodeJwt } from "../jwt.ts"
import { generateSigningKey } from "../keys.ts"
import type { AirtableRecord, Tables } from "./airtable.ts"
import { journeyRoutes } from "./routes.ts"
import { tripPlan, type Reader, type TripPlanJson } from "./trip.ts"

/**
 * The four release levels, only the first of them out.
 */
const releases: readonly AirtableRecord[] = [
  { fields: { Level: 1, Name: "Start och slut", Released: true }, id: "recL1" },
  { fields: { Level: 2, Name: "Delstopp" }, id: "recL2" },
  { fields: { Level: 3, Name: "Aktiviteter" }, id: "recL3" },
  { fields: { Level: 4, Name: "Detaljer" }, id: "recL4" },
]

/**
 * A small trip base: two units on one route going home on different sailings, the IST on a
 * route of its own, a route nobody is on, sailings with and without cabins and arrivals,
 * nights in a city and at the camp, activities by part of the day for a route or a unit, one
 * that links no release, and an update naming a unit that has since been deleted.
 */
const tables: Tables = {
  Activities: [
    {
      fields: {
        Date: "2027-07-21",
        Kind: "Travel",
        Part: "Heldag",
        Place: ["recP1"],
        Release: ["recL1"],
        Routes: ["recR1"],
        Title: "Resa till Nynäshamn",
      },
      id: "recA1",
    },
    {
      fields: {
        Date: "2027-07-22",
        Note: "Ta med handduk.",
        Part: "FM",
        Release: ["recL3"],
        Title: "Barfotavandring",
        Units: ["recU1"],
      },
      id: "recA2",
    },
    {
      fields: {
        Date: "2027-07-22",
        Part: "EM",
        Release: ["recL3"],
        Title: "Mosse",
        Units: ["recU2"],
      },
      id: "recA3",
    },
    {
      fields: {
        Date: "2027-07-23",
        Kind: "Travel",
        Place: ["recP4"],
        Release: ["recL2"],
        Routes: ["recR1"],
        Title: "Ankomst till lägret",
      },
      id: "recA4",
    },
    {
      fields: { Date: "2027-07-23", Kind: "Travel", Part: "EM", Title: "Resa", Units: ["recU1"] },
      id: "recA5",
    },
    { fields: { Routes: ["recR2"], Title: "Utan datum" }, id: "recA6" },
    {
      fields: { Date: "2027-07-26", Release: ["recL3"], Routes: ["recR3"], Title: "Fri dag" },
      id: "recA7",
    },
    {
      fields: {
        Date: "2027-07-24",
        Kind: "Gathering",
        Place: ["recP4"],
        Release: ["recL2"],
        Routes: ["recR1", "recR2"],
        Title: "Öppningsceremoni",
      },
      id: "recA8",
    },
  ],
  Nights: [
    {
      fields: { Date: "2027-07-22", Place: ["recP3"], Release: ["recL2"], Route: ["recR1"] },
      id: "recN1",
    },
    {
      fields: {
        Date: "2027-07-23",
        Note: "Tälten står redan.",
        Place: ["recP4"],
        Release: ["recL2"],
        Route: ["recR1"],
      },
      id: "recN2",
    },
    {
      fields: { Date: "2027-07-25", Place: ["recP3"], Release: ["recL2"], Route: ["recR3"] },
      id: "recN3",
    },
    { fields: { Place: ["recP3"], Release: ["recL2"], Route: ["recR1"] }, id: "recN4" },
  ],
  Places: [
    { fields: { Kind: "Terminal", Name: "Nynäshamn" }, id: "recP1" },
    { fields: { Kind: "Terminal", Name: "Ventspils", "Time zone": "Europe/Riga" }, id: "recP2" },
    { fields: { Kind: "City", Name: "Riga", "Time zone": "Europe/Riga" }, id: "recP3" },
    {
      fields: { Kind: "Jamboree site", Name: "Lägret", "Time zone": "Europe/Warsaw" },
      id: "recP4",
    },
  ],
  Releases: releases,
  Routes: [
    { fields: { Name: "Lettland 1", Travel: "Rundresa" }, id: "recR1" },
    { fields: { Name: "IST", Travel: "Rundresa" }, id: "recR2" },
    { fields: { Name: "Tom", Travel: "Rundresa" }, id: "recR3" },
  ],
  Sailings: [
    {
      fields: {
        Cabins: true,
        Departure: "2027-07-21T19:30:00.000Z",
        From: ["recP1"],
        Meals: "Frukost",
        Name: "Nynäshamn–Ventspils",
        Release: ["recL1"],
        To: ["recP2"],
      },
      id: "recS1",
    },
    {
      fields: {
        Departure: "2027-08-09T07:00:00.000Z",
        Name: "Dagfärjan",
        Note: "Tidig buss.",
        Release: ["recL1"],
      },
      id: "recS2",
    },
    {
      fields: {
        Arrival: "2027-08-10T08:00:00.000Z",
        Cabins: true,
        Departure: "2027-08-09T16:00:00.000Z",
        Name: "Polferries",
        Release: ["recL1"],
      },
      id: "recS3",
    },
    { fields: { Departure: "2027-07-27T08:00:00.000Z", Name: "Reserven" }, id: "recS4" },
  ],
  Units: [
    {
      fields: {
        Home: ["recS3"],
        Kind: "Avdelning",
        Name: "Strömmingen",
        Number: 51,
        Out: ["recS1"],
        Route: ["recR1"],
      },
      id: "recU2",
    },
    {
      fields: {
        Home: ["recS2"],
        Kind: "Avdelning",
        Name: "Örnen",
        Number: 43,
        Out: ["recS1"],
        Route: ["recR1"],
      },
      id: "recU1",
    },
    { fields: { Kind: "IST", Name: "Skalbaggen", Number: 54, Route: ["recR2"] }, id: "recU3" },
  ],
  Updates: [
    {
      fields: {
        Posted: "2027-07-19T10:00:00.000Z",
        Routes: ["recR3"],
        Sailings: ["recS4"],
        Title: "Till ingen",
        Units: ["recGone"],
      },
      id: "recX3",
    },
    {
      fields: { Posted: "2027-07-20T10:00:00.000Z", Routes: ["recR2"], Title: "Till IST" },
      id: "recX2",
    },
    {
      fields: {
        "Delay minutes": 30,
        Kind: "Delay",
        Posted: "2027-07-21T10:00:00.000Z",
        Sailings: ["recS1"],
        Title: "Färjan är sen",
        Units: ["recU3"],
      },
      id: "recX1",
    },
  ],
}

/**
 * The base with exactly the given levels released.
 * @param out The levels that are out.
 * @returns The base.
 */
function releasing(out: readonly number[]): Tables {
  return {
    ...tables,
    Releases: releases.map((release) => ({
      ...release,
      fields: { ...release.fields, Released: out.includes(Number(release.fields["Level"])) },
    })),
  }
}

/**
 * The items one reader gets, by id.
 * @param reader Who reads.
 * @param base The base, the fixture by default.
 * @returns Every item the plan answers, keyed by its id.
 */
function itemsById(
  reader: Reader = "management",
  base: Tables = tables,
): ReadonlyMap<string, TripPlanJson["items"][number]> {
  return new Map(tripPlan(base, reader).items.map((item) => [item.id, item]))
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("the trip base's plan for the contingent management", () => {
  it("names units and the IST apart, units first, with their route", () => {
    expect(
      tripPlan(tables, "management").units.map((unit) => [unit.key, unit.name, unit.travelGroup]),
    ).toStrictEqual([
      ["avdelning-43", "Avdelning 43 · Örnen", "Lettland 1"],
      ["avdelning-51", "Avdelning 51 · Strömmingen", "Lettland 1"],
      ["ist-54", "IST · Skalbaggen", "IST"],
    ])
  })

  it("gives each unit its own sailing home, while the route shares the sailing out", () => {
    const items = itemsById()
    expect(items.get("recS1")?.units).toStrictEqual(["avdelning-43", "avdelning-51"])
    expect(items.get("recS2")?.units).toStrictEqual(["avdelning-43"])
    expect(items.get("recS3")?.units).toStrictEqual(["avdelning-51"])
    expect(items.has("recS4")).toBe(false)
  })

  it("lands a cabin sailing without an arrival at seven the next morning, and sleeps aboard", () => {
    const items = itemsById()
    expect(items.get("recS1")).toMatchObject({
      description: "Måltider: Frukost. Hytter för alla.",
      // 07:00 in Riga, where the ferry lands.
      end: "2027-07-22T04:00:00.000Z",
      kind: "Travel",
      to: { name: "Ventspils" },
    })
    expect(items.get("recS1-night")).toMatchObject({
      end: "2027-07-22T04:00:00.000Z",
      kind: "Overnight",
      place: { name: "Nynäshamn–Ventspils", timeZone: "Europe/Stockholm" },
      start: "2027-07-21T19:30:00.000Z",
    })
  })

  it("keeps a day sailing without an arrival to its departure, and an arrival as given", () => {
    const items = itemsById()
    expect(items.get("recS2")).toMatchObject({
      description: "Inga hytter. Tidig buss.",
      end: "2027-08-09T07:00:00.000Z",
      start: "2027-08-09T07:00:00.000Z",
    })
    expect(items.has("recS2-night")).toBe(false)
    expect(items.get("recS3")?.end).toBe("2027-08-10T08:00:00.000Z")
  })

  it("spends a route's night at its place, on the place's own clocks", () => {
    const items = itemsById()
    expect(items.get("recN1")).toMatchObject({
      end: "2027-07-23T04:00:00.000Z",
      place: { name: "Riga" },
      start: "2027-07-22T18:00:00.000Z",
      title: "Natt i Riga",
      units: ["avdelning-43", "avdelning-51"],
    })
    expect(items.get("recN2")).toMatchObject({
      description: "Tälten står redan.",
      title: "Natt på lägret",
    })
    expect(items.get("recN3")?.units).toStrictEqual([])
    expect(items.has("recN4")).toBe(false)
  })

  it("holds an activity to its part of the day, in the city where its route sleeps", () => {
    const items = itemsById()
    expect(items.get("recA2")).toMatchObject({
      description: "Ta med handduk.",
      // 09:00–12:00 in Riga.
      end: "2027-07-22T09:00:00.000Z",
      part: "FM",
      place: { name: "Riga" },
      start: "2027-07-22T06:00:00.000Z",
      units: ["avdelning-43"],
    })
    expect(items.get("recA3")).toMatchObject({
      end: "2027-07-22T14:00:00.000Z",
      start: "2027-07-22T10:00:00.000Z",
      units: ["avdelning-51"],
    })
  })

  it("sets a journey off from last night's place, to its own place or tonight's", () => {
    const items = itemsById()
    expect(items.get("recA4")).toMatchObject({
      end: "2027-07-23T15:00:00.000Z",
      from: { name: "Riga" },
      kind: "Travel",
      start: "2027-07-23T07:00:00.000Z",
      to: { name: "Lägret" },
    })
    expect(items.get("recA5")).toMatchObject({ from: { name: "Riga" }, to: { name: "Lägret" } })
    expect(items.get("recA1")).toMatchObject({ to: { name: "Nynäshamn" } })
    expect(items.get("recA1")?.from).toBeUndefined()
  })

  it("reads a bare activity as a whole Swedish day, and skips one without a date", () => {
    const items = itemsById()
    expect(items.get("recA7")).toMatchObject({
      end: "2027-07-26T15:00:00.000Z",
      kind: "Activity",
      part: "Heldag",
      start: "2027-07-26T07:00:00.000Z",
      units: [],
    })
    expect(items.has("recA6")).toBe(false)
    expect(items.get("recA8")).toMatchObject({
      kind: "Gathering",
      units: ["avdelning-43", "avdelning-51", "ist-54"],
    })
  })

  it("answers the items in start order", () => {
    const starts = tripPlan(tables, "management").items.map((item) => item.start)
    expect(starts).toStrictEqual(starts.toSorted((a, b) => a.localeCompare(b)))
  })

  it("moves a sailing and its night with a delay, and reaches everyone it names", () => {
    const [newest, older, oldest] = tripPlan(tables, "management").updates
    expect(newest).toMatchObject({
      items: ["recS1", "recS1-night"],
      units: ["avdelning-43", "avdelning-51", "ist-54"],
    })
    expect(older?.units).toStrictEqual(["ist-54"])
    expect(oldest?.units).toStrictEqual([])
  })
})

describe("the trip base's plan for a leader", () => {
  it("holds back every level not out, the routes' names, and the details", () => {
    const plan = tripPlan(tables, "leader")
    expect(plan.items.map((item) => item.id).toSorted((a, b) => a.localeCompare(b))).toStrictEqual([
      "recA1",
      "recS1",
      "recS1-night",
      "recS2",
      "recS3",
      "recS3-night",
    ])
    expect(plan.items.every((item) => item.description === undefined)).toBe(true)
    expect(plan.units.every((unit) => unit.travelGroup === undefined)).toBe(true)
  })

  it("shows the routes' names and the details once those levels are out", () => {
    const plan = tripPlan(releasing([1, 2, 3, 4]), "leader")
    expect(plan.units[0]?.travelGroup).toBe("Lettland 1")
    expect(plan.items.find((item) => item.id === "recS1")?.description).toContain("Frukost")
    // A row that links no release stays the management's.
    expect(plan.items.some((item) => item.id === "recA5")).toBe(false)
  })

  it("places an activity only in the cities the leader may already see", () => {
    const items = itemsById("leader", releasing([1, 3]))
    expect(items.get("recA2")?.place).toBeUndefined()
    expect(items.has("recN1")).toBe(false)
  })
})

/**
 * Stubs Airtable with the fixture and points the route at it.
 * @returns The stubbed fetch, to count its calls.
 */
function stubAirtable(): ReturnType<typeof vi.fn> {
  vi.stubEnv("AIRTABLE_TOKEN", "pat-test")
  vi.stubEnv("AIRTABLE_TRIP_BASE_ID", "appTrip")
  const fetch = vi.fn((url: URL) => {
    const table = decodeURIComponent(url.pathname.split("/").at(-1) ?? "")
    expect(url.pathname).toContain("/appTrip/")
    // eslint-disable-next-line security/detect-object-injection -- a table name from the stub's own URL
    return Promise.resolve(Response.json({ records: tables[table] ?? [] }))
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

describe("the journey route on the trip base", () => {
  const key = generateSigningKey()

  /**
   * A bearer header for someone holding the given roles.
   * @param roles The roles the token carries.
   * @returns The header.
   */
  function bearer(...roles: readonly string[]): Record<string, string> {
    return { Authorization: `Bearer ${encodeJwt(roleClaims(roles), key)}` }
  }

  it("answers the management everything, reusing a read within the minute", async () => {
    const fetch = stubAirtable()
    const routes = journeyRoutes({ key, now: () => 0 })
    await routes.request("/plan", { headers: bearer("wsj27:cmt:admin:fa") })
    const response = await routes.request("/plan", { headers: bearer("wsj27:cmt:admin:fa") })
    const body = (await response.json()) as TripPlanJson
    expect(body.items.some((item) => item.id === "recN1")).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(8)
  })

  it("answers a leader only what is released", async () => {
    stubAirtable()
    const response = await journeyRoutes({ key, now: () => 3_600_000 }).request("/plan", {
      headers: bearer("wsj27:al:43"),
    })
    const body = (await response.json()) as TripPlanJson
    expect(body.items.some((item) => item.id === "recN1")).toBe(false)
    expect(body.items.some((item) => item.id === "recA1")).toBe(true)
  })

  it("refuses a caller without a session", async () => {
    stubAirtable()
    const response = await journeyRoutes({ key, now: () => 0 }).request("/plan")
    expect(response.status).toBe(401)
  })

  it("refuses the itinerary base without a base id", async () => {
    vi.stubEnv("AIRTABLE_TOKEN", "pat-test")
    vi.stubEnv("AIRTABLE_BASE_ID", undefined)
    vi.stubEnv("AIRTABLE_TRIP_BASE_ID", undefined)
    const response = await journeyRoutes({ key, now: () => 0 }).request("/plan", {
      headers: bearer("wsj27:cmt:admin:fa"),
    })
    expect(response.status).toBe(500)
  })
})
