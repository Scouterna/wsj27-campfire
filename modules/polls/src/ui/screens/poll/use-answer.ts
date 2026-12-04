import { HttpError } from "@scouterna/wsj27-campfire-utils"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCallback } from "react"

import { answerPoll, refreshPolls, type AnswerInput } from "../../../data/mutations"

/**
 * Why the last answer was not saved.
 */
export type AnswerFailure = "closed" | "failed"

/**
 * What the answer form needs: the way to send the answer, and how that is going.
 */
export interface AnswerView {
  /**
   * Why the last attempt failed, or undefined when it did not. Cleared by the next one.
   */
  readonly failure: AnswerFailure | undefined
  readonly isPending: boolean
  /**
   * Sends the answer, then calls `onSaved` once the polls are read again.
   */
  readonly send: (input: AnswerInput, onSaved: () => void) => void
}

/**
 * Answering a poll, with every poll read again once it is saved – so the start screen stops
 * asking for it.
 * @returns The way to answer, and how that is going.
 */
export function useAnswer(): AnswerView {
  const client = useQueryClient()
  const { error, isPending, mutate } = useMutation({
    mutationFn: answerPoll,
    onSettled: async () => refreshPolls(client),
  })

  const send = useCallback(
    (input: AnswerInput, onSaved: () => void): void => {
      mutate(input, { onSuccess: onSaved })
    },
    [mutate],
  )

  // The service answers 409 to a poll that has closed while the form was open.
  let failure: AnswerFailure | undefined
  if (error !== null) {
    failure = error instanceof HttpError && error.status === 409 ? "closed" : "failed"
  }

  return { failure, isPending, send }
}
