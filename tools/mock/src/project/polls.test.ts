import { describe, expect, it } from "vitest"

import { creatorMemberNo } from "../../seed/polls.ts"
import { createApp } from "../app.ts"
import { mintAccessToken } from "../auth/tokens.ts"
import { generateSigningKey } from "../keys.ts"
import { Browser, origin, signIn } from "../testing/browser.ts"
import { clock, type Clock } from "../testing/clock.ts"

const key = generateSigningKey()

interface Mock {
  readonly app: ReturnType<typeof createApp>
  readonly time: Clock
  /**
   * The unit support persona's access token, who created every seeded poll.
   */
  readonly token: string
}

interface WirePoll {
  readonly audience: string[]
  readonly closes_at: string
  readonly description: string
  readonly id: number
  readonly opening_message: boolean
  readonly opens_at: string
  readonly options: string[]
  readonly reminders: boolean
  readonly state: string
  readonly title: string
}

interface WireResponse {
  readonly comment: string
  readonly poll_id: number
  readonly respondent_id: number
  readonly status: string
  readonly troop: string | null
}

// The seeded polls by id: the daily check-ins from 1 to today's at 14, then the open troop poll
// nobody has answered, the open individual poll for the leaders, the closed one for the leaders
// and the management, and the upcoming troop poll.
const today = 14
const openTroop = 15
const openIndividual = 16
const closedIndividual = 17
const upcomingTroop = 18

const leader1 = "1100101"
const leader2 = "1100201"
const hanna = "1100402"

const minute = 60_000

// Every test starts its own mock, so the polls it writes are its own.
async function start(): Promise<Mock> {
  const time = clock()
  const app = createApp({ key, now: time.now })
  return { app, time, token: await tokenFor({ app, time, token: "" }, "unit-support@wsj.se") }
}

async function tokenFor(mock: Mock, email: string): Promise<string> {
  const browser = new Browser(mock.app, mock.time.now)
  await signIn(browser, email)
  return browser.cookie("wsj27-auth_access-token") ?? ""
}

// A token for someone no persona is, with exactly these roles.
function minted(mock: Mock, roles: readonly string[], memberNo: string): string {
  return mintAccessToken({}, roles, memberNo, key, mock.time.now()).token
}

// Sends as the unit support persona unless told otherwise; false sends no token.
async function send(
  mock: Mock,
  method: string,
  path: string,
  body?: string,
  token: string | false = mock.token,
): Promise<Response> {
  const headers = new Headers()
  if (typeof token === "string") {
    headers.set("Cookie", `wsj27-auth_access-token=${token}`)
  }
  const init: RequestInit = { headers, method }
  if (body !== undefined) {
    headers.set("Content-Type", "application/json")
    init.body = body
  }
  return mock.app.request(`${origin}/api/project${path}`, init)
}

async function get(mock: Mock, path: string, token = mock.token): Promise<Response> {
  return send(mock, "GET", path, undefined, token)
}

async function post(mock: Mock, body: unknown, token = mock.token): Promise<Response> {
  return send(mock, "POST", "/polls", JSON.stringify(body), token)
}

async function put(mock: Mock, path: string, body: unknown, token = mock.token): Promise<Response> {
  return send(mock, "PUT", path, JSON.stringify(body), token)
}

async function statusOf(sending: Promise<Response>): Promise<number> {
  const response = await sending
  return response.status
}

async function json<T>(response: Response, status = 200): Promise<T> {
  expect(response.status).toBe(status)
  return (await response.json()) as T
}

async function listedIds(mock: Mock, query = "", token = mock.token): Promise<number[]> {
  const polls = await json<WirePoll[]>(await get(mock, `/polls${query}`, token))
  return polls.map((poll) => poll.id)
}

async function responsesTo(mock: Mock, id: number, token = mock.token): Promise<WireResponse[]> {
  return json<WireResponse[]>(await get(mock, `/polls/${String(id)}/responses`, token))
}

// The answer to a refusal the service raises itself, as an `HTTPException`.
function refusal(message: string): string {
  return JSON.stringify({ detail: message })
}

// A poll that passes every check, opening in an hour and closing a day later.
const valid = {
  closes_at: "2027-07-31T09:00:00Z",
  opens_at: "2027-07-30T09:00:00Z",
  options: ["Ja", "Nej"],
  title: "Har ni vatten?",
}

