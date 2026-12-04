import type { Poll, PollAnswer, PollAudience, PollKind, PollState } from "../../model/Poll"
import { isRecord, toDate, toId } from "./validation"

/**
 * One poll as the poll service sends it. Every field is `unknown`, because the service is
 * built separately and changes shape, so the converter decides whether what arrived is
 * usable.
 */
export interface PollDto {
  readonly audience?: unknown
  readonly closes_at?: unknown
  readonly created_at?: unknown
  readonly creator_id?: unknown
  readonly description?: unknown
  readonly id?: unknown
  readonly opening_message?: unknown
  readonly opens_at?: unknown
  readonly options?: unknown
  readonly reminders?: unknown
  readonly state?: unknown
  readonly title?: unknown
  readonly type?: unknown
}

/**
 * One answer as the poll service sends it, which it calls a response.
 */
export interface PollAnswerDto {
  readonly comment?: unknown
  readonly poll_id?: unknown
  readonly respondent_id?: unknown
  readonly responded_at?: unknown
  readonly status?: unknown
  readonly troop?: unknown
}

const kinds: ReadonlySet<unknown> = new Set<PollKind>(["individual", "troop"])
const audiences: ReadonlySet<unknown> = new Set<PollAudience>(["al", "cmt"])
const states: ReadonlySet<unknown> = new Set<PollState>(["closed", "open", "upcoming"])

/**
 * One poll as the domain knows it, or undefined when the payload is not one, so a list drops
 * the poll it cannot read and shows the rest.
 * @param value The poll the service sent.
 * @returns The poll, or undefined when it is not usable.
 */
export function toPoll(value: unknown): Poll | undefined {
  if (!isRecord(value)) {
    return undefined
  }
  const dto: PollDto = value
  const id = toId(dto.id)
  const opensAt = toDate(dto.opens_at)
  const closesAt = toDate(dto.closes_at)
  const options = Array.isArray(dto.options)
    ? dto.options.filter((option: unknown): option is string => typeof option === "string")
    : []
  if (
    id === undefined ||
    opensAt === undefined ||
    closesAt === undefined ||
    typeof dto.title !== "string" ||
    !kinds.has(dto.type) ||
    !states.has(dto.state) ||
    options.length === 0
  ) {
    return undefined
  }
  // A group the converter does not know is left out, and a missing setting is the service's
  // own default.
  const audience = Array.isArray(dto.audience)
    ? dto.audience.filter((group: unknown): group is PollAudience => audiences.has(group))
    : []
  return {
    audience,
    closesAt,
    description: typeof dto.description === "string" ? dto.description : "",
    id,
    kind: dto.type as PollKind,
    openingMessage: dto.opening_message !== false,
    opensAt,
    options,
    reminders: dto.reminders !== false,
    state: dto.state as PollState,
    title: dto.title,
  }
}

/**
 * Every readable poll of a list payload, in the order the service sent them.
 * @param value The body the service answered with.
 * @returns The polls, with the unreadable ones dropped.
 */
export function toPolls(value: unknown): readonly Poll[] {
  return Array.isArray(value)
    ? value.flatMap((row: unknown) => {
        const poll = toPoll(row)
        return poll === undefined ? [] : [poll]
      })
    : []
}

/**
 * One answer as the domain knows it, or undefined when the payload is not one.
 * @param value The response the service sent.
 * @returns The answer, or undefined when it is not usable.
 */
export function toPollAnswer(value: unknown): PollAnswer | undefined {
  if (!isRecord(value)) {
    return undefined
  }
  const dto: PollAnswerDto = value
  const pollId = toId(dto.poll_id)
  const givenBy = toId(dto.respondent_id)
  const givenAt = toDate(dto.responded_at)
  if (
    pollId === undefined ||
    givenBy === undefined ||
    givenAt === undefined ||
    typeof dto.status !== "string"
  ) {
    return undefined
  }
  const unitNumber = typeof dto.troop === "string" ? Number(dto.troop) : NaN
  return {
    comment: typeof dto.comment === "string" ? dto.comment : "",
    givenAt,
    givenBy,
    option: dto.status,
    pollId,
    ...(Number.isSafeInteger(unitNumber) && { unitNumber }),
  }
}

/**
 * Every readable answer of a list payload, in the order the service sent them.
 * @param value The body the service answered with.
 * @returns The answers, with the unreadable ones dropped.
 */
export function toPollAnswers(value: unknown): readonly PollAnswer[] {
  return Array.isArray(value)
    ? value.flatMap((row: unknown) => {
        const answer = toPollAnswer(row)
        return answer === undefined ? [] : [answer]
      })
    : []
}
