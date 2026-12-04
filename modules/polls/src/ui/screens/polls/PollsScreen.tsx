import {
  Button,
  Card,
  ChatIcon,
  GaugeIcon,
  PageActions,
  PageTitle,
  PlusIcon,
  Row,
} from "@scouterna/wsj27-campfire-ui"
import { useQuery } from "@tanstack/react-query"
import type { ReactElement } from "react"

import { fetchPollsQuery } from "../../../data/fetch-polls"
import { isLaget } from "../../../model/laget"
import { latestFirst, type Poll, type PollState } from "../../../model/Poll"
import { formatClock } from "../../use-now"

import "./PollsScreen.css"

/**
 * The groups the list falls into, in the order they are shown, each with its heading.
 */
const groups: readonly { readonly state: PollState; readonly title: string }[] = [
  { state: "open", title: "Öppna" },
  { state: "upcoming", title: "Kommande" },
  { state: "closed", title: "Stängda" },
]

/**
 * The contingent management's Läget section: every poll, open first, then those to come, then
 * the closed ones, and the way to schedule a new one.
 * @returns The screen.
 */
export function PollsScreen(): ReactElement {
  const polls = useQuery(fetchPollsQuery())

  return (
    <>
      <PageTitle title="Frågor" />
      <PageActions
        action={{
          icon: <PlusIcon size={26} strokeWidth={2.2} />,
          label: "Ny fråga",
          link: { to: "/polls/new" },
        }}
      />
      {polls.data === undefined ? (
        <div className="polls-status" role="status">
          {polls.isError ? (
            <>
              <span>Frågorna kunde inte hämtas.</span>
              <Button
                label="Försök igen"
                onPress={() => {
                  void polls.refetch()
                }}
                variant="plain"
              />
            </>
          ) : (
            "Hämtar frågorna …"
          )}
        </div>
      ) : (
        <PollGroups polls={polls.data} />
      )}
    </>
  )
}

function PollGroups(props: { readonly polls: readonly Poll[] }): ReactElement {
  if (props.polls.length === 0) {
    return <p className="polls-status">Inga frågor än.</p>
  }
  return (
    <>
      {groups.map((group) => {
        const inGroup = props.polls.filter((poll) => poll.state === group.state)
        // Those to come read soonest first, the others latest first.
        const ordered =
          group.state === "upcoming" ? inGroup.toSorted(latestFirst).toReversed() : inGroup
        return ordered.length === 0 ? null : (
          <Card key={group.state} title={group.title}>
            {ordered.map((poll) => (
              <PollRow key={poll.id} poll={poll} />
            ))}
          </Card>
        )
      })}
    </>
  )
}

/**
 * One poll: its title, who answers it, and when it is open, led by the section's gauge for
 * Läget and a chat bubble for any other question.
 * @param props The poll.
 * @param props.poll The poll.
 * @returns The row.
 */
function PollRow(props: { readonly poll: Poll }): ReactElement {
  const { poll } = props
  return (
    <Row
      // A closed poll cannot be changed, so only the others lead to the form.
      {...(poll.state !== "closed" && {
        link: { params: { pollId: poll.id }, to: "/polls/$pollId/edit" },
      })}
      leading={
        <span aria-hidden="true" className="polls-tile">
          {isLaget(poll) ? <GaugeIcon size={20} /> : <ChatIcon size={20} />}
        </span>
      }
    >
      <strong>{poll.title}</strong>
      <small>
        {poll.kind === "troop" ? "En per avdelning" : "En per person"} · {openPeriod(poll)}
      </small>
    </Row>
  )
}

const shortDay = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Stockholm",
  weekday: "short",
})

/**
 * When a poll is open, short enough for a row – "lör 5 dec. 07:00–12:00", with the closing day
 * only where it differs.
 * @param poll The poll.
 * @returns The period.
 */
function openPeriod(poll: Poll): string {
  const opens = shortDay.format(poll.opensAt)
  const closesDay = shortDay.format(poll.closesAt)
  const closes =
    closesDay === opens ? formatClock(poll.closesAt) : `${closesDay} ${formatClock(poll.closesAt)}`
  return `${opens} ${formatClock(poll.opensAt)}–${closes}`
}