async function create(mock: Mock, fields: object = {}): Promise<WirePoll> {
  return json<WirePoll>(await post(mock, { ...valid, ...fields }), 201)
}

describe("who reaches the polls", () => {
  it("refuses someone with no project role before asking about polls", async () => {
    const mock = await start()
    const outsider = await tokenFor(mock, "outsider@wsj.se")
    const response = await get(mock, "/polls", outsider)

    expect(response.status).toBe(403)
    expect(await response.text()).toBe(refusal("No suitable roles"))
  })

  it("refuses someone with a project role but no leader or management role", async () => {
    const mock = await start()
    const token = minted(mock, ["wsj27:legacy-access:Intern information"], "1300035")
    const response = await get(mock, "/polls", token)

    expect(response.status).toBe(403)
    expect(await response.text()).toBe(refusal("No access to polls"))
  })

  it("refuses a leader everything only the management may do", async () => {
    const mock = await start()
    const leader = await tokenFor(mock, "leader-1@wsj.se")
    const refusals = [
      await post(mock, valid, leader),
      await put(mock, `/polls/${String(upcomingTroop)}`, { title: "x" }, leader),
      await send(mock, "DELETE", `/polls/${String(upcomingTroop)}`, undefined, leader),
    ]

    for (const response of refusals) {
      expect(response.status).toBe(403)
      expect(await response.text()).toBe(refusal("No access to schedule polls"))
    }
  })

  it("refuses a request with no token", async () => {
    const mock = await start()

    expect(await statusOf(send(mock, "GET", "/polls", undefined, false))).toBe(401)
  })

  it("reads the body before the token", async () => {
    const mock = await start()
    const response = await send(mock, "POST", "/polls", "{", false)

    expect(response.status).toBe(422)
  })

  it("answers 405 to a method the path does not declare", async () => {
    const mock = await start()
    const response = await send(mock, "PATCH", "/polls")

    expect(response.status).toBe(405)
    expect(await response.text()).toBe(refusal("Method Not Allowed"))
  })
})

describe("listing the polls", () => {
  it("sends the latest to open first, and the newest of those that open together", async () => {
    const mock = await start()
    const days = Array.from({ length: 10 }, (_, index) => 10 - index)

    expect(await listedIds(mock)).toEqual([
      upcomingTroop,
      openTroop,
      openIndividual,
      today,
      13,
      12,
      closedIndividual,
      11,
      ...days,
    ])
  })

  it.each([
    ["upcoming", [upcomingTroop]],
    ["open", [openTroop, openIndividual, today]],
  ])("filters the polls that are %s", async (state, expected) => {
    const mock = await start()

    expect(await listedIds(mock, `?state=${state}`)).toEqual(expected)
  })

  it("filters the closed polls, and takes the last of a repeated filter", async () => {
    const mock = await start()
    const closed = await listedIds(mock, "?state=open&state=closed")

    expect(closed).toHaveLength(14)
    expect(closed).toContain(closedIndividual)
  })

  it("refuses a state that is not one", async () => {
    const mock = await start()
    const response = await get(mock, "/polls?state=x")

    expect(response.status).toBe(422)
    expect(await response.text()).toBe(
      `{"detail":[{"type":"literal_error","loc":["query","state"],"msg":"Input should be 'upcoming', 'open' or 'closed'","input":"x","ctx":{"expected":"'upcoming', 'open' or 'closed'"}}]}`,
    )
  })

  it("hides an individual poll from a leader outside its audience", async () => {
    const mock = await start()
    const poll = await create(mock, { audience: ["cmt"], type: "individual" })
    const leader = await tokenFor(mock, "leader-1@wsj.se")

    expect(await listedIds(mock, "", leader)).not.toContain(poll.id)
    expect(await listedIds(mock)).toContain(poll.id)
    const response = await get(mock, `/polls/${String(poll.id)}`, leader)
    expect(response.status).toBe(404)
    expect(await response.text()).toBe(refusal("Poll not found"))
  })
})

