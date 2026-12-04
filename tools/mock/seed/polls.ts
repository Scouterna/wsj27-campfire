import { persona as hoc } from "./personas/hoc.ts"
import { persona as leader1 } from "./personas/leader-1.ts"
import { persona as leader2 } from "./personas/leader-2.ts"
import { persona as unitSupport } from "./personas/unit-support.ts"

/**
 * A response as the seed gives it, before the polls service stores it.
 */
export interface SeededResponse {
  readonly comment?: string | undefined
  /**
   * When it was given, in minutes after its poll opened.
   */
  readonly minute: number
  readonly respondentMemberNo: string
  readonly status: string
  /**
   * The troop a troop poll's response is for, and undefined in an individual poll.
   */
  readonly troop?: string
}

/**
 * A poll as the seed writes it, before the polls service numbers it. Its times are hours after
 * the seed's anchor, two hours before the mock started, so a demo always finds a poll open.
 */
export interface SeededPoll {
  readonly audience: readonly string[]
  readonly closesHour: number
  readonly description: string
  readonly opensHour: number
  readonly options: readonly string[]
  readonly responses: readonly SeededResponse[]
  readonly title: string
  readonly type: "individual" | "troop"
}

/**
 * The member number of the persona who created every seeded poll.
 */
export const creatorMemberNo = unitSupport.memberNo

// Hanna Hellström, unit 1's second leader, so who answered for the troop varies.
const hanna = "1100402"

const traffic = ["Grön", "Gul", "Röd"] as const

type Answer = readonly [
  status: (typeof traffic)[number],
  memberNo: string,
  minute: number,
  comment?: string,
]

// One row a day, the oldest first and today last: unit 1's answer, then unit 2's. Unit 1 has
// not answered today, and missed two days before.
const days: readonly (readonly [unit1: Answer | undefined, unit2: Answer])[] = [
  [
    ["Grön", leader1.memberNo, 50],
    ["Grön", leader2.memberNo, 90],
  ],
  [
    ["Grön", hanna, 120],
    ["Grön", leader2.memberNo, 75],
  ],
  [
    ["Gul", leader1.memberNo, 65, "Två sjuka i patrull Örnen, vi har koll."],
    ["Grön", leader2.memberNo, 140],
  ],
  [
    ["Grön", leader1.memberNo, 210],
    ["Grön", leader2.memberNo, 60],
  ],
  [undefined, ["Gul", leader2.memberNo, 95, "Regnet har gjort tälten blöta, vi torkar i dag."]],
  [
    ["Grön", hanna, 30],
    ["Grön", leader2.memberNo, 180],
  ],
  [
    ["Röd", leader1.memberNo, 40, "Vi behöver hjälp med en scout som har hemlängtan."],
    ["Grön", leader2.memberNo, 55],
  ],
  [
    ["Gul", leader1.memberNo, 85, "Hemlängtan är bättre, men vi håller koll."],
    ["Grön", leader2.memberNo, 300],
  ],
  [
    ["Grön", leader1.memberNo, 150],
    ["Grön", leader2.memberNo, 45],
  ],
  [undefined, ["Grön", leader2.memberNo, 120]],
  [
    ["Grön", hanna, 70],
    ["Gul", leader2.memberNo, 100, "Ont i fötterna efter vandringen."],
  ],
  [
    ["Gul", leader1.memberNo, 240, "En vrickad fot, sjukvården har tittat på den."],
    ["Grön", leader2.memberNo, 80],
  ],
  [
    ["Grön", leader1.memberNo, 35],
    ["Grön", leader2.memberNo, 410],
  ],
  [undefined, ["Gul", leader2.memberNo, 60, "Lite trötta efter hajken, men det löser sig."]],
]

function response(troop: string, [status, memberNo, minute, comment]: Answer): SeededResponse {
  return { comment, minute, respondentMemberNo: memberNo, status, troop }
}

/**
 * The seeded polls, in the order they were created: the daily check-in of the last two weeks
 * and today, open now and unanswered by unit 1; an open troop poll nobody has answered; an open
 * individual poll for the leaders that leader 2 has answered and leader 1 not; a closed one for
 * leaders and the contingent management; and an upcoming troop poll.
 */
export const polls: readonly SeededPoll[] = [
  ...days.map(([unit1, unit2], index): SeededPoll => {
    const opensHour = (index - days.length + 1) * 24
    return {
      audience: [],
      closesHour: opensHour + 12,
      description: "",
      opensHour,
      options: traffic,
      responses: [...(unit1 === undefined ? [] : [response("1", unit1)]), response("2", unit2)],
      title: "Hur är läget?",
      type: "troop",
    }
  }),
  {
    audience: [],
    closesHour: 26,
    description: "",
    opensHour: 1,
    options: ["Ja", "Nej"],
    responses: [],
    title: "Har alla i avdelningen fått sina matkuponger?",
    type: "troop",
  },
  {
    audience: ["al"],
    closesHour: 10,
    description: "Vi ses i CMT-tältet.",
    opensHour: 0,
    options: ["Ja", "Nej", "Vet inte än"],
    responses: [{ minute: 30, respondentMemberNo: leader2.memberNo, status: "Ja" }],
    title: "Kommer du på ledarmötet i kväll kl. 20?",
    type: "individual",
  },
  {
    audience: ["al", "cmt"],
    closesHour: -22,
    description: "",
    opensHour: -72,
    options: ["Ja", "Nej"],
    responses: [
      { minute: 45, respondentMemberNo: leader1.memberNo, status: "Ja" },
      { minute: 180, respondentMemberNo: hoc.memberNo, status: "Nej" },
      { minute: 1500, respondentMemberNo: leader2.memberNo, status: "Ja" },
    ],
    title: "Har du fått din jamboreetröja?",
    type: "individual",
  },
  {
    audience: [],
    closesHour: 50,
    description: "",
    opensHour: 26,
    options: ["Alla", "Ungefär hälften", "Ingen"],
    responses: [],
    title: "Hur många vill följa med på utflykten till Gdańsk?",
    type: "troop",
  },
]
