import { fetch, HttpError } from "@scouterna/wsj27-campfire-utils"
import { queryOptions, type UseQueryOptions } from "@tanstack/react-query"

import type { Poll, PollAnswer } from "../model/Poll"
import { toLeaderNames } from "./dto/LeaderDto"
import { toPoll, toPollAnswers, toPolls } from "./dto/PollDto"

/**
 * Where one poll answers.
 * @param pollId The poll, encoded because the identifier arrives from the address bar and a
 * reserved character must not rewrite the path.
 * @returns The poll's address.
 */
export function pollUrl(pollId: string): string {
  return `/api/project/polls/${encodeURIComponent(pollId)}`
}

/**
 * Query options for the open polls the reader may see, the one that opened last first. The
 * service leaves out what the reader may not see – an individual poll put to someone else –
 * so the list is already theirs.
 *
 * The cache holds the payload as it arrived and `select` converts it on the way out, because
 * the cache is persisted as JSON, and a `Date` written that way comes back a string.
 * @returns Options for `useQuery`.
 */
export function fetchOpenPollsQuery(): UseQueryOptions<
  unknown,
  Error,
  readonly Poll[],
  readonly ["polls", "list", "open"]
> {
  return queryOptions({
    queryFn: async (): Promise<unknown> => fetch<unknown>("/api/project/polls?state=open"),
    queryKey: ["polls", "list", "open"] as const,
    select: toPolls,
  })
}

/**
 * Query options for every poll the reader may see – upcoming, open, and closed – the one that
 * opened last first.
 * @returns Options for `useQuery`.
 */
export function fetchPollsQuery(): UseQueryOptions<
  unknown,
  Error,
  readonly Poll[],
  readonly ["polls", "list", "all"]
> {
  return queryOptions({
    queryFn: async (): Promise<unknown> => fetch<unknown>("/api/project/polls"),
    queryKey: ["polls", "list", "all"] as const,
    select: toPolls,
  })
}

/**
 * Query options for one poll. One the reader may not see answers 404, the same as one that
 * does not exist.
 * @param pollId The poll.
 * @returns Options for `useQuery`.
 */
export function fetchPollQuery(
  pollId: string,
): UseQueryOptions<unknown, Error, Poll | undefined, readonly ["polls", "poll", string]> {
  return queryOptions({
    queryFn: async (): Promise<unknown> => fetch<unknown>(pollUrl(pollId)),
    queryKey: ["polls", "poll", pollId] as const,
    select: toPoll,
  })
}

/**
 * Query options for a poll's answers so far, as far as the reader may see them – a leader
 * gets their own unit's answer to a troop poll and their own to an individual poll, so an
 * empty list means they have not answered.
 * @param pollId The poll.
 * @returns Options for `useQuery` or `useQueries`.
 */
export function fetchAnswersQuery(
  pollId: string,
): UseQueryOptions<unknown, Error, readonly PollAnswer[], readonly ["polls", "answers", string]> {
  return queryOptions({
    queryFn: async (): Promise<unknown> => fetch<unknown>(`${pollUrl(pollId)}/responses`),
    queryKey: ["polls", "answers", pollId] as const,
    select: toPollAnswers,
  })
}

/**
 * Query options for every answer a unit has given, in every poll, the poll that opened first
 * first. Only the unit's own leaders and the contingent management may ask.
 * @param unitNumber The unit.
 * @returns Options for `useQuery`.
 */
export function fetchUnitAnswersQuery(
  unitNumber: number,
): UseQueryOptions<unknown, Error, readonly PollAnswer[], readonly ["polls", "unit", number]> {
  return queryOptions({
    queryFn: async (): Promise<unknown> =>
      fetch<unknown>(`/api/project/polls/troops/${String(unitNumber)}/responses`),
    queryKey: ["polls", "unit", unitNumber] as const,
    select: toPollAnswers,
  })
}

/**
 * Query options for every unit leader's name, by member number, so an answer can say who
 * gave it. Every leader may read the other leaders' names. An empty listing answers 404,
 * which means nobody rather than a failure.
 * @returns Options for `useQuery`.
 */
export function fetchLeaderNamesQuery(): UseQueryOptions<
  unknown,
  Error,
  ReadonlyMap<string, string>,
  readonly ["polls", "leaders"]
> {
  return queryOptions({
    queryFn: async (): Promise<unknown> => {
      try {
        return await fetch<unknown>("/api/project/participants/troopinfo/al?infolevel=name")
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) {
          return []
        }
        throw error
      }
    },
    queryKey: ["polls", "leaders"] as const,
    select: toLeaderNames,
  })
}
