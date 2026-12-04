import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCallback } from "react"

import { createPoll, refreshPolls } from "../../../data/mutations"
import type { NewPoll } from "../../../model/new-poll"

/**
 * What the new-poll form needs: the way to schedule its polls, and how that is going.
 */
export interface CreatePollsView {
  /**
   * Schedules the polls, then calls `onCreated` once the lists know about them.
   */
  readonly create: (polls: readonly NewPoll[], onCreated: () => void) => void
  /**
   * How many of the polls of a failed attempt were scheduled before it failed, or undefined
   * when the last attempt did not fail. Cleared by the next attempt.
   */
  readonly failedAfter: number | undefined
  readonly isPending: boolean
}

class PartialFailure extends Error {
  constructor(
    readonly created: number,
    options: ErrorOptions,
  ) {
    super(`Scheduled ${String(created)} polls before one was refused`, options)
  }
}

/**
 * Scheduling one poll or a run of them, one after the other – the service takes one poll at a
 * time – with the cached lists read again once they exist, whether or not all of them made it.
 * @returns The way to schedule the polls, and how that is going.
 */
export function useCreatePolls(): CreatePollsView {
  const client = useQueryClient()
  const { error, isPending, mutate } = useMutation({
    mutationFn: async (polls: readonly NewPoll[]): Promise<void> => {
      let created = 0
      for (const poll of polls) {
        try {
          // In order on purpose, so a refusal stops the run where it happened rather than
          // leaving gaps between the days.
          await createPoll(poll)
        } catch (error_) {
          throw new PartialFailure(created, { cause: error_ })
        }
        created += 1
      }
    },
    onSettled: async () => refreshPolls(client),
  })

  const create = useCallback(
    (polls: readonly NewPoll[], onCreated: () => void): void => {
      mutate(polls, { onSuccess: onCreated })
    },
    [mutate],
  )

  let failedAfter: number | undefined
  if (error !== null) {
    failedAfter = error instanceof PartialFailure ? error.created : 0
  }
  return { create, failedAfter, isPending }
}
