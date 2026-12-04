import type { AirtableRecord, Tables } from "./airtable.ts"
import { firstLink, links, placeLookup, text, type PlaceJson } from "./fields.ts"

/**
 * The trip base's tables. The base is shaped like the contingent's travel spreadsheet: a
 * unit follows a route out, and its sailing home is its own, because the units of one route
 * go home on different ferries.
 */
export const tripTables = [
  "Activities",
  "Nights",
  "Places",
  "Releases",
  "Routes",
  "Sailings",
  "Units",
  "Updates",
] as const

/**
 * Who reads the plan – the contingent management sees everything, a leader only what the
 * base has released.
 */
export type Reader = "leader" | "management"

/**
 * One itinerary item as the journey answers it.
 */
interface ItemJson {
  readonly description?: string | undefined
  readonly end: string
  readonly from?: PlaceJson | undefined
  readonly id: string
  readonly kind: "Activity" | "Gathering" | "Overnight" | "Travel"
  /**
   * The part of the day an activity is planned for, since its hours are only the parts'.
   */
  readonly part?: "EM" | "FM" | "Heldag" | undefined
  readonly place?: PlaceJson | undefined
  readonly start: string
  readonly title: string
  readonly to?: PlaceJson | undefined
  readonly units: readonly string[]
}

/**
 * A unit or the IST as the journey answers it.
 */
interface UnitJson {
  readonly key: string | undefined
  readonly kind: "avdelning" | "ist"
  readonly name: string
  readonly number: unknown
  readonly travel: unknown
  readonly travelGroup: unknown
}

/**
 * An update as the journey answers it.
 */
interface UpdateJson {
  readonly delayMinutes: unknown
  readonly id: string
  readonly items: readonly string[]
  readonly kind: unknown
  readonly message: unknown
  readonly posted: unknown
  readonly title: string
  readonly units: readonly string[]
}

/**
 * The whole plan as `/api/journey/plan` answers it.
 */
export interface TripPlanJson {
  readonly exceptions: readonly never[]
  readonly items: readonly ItemJson[]
  readonly notes: readonly never[]
  readonly units: readonly UnitJson[]
  readonly updates: readonly UpdateJson[]
}

/**
 * What a reader may see: which releases, and whether the levels that gate fields rather than
 * rows are out.
 */
interface Visibility {
  /**
   * Whether the free-text details – notes, meals, cabins – are shown.
   */
  readonly details: boolean
  /**
   * Whether a row linking this release is shown.
   */
  readonly sees: (release: string) => boolean
  /**
   * Whether the routes' names are shown, since a name like "Lettland 1" says where a unit goes.
   */
  readonly substops: boolean
}

/**
 * The release levels the server knows the meaning of. The others gate rows only.
 */
const levels = { details: 4, substops: 2 }

/**
 * The local hours each part of a day and a night cover. The spreadsheet plans by the half
 * day, so a row says what and where but never when.
 */
const hours = {
  EM: [13, 17],
  FM: [9, 12],
  Heldag: [9, 17],
  night: [21, 7],
} as const

/**
 * The whole plan from the trip base, in the shape the itinerary base answers – a sailing is
 * a journey with a night aboard where it has cabins, an activity covers its part of the day,
 * and a night is at the route's place. The base holds no exceptions and no unit notes.
 * @param tables The trip base's tables.
 * @param reader Who reads it. A leader gets only the rows of released levels, the routes'
 * names only once the substops are out, and no notes, meals, or cabins until the details are.
 * A row that links no release is the management's alone.
 * @returns The plan.
 */
