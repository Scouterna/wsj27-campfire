/**
 * Who answers a poll: each unit once, through any of its leaders, or each person in the
 * poll's audience for themselves.
 */
export type PollKind = "individual" | "troop"

/**
 * Who answers an individual poll for themselves: the unit leaders, or the contingent
 * management.
 */
export type PollAudience = "al" | "cmt"

/**
 * Where a poll stands right now, which the service works out from the clock on every read.
 */
export type PollState = "closed" | "open" | "upcoming"

/**
 * A question the contingent management puts to the units or to people, answered with one
 * of its options while it is open.
 */
export interface Poll {
  /**
   * Who answers an individual poll, empty for a troop poll, which every unit answers.
   */
  readonly audience: readonly PollAudience[]
  /**
   * When it stops taking answers.
   */
  readonly closesAt: Date
  /**
   * More about the question, empty when the title says it all.
   */
  readonly description: string
  readonly id: string
  readonly kind: PollKind
  /**
   * Whether the poll service announces the opening to whoever answers.
   */
  readonly openingMessage: boolean
  /**
   * When it starts taking answers.
   */
  readonly opensAt: Date
  /**
   * The answers it accepts, in the order the creator wrote them.
   */
  readonly options: readonly string[]
  /**
   * Whether those who have not answered are reminded halfway and near the close.
   */
  readonly reminders: boolean
  readonly state: PollState
  /**
   * The question.
   */
  readonly title: string
}

/**
 * A poll's answer – one unit's for a troop poll, one person's for an individual poll.
 */
export interface PollAnswer {
  /**
   * What was answered beside the option, empty when nothing was.
   */
  readonly comment: string
  /**
   * When it was given, or last changed.
   */
  readonly givenAt: Date
  /**
   * The member number of whoever gave it, or last changed it.
   */
  readonly givenBy: string
  /**
   * The option answered.
   */
  readonly option: string
  readonly pollId: string
  /**
   * The unit's number for a troop poll, undefined for an individual poll.
   */
  readonly unitNumber?: number
}

/**
 * How far into its open period a poll is, from 0 as it opens to 1 as it closes – the same
 * measure the service sends its reminders by.
 * @param poll The poll.
 * @param now The moment to measure at.
 * @returns The share of the period that has passed, held between 0 and 1.
 */
export function progressOf(poll: Poll, now: Date): number {
  const length = poll.closesAt.getTime() - poll.opensAt.getTime()
  const passed = now.getTime() - poll.opensAt.getTime()
  return length <= 0 ? 1 : Math.min(1, Math.max(0, passed / length))
}

/**
 * The poll that opened last first, as the service lists them.
 * @param left One poll.
 * @param right Another.
 * @returns A negative number when `left` opened later.
 */
export function latestFirst(left: Poll, right: Poll): number {
  return right.opensAt.getTime() - left.opensAt.getTime()
}
