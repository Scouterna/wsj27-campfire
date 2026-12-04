import { useUser } from "@scouterna/wsj27-campfire-utils"
import { useQuery } from "@tanstack/react-query"
import { useCallback } from "react"

import { fetchLeaderNamesQuery } from "../data/fetch-polls"
import type { PollAnswer } from "../model/Poll"

/**
 * Who gave an answer, as a sentence names them – "dig" for the reader, the leader's name, or
 * "en annan ledare" while the names are on their way or the leader is not among them.
 */
export type AnsweredBy = (answer: PollAnswer) => string

/**
 * The way to name whoever gave an answer, so the unit's leaders see which of them answered
 * for the unit.
 * @returns The namer.
 */
export function useAnsweredBy(): AnsweredBy {
  const reader = useUser()
  const { data: names } = useQuery(fetchLeaderNamesQuery())
  return useCallback(
    (answer: PollAnswer): string =>
      answer.givenBy === reader?.memberNo
        ? "dig"
        : (names?.get(answer.givenBy) ?? "en annan ledare"),
    [names, reader?.memberNo],
  )
}