describe("reading a poll", () => {
  it("sends the poll as the service's model does", async () => {
    const mock = await start()
    const response = await get(mock, `/polls/${String(openTroop)}`)

    expect(response.status).toBe(200)
    expect(await response.text()).toBe(
      `{"id":15,"created_at":"2027-07-29T07:00:00Z","creator_id":${creatorMemberNo},"type":"troop","title":"Har alla i avdelningen fått sina matkuponger?","description":"","opens_at":"2027-07-30T07:00:00Z","closes_at":"2027-07-31T08:00:00Z","options":["Ja","Nej"],"audience":[],"opening_message":true,"reminders":true,"state":"open"}`,
    )
  })

  it("answers 404 for a poll that does not exist", async () => {
    const mock = await start()
    const response = await get(mock, "/polls/99")

    expect(response.status).toBe(404)
    expect(await response.text()).toBe(refusal("Poll not found"))
  })

  it("refuses an id that is not an integer for the dependency and the route both", async () => {
    const mock = await start()
    const response = await get(mock, "/polls/abc")

    expect(response.status).toBe(422)
    const refused = `{"type":"int_parsing","loc":["path","poll_id"],"msg":"Input should be a valid integer, unable to parse string as an integer","input":"abc"}`
    expect(await response.text()).toBe(`{"detail":[${refused},${refused}]}`)
  })

  it("fails on an id the database cannot hold", async () => {
    const mock = await start()
    const response = await get(mock, "/polls/9223372036854775808")

    expect(response.status).toBe(500)
    expect(await response.text()).toBe("Internal Server Error")
  })
})

