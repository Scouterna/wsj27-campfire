import {
  Button,
  ChoiceGroup,
  expectPop,
  PageTitle,
  setNavDirection,
  unitName,
  type ChoiceGroupOption,
} from "@scouterna/wsj27-campfire-ui"
import { HttpError, leaderUnit, useRoles } from "@scouterna/wsj27-campfire-utils"
import { useQuery } from "@tanstack/react-query"
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router"
import { useId, useState, type ReactElement } from "react"

import { fetchAnswersQuery, fetchPollQuery, fetchUnitAnswersQuery } from "../../../data/fetch-polls"
import { isLaget, lagetChoiceOf, lagetChoices } from "../../../model/laget"
import type { Poll, PollAnswer } from "../../../model/Poll"
import { useAnsweredBy } from "../../answered-by"
import { LagetMark } from "../../components/lagetmark/LagetMark"
import { formatClock, formatDayAndClock } from "../../use-now"
import { useAnswer } from "./use-answer"

import "./PollScreen.css"

/**
 * The poll to show.
 */
export interface PollScreenProps {
  /**
   * The poll, by the service's identifier, as the address names it.
   */
  readonly pollId: string
}

/**
 * One poll and the way to answer it – the screen the start screen's banner and rows lead to,
 * and the one the service's messages in Discord link to. While the poll is open the form
 * starts from the answer already given, so a leader changes it rather than starting over;
 * before it opens and after it closes the screen only says so, with the answer there is.
 * @param props The poll.
 * @returns The screen.
 */
export function PollScreen(props: PollScreenProps): ReactElement {
  const { data: poll, error, isPending } = useQuery(fetchPollQuery(props.pollId))

  if (isPending) {
    return (
      <>
        <PageTitle title="Avstämning" />
        <p className="poll-status" role="status">
          Hämtar avstämningen …
        </p>
      </>
    )
  }
  if (poll === undefined) {
    const isMissing = error instanceof HttpError && error.status === 404
    return (
      <>
        <PageTitle title="Avstämning" />
        <p className="poll-status" role="status">
          {isMissing ? "Avstämningen finns inte." : "Avstämningen kunde inte hämtas."}
        </p>
      </>
    )
  }
  return <PollBody poll={poll} />
}

function PollBody(props: { readonly poll: Poll }): ReactElement {
  const { poll } = props
  const answeredBy = useAnsweredBy()
  const unitNumber = leaderUnit(useRoles())
  const unit =
    unitNumber === undefined
      ? undefined
      : (unitName(unitNumber) ?? `Avdelning ${String(unitNumber)}`)
  const { data: answers } = useQuery(fetchAnswersQuery(poll.id))
  // A leader sees only their unit's answer to a troop poll, and only their own to an
  // individual poll, so the one answer they are shown is theirs to change.
  const given = answers?.at(0)
  const isLagetPoll = isLaget(poll)
  const { data: history } = useQuery({
    ...fetchUnitAnswersQuery(unitNumber ?? 0),
    enabled: isLagetPoll && unitNumber !== undefined,
  })
  const previous = isLagetPoll ? previousLaget(history, poll.id) : undefined

  return (
    <>
      <PageTitle title={poll.title} />
      <section aria-label={poll.title} className="card poll-card">
        {poll.description !== "" && <p className="poll-description">{poll.description}</p>}
        <p className="poll-who">
          {poll.kind === "troop"
            ? `Du svarar för hela ${unit ?? "avdelningen"}. Alla ledare i avdelningen ser svaret och kan ändra det.`
            : "Du svarar för dig själv."}
        </p>

        {given !== undefined && (
          <p className="poll-notice">
            {poll.kind === "troop" ? (unit ?? "Avdelningen") : "Du"} svarade{" "}
            <strong>{given.option}</strong> kl. {formatClock(given.givenAt)}
            {poll.kind === "troop" && ` – svaret gavs av ${answeredBy(given)}`}.
          </p>
        )}
        {given === undefined && previous !== undefined && (
          <p className="poll-notice">
            <LagetMark tone={lagetChoiceOf(previous.option)?.tone} />
            <span>
              Förra gången svarade {unit ?? "avdelningen"} <strong>{previous.option}</strong>
              {previous.comment !== "" && `: ”${previous.comment}”`}
            </span>
          </p>
        )}

        {poll.state === "open" ? (
          <AnswerForm given={given} poll={poll} unit={unit} />
        ) : (
          <p className="poll-status" role="status">
            {poll.state === "upcoming"
              ? `Avstämningen öppnar ${formatDayAndClock(poll.opensAt)}.`
              : `Avstämningen stängde ${formatDayAndClock(poll.closesAt)}.`}
          </p>
        )}
      </section>
    </>
  )
}

