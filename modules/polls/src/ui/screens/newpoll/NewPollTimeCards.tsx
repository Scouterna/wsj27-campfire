import { Card } from "@scouterna/wsj27-campfire-ui"
import type { ReactElement } from "react"

import { messageTimes } from "../../../model/new-poll"
import type { PollKind } from "../../../model/Poll"
import { formatClock, formatDay } from "../../use-now"
import { fromFieldValue, type NewPollCardProps } from "./new-poll-form"

/**
 * When the poll is open, once or – for a new poll – every day with the same times to a last
 * day.
 * @param props The form, the way to change it, and how many polls it makes.
 * @param props.count How many polls the form makes, which a repeating poll says.
 * @returns The card.
 */
export function TimeCard(props: NewPollCardProps & { readonly count: number }): ReactElement {
  const { form, idPrefix, locks, update } = props
  const lastDay = fromFieldValue(`${form.lastDay}T12:00`)
  return (
    <Card title="Tid">
      <div className="newpoll-times">
        <div className="newpoll-field">
          <label htmlFor={`${idPrefix}-opens`}>Öppnar</label>
          <input
            className="newpoll-input"
            disabled={locks.opens}
            id={`${idPrefix}-opens`}
            onChange={(event) => {
              update({ opens: event.target.value })
            }}
            type="datetime-local"
            value={form.opens}
          />
        </div>
        <div className="newpoll-field">
          <label htmlFor={`${idPrefix}-closes`}>Stänger</label>
          <input
            className="newpoll-input"
            id={`${idPrefix}-closes`}
            onChange={(event) => {
              update({ closes: event.target.value })
            }}
            type="datetime-local"
            value={form.closes}
          />
        </div>
      </div>
      {!locks.repeat && (
        <label className="newpoll-check">
          <input
            checked={form.repeats}
            onChange={(event) => {
              update({ repeats: event.target.checked })
            }}
            type="checkbox"
          />
          Varje dag, med samma tider
        </label>
      )}
      {form.repeats && (
        <div className="newpoll-field newpoll-last-day">
          <label htmlFor={`${idPrefix}-last`}>Till och med</label>
          <input
            className="newpoll-input"
            id={`${idPrefix}-last`}
            onChange={(event) => {
              update({ lastDay: event.target.value })
            }}
            type="date"
            value={form.lastDay}
          />
        </div>
      )}
      {form.repeats && props.count > 1 && lastDay !== undefined && (
        <p className="newpoll-note">
          Blir {props.count} frågor, en per dag till och med {formatDay(lastDay)}.
        </p>
      )}
    </Card>
  )
}

/**
 * What the poll service writes to whoever answers, and when.
 * @param props The form, and the way to change it.
 * @returns The card.
 */
export function MessagesCard(props: NewPollCardProps): ReactElement {
  const { form, update } = props
  const opensAt = fromFieldValue(form.opens)
  const closesAt = fromFieldValue(form.closes)
  return (
    <Card title="Meddelanden">
      <label className="newpoll-check">
        <input
          checked={form.openingMessage}
          onChange={(event) => {
            update({ openingMessage: event.target.checked })
          }}
          type="checkbox"
        />
        Meddela när frågan öppnar
      </label>
      <label className="newpoll-check">
        <input
          checked={form.reminders}
          onChange={(event) => {
            update({ reminders: event.target.checked })
          }}
          type="checkbox"
        />
        Påminn dem som inte svarat
      </label>
      {opensAt !== undefined && closesAt !== undefined && closesAt > opensAt && (
        <Schedule
          closesAt={closesAt}
          kind={form.kind}
          openingMessage={form.openingMessage}
          opensAt={opensAt}
          reminders={form.reminders}
        />
      )}
    </Card>
  )
}

interface ScheduleProps {
  readonly closesAt: Date
  readonly kind: PollKind
  readonly openingMessage: boolean
  readonly opensAt: Date
  readonly reminders: boolean
}

/**
 * What the poll service will write, and when – the opening, then the two reminders – each one
 * left out said as not sent, so the creator sees what the choices above it mean.
 * @param props The window and the choices.
 * @returns The list.
 */
function Schedule(props: ScheduleProps): ReactElement {
  const times = messageTimes(props.opensAt, props.closesAt)
  const where =
    props.kind === "troop" ? "avdelningens ledarkanal på Discord" : "ett meddelande till var och en"
  const entries = [
    {
      isSent: props.openingMessage,
      text: `Frågan öppnar, med en länk till Campfire, i ${where}.`,
      time: times.opening,
    },
    {
      isSent: props.reminders,
      text: "Påminnelse halvvägs till dem som inte svarat.",
      time: times.halfway,
    },
    {
      isSent: props.reminders,
      text: "Sista påminnelsen till dem som inte svarat.",
      time: times.last,
    },
  ]
  return (
    <ol className="newpoll-schedule">
      {entries.map((entry) => (
        <li
          className={entry.isSent ? "newpoll-message" : "newpoll-message newpoll-message-off"}
          key={entry.text}
        >
          <b>{formatClock(entry.time)}</b>
          <span>
            {entry.text}
            {entry.isSent ? "" : " Skickas inte."}
          </span>
        </li>
      ))}
    </ol>
  )
}
