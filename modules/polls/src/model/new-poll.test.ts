import { describe, expect, it } from "vitest"

import {
  maxRepeats,
  messageTimes,
  pollCount,
  pollsOf,
  presetOptions,
  problemOf,
  type PollDraft,
} from "./new-poll"

const draft: PollDraft = {
  audience: [],
  closesAt: new Date(2027, 7, 1, 12, 0),
  description: " Hur är läget? ",
  kind: "troop",
  openingMessage: true,
  opensAt: new Date(2027, 7, 1, 7, 0),
  options: presetOptions("laget"),
  reminders: true,
  repeatUntil: undefined,
  title: " Läget ",
}

describe("problemOf", () => {
  it("finds nothing wrong with a whole draft", () => {
    expect(problemOf(draft)).toBeUndefined()
  })

  it("names the first problem in the order the form asks", () => {
    expect(problemOf({ ...draft, title: "  " })).toBe("Frågan behöver en rubrik.")
    expect(problemOf({ ...draft, kind: "individual" })).toBe("Välj vilka som ska svara.")
    expect(problemOf({ ...draft, options: ["", " "] })).toBe("Frågan behöver minst ett svar.")
    expect(problemOf({ ...draft, options: ["Ja", " Ja"] })).toBe("Två svar är likadana.")
    expect(problemOf({ ...draft, opensAt: undefined })).toBe("Ange när frågan öppnar och stänger.")
    expect(problemOf({ ...draft, closesAt: new Date(2027, 7, 1, 7, 0) })).toBe(
      "Frågan måste stänga efter att den öppnar.",
    )
    expect(problemOf({ ...draft, repeatUntil: new Date(2027, 6, 31, 12, 0) })).toBe(
      "Sista dagen kan inte vara före den första.",
    )
  })
})

describe("pollsOf", () => {
  it("makes one poll, trimmed, with no audience for a troop poll", () => {
    const [poll, ...rest] = pollsOf({ ...draft, audience: ["al"] })
    expect(rest).toHaveLength(0)
    expect(poll).toMatchObject({
      audience: [],
      description: "Hur är läget?",
      options: ["Grön", "Gul", "Röd"],
      title: "Läget",
    })
  })

  it("leaves the empty answers out", () => {
    expect(pollsOf({ ...draft, options: ["Ja", " ", "Nej"] }).at(0)?.options).toEqual(["Ja", "Nej"])
  })

  it("makes one poll a day to the last day, each with the same clock times", () => {
    const polls = pollsOf({ ...draft, repeatUntil: new Date(2027, 7, 4, 12, 0) })
    expect(polls.map((poll) => [poll.opensAt.getDate(), poll.opensAt.getHours()])).toEqual([
      [1, 7],
      [2, 7],
      [3, 7],
      [4, 7],
    ])
    expect(polls.at(-1)?.closesAt).toEqual(new Date(2027, 7, 4, 12, 0))
  })

  it("makes nothing from a draft with a problem", () => {
    expect(pollsOf({ ...draft, title: "" })).toEqual([])
  })
})

describe("pollCount", () => {
  it("counts one for a poll that opens once", () => {
    expect(pollCount(draft)).toBe(1)
  })

  it("stops at the most one draft may make", () => {
    expect(pollCount({ ...draft, repeatUntil: new Date(2028, 0, 1, 12, 0) })).toBe(maxRepeats)
  })
})

describe("messageTimes", () => {
  it("writes as the poll opens, halfway, and at 95 % of the window", () => {
    const opens = new Date(2027, 7, 1, 7, 0)
    const times = messageTimes(opens, new Date(2027, 7, 1, 12, 0))
    expect(times.opening).toEqual(opens)
    expect(times.halfway).toEqual(new Date(2027, 7, 1, 9, 30))
    expect(times.last).toEqual(new Date(2027, 7, 1, 11, 45))
  })
})
