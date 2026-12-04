import { creatorMemberNo, polls as seededPolls } from "../../seed/polls.ts"

/**
 * One row of the polls service's `polls` table. Times are microseconds since the epoch, because
 * a poll's times are sent with the microseconds they were given.
 */
export interface PollRecord {
  audience: readonly string[]
  closesAt: number
  readonly createdAt: number
  readonly creatorId: bigint
  description: string
  readonly id: number
  openingMessage: boolean
  opensAt: number
  options: readonly string[]
  reminders: boolean
  title: string
  readonly type: string
}

/**
 * One row of the polls service's `poll_responses` table.
 */
export interface ResponseRecord {
  comment: string
  readonly id: number
  readonly pollId: number
  respondedAt: number
  respondentId: bigint
  status: string
  /**
   * The troop a troop poll's response is for, and undefined in an individual poll.
   */
  readonly troop: string | undefined
}

/**
 * What a new poll is given; the table fills in the rest.
 */
export type NewPoll = Omit<PollRecord, "id">

/**
 * Whether a poll is taking responses, worked out from the clock rather than stored.
 */
export type PollState = "closed" | "open" | "upcoming"

/**
 * The polls service's tables, in memory. Ids start at 1 and only grow, as a BIGSERIAL column's
 * do, also past a poll that was removed.
 */
export class PollStore {
  #nextPollId = 1
  readonly polls: PollRecord[] = []
  readonly responses: ResponseRecord[] = []

  /**
   * Inserts a poll.
   * @param fields What the poll is given.
   * @returns The stored poll, with its id.
   */
  addPoll(fields: NewPoll): PollRecord {
    const record = { ...fields, id: this.#nextPollId }
    this.#nextPollId += 1
    this.polls.push(record)
    return record
  }

  /**
   * Looks a poll up by id.
   * @param id The id to look up.
   * @returns The poll, or undefined when there is none.
   */
  findPoll(id: bigint): PollRecord | undefined {
    return this.polls.find((record) => BigInt(record.id) === id)
  }

  /**
   * Removes a poll, which has no responses because it never opened.
   * @param record The poll to remove.
   */
  removePoll(record: PollRecord): void {
    this.polls.splice(this.polls.indexOf(record), 1)
  }

  /**
   * Sets the troop's response to a troop poll, or the person's own to an individual poll,
   * replacing the one there was and who gave it.
   * @param poll The poll responded to.
   * @param troop The troop responding, or undefined for an individual poll.
   * @param fields Who responded, when, and what.
   * @returns The stored response.
   */
  upsertResponse(
    poll: PollRecord,
    troop: string | undefined,
    fields: Pick<ResponseRecord, "comment" | "respondedAt" | "respondentId" | "status">,
  ): ResponseRecord {
    const existing = this.responses.find(
      (response) =>
        response.pollId === poll.id &&
        (troop === undefined
          ? response.troop === undefined && response.respondentId === fields.respondentId
          : response.troop === troop),
    )
    if (existing !== undefined) {
      Object.assign(existing, fields)
      return existing
    }
    const record = { ...fields, id: this.responses.length + 1, pollId: poll.id, troop }
    this.responses.push(record)
    return record
  }
}

const hour = 3_600_000_000
const minute = 60_000_000

/**
 * Makes a store holding the seeded polls and their responses, dated from two hours before the
 * mock started, on the minute, so a demo always has a poll open.
 * @param now The clock, in milliseconds.
 * @returns The store, with the seed and nothing written since.
 */
export function seededPollStore(now: number): PollStore {
  const anchor = Math.floor((now - 7_200_000) / 60_000) * minute
  const store = new PollStore()
  for (const seeded of seededPolls) {
    const opensAt = anchor + seeded.opensHour * hour
    const record = store.addPoll({
      audience: seeded.audience,
      closesAt: anchor + seeded.closesHour * hour,
      createdAt: Math.min(opensAt - 24 * hour, anchor),
      creatorId: BigInt(creatorMemberNo),
      description: seeded.description,
      openingMessage: true,
      opensAt,
      options: seeded.options,
      reminders: true,
      title: seeded.title,
      type: seeded.type,
    })
    for (const response of seeded.responses) {
      store.upsertResponse(record, response.troop, {
        comment: response.comment ?? "",
        respondedAt: opensAt + response.minute * minute,
        respondentId: BigInt(response.respondentMemberNo),
        status: response.status,
      })
    }
  }
  return store
}

/**
 * Whether a poll is upcoming, open, or closed at a moment.
 * @param record The poll.
 * @param now The moment, in microseconds.
 * @returns Its state.
 */
export function stateOf(record: PollRecord, now: number): PollState {
  if (now < record.opensAt) {
    return "upcoming"
  }
  return now < record.closesAt ? "open" : "closed"
}

// A datetime as pydantic writes a timezone-aware one in UTC: microseconds only when there are
// any, and Z for the offset.
function timestamp(microseconds: number): string {
  const fraction = ((microseconds % 1_000_000) + 1_000_000) % 1_000_000
  const seconds = new Date((microseconds - fraction) / 1000).toISOString().replace(".000Z", "")
  return fraction === 0 ? `${seconds}Z` : `${seconds}.${String(fraction).padStart(6, "0")}Z`
}

/**
 * A poll as the service's `Poll` model sends it, its keys in the model's order.
 * @param record The poll to send.
 * @param now The moment its state is worked out for, in microseconds.
 * @returns The object to send.
 */
export function pollJson(record: PollRecord, now: number): Record<string, unknown> {
  return {
    id: record.id,
    created_at: timestamp(record.createdAt),
    creator_id: record.creatorId,
    type: record.type,
    title: record.title,
    description: record.description,
    opens_at: timestamp(record.opensAt),
    closes_at: timestamp(record.closesAt),
    options: record.options,
    audience: record.audience,
    opening_message: record.openingMessage,
    reminders: record.reminders,
    state: stateOf(record, now),
  }
}

/**
 * A response as the service's `PollResponse` model sends it, its keys in the model's order.
 * @param record The response to send.
 * @returns The object to send.
 */
export function responseJson(record: ResponseRecord): Record<string, unknown> {
  return {
    poll_id: record.pollId,
    troop: record.troop,
    status: record.status,
    comment: record.comment,
    respondent_id: record.respondentId,
    responded_at: timestamp(record.respondedAt),
  }
}