describe("creating a poll", () => {
  it("stores a troop poll with the defaults the model fills in", async () => {
    const mock = await start()
    const response = await post(mock, valid)

    expect(response.status).toBe(201)
    expect(await response.text()).toBe(
      `{"id":19,"created_at":"2027-07-30T08:00:00Z","creator_id":${creatorMemberNo},"type":"troop","title":"Har ni vatten?","description":"","opens_at":"2027-07-30T09:00:00Z","closes_at":"2027-07-31T09:00:00Z","options":["Ja","Nej"],"audience":[],"opening_message":true,"reminders":true,"state":"upcoming"}`,
    )
  })

  it("reads an offset, a fraction of a second, and a Unix timestamp", async () => {
    const mock = await start()
    const poll = await create(mock, {
      closes_at: "1880000000",
      opens_at: "2027-07-30T09:59:59.25+02:00",
    })

    expect(poll.opens_at).toBe("2027-07-30T07:59:59.250000Z")
    expect(poll.closes_at).toBe("2029-07-29T06:13:20Z")
    expect(poll.state).toBe("open")
  })

  it.each([
    [true, "no", true, false],
    [1, 0, true, false],
    ["ON", "f", true, false],
  ])("reads %j and %j as booleans", async (opening, reminders, isOpening, isReminding) => {
    const mock = await start()
    const poll = await create(mock, { opening_message: opening, reminders })

    expect(poll.opening_message).toBe(isOpening)
    expect(poll.reminders).toBe(isReminding)
  })

  it("stores an individual poll for its audience", async () => {
    const mock = await start()
    const poll = await create(mock, {
      audience: ["al", "cmt"],
      description: "Svara senast i kväll.",
      type: "individual",
    })

    expect(poll.audience).toEqual(["al", "cmt"])
    expect(poll.description).toBe("Svara senast i kväll.")
  })

  it("refuses every field that is wrong, in the model's order", async () => {
    const mock = await start()
    const response = await post(mock, {
      audience: ["x"],
      closes_at: "2027-07-31T09:00:00",
      description: 1,
      opening_message: "maybe",
      opens_at: "nope",
      options: [""],
      reminders: [],
      title: " ",
      type: "x",
    })

    expect(response.status).toBe(422)
    expect(await response.text()).toBe(
      `{"detail":[${[
        `{"type":"literal_error","loc":["body","type"],"msg":"Input should be 'troop' or 'individual'","input":"x","ctx":{"expected":"'troop' or 'individual'"}}`,
        String.raw`{"type":"string_pattern_mismatch","loc":["body","title"],"msg":"String should match pattern '\\S'","input":" ","ctx":{"pattern":"\\S"}}`,
        `{"type":"string_type","loc":["body","description"],"msg":"Input should be a valid string","input":1}`,
        `{"type":"datetime_from_date_parsing","loc":["body","opens_at"],"msg":"Input should be a valid datetime or date, input is too short","input":"nope","ctx":{"error":"input is too short"}}`,
        `{"type":"timezone_aware","loc":["body","closes_at"],"msg":"Input should have timezone info","input":"2027-07-31T09:00:00"}`,
        `{"type":"string_too_short","loc":["body","options",0],"msg":"String should have at least 1 character","input":"","ctx":{"min_length":1}}`,
        `{"type":"literal_error","loc":["body","audience",0],"msg":"Input should be 'al' or 'cmt'","input":"x","ctx":{"expected":"'al' or 'cmt'"}}`,
        `{"type":"bool_parsing","loc":["body","opening_message"],"msg":"Input should be a valid boolean, unable to interpret input","input":"maybe"}`,
        `{"type":"bool_type","loc":["body","reminders"],"msg":"Input should be a valid boolean","input":[]}`,
      ].join(",")}]}`,
    )
  })

  it("refuses a title that is not text, and a list of no options", async () => {
    const mock = await start()
    const response = await post(mock, { ...valid, options: [], title: 1 })

    expect(response.status).toBe(422)
    expect(await response.text()).toBe(
      `{"detail":[{"type":"string_type","loc":["body","title"],"msg":"Input should be a valid string","input":1},{"type":"too_short","loc":["body","options"],"msg":"List should have at least 1 item after validation, not 0","input":[],"ctx":{"field_type":"List","min_length":1,"actual_length":0}}]}`,
    )
  })

  it("names every required field that is missing", async () => {
    const mock = await start()
    const response = await post(mock, {})

    expect(response.status).toBe(422)
    expect(await response.text()).toBe(
      `{"detail":[${["title", "opens_at", "closes_at", "options"]
        .map(
          (name) => `{"type":"missing","loc":["body","${name}"],"msg":"Field required","input":{}}`,
        )
        .join(",")}]}`,
    )
  })

  it("refuses a body that is not an object", async () => {
    const mock = await start()
    const response = await post(mock, [])

    expect(response.status).toBe(422)
    expect(await response.text()).toBe(
      `{"detail":[{"type":"model_attributes_type","loc":["body"],"msg":"Input should be a valid dictionary or object to extract fields from","input":[]}]}`,
    )
  })

  it.each([
    [{ closes_at: valid.opens_at }, "closes_at must be after opens_at"],
    [{ options: ["Ja", "Ja"] }, "options must not repeat"],
    [{ audience: ["al", "al"], type: "individual" }, "audience must not repeat"],
    [{ type: "individual" }, "an individual poll needs an audience"],
    [{ audience: ["al"] }, "a troop poll has no audience"],
  ])("refuses %j on the whole body", async (fields, message) => {
    const mock = await start()
    const body = { ...valid, ...fields }
    const response = await post(mock, body)

    expect(response.status).toBe(422)
    expect(await response.json()).toEqual({
      detail: [
        {
          ctx: { error: {} },
          input: body,
          loc: ["body"],
          msg: `Value error, ${message}`,
          type: "value_error",
        },
      ],
    })
  })

  it("fails for a creator whose member number is not a number", async () => {
    const mock = await start()
    const token = minted(mock, ["wsj27:cmt"], "x")
    const response = await post(mock, valid, token)

    expect(response.status).toBe(500)
    expect(await response.text()).toBe("Internal Server Error")
  })

  it("fails on text the database cannot hold, and stores nothing", async () => {
    const mock = await start()
    const response = await post(mock, { ...valid, title: "a\u{0}b" })

    expect(response.status).toBe(500)
    expect(await listedIds(mock)).toHaveLength(18)
  })
})

