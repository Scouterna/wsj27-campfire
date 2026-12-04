import { BackIcon, Card, Chip } from "@scouterna/wsj27-campfire-ui"
import type { ReactElement } from "react"

import { zoneOf, type DayPart, type ItineraryItem, type Update } from "../../../model/Itinerary"
import { dayKey, homeZone, middayOf } from "../../screens/journey/days"
import { clock, dayName } from "../../screens/journey/format"
import { kindIcon } from "../../screens/journey/icons"
import { updateLabels } from "../../screens/journey/UpdatesCard"
import type { DayAhead } from "./day-ahead"

import "./TodayCard.css"

/**
 * The parts of the day as the card names them.
 */
const partLabels: Readonly<Record<DayPart, string>> = {
  afternoon: "Eftermiddag",
  day: "Hela dagen",
  morning: "Förmiddag",
}

/**
 * When an item happens, in the card's narrow column – its part of the day where the plan
 * gives one, since its hours are then only the part's, and its clock time otherwise.
 * @param item The item.
 * @returns The label.
 */
function whenOf(item: ItineraryItem): string {
  return item.part === undefined ? clock(item.start, zoneOf(item)) : partLabels[item.part]
}

/**
 * The card's heading for a day, counted from the moment it is drawn for.
 * @param day The day shown.
 * @param at The moment.
 * @returns "I dag", "I morgon", or how many days ahead.
 */
function headingFor(day: string, at: Date): string {
  const days = Math.round((Date.parse(day) - Date.parse(dayKey(at))) / 86_400_000)
  if (days <= 0) {
    return "I dag"
  }
  return days === 1 ? "I morgon" : `Om ${String(days)} dagar`
}

/**
 * The moment to draw the card for, the day it shows, and the newest update.
 */
export interface TodayCardProps {
  /**
   * The moment the card is drawn for, which decides whether the day is today.
   */
  readonly at: Date
  /**
   * The day to show.
   */
  readonly day: DayAhead
  /**
   * Whether the card leads somewhere, which puts a chevron after the date. Off by default.
   */
  readonly isLink?: boolean
  /**
   * The newest update for the unit, where one is recent enough to lead with.
   */
  readonly update?: Update | undefined
}

/**
 * One day of a unit's plan, compact: what happens in order, where the unit sleeps, and the
 * newest update. An activity says its part of the day rather than a time, because the plan
 * gives no more.
 * @param props The moment, the day, and the update.
 * @returns The card.
 */
export function TodayCard(props: TodayCardProps): ReactElement {
  const { at, day, update } = props
  const city = day.tonight?.place?.city
  const date = dayName(middayOf(day.day), homeZone)

  return (
    <Card
      aside={
        <>
          {city === undefined ? date : `${date} · ${city}`}
          {props.isLink === true ? (
            <span aria-hidden="true" className="today-chevron">
              <BackIcon size={16} strokeWidth={2.1} />
            </span>
          ) : null}
        </>
      }
      title={headingFor(day.day, at)}
    >
      {update === undefined ? null : (
        <p className="today-update">
          <Chip tone={updateLabels[update.kind].tone}>{updateLabels[update.kind].label}</Chip>
          <span>{update.title}</span>
        </p>
      )}
      <ol className="today-list">
        {day.items.map((item) => (
          <li key={item.id} className="today-row">
            <span className="today-icon">{kindIcon(item.kind)}</span>
            <span className="today-when">{whenOf(item)}</span>
            <span className="today-what">{item.title}</span>
          </li>
        ))}
        {day.tonight === undefined ? null : (
          <li className="today-row is-tonight">
            <span className="today-icon">{kindIcon("overnight")}</span>
            <span className="today-when">I natt</span>
            <span className="today-what">{day.tonight.title}</span>
          </li>
        )}
      </ol>
    </Card>
  )
}
