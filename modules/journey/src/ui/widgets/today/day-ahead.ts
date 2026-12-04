import type { ItineraryItem } from "../../../model/Itinerary"
import { dayKey } from "../../screens/journey/days"

/**
 * How long before a unit's first item the card starts showing what is ahead.
 */
const leadMs = 7 * 24 * 60 * 60 * 1000

/**
 * One day of a unit's plan, as the today card shows it.
 */
export interface DayAhead {
  /**
   * The day, counted in Swedish time as the journey screen counts its days, `YYYY-MM-DD`.
   */
  readonly day: string
  /**
   * Everything but the night that starts on the day, in start order.
   */
  readonly items: readonly ItineraryItem[]
  /**
   * The night that starts on the day, where the plan has one.
   */
  readonly tonight?: ItineraryItem
}

/**
 * The day the today card shows – today where the unit has anything starting on it, or else
 * the next day that does. Shown from a week before the unit's first item until its last ends,
 * so the week before departure shows the first day and the days at camp show their nights.
 * @param items The unit's items, in start order.
 * @param at The moment the card is drawn for.
 * @returns The day, or nothing outside the window.
 */
export function dayAhead(items: readonly ItineraryItem[], at: Date): DayAhead | undefined {
  const first = items[0]
  if (first === undefined || at.getTime() < first.start.getTime() - leadMs) {
    return undefined
  }
  if (at.getTime() >= Math.max(...items.map((item) => item.end.getTime()))) {
    return undefined
  }
  const today = dayKey(at)
  const day = items.map((item) => dayKey(item.start)).find((key) => key >= today)
  if (day === undefined) {
    return undefined
  }
  const onDay = items.filter((item) => dayKey(item.start) === day)
  const tonight = onDay.find((item) => item.kind === "overnight")
  return {
    day,
    items: onDay.filter((item) => item.kind !== "overnight"),
    ...(tonight !== undefined && { tonight }),
  }
}