describe("changing a poll", () => {
  it("refuses a poll that has closed", async () => {
    const mock = await start()
    const response = await put(mock, `/polls/${String(closedIndividual)}`, { title: "Ny" })

    expect(response.status).toBe(409)
    expect(await response.text()).toBe(refusal("Poll has closed"))
  })

  it("changes what an open poll's responses do not depend on", async () => {
    const mock = await start()
    const poll = await json<WirePoll>(
      await put(mock, `/polls/${String(openTroop)}`, {
        closes_at: "2027-08-01T08:00:00Z",
        description: "Fråga kassören.",
        opening_message: false,
        options: ["Ja", "Nej"],
        reminders: "off",
        title: "Matkuponger?",
      }),
    )

    expect(poll).toMatchObject({
      closes_at: "2027-08-01T08:00:00Z",
      description: "Fråga kassören.",
      opening_message: false,
      opens_at: "2027-07-30T07:00:00Z",
      options: ["Ja", "Nej"],
      reminders: false,
      title: "Matkuponger?",
    })
    const read = await get(mock, `/polls/${String(openTroop)}`)
    expect(await json<WirePoll>(read)).toEqual(poll)
  })

  it("leaves out what the body sends as null", async () => {
    const mock = await start()
    // eslint-disable-next-line unicorn/no-null -- the service's model takes null for left out
    const body = { closes_at: null, options: null, title: null }
    const poll = await json<WirePoll>(await put(mock, `/polls/${String(openTroop)}`, body))

    expect(poll.title).toBe("Har alla i avdelningen fått sina matkuponger?")
  })

  it.each([
    [{ opens_at: "2027-07-30T07:30:00Z" }],
    [{ options: ["Ja", "Nej", "Kanske"] }],
    [{ options: ["Nej", "Ja"] }],
  ])("refuses %j once the poll has opened", async (body) => {
    const mock = await start()
    const response = await put(mock, `/polls/${String(openTroop)}`, body)

    expect(response.status).toBe(409)
    expect(await response.text()).toBe(refusal("Poll has opened"))
  })

  it("refuses an audience on a troop poll", async () => {
    const mock = await start()
    const response = await put(mock, `/polls/${String(upcomingTroop)}`, { audience: ["al"] })

    expect(response.status).toBe(422)
    expect(await response.text()).toBe(refusal("A troop poll has no audience"))
  })

  it("refuses to take an individual poll's audience away", async () => {
    const mock = await start()
    const response = await put(mock, `/polls/${String(openIndividual)}`, { audience: [] })

    expect(response.status).toBe(422)
    expect(await response.text()).toBe(refusal("An individual poll needs an audience"))
  })

  it("refuses to change an open individual poll's audience", async () => {
    const mock = await start()
    const response = await put(mock, `/polls/${String(openIndividual)}`, { audience: ["cmt"] })

    expect(response.status).toBe(409)
    expect(await response.text()).toBe(refusal("Poll has opened"))
  })

  it("changes anything on a poll that has not opened", async () => {
    const mock = await start()
    const created = await create(mock, { audience: ["al"], type: "individual" })
    const poll = await json<WirePoll>(
      await put(mock, `/polls/${String(created.id)}`, {
        audience: ["cmt"],
        opens_at: "2027-07-30T12:00:00Z",
        options: ["A", "B", "C"],
      }),
    )

    expect(poll).toMatchObject({
      audience: ["cmt"],
      opens_at: "2027-07-30T12:00:00Z",
      options: ["A", "B", "C"],
      state: "upcoming",
    })
  })

  it("refuses a poll that would close before it opens", async () => {
    const mock = await start()
    const path = `/polls/${String(upcomingTroop)}`
    const response = await put(mock, path, { opens_at: "2027-08-02T00:00:00Z" })

    expect(response.status).toBe(422)
    expect(await response.text()).toBe(refusal("closes_at must be after opens_at"))
  })

  it("refuses what the model refuses, beside the fields' own refusals", async () => {
    const mock = await start()
    const path = `/polls/${String(upcomingTroop)}`
    const fields = await put(mock, path, { options: [1], title: "" })
    const repeated = await put(mock, path, { options: ["A", "A"] })
    const audience = await put(mock, path, { audience: ["al", "al"] })

    expect(fields.status).toBe(422)
    expect(await fields.text()).toBe(
      `{"detail":[{"type":"string_too_short","loc":["body","title"],"msg":"String should have at least 1 character","input":"","ctx":{"min_length":1}},{"type":"string_type","loc":["body","options",0],"msg":"Input should be a valid string","input":1}]}`,
    )
    expect(await json<{ detail: { msg: string }[] }>(repeated, 422)).toMatchObject({
      detail: [{ msg: "Value error, options must not repeat" }],
    })
    expect(await json<{ detail: { msg: string }[] }>(audience, 422)).toMatchObject({
      detail: [{ msg: "Value error, audience must not repeat" }],
    })
  })

  it("refuses the path and the body together", async () => {
    const mock = await start()
    const response = await put(mock, "/polls/abc", [])

    expect(await json<{ detail: { loc: string[] }[] }>(response, 422)).toMatchObject({
      detail: [{ loc: ["path", "poll_id"] }, { loc: ["path", "poll_id"] }, { loc: ["body"] }],
    })
  })

  it("answers 404 before reading the body for a poll that does not exist", async () => {
    const mock = await start()
    const response = await put(mock, "/polls/99", [])

    expect(response.status).toBe(404)
  })
})

