import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCallback } from "react"

import { deletePoll, refreshPolls, updatePoll } from "../../../data/mutations"
import type { NewPoll } from "../../../model/new-poll"

/**
 * What the edit form needs: the way to save the poll or delete it, and how each is going.
 */
export interface ChangePollView {
  /**
   * Deletes the poll, then calls `onDone` once the lists know.
   */
  readonly remove: (onDone: () => void) => void
  /**
   * Whether the last delete failed. Cleared by the next one.
   */
  readonly hasRemoveFailed: boolean
  /**
   * Whether the last save failed. Cleared by the next one.
   */
  readonly hasSaveFailed: boolean
  readonly isPending: boolean
  /**
   * Saves the poll, then calls `onDone` once the lists know.
   */
  readonly save: (poll: NewPoll, onDone: () => void) => void
}

/**
 * Saving or deleting one poll. The reader leaves the form first and the cached lists are read
 * again after, whichever way it went – a refusal usually means the poll opened meanwhile, which
 * the lists should show. In that order on purpose, because a deleted poll's own read, still on
 * screen, would otherwise be asked again and answer 404 until it gave up.
 * @param pollId The poll.
 * @returns The ways to save or delete it, and how that is going.
 */
export function useChangePoll(pollId: string): ChangePollView {
  const client = useQueryClient()
  const saving = useMutation({ mutationFn: async (poll: NewPoll) => updatePoll(pollId, poll) })
  const removing = useMutation({ mutationFn: async () => deletePoll(pollId) })
  const { mutate: saveMutate } = saving
  const { mutate: removeMutate } = removing

  const settle = useCallback(
    (onDone: () => void) => ({
      onError: () => {
        void refreshPolls(client)
      },
      onSuccess: () => {
        onDone()
        void refreshPolls(client)
      },
    }),
    [client],
  )
  const save = useCallback(
    (poll: NewPoll, onDone: () => void): void => {
      saveMutate(poll, settle(onDone))
    },
    [saveMutate, settle],
  )
  const remove = useCallback(
    (onDone: () => void): void => {
      removeMutate(undefined, settle(onDone))
    },
    [removeMutate, settle],
  )

  return {
    hasRemoveFailed: removing.isError,
    hasSaveFailed: saving.isError,
    isPending: saving.isPending || removing.isPending,
    remove,
    save,
  }
}
