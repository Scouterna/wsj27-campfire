import { leaderUnit, useRoles } from "@scouterna/wsj27-campfire-utils"
import { useQueries, useQuery } from "@tanstack/react-query"

import {
  fetchAnswersQuery,
  fetchPollsQuery,
  fetchUnitAnswersQuery,
} from "../../../data/fetch-polls"
import { isLaget, lagetDays, type LagetDay } from "../../../model/laget"
import { latestFirst, type Poll, type PollAnswer } from "../../../model/Poll"

/**
 * A poll other than Läget and the answer the reader is shown to it – their unit's to a troop
 * poll, their own to an individual poll.
 */
export interface OtherPoll {
  readonly answer: PollAnswer | undefined
  readonly poll: Poll
}

/**
 * What the Läget page shows: the unit's Läget day by day, and the other polls put to it.
 */
export interface UnitPolls {
  /**
   * The unit's Läget, oldest first.
   */
  readonly days: readonly LagetDay[]
  /**
   * Whether a read failed with nothing to show for it.
   */
  readonly hasFailed: boolean
  readonly isPending: boolean
  /**
   * Every other poll that has opened, the one that opened last first.
   */
  readonly others: readonly OtherPoll[]
  /**
   * Asks again for whatever failed.
   */
  readonly retry: () => void
  readonly unitNumber: number | undefined
}

/**
 * The leader's unit's polls and answers. The unit's answers to every troop poll come in one
 * read; an individual poll's answer is the reader's own and is read poll by poll.
 * @returns The polls and the answers.
 */
export function useUnitPolls(): UnitPolls {
  const unitNumber = leaderUnit(useRoles())
  const isLeader = unitNumber !== undefined
  const polls = useQuery({ ...fetchPollsQuery(), enabled: isLeader })
  const answers = useQuery({ ...fetchUnitAnswersQuery(unitNumber ?? 0), enabled: isLeader })
  const opened = (polls.data ?? []).filter((poll) => poll.state !== "upcoming")
  const individual = opened.filter((poll) => poll.kind === "individual")
  const own = useQueries({ queries: individual.map((poll) => fetchAnswersQuery(poll.id)) })

  const unitAnswers = answers.data ?? []
  const ownAnswers = new Map(
    individual.map((poll, index) => [poll.id, own.at(index)?.data?.at(0)] as const),
  )
  const others = opened
    .filter((poll) => !isLaget(poll))
    .toSorted(latestFirst)
    .map((poll) => ({
      answer:
        poll.kind === "troop"
          ? unitAnswers.find((answer) => answer.pollId === poll.id)
          : ownAnswers.get(poll.id),
      poll,
    }))

  return {
    days: lagetDays(polls.data ?? [], unitAnswers),
    hasFailed:
      (polls.data === undefined && polls.isError) ||
      (answers.data === undefined && answers.isError),
    isPending: polls.isPending || answers.isPending,
    others,
    retry: () => {
      void polls.refetch()
      void answers.refetch()
    },
    unitNumber,
  }
}