export function tripPlan(tables: Tables, reader: Reader): TripPlanJson {
  const table = (name: (typeof tripTables)[number]): readonly AirtableRecord[] =>
    // eslint-disable-next-line security/detect-object-injection -- one of the base's own table names
    tables[name] ?? []
  const visibility = visibilityFor(table("Releases"), reader)
  const place = placeLookup(table("Places"))
  const units = table("Units")
  const keyOf = new Map(units.map((unit) => [unit.id, unitKey(unit.fields)]))
  const routeOf = new Map(units.map((unit) => [unit.id, firstLink(unit.fields["Route"])]))
  const unitsOfRoute = groupKeys(units, (unit) => links(unit.fields["Route"]))
  const unitsOfSailing = groupKeys(units, (unit) => [
    ...links(unit.fields["Out"]),
    ...links(unit.fields["Home"]),
  ])
  // Rows are dropped before anything is built from them, so a hidden night places nothing.
  const visible = (name: "Activities" | "Nights" | "Sailings"): readonly AirtableRecord[] =>
    table(name).filter((row) => visibility.sees(firstLink(row.fields["Release"])))
  const nights = visible("Nights")
  const nightPlace = new Map(
    nights.map((night) => [
      `${firstLink(night.fields["Route"])} ${text(night.fields["Date"])}`,
      place(night.fields["Place"]),
    ]),
  )
  const items: ItemJson[] = [
    ...nights.flatMap((night) => nightItems(night, place, unitsOfRoute)),
    ...visible("Activities").flatMap((row) =>
      activityItems(row, {
        nightAt: (route, date) => nightPlace.get(`${route} ${date}`),
        place,
        routeOf: (unit) => routeOf.get(unit) ?? "",
        unitsOf: (field) => links(field).flatMap((id) => keyOf.get(id) ?? []),
        unitsOfRoute,
      }),
    ),
    ...visible("Sailings").flatMap((sailing) =>
      sailingItems(sailing, place, unitsOfSailing.get(sailing.id) ?? []),
    ),
  ]
  return {
    exceptions: [],
    items: items
      .map((item) => (visibility.details ? item : { ...item, description: undefined }))
      .toSorted((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id)),
    notes: [],
    units: unitsJson(units, table("Routes"), visibility),
    updates: updatesJson(table("Updates"), keyOf, unitsOfRoute, unitsOfSailing),
  }
}

/**
 * What a reader may see, read off the Releases table.
 * @param releases The Releases table's records.
 * @param reader Who reads.
 * @returns The reader's visibility.
 */
function visibilityFor(releases: readonly AirtableRecord[], reader: Reader): Visibility {
  if (reader === "management") {
    return { details: true, sees: () => true, substops: true }
  }
  const released = releases.filter((release) => release.fields["Released"] === true)
  const ids = new Set(released.map((release) => release.id))
  const isOut = (level: number): boolean =>
    released.some((release) => release.fields["Level"] === level)
  return {
    details: isOut(levels.details),
    sees: (release) => ids.has(release),
    substops: isOut(levels.substops),
  }
}

/**
 * The units and the IST, units first.
 * @param units The Units table's records.
 * @param routes The Routes table's records.
 * @param visibility What the reader may see.
 * @returns The units.
 */
function unitsJson(
  units: readonly AirtableRecord[],
  routes: readonly AirtableRecord[],
  visibility: Visibility,
): UnitJson[] {
  const routeById = new Map(routes.map((route) => [route.id, route.fields]))
  return units
    .map((unit): UnitJson => {
      const route = routeById.get(firstLink(unit.fields["Route"]))
      const isIst = unit.fields["Kind"] === "IST"
      const name = text(unit.fields["Name"])
      return {
        key: unitKey(unit.fields),
        kind: isIst ? "ist" : "avdelning",
        name: isIst ? `IST · ${name}` : `Avdelning ${String(unit.fields["Number"])} · ${name}`,
        number: unit.fields["Number"],
        travel: route?.["Travel"],
        travelGroup: visibility.substops ? route?.["Name"] : undefined,
      }
    })
    .toSorted((a, b) => a.kind.localeCompare(b.kind) || Number(a.number) - Number(b.number))
}

/**
 * The updates, newest first, each naming everyone it reaches.
 * @param updates The Updates table's records.
 * @param keyOf Each unit's key, by record id.
 * @param unitsOfRoute The unit keys on each route.
 * @param unitsOfSailing The unit keys booked on each sailing.
 * @returns The updates.
 */
function updatesJson(
  updates: readonly AirtableRecord[],
  keyOf: ReadonlyMap<string, string>,
  unitsOfRoute: ReadonlyMap<string, readonly string[]>,
  unitsOfSailing: ReadonlyMap<string, readonly string[]>,
): UpdateJson[] {
  return updates
    .map((update) => {
      const sailings = links(update.fields["Sailings"])
      return {
        delayMinutes: update.fields["Delay minutes"],
        id: update.id,
        // A delay to a sailing moves the night aboard with it.
        items: sailings.flatMap((id) => [id, `${id}-night`]),
        kind: update.fields["Kind"],
        message: update.fields["Message"],
        posted: update.fields["Posted"],
        title: text(update.fields["Title"]),
        units: [
          ...new Set([
            ...links(update.fields["Units"]).flatMap((id) => keyOf.get(id) ?? []),
            ...links(update.fields["Routes"]).flatMap((id) => unitsOfRoute.get(id) ?? []),
            ...sailings.flatMap((id) => unitsOfSailing.get(id) ?? []),
          ]),
        ].toSorted((a, b) => a.localeCompare(b)),
      }
    })
    .toSorted((a, b) => String(b.posted).localeCompare(String(a.posted)))
}

