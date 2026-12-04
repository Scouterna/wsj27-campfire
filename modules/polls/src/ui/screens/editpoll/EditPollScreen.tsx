import {
  Button,
  ConfirmDialog,
  expectPop,
  PageTitle,
  setNavDirection,
} from "@scouterna/wsj27-campfire-ui"
import { useQuery } from "@tanstack/react-query"
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router"
import { useId, useState, type ReactElement } from "react"

import { fetchPollQuery } from "../../../data/fetch-polls"
import { pollsOf, problemOf } from "../../../model/new-poll"
import type { Poll } from "../../../model/Poll"
import { draftOf, formOf, locksOf, type NewPollForm } from "../newpoll/new-poll-form"
import { AnswersCard, QuestionCard, WhoCard } from "../newpoll/NewPollCards"
import { MessagesCard, TimeCard } from "../newpoll/NewPollTimeCards"
import { useChangePoll } from "./use-change-poll"

import "../newpoll/NewPollScreen.css"

/**
 * The poll the screen changes.
 */
export interface EditPollScreenProps {
  readonly pollId: string
}

/**
 * Changing a poll in the form it was scheduled with: everything but who answers while it has
 * not opened, and – once it has – its wording, its closing, and its messages, the rest held
 * as they are because the answers given only make sense with them. A poll not yet opened can
 * be deleted too. A closed one cannot be changed at all, which the screen says instead.
 * @param props The poll.
 * @returns The screen.
 */
export function EditPollScreen(props: EditPollScreenProps): ReactElement {
  const poll = useQuery(fetchPollQuery(props.pollId))

  // The form is filled in once, so it waits for a read made now rather than starting from a
  // cached copy that a save a moment ago has already made old.
  if (poll.data === undefined || !poll.isFetchedAfterMount) {
    return (
      <>
        <PageTitle title="Ändra fråga" />
        <div className="newpoll-status" role="status">
          {poll.isError ? (
            <>
              <span>Frågan kunde inte hämtas.</span>
              <Button
                label="Försök igen"
                onPress={() => {
                  void poll.refetch()
                }}
                variant="plain"
              />
            </>
          ) : (
            "Hämtar frågan …"
          )}
        </div>
      </>
    )
  }
  if (poll.data.state === "closed") {
    return (
      <>
        <PageTitle title={poll.data.title} />
        <p className="newpoll-status">Frågan har stängt och går inte att ändra.</p>
      </>
    )
  }
  return <EditPollForm poll={poll.data} />
}

/**
 * The form, filled in from the poll once, so a read of the poll arriving later does not
 * overwrite what is being written.
 * @param props The poll.
 * @param props.poll The poll.
 * @returns The form.
 */
function EditPollForm(props: { readonly poll: Poll }): ReactElement {
  const { poll } = props
  const navigate = useNavigate()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const { hasRemoveFailed, hasSaveFailed, isPending, remove, save } = useChangePoll(poll.id)
  const id = useId()
  const [form, setForm] = useState<NewPollForm>(() => formOf(poll))
  const [isTried, setTried] = useState(false)
  const [isConfirming, setConfirming] = useState(false)
  const update = (patch: Partial<NewPollForm>): void => {
    setForm((current) => ({ ...current, ...patch }))
  }
  const locks = locksOf(poll)
  const draft = draftOf(form)
  const problem = problemOf(draft)

  const toList = (): void => {
    void navigate({ replace: true, to: "/polls" })
  }
  // Canceling is going back, so it returns to the list and leaves no form in the history.
  const cancel = (): void => {
    setNavDirection("back")
    if (canGoBack) {
      expectPop()
      router.history.back()
      return
    }
    toList()
  }
  const submit = (): void => {
    setTried(true)
    const [changed] = pollsOf(draft)
    if (changed !== undefined) {
      save(changed, toList)
    }
  }

  return (
    <>
      <PageTitle title="Ändra fråga" />
      <WhoCard form={form} idPrefix={id} locks={locks} update={update} />
      <QuestionCard form={form} idPrefix={id} locks={locks} update={update} />
      <AnswersCard form={form} idPrefix={id} locks={locks} update={update} />
      <TimeCard count={1} form={form} idPrefix={id} locks={locks} update={update} />
      <MessagesCard form={form} idPrefix={id} locks={locks} update={update} />

      {isTried && problem !== undefined && (
        <p className="newpoll-failure" role="alert">
          {problem}
        </p>
      )}
      {(hasSaveFailed || hasRemoveFailed) && (
        <p className="newpoll-failure" role="alert">
          {hasSaveFailed
            ? "Frågan kunde inte sparas. Den kan ha öppnat medan du ändrade – se listan."
            : "Frågan kunde inte tas bort. Den kan ha öppnat medan du tittade – se listan."}
        </p>
      )}

      <div className="newpoll-actions">
        {poll.state === "upcoming" && (
          <span className="newpoll-delete">
            <Button
              disabled={isPending}
              label="Ta bort"
              onPress={() => {
                setConfirming(true)
              }}
              variant="plain"
            />
          </span>
        )}
        <Button label="Avbryt" onPress={cancel} variant="plain" />
        <Button disabled={isPending} label="Spara" onPress={submit} />
      </div>

      <ConfirmDialog
        confirmLabel="Ta bort frågan"
        description="Den har inte öppnat än, så ingen har fått den. Det går inte att ångra."
        isOpen={isConfirming}
        onCancel={() => {
          setConfirming(false)
        }}
        onConfirm={() => {
          setConfirming(false)
          remove(toList)
        }}
        title={`Ta bort ”${poll.title}”?`}
      />
    </>
  )
}
