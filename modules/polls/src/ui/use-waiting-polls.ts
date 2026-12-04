import { leaderUnit, useRoles } from "@scouterna/wsj27-campfire-utils"
import { useQueries, useQuery } from "@tanstack/react-query"

import { fetchAnswersQuery, fetchOpenPollsQuery } from "../data/fetch-polls"
import { isLaget } from "../model/laget"
import { latestFirst, type Poll } from "../model/Poll"

/**
 * The open polls that wait for the reader – a leader – to answer, Läget apart from the rest.
 */
export interface WaitingPolls {
  /**
   * Today's Läget while the reader's unit has not answered it, or undefined. When two are open
   * at once, the one that opened last is the one asked.
   */
  readonly laget: Poll | undefined
  /**
   * Every other open poll the reader or their unit has not answered, the one that opened last
   * first.
   */
  readonly others: readonly Poll[]
  /**
   * The leader's unit, which answers the troop polls.
   */
  readonly unitNumber: number | undefined
}

/**
 * The open polls waiting for the reader's answer. A poll counts as answered once the service
 * shows the reader an answer to it, because a leader sees only their own unit's answer to a
 * troop poll and only their own to an individual poll. Nothing waits while the reads are on
 * their way or failed, so the start screen never asks for what may already be answered.
 * @returns The waiting polls.
 */
export function useWaitingPolls(): WaitingPolls {
  const unitNumber = leaderUnit(useRoles())
  const { data: open } = useQuery({ ...fetchOpenPollsQuery(), enabled: unitNumber !== undefined })
  const polls = open ?? []
  const answers = useQueries({
    queries: polls.map((poll) => fetchAnswersQuery(poll.id)),
  })

  const waiting = polls
    .filter((_, index) => {
      return answers.at(index)?.data?.length === 0
    })
    .toSorted(latestFirst)

  return {
    laget: waiting.find((poll) => isLaget(poll)),
    others: waiting.filter((poll) => !isLaget(poll)),
    unitNumber,
  }
}
