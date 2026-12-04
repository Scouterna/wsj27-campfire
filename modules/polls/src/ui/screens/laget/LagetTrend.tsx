import type { ReactElement } from "react"

import { lagetChoiceOf, lagetChoices, type LagetDay, type LagetTone } from "../../../model/laget"
import { LagetMark } from "../../components/lagetmark/LagetMark"
import { formatStripDay } from "../../use-now"

/**
 * The days to draw.
 */
export interface LagetTrendProps {
  /**
   * The unit's Läget, oldest first – the last two weeks of it, at most.
   */
  readonly days: readonly LagetDay[]
}

const plurals: Readonly<Record<LagetTone, string>> = {
  green: "gröna",
  red: "röda",
  yellow: "gula",
}

function toneOf(day: LagetDay): LagetTone | undefined {
  return day.answer === undefined ? undefined : lagetChoiceOf(day.answer.option)?.tone
}

/**
 * The unit's Läget as a strip of days, oldest on the left, each a square in the day's answer
 * and its weekday and date under it, then a count of each answer. The strip is one picture to
 * assistive technology, read as the counts.
 * @param props The days.
 * @returns The strip and the counts.
 */
export function LagetTrend(props: LagetTrendProps): ReactElement {
  const tones = props.days.map((day) => toneOf(day))
  const unanswered = tones.filter((tone) => tone === undefined).length
  const counts = lagetChoices.map((choice) => ({
    count: tones.filter((tone) => tone === choice.tone).length,
    tone: choice.tone,
  }))
  const summary = [
    ...counts.map((entry) => `${String(entry.count)} ${plurals[entry.tone]}`),
    `${String(unanswered)} utan svar`,
  ].join(", ")

  return (
    <>
      <div
        aria-label={`De senaste ${String(props.days.length)} dagarna: ${summary}.`}
        className="laget-strip"
        role="img"
      >
        {props.days.map((day) => {
          const tone = toneOf(day)
          const label = formatStripDay(day.poll.opensAt)
          const isToday = day.poll.state === "open"
          return (
            <span
              className={isToday ? "laget-strip-day laget-strip-today" : "laget-strip-day"}
              key={day.poll.id}
            >
              <span className={`laget-strip-square laget-strip-${tone ?? "none"}`} />
              <span className="laget-strip-letter">{label.letter}</span>
              <span className="laget-strip-number">{label.number}</span>
            </span>
          )
        })}
      </div>
      <p aria-hidden="true" className="laget-counts">
        {counts.map((entry) => (
          <span className="laget-count" key={entry.tone}>
            <LagetMark tone={entry.tone} />
            {entry.count} {plurals[entry.tone]}
          </span>
        ))}
        <span className="laget-count">
          <LagetMark tone={undefined} />
          {unanswered} utan svar
        </span>
      </p>
    </>
  )
}