/**
 * A unit's key across the plan – `avdelning-17` or `ist-54`.
 * @param fields The unit's fields.
 * @returns The key.
 */
function unitKey(fields: Readonly<Record<string, unknown>>): string {
  return `${fields["Kind"] === "IST" ? "ist" : "avdelning"}-${String(fields["Number"])}`
}

/**
 * The keys of the units under each record a unit links to, in key order.
 * @param units The Units table's records.
 * @param linked The records a unit links to.
 * @returns The unit keys, by linked record id.
 */
function groupKeys(
  units: readonly AirtableRecord[],
  linked: (unit: AirtableRecord) => readonly string[],
): ReadonlyMap<string, readonly string[]> {
  const groups = new Map<string, string[]>()
  for (const unit of units) {
    for (const id of linked(unit)) {
      groups.set(id, [...(groups.get(id) ?? []), unitKey(unit.fields)])
    }
  }
  for (const keys of groups.values()) {
    keys.sort((a, b) => a.localeCompare(b))
  }
  return groups
}

/**
 * A route's night at its place.
 * @param night The night's record.
 * @param place The place lookup.
 * @param unitsOfRoute The unit keys on each route.
 * @returns The night, none without a date or a place.
 */
function nightItems(
  night: AirtableRecord,
  place: (field: unknown) => PlaceJson | undefined,
  unitsOfRoute: ReadonlyMap<string, readonly string[]>,
): ItemJson[] {
  const date = text(night.fields["Date"])
  const where = place(night.fields["Place"])
  if (date === "" || where === undefined) {
    return []
  }
  return [
    {
      description: text(night.fields["Note"]) || undefined,
      end: zoned(addDays(date, 1), hours.night[1], where.timeZone),
      id: night.id,
      kind: "Overnight",
      place: where,
      start: zoned(date, hours.night[0], where.timeZone),
      title: where.kind === "Jamboree site" ? "Natt på lägret" : `Natt i ${where.name}`,
      units: unitsOfRoute.get(firstLink(night.fields["Route"])) ?? [],
    },
  ]
}

/**
 * What an activity needs from the rest of the base.
 */
interface ActivityContext {
  /**
   * Where a route sleeps on a date, among the nights the reader sees.
   */
  readonly nightAt: (route: string, date: string) => PlaceJson | undefined
  /**
   * The place lookup.
   */
  readonly place: (field: unknown) => PlaceJson | undefined
  /**
   * The route a unit record follows.
   */
  readonly routeOf: (unit: string) => string
  /**
   * The keys of the units a link field names.
   */
  readonly unitsOf: (field: unknown) => readonly string[]
  /**
   * The unit keys on each route.
   */
  readonly unitsOfRoute: ReadonlyMap<string, readonly string[]>
}

/**
 * An activity over its part of the day. A journey sets off from where its route slept the
 * night before and arrives at its place, or where the route sleeps that night; anything else
 * happens at its place, or in that night's city.
 * @param row The activity's record.
 * @param context What it needs from the rest of the base.
 * @returns The item, none without a title or a date.
 */
function activityItems(row: AirtableRecord, context: ActivityContext): ItemJson[] {
  const fields = row.fields
  const title = text(fields["Title"])
  const date = text(fields["Date"])
  if (title === "" || date === "") {
    return []
  }
  const routes = links(fields["Routes"])
  const route = routes[0] ?? context.routeOf(firstLink(fields["Units"]))
  const kind = activityKind(fields["Kind"])
  const named = context.place(fields["Place"])
  const tonight = context.nightAt(route, date)
  const where =
    kind === "Travel"
      ? { from: context.nightAt(route, addDays(date, -1)), to: named ?? tonight }
      : { place: named ?? tonight }
  const zone = (where.place ?? where.to ?? where.from)?.timeZone ?? "Europe/Stockholm"
  const part = partOf(fields["Part"])
  // eslint-disable-next-line security/detect-object-injection -- partOf answers one of the record's own keys
  const [start, end] = hours[part]
  return [
    {
      description: text(fields["Note"]) || undefined,
      end: zoned(date, end, zone),
      id: row.id,
      kind,
      part,
      start: zoned(date, start, zone),
      title,
      units: [
        ...new Set([
          ...routes.flatMap((id) => context.unitsOfRoute.get(id) ?? []),
          ...context.unitsOf(fields["Units"]),
        ]),
      ].toSorted((a, b) => a.localeCompare(b)),
      ...where,
    },
  ]
}

/**
 * An activity's kind, an activity where the row names none.
 * @param value The field's value.
 * @returns The kind.
 */
function activityKind(value: unknown): "Activity" | "Gathering" | "Travel" {
  return value === "Gathering" || value === "Travel" ? value : "Activity"
}

