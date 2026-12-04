import { isLaget } from "../../../model/laget"
import { presetOptions, type AnswerPreset, type PollDraft } from "../../../model/new-poll"
import type { Poll, PollAudience, PollKind } from "../../../model/Poll"

/**
 * The new-poll form as its fields hold it – the times as the date fields write them, in the
 * reader's own time.
 */
export interface NewPollForm {
  readonly audience: readonly PollAudience[]
  readonly closes: string
  readonly description: string
  readonly kind: PollKind
  /**
   * The last day a repeating poll opens, as a date field writes it.
   */
  readonly lastDay: string
  readonly openingMessage: boolean
  readonly opens: string
  readonly options: readonly string[]
  readonly preset: AnswerPreset
  readonly reminders: boolean
  readonly repeats: boolean
  readonly title: string
}

/**
 * The parts of a poll the service no longer lets change – who answers once the poll exists,
 * and the answers, the recipients, and the opening once it has opened, because the answers
 * given only make sense with them.
 */
export interface PollLocks {
  readonly audience: boolean
  readonly kind: boolean
  readonly opens: boolean
  readonly options: boolean
  /**
   * Whether the poll can be made to repeat, which only a poll not yet sent can.
   */
  readonly repeat: boolean
}

/**
 * Nothing locked, as a new poll is.
 */
export const noLocks: PollLocks = {
  audience: false,
  kind: false,
  opens: false,
  options: false,
  repeat: false,
}

/**
 * What a poll that exists may no longer change.
 * @param poll The poll.
 * @returns The locks.
 */
export function locksOf(poll: Poll): PollLocks {
  const isOpen = poll.state !== "upcoming"
  return { audience: isOpen, kind: true, opens: isOpen, options: isOpen, repeat: true }
}

/**
 * What every card of the form takes: the form, the way to change part of it, what its fields'
 * ids start with, and what may no longer be changed.
 */
export interface NewPollCardProps {
  readonly form: NewPollForm
  /**
   * What the card's ids start with, unique on the page.
   */
  readonly idPrefix: string
  readonly locks: PollLocks
  readonly update: (patch: Partial<NewPollForm>) => void
}

/**
 * A moment as a date-and-time field holds it, in the reader's own time – "2027-08-05T07:00".
 * @param moment The moment.
 * @returns The field's value.
 */
export function toFieldValue(moment: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0")
  const day = `${String(moment.getFullYear())}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`
  return `${day}T${pad(moment.getHours())}:${pad(moment.getMinutes())}`
}

/**
 * The moment a date or date-and-time field holds, in the reader's own time.
 * @param value The field's value.
 * @returns The moment, or undefined for an empty or unreadable field.
 */
export function fromFieldValue(value: string): Date | undefined {
  const moment = new Date(value)
  return value === "" || Number.isNaN(moment.getTime()) ? undefined : moment
}

function tomorrowAt(hour: number): Date {
  const moment = new Date()
  moment.setDate(moment.getDate() + 1)
  moment.setHours(hour, 0, 0, 0)
  return moment
}

/**
 * The form as it opens: a poll to every unit with Läget's answers, open tomorrow morning
 * from 07:00 to 12:00 – Läget's window – with the opening announced and reminders on.
 * @returns The form.
 */
export function initialForm(): NewPollForm {
  return {
    audience: ["al"],
    closes: toFieldValue(tomorrowAt(12)),
    description: "",
    kind: "troop",
    lastDay: toFieldValue(tomorrowAt(7)).slice(0, 10),
    openingMessage: true,
    opens: toFieldValue(tomorrowAt(7)),
    options: presetOptions("laget"),
    preset: "laget",
    reminders: true,
    repeats: false,
    title: "",
  }
}

/**
 * The preset a poll's answers match, or the creator's own for answers no preset holds.
 * @param poll The poll.
 * @returns The preset.
 */
function presetOf(poll: Poll): AnswerPreset {
  if (isLaget(poll)) {
    return "laget"
  }
  const given = poll.options.join("\n")
  const preset = (["scale", "yesno"] as const).find(
    (candidate) => presetOptions(candidate).join("\n") === given,
  )
  return preset ?? "custom"
}

/**
 * The form filled in from a poll that exists, to change it.
 * @param poll The poll.
 * @returns The form.
 */
export function formOf(poll: Poll): NewPollForm {
  return {
    audience: poll.audience,
    closes: toFieldValue(poll.closesAt),
    description: poll.description,
    kind: poll.kind,
    lastDay: toFieldValue(poll.opensAt).slice(0, 10),
    openingMessage: poll.openingMessage,
    opens: toFieldValue(poll.opensAt),
    options: poll.options,
    preset: presetOf(poll),
    reminders: poll.reminders,
    repeats: false,
    title: poll.title,
  }
}

/**
 * The draft the form stands for, its fields read as moments.
 * @param form The form.
 * @returns The draft.
 */
export function draftOf(form: NewPollForm): PollDraft {
  return {
    audience: form.audience,
    closesAt: fromFieldValue(form.closes),
    description: form.description,
    kind: form.kind,
    openingMessage: form.openingMessage,
    opensAt: fromFieldValue(form.opens),
    options: form.options,
    reminders: form.reminders,
    // Noon, so the last day stays that day whatever the reader's offset from camp.
    repeatUntil: form.repeats ? fromFieldValue(`${form.lastDay}T12:00`) : undefined,
    title: form.title,
  }
}
