import { Card, ChatIcon, Row, type WidgetFrom } from "@scouterna/wsj27-campfire-ui"
import type { ReactElement } from "react"

import { formatClock } from "../../use-now"
import { useWaitingPolls } from "../../use-waiting-polls"

import "./WaitingPollsWidget.css"

declare module "@scouterna/wsj27-campfire-ui" {
  interface WidgetRegistry {
    /**
     * The open polls other than Läget that wait for the leader's answer.
     */
    "polls:waiting": WidgetFrom<"polls">
  }
}

const day = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Stockholm",
})

function deadline(closesAt: Date): string {
  const isToday = day.format(closesAt) === day.format(new Date())
  const date = isToday ? "" : `${day.format(closesAt)} `
  return `Svara före ${date}kl. ${formatClock(closesAt)}`
}

/**
 * Every open poll other than Läget that waits for the leader's answer – their unit's or their
 * own – each a row into its answer. With none, and while the polls are on their way, it draws
 * nothing, so a start screen holds only what there is to act on.
 * @returns The card, or nothing.
 */
export function WaitingPollsWidget(): ReactElement | null {
  const { others } = useWaitingPolls()
  if (others.length === 0) {
    return null
  }

  return (
    <Card title="Frågor till er">
      {others.map((poll) => (
        <Row
          key={poll.id}
          leading={
            <span aria-hidden="true" className="waiting-polls-tile">
              <ChatIcon size={20} />
            </span>
          }
          link={{ params: { pollId: poll.id }, to: "/polls/$pollId" }}
        >
          <strong>{poll.title}</strong>
          <small>
            {poll.kind === "troop" ? "Avdelningens svar" : "Ditt eget svar"} ·{" "}
            {deadline(poll.closesAt)}
          </small>
        </Row>
      ))}
    </Card>
  )
}
