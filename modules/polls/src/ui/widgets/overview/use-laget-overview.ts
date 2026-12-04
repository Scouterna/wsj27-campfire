import { unitNumbers } from "@scouterna/wsj27-campfire-ui"
import { useQueries, useQuery } from "@tanstack/react-query"

import { fetchAnswersQuery, fetchPollsQuery } from "../../../data/fetch-polls"
import { isLaget, lagetChoiceOf, type LagetTone } from "../../../model/laget"
import { latestFirst, type Poll, type PollAnswer } from "../../../model/Poll"

/**
 * One unit's Läget today and yesterday.
 */
export interface UnitLaget {
  readonly today: PollAnswer | undefined
  readonly todayTone: LagetTone | undefined
  readonly unitNumber: number
  readonly yesterdayTone: LagetTone | undefined
}

/**
 * The whole contingent's Läget, as the contingent management sees it.
 */
export interface LagetOverview {
  /**
   * The latest Läget that has opened, or undefined before the first.
   */
  readonly poll: Poll | undefined
  /**
   * Every unit, in number order.
   */
  readonly units: readonly UnitLaget[]
}

function byUnit(
  answers: readonly PollAnswer[] | undefined,
  unitNumber: number,
): PollAnswer | undefined {
  return answers?.find((answer) => answer.unitNumber === unitNumber)
}

function toneOf(answer: PollAnswer | undefined): LagetTone | undefined {
  return answer === undefined ? undefined : lagetChoiceOf(answer.option)?.tone
}

/**
 * Every unit's answer to the latest Läget and to the one before it. The contingent management
 * reads every unit's answer, so two reads cover the contingent. Undefined while the reads are
 * on their way, or failed with nothing to show, so the start screen draws nothing rather than a
 * contingent that seems to have not answered.
 * @returns The overview, or undefined.
 */
export function useLagetOverview(): LagetOverview | undefined {
  const polls = useQuery(fetchPollsQuery())
  const lagets = (polls.data ?? [])
    .filter((poll) => isLaget(poll) && poll.state !== "upcoming")
    .toSorted(latestFirst)
  const [today, yesterday] = lagets
  const reads = useQueries({
    queries: [today, yesterday].flatMap((poll) =>
      poll === undefined ? [] : [fetchAnswersQuery(poll.id)],
    ),
  })
  if (polls.data === undefined || reads.some((read) => read.data === undefined)) {
    return undefined
  }

  const [todays, yesterdays] = reads.map((read) => read.data ?? [])

  return {
    poll: today,
    units: unitNumbers.map((unitNumber) => {
      const answer = byUnit(todays, unitNumber)
      return {
        today: answer,
        todayTone: toneOf(answer),
        unitNumber,
        yesterdayTone: toneOf(byUnit(yesterdays, unitNumber)),
      }
    }),
  }
}