/**
 * The unit's latest answer to an earlier Läget. The unit's answers carry no poll, only its
 * identifier, so an answer counts when it is one of Läget's own.
 * @param history The unit's answers to every poll, oldest first.
 * @param pollId The poll on screen, whose own answer is not an earlier one.
 * @returns The answer, or undefined before the unit has answered any.
 */
function previousLaget(
  history: readonly PollAnswer[] | undefined,
  pollId: string,
): PollAnswer | undefined {
  return history?.findLast(
    (answer) => answer.pollId !== pollId && lagetChoiceOf(answer.option) !== undefined,
  )
}

interface AnswerFormProps {
  readonly given: PollAnswer | undefined
  readonly poll: Poll
  readonly unit: string | undefined
}

function AnswerForm(props: AnswerFormProps): ReactElement {
  const { poll } = props
  const id = useId()
  const navigate = useNavigate()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const { failure, isPending, send } = useAnswer()
  const [option, setOption] = useState<string | undefined>(props.given?.option)
  const [comment, setComment] = useState(props.given?.comment ?? "")
  const isLagetPoll = isLaget(poll)
  const isCommentRequired =
    isLagetPoll && option !== undefined && lagetChoiceOf(option)?.needsComment === true
  const isComplete = option !== undefined && (!isCommentRequired || comment.trim() !== "")

  const submit = (): void => {
    if (option === undefined) {
      return
    }
    send({ comment: comment.trim(), option, pollId: poll.id }, () => {
      // Back to wherever the poll was opened from – the start screen or the Läget section –
      // leaving no answered form in the history. A poll opened from a link in Discord has
      // nowhere to go back to, so it is replaced by the section instead.
      setNavDirection("back")
      if (canGoBack) {
        expectPop()
        router.history.back()
        return
      }
      void navigate({ replace: true, to: "/polls" })
    })
  }

  return (
    <>
      <div className="poll-group">
        <p className="poll-label" id={`${id}-question`}>
          {isLagetPoll ? `Hur är läget i ${props.unit ?? "avdelningen"}?` : "Ditt svar"}
        </p>
        {isLagetPoll ? (
          <LagetPicker
            labelledBy={`${id}-question`}
            onChange={setOption}
            options={poll.options}
            value={option}
          />
        ) : (
          <ChoiceGroup
            labelledBy={`${id}-question`}
            onChange={setOption}
            options={poll.options.map((candidate): ChoiceGroupOption<string> => ({
              label: candidate,
              value: candidate,
            }))}
            value={option}
          />
        )}
      </div>

      <div className="poll-group">
        <label className="poll-label" htmlFor={`${id}-comment`}>
          {isCommentRequired ? "Vad händer? (krävs)" : "Kommentar (frivillig)"}
        </label>
        <textarea
          className="poll-input"
          id={`${id}-comment`}
          onChange={(event) => {
            setComment(event.target.value)
          }}
          placeholder={
            isCommentRequired
              ? "Berätta kort vad som skaver, så vet avdelningssupporten hur de kan hjälpa."
              : "Något mer ni vill säga?"
          }
          rows={3}
          value={comment}
        />
      </div>

      {failure !== undefined && (
        <p className="poll-failure" role="alert">
          {failure === "closed"
            ? "Avstämningen har stängt, så svaret kunde inte sparas."
            : "Svaret kunde inte sparas. Försök igen."}
        </p>
      )}

      <div className="poll-actions">
        <Button
          disabled={!isComplete || isPending}
          label={props.given === undefined ? "Skicka svar" : "Spara ändringen"}
          onPress={submit}
        />
      </div>
    </>
  )
}

interface LagetPickerProps {
  readonly labelledBy: string
  readonly onChange: (option: string) => void
  /**
   * The poll's own spelling of each answer, which is what is sent back.
   */
  readonly options: readonly string[]
  readonly value: string | undefined
}

/**
 * Läget's three answers as large choices, each with its square and the sentence that says
 * when to choose it. The platform's radio buttons, so the arrow keys move between them.
 * @param props The poll's options, the one chosen, and what choosing does.
 * @returns The choices.
 */
function LagetPicker(props: LagetPickerProps): ReactElement {
  const name = useId()
  return (
    <div aria-labelledby={props.labelledBy} className="laget-picker" role="radiogroup">
      {lagetChoices.map((choice) => {
        const option =
          props.options.find((candidate) => lagetChoiceOf(candidate) === choice) ?? choice.label
        return (
          <label className="laget-choice" key={choice.tone}>
            <input
              checked={option === props.value}
              className="laget-choice-input"
              name={name}
              onChange={() => {
                props.onChange(option)
              }}
              type="radio"
              value={option}
            />
            <LagetMark size="choice" tone={choice.tone} />
            <span className="laget-choice-text">
              <strong>{choice.label}</strong>
              <small>{choice.hint}</small>
            </span>
          </label>
        )
      })}
    </div>
  )
}
