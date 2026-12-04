import { fetch } from "@scouterna/wsj27-campfire-utils"
import type { QueryClient } from "@tanstack/react-query"

import type { NewPoll } from "../model/new-poll"
import type { Poll, PollAnswer } from "../model/Poll"
import { toPoll, toPollAnswer } from "./dto/PollDto"
import { pollUrl } from "./fetch-polls"

/**
 * What an answer says: one of the poll's options, and a comment beside it.
 */
export interface AnswerInput {
  readonly comment: string
  readonly option: string
  readonly pollId: string
}

/**
 * Answers a poll while it is open, replacing the answer there was – the unit's for a troop
 * poll, which any of its leaders may give, the reader's own for an individual poll. The
 * service refuses with a 409 outside the poll's window and a 422 for an option it does not
 * offer.
 * @param input The poll, the option, and the comment.
 * @returns The answer as the service stored it.
 */
export async function answerPoll(input: AnswerInput): Promise<PollAnswer> {
  const url = `${pollUrl(input.pollId)}/response`
  const body = { comment: input.comment, status: input.option }
  const answer = toPollAnswer(await fetch<unknown>(url, { body, method: "PUT" }))
  if (answer === undefined) {
    throw new Error(`The answer from ${url} could not be read`)
  }
  return answer
}

/**
 * Schedules a poll. Only the contingent management may; the service refuses anyone else with a
 * 403, and a body it does not accept with a 422.
 * @param input The poll.
 * @returns The poll as the service stored it.
 */
export async function createPoll(input: NewPoll): Promise<Poll> {
  const body = {
    audience: input.audience,
    closes_at: input.closesAt.toISOString(),
    description: input.description,
    opening_message: input.openingMessage,
    opens_at: input.opensAt.toISOString(),
    options: input.options,
    reminders: input.reminders,
    title: input.title,
    type: input.kind,
  }
  const created = toPoll(await fetch<unknown>("/api/project/polls", { body, method: "POST" }))
  if (created === undefined) {
    throw new Error("The poll the service created could not be read")
  }
  return created
}

/**
 * Changes a poll. Who answers it never changes; the service refuses a closed poll with a 409,
 * and an open one the same way where the change touches its answers, its recipients, or its
 * opening, because the answers given only make sense with them.
 * @param pollId The poll.
 * @param input What the poll is to be, its kind ignored.
 * @returns The poll as the service stored it.
 */
export async function updatePoll(pollId: string, input: NewPoll): Promise<Poll> {
  const body = {
    audience: input.audience,
    closes_at: input.closesAt.toISOString(),
    description: input.description,
    opening_message: input.openingMessage,
    opens_at: input.opensAt.toISOString(),
    options: input.options,
    reminders: input.reminders,
    title: input.title,
  }
  const updated = toPoll(await fetch<unknown>(pollUrl(pollId), { body, method: "PUT" }))
  if (updated === undefined) {
    throw new Error(`The poll from ${pollUrl(pollId)} could not be read`)
  }
  return updated
}

/**
 * Deletes a poll that has not opened. The service refuses one that has with a 409, because
 * somebody may have been asked it already.
 * @param pollId The poll.
 */
export async function deletePoll(pollId: string): Promise<void> {
  await fetch<unknown>(pollUrl(pollId), { method: "DELETE" })
}

/**
 * Marks every poll query stale after an answer and reads the ones on screen again, so the
 * start screen stops asking for what was just answered – all but the leaders' names, which
 * no answer changes.
 * @param client The application's query client.
 * @returns Settles once the queries on screen have been read again.
 */
export async function refreshPolls(client: QueryClient): Promise<void> {
  await client.invalidateQueries({
    predicate: (query) => query.queryKey[1] !== "leaders",
    queryKey: ["polls"],
  })
}
