import { useQuery } from "@tanstack/react-query"
import type { ReactElement } from "react"

import { fetchPollsQuery, fetchUnitAnswersQuery } from "../../../data/fetch-polls"
import { lagetChoiceOf, lagetChoices, lagetDays, type LagetTone } from "../../../model/laget"

import "./LagetDots.css"

/**
 * How many days the dots go back – two weeks, as the trend on the unit's own page.
 */
const shownDays = 14

const plurals: Readonly<Record<LagetTone, string>> = {
  green: "gröna",
  red: "röda",
  yellow: "gula",
}

/**
 * The unit the dots are for.
 */
export interface LagetDotsProps {
  /**
   * The unit.
   */
  readonly unitNumber: number
}

/**
 * A unit's latest Läget as a row of small dots, oldest on the left and today on the right, a
 * hollow ring for a day it never answered – how the unit has been doing, at a glance, beside
 * something about it. One picture to assistive technology, read as how many days went which
 * way.
 * @param props The unit.
 * @returns The dots, or nothing while they are on their way, for a reader who may not see the
 *   unit's answers, or before the first Läget.
 */
export function LagetDots(props: LagetDotsProps): ReactElement | null {
  const polls = useQuery(fetchPollsQuery())
  const answers = useQuery(fetchUnitAnswersQuery(props.unitNumber))
  if (polls.data === undefined || answers.data === undefined) {
    return null
  }
  const days = lagetDays(polls.data, answers.data).slice(-shownDays)
  if (days.length === 0) {
    return null
  }

  const tones = days.map((day) =>
    day.answer === undefined ? undefined : lagetChoiceOf(day.answer.option)?.tone,
  )
  const summary = [
    ...lagetChoices.map(
      (choice) =>
        `${String(tones.filter((tone) => tone === choice.tone).length)} ${plurals[choice.tone]}`,
    ),
    `${String(tones.filter((tone) => tone === undefined).length)} utan svar`,
  ].join(", ")

  return (
    <span
      aria-label={`Läget de senaste ${String(days.length)} dagarna: ${summary}.`}
      className="laget-dots"
      role="img"
    >
      {days.map((day, index) => (
        <span className={`laget-dot laget-dot-${tones.at(index) ?? "none"}`} key={day.poll.id} />
      ))}
    </span>
  )
}
