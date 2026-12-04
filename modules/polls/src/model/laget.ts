import type { Poll, PollAnswer } from "./Poll"

/**
 * One of the three answers to Läget, by the tone it is drawn in.
 */
export type LagetTone = "green" | "red" | "yellow"

/**
 * One answer Läget offers: the option's tone, its name, and the sentence that says when to
 * choose it.
 */
export interface LagetChoice {
  readonly hint: string
  readonly label: string
  /**
   * Whether the answer needs a comment, so whoever follows the unit up knows what is going on.
   */
  readonly needsComment: boolean
  readonly tone: LagetTone
}

/**
 * Läget's answers, in the order they are offered.
 */
export const lagetChoices: readonly LagetChoice[] = [
  { hint: "Allt flyter på.", label: "Grön", needsComment: false, tone: "green" },
  {
    hint: "Något skaver, men vi klarar det själva.",
    label: "Gul",
    needsComment: true,
    tone: "yellow",
  },
  { hint: "Vi behöver hjälp av kontingenten.", label: "Röd", needsComment: true, tone: "red" },
]

/**
 * Whether a poll is Läget: a troop poll – which every unit answers – whose options are
 * exactly grön, gul, and röd, in any order and any case. Läget is recognized by its answers
 * rather than its title, so a typo in the question never drops a day from a unit's history.
 * @param poll The poll.
 * @returns True when the poll is Läget.
 */
export function isLaget(poll: Poll): boolean {
  if (poll.kind !== "troop" || poll.options.length !== lagetChoices.length) {
    return false
  }
  const given = new Set(poll.options.map((option) => option.trim().toLocaleLowerCase("sv")))
  return lagetChoices.every((choice) => given.has(choice.label.toLocaleLowerCase("sv")))
}

/**
 * The Läget answer an option stands for, matched as `isLaget` matches.
 * @param option The option as the poll spells it.
 * @returns The answer, or undefined for an option that is none of them.
 */
export function lagetChoiceOf(option: string): LagetChoice | undefined {
  const wanted = option.trim().toLocaleLowerCase("sv")
  return lagetChoices.find((choice) => choice.label.toLocaleLowerCase("sv") === wanted)
}

/**
 * One Läget and the unit's answer to it, if it gave one.
 */
export interface LagetDay {
  readonly answer: PollAnswer | undefined
  readonly poll: Poll
}

/**
 * The unit's Läget, one entry per Läget poll that has opened, oldest first – each with the
 * unit's answer, or none for a day it never answered.
 * @param polls Every poll the reader may see.
 * @param answers The unit's answers to every poll.
 * @returns The days, oldest first.
 */
export function lagetDays(
  polls: readonly Poll[],
  answers: readonly PollAnswer[],
): readonly LagetDay[] {
  const byPoll = new Map(answers.map((answer) => [answer.pollId, answer]))
  return polls
    .filter((poll) => isLaget(poll) && poll.state !== "upcoming")
    .toSorted((left, right) => left.opensAt.getTime() - right.opensAt.getTime())
    .map((poll) => ({ answer: byPoll.get(poll.id), poll }))
}