describe("removing a poll", () => {
  it("removes a poll that has not opened, and never gives its id again", async () => {
    const mock = await start()
    const path = `/polls/${String(upcomingTroop)}`
    const response = await send(mock, "DELETE", path)

    expect(response.status).toBe(204)
    expect(await response.text()).toBe("")
    expect(await statusOf(get(mock, path))).toBe(404)
    const next = await create(mock)
    expect(next.id).toBe(19)
  })

  it("refuses a poll that has opened", async () => {
    const mock = await start()
    const response = await send(mock, "DELETE", `/polls/${String(openTroop)}`)

    expect(response.status).toBe(409)
    expect(await response.text()).toBe(refusal("Poll has opened"))
  })

  it("answers 404 for a poll that does not exist", async () => {
    const mock = await start()

    expect(await statusOf(send(mock, "DELETE", "/polls/99"))).toBe(404)
  })
})

describe("a poll's responses", () => {
  it("sends a troop poll's responses as the service's model does", async () => {
    const mock = await start()
    const response = await get(mock, `/polls/${String(today)}/responses`)

    expect(response.status).toBe(200)
    expect(await response.text()).toBe(
      `[{"poll_id":14,"troop":"2","status":"Gul","comment":"Lite trötta efter hajken, men det löser sig.","respondent_id":${leader2},"responded_at":"2027-07-30T07:00:00Z"}]`,
    )
  })

  it("sends a troop poll's responses in troop order to the management", async () => {
    const mock = await start()
    const rows = await responsesTo(mock, 13)

    expect(rows.map((row) => row.troop)).toEqual(["1", "2"])
  })

  it("sends a leader only their own troop's response", async () => {
    const mock = await start()
    const leader = await tokenFor(mock, "leader-1@wsj.se")
    const rows = await responsesTo(mock, 13, leader)

    expect(rows.map((row) => row.troop)).toEqual(["1"])
  })

  it.each([
    ["hoc@wsj.se", [leader1, "1200401", leader2]],
    ["unit-support@wsj.se", [leader1, "1200401", leader2]],
    ["leader-1@wsj.se", [leader1]],
    ["cmt@wsj.se", []],
  ])("sends %s the individual responses they may read", async (email, expected) => {
    const mock = await start()
    const token = await tokenFor(mock, email)
    const rows = await responsesTo(mock, closedIndividual, token)

    expect(rows.map((row) => String(row.respondent_id))).toEqual(expected)
    expect(rows.every((row) => row.troop === null)).toBe(true)
  })

  it("answers 404 for a poll the caller may not see", async () => {
    const mock = await start()
    const poll = await create(mock, { audience: ["cmt"], type: "individual" })
    const leader = await tokenFor(mock, "leader-1@wsj.se")
    const response = await get(mock, `/polls/${String(poll.id)}/responses`, leader)

    expect(response.status).toBe(404)
  })
})

describe("a troop's responses", () => {
  it("sends a leader their troop's responses, the earliest poll first", async () => {
    const mock = await start()
    const leader = await tokenFor(mock, "leader-1@wsj.se")
    const rows = await json<WireResponse[]>(await get(mock, "/polls/troops/1/responses", leader))

    expect(rows.map((row) => row.poll_id)).toEqual([1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13])
    expect(rows.every((row) => row.troop === "1")).toBe(true)
  })

  it("sends the management any troop's", async () => {
    const mock = await start()
    const rows = await json<WireResponse[]>(await get(mock, "/polls/troops/2/responses"))

    expect(rows).toHaveLength(14)
  })

  it("refuses a leader another troop's", async () => {
    const mock = await start()
    const leader = await tokenFor(mock, "leader-2@wsj.se")
    const response = await get(mock, "/polls/troops/1/responses", leader)

    expect(response.status).toBe(403)
    expect(await response.text()).toBe(refusal("Not a leader of troop 1"))
  })

  it("fails on a troop the database cannot hold", async () => {
    const mock = await start()

    expect(await statusOf(get(mock, "/polls/troops/%00/responses"))).toBe(500)
  })
})

