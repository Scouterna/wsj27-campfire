import { lagetChoices } from "./laget"
import type { PollAudience, PollKind } from "./Poll"

/**
 * A ready set of answers the form offers, or the creator's own.
 */
export type AnswerPreset = "custom" | "laget" | "scale" | "yesno"

/**
 * The answers a preset fills in. Läget's are its three colors, so a troop poll made from it is
 * recognized as Läget, and the creator's own start as two empty answers to write.
 * @param preset The preset.
 * @returns The answers, in the order they are offered.
 */
export function presetOptions(preset: AnswerPreset): readonly string[] {
  switch (preset) {
    case "custom": {
      return ["", ""]
    }
    case "laget": {
      return lagetChoices.map((choice) => choice.label)
    }
    case "scale": {
      return ["1", "2", "3", "4", "5"]
    }
    case "yesno": {
      return ["Ja", "Nej", "Kanske"]
    }
  }
}

/**
 * A new poll as the form holds it, before it is checked.
 */
export interface PollDraft {
  /**
   * Who answers an individual poll. Ignored for a troop poll, which every unit answers.
   */
  readonly audience: readonly PollAudience[]
  readonly closesAt: Date | undefined
  readonly description: string
  readonly kind: PollKind
  /**
   * Whether the poll's opening is announced to whoever answers it.
   */
  readonly openingMessage: boolean
  readonly opensAt: Date | undefined
  readonly options: readonly string[]
  /**
   * Whether those who have not answered are reminded halfway and near the close.
   */
  readonly reminders: boolean
  /**
   * The last day a poll repeating every day opens, or undefined for a poll that opens once.
   */
  readonly repeatUntil: Date | undefined
  readonly title: string
}

/**
 * A poll ready to send, one per day for a repeating poll.
 */
export interface NewPoll {
  readonly audience: readonly PollAudience[]
  readonly closesAt: Date
  readonly description: string
  readonly kind: PollKind
  readonly openingMessage: boolean
  readonly opensAt: Date
  readonly options: readonly string[]
  readonly reminders: boolean
  readonly title: string
}

/**
 * Why a draft cannot be sent yet, in the words the form shows.
 */
export type DraftProblem =
  | "Ange när frågan öppnar och stänger."
  | "Frågan behöver minst ett svar."
  | "Frågan behöver en rubrik."
  | "Frågan måste stänga efter att den öppnar."
  | "Sista dagen kan inte vara före den första."
  | "Två svar är likadana."
  | "Välj vilka som ska svara."

/**
 * The most polls one repeating draft makes, so a mistyped last day cannot send hundreds.
 */
export const maxRepeats = 31

const dayInMs = 24 * 60 * 60 * 1000

/**
 * The answers a draft offers, trimmed and with the empty ones left out.
 * @param draft The draft.
 * @returns The answers.
 */
export function givenOptions(draft: PollDraft): readonly string[] {
  return draft.options.map((option) => option.trim()).filter((option) => option !== "")
}

/**
 * How many polls a draft makes – one, or one per day up to and including its last day.
 * @param draft The draft.
 * @returns The count, at least one and at most `maxRepeats`.
 */
export function pollCount(draft: PollDraft): number {
  if (draft.repeatUntil === undefined || draft.opensAt === undefined) {
    return 1
  }
  const days = Math.floor((startOfDay(draft.repeatUntil) - startOfDay(draft.opensAt)) / dayInMs)
  return Math.min(maxRepeats, Math.max(1, days + 1))
}

function startOfDay(moment: Date): number {
  return new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime()
}

/**
 * What stops a draft from being sent, the first problem the form should name.
 * @param draft The draft.
 * @returns The problem, or undefined for a draft ready to send.
 */
export function problemOf(draft: PollDraft): DraftProblem | undefined {
  const options = givenOptions(draft)
  if (draft.title.trim() === "") {
    return "Frågan behöver en rubrik."
  }
  if (draft.kind === "individual" && draft.audience.length === 0) {
    return "Välj vilka som ska svara."
  }
  if (options.length === 0) {
    return "Frågan behöver minst ett svar."
  }
  if (new Set(options).size !== options.length) {
    return "Två svar är likadana."
  }
  if (draft.opensAt === undefined || draft.closesAt === undefined) {
    return "Ange när frågan öppnar och stänger."
  }
  if (draft.closesAt.getTime() <= draft.opensAt.getTime()) {
    return "Frågan måste stänga efter att den öppnar."
  }
  if (
    draft.repeatUntil !== undefined &&
    startOfDay(draft.repeatUntil) < startOfDay(draft.opensAt)
  ) {
    return "Sista dagen kan inte vara före den första."
  }
  return undefined
}

/**
 * The polls a draft makes, a day apart for a repeating draft, each with the same times of day.
 * The service has no series, so a repeating poll is that many polls.
 * @param draft A draft `problemOf` found nothing wrong with.
 * @returns The polls, in the order they open, or none for a draft that is not ready.
 */
export function pollsOf(draft: PollDraft): readonly NewPoll[] {
  const { closesAt, opensAt } = draft
  if (problemOf(draft) !== undefined || opensAt === undefined || closesAt === undefined) {
    return []
  }
  const options = givenOptions(draft)
  return Array.from({ length: pollCount(draft) }, (_, index) => ({
    audience: draft.kind === "individual" ? draft.audience : [],
    closesAt: shiftDays(closesAt, index),
    description: draft.description.trim(),
    kind: draft.kind,
    openingMessage: draft.openingMessage,
    opensAt: shiftDays(opensAt, index),
    options,
    reminders: draft.reminders,
    title: draft.title.trim(),
  }))
}

// By the calendar rather than by 24 hours, so a poll keeps its clock time across a change to
// or from summer time.
function shiftDays(moment: Date, days: number): Date {
  const shifted = new Date(moment)
  shifted.setDate(shifted.getDate() + days)
  return shifted
}

/**
 * When the poll service writes to whoever answers: as the poll opens, and – with reminders –
 * halfway through and at 95 % of the open period, the shares the service reminds at.
 * @param opensAt When the poll opens.
 * @param closesAt When it closes.
 * @returns The three moments, in order.
 */
export function messageTimes(
  opensAt: Date,
  closesAt: Date,
): { readonly halfway: Date; readonly last: Date; readonly opening: Date } {
  const length = closesAt.getTime() - opensAt.getTime()
  return {
    halfway: new Date(opensAt.getTime() + length * 0.5),
    last: new Date(opensAt.getTime() + length * 0.95),
    opening: opensAt,
  }
}
