import type { WidgetFrom } from "@scouterna/wsj27-campfire-ui"
import { useUser } from "@scouterna/wsj27-campfire-utils"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import type { ReactElement } from "react"

import { fetchPlanQuery } from "../../../data/fetch-journey"
import { journeyOf } from "../../../model/Itinerary"
import { homecoming, itinerary } from "../../../model/Journey"
import { useNow } from "../../clock/use-now"
import { dayAhead } from "./day-ahead"
import { TodayCard } from "./TodayCard"

declare module "@scouterna/wsj27-campfire-ui" {
  interface WidgetRegistry {
    /**
     * What the reader's own unit does today, or on the next day it has anything planned.
     */
    "journey:today": WidgetFrom<"journey">
  }
}

/**
 * How long before the reader's departure the plan is fetched at all, a day more than the
 * card's own week so it is there when the week starts.
 */
const fetchLeadMs = 8 * 24 * 60 * 60 * 1000

/**
 * How recent an update is to lead the card.
 */
const recentMs = 24 * 60 * 60 * 1000

/**
 * The today card for the reader's own unit, on the minute. Nothing outside the trip, and
 * nothing for a reader without a unit or a plan – the screen that places it decides who
 * that is. The plan is fetched only from just before the reader's departure until
 * homecoming, so the start screen asks nothing of the journey for the rest of the year.
 * @returns The card, or nothing.
 */
export function TodayWidget(): ReactElement | null {
  const user = useUser()
  const now = useNow(60_000, true)
  const departure = itinerary(user?.travel).departure.getTime()
  const isNear =
    now.getTime() >= departure - fetchLeadMs && now.getTime() <= homecoming.getTime() + recentMs
  const plan = useQuery({ ...fetchPlanQuery(), enabled: isNear })
  const ownUnit = user?.unit?.number

  if (!isNear || !plan.isSuccess || ownUnit === undefined) {
    return null
  }
  const traveller = plan.data.travellers.find(
    (candidate) => candidate.kind === "avdelning" && candidate.number === ownUnit,
  )
  if (traveller === undefined) {
    return null
  }
  const journey = journeyOf(plan.data, traveller)
  const day = dayAhead(journey.items, now)
  if (day === undefined) {
    return null
  }
  const update = journey.updates.find(
    (candidate) => candidate.posted <= now && now.getTime() - candidate.posted.getTime() < recentMs,
  )

  return (
    <Link aria-label="Öppna dagens plan" className="today-link" to="/journey">
      <TodayCard isLink at={now} day={day} update={update} />
    </Link>
  )
}
