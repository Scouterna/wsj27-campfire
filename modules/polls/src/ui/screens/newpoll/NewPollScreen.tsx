import { Button, expectPop, PageTitle, setNavDirection } from "@scouterna/wsj27-campfire-ui"
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router"
import { useId, useState, type ReactElement } from "react"

import { pollCount, pollsOf, problemOf } from "../../../model/new-poll"
import { AnswersCard, QuestionCard, WhoCard } from "./NewPollCards"
import { MessagesCard, TimeCard } from "./NewPollTimeCards"
import { draftOf, initialForm, noLocks, type NewPollForm } from "./new-poll-form"
import { useCreatePolls } from "./use-create-polls"

import "./NewPollScreen.css"

/**
 * The form for scheduling a poll, a card per question as the contingent management answers
 * them: who answers, what is asked, which answers it takes, when it is open – once or every day
 * to a last day – and what the poll service writes to whoever answers. Who answers cannot be
 * changed once the poll exists, so it is asked first and said so. The reader lands on the list
 * of polls in place of the form, so back leads to the list rather than to a form already sent.
 * @returns The screen.
 */
export function NewPollScreen(): ReactElement {
  const navigate = useNavigate()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const { create, failedAfter, isPending } = useCreatePolls()
  const id = useId()
  const [form, setForm] = useState<NewPollForm>(initialForm)
  const [isTried, setTried] = useState(false)
  const update = (patch: Partial<NewPollForm>): void => {
    setForm((current) => ({ ...current, ...patch }))
  }

  const draft = draftOf(form)
  const problem = problemOf(draft)
  const count = pollCount(draft)

  // Canceling is going back, not onward, so it returns to wherever the form was opened from
  // and leaves no form behind in the history. A form opened from a shared address has
  // nowhere to go back to, so it is replaced by the list instead.
  const cancel = (): void => {
    setNavDirection("back")
    if (canGoBack) {
      expectPop()
      router.history.back()
      return
    }
    void navigate({ replace: true, to: "/polls" })
  }

  const submit = (): void => {
    setTried(true)
    const polls = pollsOf(draft)
    if (polls.length > 0) {
      create(polls, () => {
        void navigate({ replace: true, to: "/polls" })
      })
    }
  }

  return (
    <>
      <PageTitle title="Ny fråga" />
      <WhoCard form={form} idPrefix={id} locks={noLocks} update={update} />
      <QuestionCard form={form} idPrefix={id} locks={noLocks} update={update} />
      <AnswersCard form={form} idPrefix={id} locks={noLocks} update={update} />
      <TimeCard
        count={problem === undefined ? count : 1}
        form={form}
        idPrefix={id}
        locks={noLocks}
        update={update}
      />
      <MessagesCard form={form} idPrefix={id} locks={noLocks} update={update} />

      {isTried && problem !== undefined && (
        <p className="newpoll-failure" role="alert">
          {problem}
        </p>
      )}
      {failedAfter !== undefined && (
        <p className="newpoll-failure" role="alert">
          {failedAfter === 0
            ? "Frågan kunde inte schemaläggas. Försök igen."
            : `${String(failedAfter)} av ${String(count)} frågor schemalades innan det tog stopp. Se listan innan du försöker igen.`}
        </p>
      )}

      <div className="newpoll-actions">
        <Button label="Avbryt" onPress={cancel} variant="plain" />
        <Button
          disabled={isPending}
          label={count > 1 ? `Schemalägg ${String(count)} frågor` : "Schemalägg"}
          onPress={submit}
        />
      </div>
    </>
  )
}
