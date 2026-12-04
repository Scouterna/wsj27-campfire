import { Button, Card, ChatIcon, PageTitle, Row, unitName } from "@scouterna/wsj27-campfire-ui"
import type { ReactElement } from "react"

import { lagetChoiceOf, type LagetDay } from "../../../model/laget"
import { useAnsweredBy, type AnsweredBy } from "../../answered-by"
import { LagetMark } from "../../components/lagetmark/LagetMark"
import { formatClock, formatDay } from "../../use-now"
import { LagetTrend } from "./LagetTrend"
import { useUnitPolls, type OtherPoll } from "./use-unit-polls"

import "./LagetScreen.css"

/**
 * How many days the trend draws – two weeks, which fits a phone's width as squares a thumb
 * can still tell apart.
 */
const trendLength = 14

/**
 * The leader's unit's Läget: today's answer and the way to give or change it, the last two
 * weeks as a strip of colors, every earlier answer with its comment, and – quieter, last – the
 * other questions put to the unit or to the leader.
 * @returns The screen.
 */
export function LagetScreen(): ReactElement {
  const { days, hasFailed, isPending, others, retry, unitNumber } = useUnitPolls()
  const answeredBy = useAnsweredBy()

  if (isPending || hasFailed) {
    return (
      <>
        <PageTitle title="Läget" />
        <div className="laget-status" role="status">
          {hasFailed ? (
            <>
              <span>Läget kunde inte hämtas.</span>
              <Button label="Försök igen" onPress={retry} variant="plain" />
            </>
          ) : (
            "Hämtar läget …"
          )}
        </div>
      </>
    )
  }

  const unit =
    unitNumber === undefined
      ? "avdelningen"
      : (unitName(unitNumber) ?? `avdelning ${String(unitNumber)}`)
  const today = days.at(-1)?.poll.state === "open" ? days.at(-1) : undefined
  const earlier = days.filter((day) => day !== today).toReversed()

  return (
    <>
      <PageTitle title={`Läget i ${unit}`} />
      <Card title="I dag">
        <TodayRow answeredBy={answeredBy} today={today} />
      </Card>
      {days.length > 0 && (
        <Card title="De senaste två veckorna">
          <LagetTrend days={days.slice(-trendLength)} />
        </Card>
      )}
      {earlier.length > 0 && (
        <Card title="Tidigare svar">
          {earlier.map((day) => (
            <DayRow answeredBy={answeredBy} day={day} key={day.poll.id} />
          ))}
        </Card>
      )}
      {others.length > 0 && (
        <Card level={3} title="Andra frågor">
          {others.map((other) => (
            <OtherRow key={other.poll.id} other={other} />
          ))}
        </Card>
      )}
    </>
  )
}

interface TodayRowProps {
  readonly answeredBy: AnsweredBy
  readonly today: LagetDay | undefined
}

function TodayRow(props: TodayRowProps): ReactElement {
  const { today } = props
  if (today === undefined) {
    return (
      <Row leading={<LagetMark size="tile" tone={undefined} />}>
        <strong>Ingen avstämning är öppen</strong>
        <small>Läget öppnar igen nästa dag.</small>
      </Row>
    )
  }
  const { answer, poll } = today
  const link = { params: { pollId: poll.id }, to: "/polls/$pollId" } as const
  if (answer === undefined) {
    return (
      <Row
        action={
          <span className="laget-action">
            <Button label="Svara" link={link} />
          </span>
        }
        leading={<LagetMark size="tile" tone={undefined} />}
      >
        <strong>Inget svar ännu</strong>
        <small>Svara före kl. {formatClock(poll.closesAt)}.</small>
      </Row>
    )
  }
  return (
    <Row
      action={
        <span className="laget-action">
          <Button label="Ändra" link={link} variant="secondary" />
        </span>
      }
      leading={<LagetMark size="tile" tone={lagetChoiceOf(answer.option)?.tone} />}
    >
      <strong>{answer.option}</strong>
      <small>
        Svarat kl. {formatClock(answer.givenAt)} av {props.answeredBy(answer)} · går att ändra till
        kl. {formatClock(poll.closesAt)}
      </small>
      {answer.comment !== "" && <span className="laget-comment">{answer.comment}</span>}
    </Row>
  )
}

interface DayRowProps {
  readonly answeredBy: AnsweredBy
  readonly day: LagetDay
}

function DayRow(props: DayRowProps): ReactElement {
  const { answer, poll } = props.day
  return (
    <Row
      leading={
        <LagetMark
          size="tile"
          tone={answer === undefined ? undefined : lagetChoiceOf(answer.option)?.tone}
        />
      }
      link={{ params: { pollId: poll.id }, to: "/polls/$pollId" }}
    >
      <strong>{answer?.option ?? "Inget svar"}</strong>
      <small>
        {formatDay(poll.opensAt)}
        {answer !== undefined && ` · ${props.answeredBy(answer)}`}
      </small>
      {answer !== undefined && answer.comment !== "" && (
        <span className="laget-comment">{answer.comment}</span>
      )}
    </Row>
  )
}

function OtherRow(props: { readonly other: OtherPoll }): ReactElement {
  const { answer, poll } = props.other
  const who = poll.kind === "troop" ? "Ni" : "Du"
  let said = `${who} svarade ${answer?.option ?? ""}`
  if (answer === undefined) {
    said = poll.state === "open" ? `Öppen till kl. ${formatClock(poll.closesAt)}` : "Inget svar"
  }
  return (
    <Row
      leading={
        <span aria-hidden="true" className="laget-other-tile">
          <ChatIcon size={20} />
        </span>
      }
      link={{ params: { pollId: poll.id }, to: "/polls/$pollId" }}
    >
      <strong>{poll.title}</strong>
      <small>
        {said} · {formatDay(poll.opensAt)}
      </small>
    </Row>
  )
}
