import { Hono } from "hono"

import type { SigningKey } from "../keys.ts"
import { hasRole, requireAuthUser } from "../project/authentication.ts"
import { readBase, readTables, type JourneyBase } from "./airtable.ts"
import { links, placeLookup, text } from "./fields.ts"
import { tripPlan, tripTables } from "./trip.ts"

/**
 * What the journey routes need from the mock.
 */
interface JourneyOptions {
  /**
   * The auth service's signing key, which verifies the caller's token.
   */
  readonly key: SigningKey
  /**
   * The clock, in milliseconds.
   */
  readonly now: () => number
}

/**
 * The spike's routes under `/api/journey` – a made-up service, since none exists yet. One
 * route answers the whole plan, with every travel group resolved to the units in it, so the
 * application derives each unit's journey and the contingent's overview from one read.
 *
 * The caller is verified the way the project API verifies one, and a leader reads only what
 * the trip base has released. A real service would also give a leader only their own unit.
 * @param options The key and the clock.
 * @returns The routes.
 */
export function journeyRoutes(options: JourneyOptions): Hono {
  const { key, now } = options
  const app = new Hono()

  app.get("/plan", async (context) => {
    const user = requireAuthUser(context, key, now())
    if (user instanceof Response) {
      return user
    }
    // The trip base, shaped like the contingent's travel spreadsheet, wins where it is set.
    const tripBase = process.env["AIRTABLE_TRIP_BASE_ID"]
    if (tripBase !== undefined) {
      const tables = await readTables(tripBase, tripTables, now())
      return context.json(
        tripPlan(tables, hasRole(user.roles, "wsj27:cmt") ? "management" : "leader"),
      )
    }
    const base = await readBase(now())
    return context.json(itineraryPlan(base))
  })

  return app
}

/**
 * The whole plan from the itinerary base, with every travel group resolved to the units in it.
 * @param base The itinerary base.
 * @returns The plan.
 */
function itineraryPlan(base: JourneyBase): Readonly<Record<string, unknown>> {
  const place = placeLookup(base.places)
  const keyOf = new Map(base.units.map((unit) => [unit.id, unitKey(unit.fields)]))
  const unitsOfGroup = new Map<string, string[]>()
  for (const unit of base.units) {
    const unitGroups = links(unit.fields["Travel group"])
    for (const group of unitGroups) {
      unitsOfGroup.set(group, [...(unitsOfGroup.get(group) ?? []), keyOf.get(unit.id) ?? ""])
    }
  }
  const groups = new Map(base.travelGroups.map((group) => [group.id, group.fields]))
  // Sorted, so the same units always answer in the same order.
  const resolve = (unitLinks: unknown, groupLinks: unknown): string[] =>
    [
      ...new Set([
        ...links(unitLinks).map((id) => keyOf.get(id) ?? ""),
        ...links(groupLinks).flatMap((id) => unitsOfGroup.get(id) ?? []),
      ]),
    ].toSorted((a, b) => a.localeCompare(b))
  const itemUnits = new Map(
    base.items.map((item) => [
      item.id,
      resolve(item.fields["Units"], item.fields["Travel groups"]),
    ]),
  )

  return {
    exceptions: base.exceptions.map((exception) => ({
      end: exception.fields["End"],
      place: place(exception.fields["Place"]),
      reason: exception.fields["Reason"],
      start: exception.fields["Start"],
      title: text(exception.fields["Title"]),
      unit: keyOf.get(links(exception.fields["Unit"])[0] ?? ""),
    })),
    items: base.items
      .map((item) => ({
        description: item.fields["Description"],
        end: item.fields["End"],
        from: place(item.fields["From"]),
        id: item.id,
        kind: item.fields["Kind"],
        place: place(item.fields["Place"]),
        start: item.fields["Start"],
        title: text(item.fields["Title"]),
        to: place(item.fields["To"]),
        units: itemUnits.get(item.id) ?? [],
      }))
      .toSorted((a, b) => String(a.start).localeCompare(String(b.start))),
    notes: base.notes.map((note) => ({
      item: links(note.fields["Item"])[0],
      note: note.fields["Note"],
      unit: keyOf.get(links(note.fields["Unit"])[0] ?? ""),
    })),
    units: base.units
      .map((unit) => {
        const group = groups.get(links(unit.fields["Travel group"])[0] ?? "")
        return {
          key: keyOf.get(unit.id),
          kind: unit.fields["Kind"] === "IST-patrull" ? "ist" : "avdelning",
          name: text(unit.fields["Name"]),
          number: unit.fields["Number"],
          travel: group?.["Travel"],
          travelGroup: group?.["Name"],
        }
      })
      .toSorted((a, b) => a.kind.localeCompare(b.kind) || Number(a.number) - Number(b.number)),
    updates: base.updates
      .map((update) => ({
        delayMinutes: update.fields["Delay minutes"],
        id: update.id,
        items: links(update.fields["Items"]),
        kind: update.fields["Kind"],
        message: update.fields["Message"],
        posted: update.fields["Posted"],
        title: text(update.fields["Title"]),
        // Everyone the update names, by unit, by travel group, or through the items it moves.
        units: [
          ...new Set([
            ...resolve(update.fields["Units"], update.fields["Travel groups"]),
            ...links(update.fields["Items"]).flatMap((id) => itemUnits.get(id) ?? []),
          ]),
        ].toSorted((a, b) => a.localeCompare(b)),
      }))
      .toSorted((a, b) => String(b.posted).localeCompare(String(a.posted))),
  }
}

/**
 * A unit's key across the plan – `avdelning-17` or `ist-3` – since a unit and an IST patrol
 * share numbers.
 * @param fields The unit's fields.
 * @returns The key.
 */
function unitKey(fields: Readonly<Record<string, unknown>>): string {
  const kind = fields["Kind"] === "IST-patrull" ? "ist" : "avdelning"
  return `${kind}-${String(fields["Number"])}`
}