describe("answering a poll", () => {
  it("stores the troop's answer, and replaces it with the next one from any of its leaders", async () => {
    const mock = await start()
    const leader = await tokenFor(mock, "leader-1@wsj.se")
    const path = `/polls/${String(openTroop)}/response`
    const first = await put(mock, path, { status: "Ja" }, leader)

    expect(first.status).toBe(200)
    expect(await first.text()).toBe(
      `{"poll_id":15,"troop":"1","status":"Ja","comment":"","respondent_id":${leader1},"responded_at":"2027-07-30T08:00:00Z"}`,
    )

    mock.time.advance(minute)
    const second = minted(mock, ["wsj27:al:1"], hanna)
    await json(await put(mock, path, { comment: "Två saknas.", status: "Nej" }, second))

    expect(await responsesTo(mock, openTroop)).toMatchObject([
      {
        comment: "Två saknas.",
        respondent_id: Number(hanna),
        responded_at: "2027-07-30T08:01:00Z",
        status: "Nej",
        troop: "1",
      },
    ])
  })

  it("stores each person's own answer to an individual poll, and replaces only theirs", async () => {
    const mock = await start()
    const leader = await tokenFor(mock, "leader-1@wsj.se")
    const path = `/polls/${String(openIndividual)}/response`
    await json(await put(mock, path, { status: "Nej" }, leader))
    await json(await put(mock, path, { status: "Ja" }, leader))

    expect(await responsesTo(mock, openIndividual)).toMatchObject([
      { respondent_id: Number(leader2), status: "Ja" },
      { respondent_id: Number(leader1), status: "Ja" },
    ])
    expect(await responsesTo(mock, openIndividual, leader)).toHaveLength(1)
  })

  it.each([
    [upcomingTroop, "upcoming"],
    [13, "closed"],
  ])("refuses poll %i, which is %s", async (id) => {
    const mock = await start()
    const leader = await tokenFor(mock, "leader-1@wsj.se")
    const response = await put(mock, `/polls/${String(id)}/response`, { status: "Ja" }, leader)

    expect(response.status).toBe(409)
    expect(await response.text()).toBe(refusal("Poll is not open"))
  })

  it("refuses an answer that is not one of the options", async () => {
    const mock = await start()
    const leader = await tokenFor(mock, "leader-1@wsj.se")
    const path = `/polls/${String(openTroop)}/response`
    const response = await put(mock, path, { status: "Kanske" }, leader)

    expect(response.status).toBe(422)
    expect(await response.text()).toBe(refusal("Not one of the poll's options"))
  })

  it("refuses someone who leads no troop a troop poll", async () => {
    const mock = await start()
    const response = await put(mock, `/polls/${String(openTroop)}/response`, { status: "Ja" })

    expect(response.status).toBe(403)
    expect(await response.text()).toBe(refusal("Not a troop leader"))
  })

  it("fails for a leader of more than one troop", async () => {
    const mock = await start()
    const token = minted(mock, ["wsj27:al:1", "wsj27:al:2"], leader1)
    const response = await put(
      mock,
      `/polls/${String(openTroop)}/response`,
      { status: "Ja" },
      token,
    )

    expect(response.status).toBe(500)
  })

  it("refuses someone outside an individual poll's audience", async () => {
    const mock = await start()
    const hoc = await tokenFor(mock, "hoc@wsj.se")
    const path = `/polls/${String(openIndividual)}/response`
    const response = await put(mock, path, { status: "Ja" }, hoc)

    expect(response.status).toBe(403)
    expect(await response.text()).toBe(refusal("Not in the poll's audience"))
  })

  it("refuses an answer with no status, or a comment that is not text", async () => {
    const mock = await start()
    const leader = await tokenFor(mock, "leader-1@wsj.se")
    const response = await put(mock, `/polls/${String(openTroop)}/response`, { comment: 1 }, leader)

    expect(response.status).toBe(422)
    expect(await response.text()).toBe(
      `{"detail":[{"type":"missing","loc":["body","status"],"msg":"Field required","input":{"comment":1}},{"type":"string_type","loc":["body","comment"],"msg":"Input should be a valid string","input":1}]}`,
    )
  })
})