/**
 * An activity's part of the day, the whole day where the row names none.
 * @param value The field's value.
 * @returns The part.
 */
function partOf(value: unknown): "EM" | "FM" | "Heldag" {
  return value === "FM" || value === "EM" ? value : "Heldag"
}

/**
 * A sailing as a journey, and as a night aboard where it has cabins.
 * @param sailing The sailing's record.
 * @param place The place lookup.
 * @param units The keys of the units booked on it.
 * @returns The items, none for a sailing nobody is booked on or that has no departure.
 */
function sailingItems(
  sailing: AirtableRecord,
  place: (field: unknown) => PlaceJson | undefined,
  units: readonly string[],
): ItemJson[] {
  const fields = sailing.fields
  const start = text(fields["Departure"])
  if (units.length === 0 || start === "") {
    return []
  }
  const from = place(fields["From"])
  const to = place(fields["To"])
  const hasCabins = fields["Cabins"] === true
  const end = arrivalOf(start, text(fields["Arrival"]), hasCabins, to?.timeZone)
  const title = text(fields["Name"])
  const meals = text(fields["Meals"])
  const description = [
    meals === "" ? "" : `Måltider: ${meals}.`,
    hasCabins ? "Hytter för alla." : "Inga hytter.",
    text(fields["Note"]),
  ]
    .filter((line) => line !== "")
    .join(" ")
  const journey: ItemJson = {
    description,
    end,
    from,
    id: sailing.id,
    kind: "Travel",
    start,
    title,
    to,
    units,
  }
  if (!hasCabins) {
    return [journey]
  }
  // The ship has no fixed place on the map, so the night aboard names it without coordinates.
  const aboard: PlaceJson = { name: title, timeZone: from?.timeZone ?? "Europe/Stockholm" }
  return [
    journey,
    {
      end,
      id: `${sailing.id}-night`,
      kind: "Overnight",
      place: aboard,
      start,
      title: "Natt på färjan",
      units,
    },
  ]
}

/**
 * When a sailing arrives. The operators' sheets give only departures, so a sailing without
 * an arrival lands at 07:00 the next morning when it has cabins, and is a moment when it has
 * none.
 * @param start The departure, an ISO timestamp.
 * @param arrival The arrival as the base has it, empty when unknown.
 * @param hasCabins Whether the sailing has cabins.
 * @param toZone The zone of the port it arrives at, Swedish when the base names none.
 * @returns The arrival, an ISO timestamp.
 */
function arrivalOf(
  start: string,
  arrival: string,
  hasCabins: boolean,
  toZone = "Europe/Stockholm",
): string {
  if (arrival !== "") {
    return arrival
  }
  return hasCabins ? zoned(addDays(localDate(start, toZone), 1), hours.night[1], toZone) : start
}

/**
 * A calendar date moved by whole days.
 * @param date The date, `YYYY-MM-DD`.
 * @param days How many days to move it, negative for earlier.
 * @returns The moved date, `YYYY-MM-DD`.
 */
function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/**
 * The calendar date a moment falls on in a zone.
 * @param moment An ISO timestamp.
 * @param timeZone An IANA zone.
 * @returns The date there, `YYYY-MM-DD`.
 */
function localDate(moment: string, timeZone: string): string {
  return new Intl.DateTimeFormat("sv-SE", {
    day: "2-digit",
    month: "2-digit",
    timeZone,
    year: "numeric",
  }).format(new Date(moment))
}

/**
 * The moment a zone's clocks show a whole hour on a date.
 * @param date The date, `YYYY-MM-DD`.
 * @param hour The hour on the zone's clocks.
 * @param timeZone An IANA zone.
 * @returns The moment, as an ISO timestamp.
 */
function zoned(date: string, hour: number, timeZone: string): string {
  const asIfUtc = Date.parse(`${date}T${String(hour).padStart(2, "0")}:00:00Z`)
  const parts = new Map(
    new Intl.DateTimeFormat("en-US", {
      day: "numeric",
      hour: "numeric",
      hourCycle: "h23",
      minute: "numeric",
      month: "numeric",
      timeZone,
      year: "numeric",
    })
      .formatToParts(asIfUtc)
      .map((part) => [part.type, Number(part.value)]),
  )
  const shown = Date.UTC(
    Number(parts.get("year")),
    Number(parts.get("month")) - 1,
    Number(parts.get("day")),
    Number(parts.get("hour")),
    Number(parts.get("minute")),
  )
  // The zone's offset at that moment; a date across a clock change is off by the change,
  // which no day of the trip is.
  return new Date(asIfUtc - (shown - asIfUtc)).toISOString()
}
