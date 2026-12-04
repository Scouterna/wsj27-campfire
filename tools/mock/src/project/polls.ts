import { Hono, type Context } from "hono"

import { refuseOtherMethods, type Method } from "../fastapi.ts"
import {
  answer,
  bodyField,
  detail,
  internalError,
  invalid,
  modelOf,
  pathInteger,
  queryField,
  readBody,
  toText,
  type FieldError,
} from "../pydantic.ts"
import type { PyValue } from "../python.ts"
import { hasAnyRole, hasRole, requireAuthUser, roleSuffixes } from "./authentication.ts"
import { ServiceFailure, storable, userId } from "./case-dependencies.ts"
import type { ProjectDependencies } from "./participants.ts"
import { literal, pollCreate, pollUpdate, type PollUpdate } from "./poll-models.ts"
import {
  pollJson,
  responseJson,
  seededPollStore,
  stateOf,
  type PollRecord,
  type PollStore,
  type ResponseRecord,
} from "./poll-store.ts"

/**
 * The polls service, as `poll.py` runs it over its database: questions the contingent
 * management puts to the troops or to people, open between two moments the clock decides. The
 * messages the service sends as a poll opens, reminds, and takes a response only log there, so
 * they are left out here.
 */

const pollAdminRole = "wsj27:cmt"
const resultRole = "wsj27:cmt"
const individualResultRole = "wsj27:cmt:hoc:hoc"

/**
 * The caller, with `AuthUser.user_id` worked out only when a route asks for it, because the
 * service fails the request only then.
 */
interface Caller {
  readonly roles: readonly string[]
  readonly userId: () => bigint
}

interface Service {
  /**
   * The clock, in microseconds.
   */
  readonly now: () => number
  readonly store: PollStore
}

type Handler = (context: Context, caller: Caller, body: PyValue) => Response

function audienceRoles(record: PollRecord): string[] {
  return record.audience.map((name) => `wsj27:${name}`)
}

function canSee(caller: Caller, record: PollRecord): boolean {
  if (hasAnyRole(caller.roles, [pollAdminRole, resultRole]) || record.type === "troop") {
    return true
  }
  return hasAnyRole(caller.roles, audienceRoles(record))
}

// What FastAPI runs before a route, in its order: the body, the token, `_require_poll_admin`
// where the route asks for it, then `_require_poll_user`. A request the service would fail past
// its checks answers 500.
function guarded(
  dependencies: ProjectDependencies,
  requirement: { readonly hasBody: boolean; readonly isAdmin: boolean },
  handle: Handler,
): (context: Context) => Promise<Response> {
  return async (context) => {
    const body = requirement.hasBody ? await readBody(context) : undefined
    if (body instanceof Response) {
      return body
    }
    const user = requireAuthUser(context, dependencies.key, dependencies.now())
    if (user instanceof Response) {
      return user
    }
    if (requirement.isAdmin && !hasRole(user.roles, pollAdminRole)) {
      return detail(context, "No access to schedule polls", 403)
    }
    const isPollUser =
      hasAnyRole(user.roles, [resultRole, pollAdminRole]) ||
      roleSuffixes(user.roles, "wsj27:al").size > 0
    if (!isPollUser) {
      return detail(context, "No access to polls", 403)
    }
    try {
      return handle(context, { roles: user.roles, userId: () => userId(user) }, body)
    } catch (error) {
      if (error instanceof ServiceFailure) {
        return internalError(context)
      }
      throw error
    }
  }
}

// `_poll`: the poll the path names, or 404 for one the caller may not see. A path that is not an
// id skips the lookup, and the route's own `poll_id` is refused a second time beside it.
function solvePoll(
  { store }: Service,
  context: Context,
  caller: Caller,
): Response | { readonly errors: FieldError[]; readonly record: PollRecord | undefined } {
  const errors: FieldError[] = []
  const pollId = pathInteger(context, "pollId", "poll_id", errors)
  if (errors.length > 0) {
    pathInteger(context, "pollId", "poll_id", errors)
    return { errors, record: undefined }
  }
  storable(pollId)
  const record = store.findPoll(pollId)
  if (record === undefined || !canSee(caller, record)) {
    return detail(context, "Poll not found", 404)
  }
  return { errors, record }
}

// --- The routes ---

function createPoll(service: Service, context: Context, caller: Caller, body: PyValue): Response {
  const errors: FieldError[] = []
  const fields = modelOf(body, errors)
  const created = fields && pollCreate(fields, errors)
  if (created === undefined) {
    return invalid(context, errors)
  }
  const creatorId = caller.userId()
  const { audience: names, options: answers, title, description } = created
  storable(creatorId, title, description, answers, names)
  const record = service.store.addPoll({ ...created, createdAt: service.now(), creatorId })
  return answer(context, pollJson(record, service.now()), 201)
}

function listPolls({ now, store }: Service, context: Context, caller: Caller): Response {
  const errors: FieldError[] = []
  const state = queryField(context, "state", errors, literal(["upcoming", "open", "closed"]))
  if (errors.length > 0) {
    return invalid(context, errors)
  }
  const moment = now()
  return answer(
    context,
    store.polls
      .toSorted((left, right) => right.opensAt - left.opensAt || right.id - left.id)
      .filter((record) => canSee(caller, record))
      .filter((record) => state === undefined || stateOf(record, moment) === state)
      .map((record) => pollJson(record, moment)),
  )
}

// A route on one poll, with the route's own `poll_id` refused beside the dependency's, and the
// body read after both.
function onPoll(
  service: Service,
  context: Context,
  caller: Caller,
  readFields?: (errors: FieldError[]) => void,
): Response | PollRecord {
  const solved = solvePoll(service, context, caller)
  if (solved instanceof Response) {
    return solved
  }
  readFields?.(solved.errors)
  if (solved.record === undefined || solved.errors.length > 0) {
    return invalid(context, solved.errors)
  }
  return solved.record
}

function getPoll(service: Service, context: Context, caller: Caller): Response {
  const record = onPoll(service, context, caller)
  return record instanceof Response ? record : answer(context, pollJson(record, service.now()))
}

function isSameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right.at(index))
}

function updatePoll(service: Service, context: Context, caller: Caller, body: PyValue): Response {
  const read: { update?: PollUpdate | undefined } = {}
  const record = onPoll(service, context, caller, (errors) => {
    const fields = modelOf(body, errors)
    read.update = fields && pollUpdate(fields, errors)
  })
  if (record instanceof Response) {
    return record
  }
  const { update } = read
  // Never undefined here, because a body that was refused answered 422 above.
  if (update === undefined) {
    return invalid(context, [])
  }
  const state = stateOf(record, service.now())
  if (state === "closed") {
    return detail(context, "Poll has closed", 409)
  }
  if (record.type === "troop" && (update.audience?.length ?? 0) > 0) {
    return detail(context, "A troop poll has no audience", 422)
  }
  if (record.type === "individual" && update.audience?.length === 0) {
    return detail(context, "An individual poll needs an audience", 422)
  }
  const opensAt = update.opensAt ?? record.opensAt
  const closesAt = update.closesAt ?? record.closesAt
  const answers = update.options ?? record.options
  const names = update.audience ?? record.audience
  // Once open, it may have responses that only the options and audience it has make sense of.
  const isChanged =
    opensAt !== record.opensAt ||
    !isSameList(answers, record.options) ||
    !isSameList(names, record.audience)
  if (state === "open" && isChanged) {
    return detail(context, "Poll has opened", 409)
  }
  if (closesAt <= opensAt) {
    return detail(context, "closes_at must be after opens_at", 422)
  }
  const title = update.title ?? record.title
  const description = update.description ?? record.description
  storable(title, description, answers, names)
  Object.assign(record, {
    audience: names,
    closesAt,
    description,
    openingMessage: update.openingMessage ?? record.openingMessage,
    opensAt,
    options: answers,
    reminders: update.reminders ?? record.reminders,
    title,
  })
  return answer(context, pollJson(record, service.now()))
}

function deletePoll(service: Service, context: Context, caller: Caller): Response {
  const record = onPoll(service, context, caller)
  if (record instanceof Response) {
    return record
  }
  if (stateOf(record, service.now()) !== "upcoming") {
    return detail(context, "Poll has opened", 409)
  }
  service.store.removePoll(record)
  // eslint-disable-next-line unicorn/no-null -- a 204 has no body
  return context.body(null, 204)
}

// A troop poll's responses in troop number order, then the oldest first; an individual poll's,
// whose troop is null, only the oldest first.
function byTroop(left: ResponseRecord, right: ResponseRecord): number {
  const [leftTroop, rightTroop] = [left.troop ?? "", right.troop ?? ""]
  return (
    leftTroop.length - rightTroop.length ||
    Number(leftTroop > rightTroop) - Number(leftTroop < rightTroop) ||
    left.respondedAt - right.respondedAt ||
    left.id - right.id
  )
}

function listResponses(service: Service, context: Context, caller: Caller): Response {
  const record = onPoll(service, context, caller)
  if (record instanceof Response) {
    return record
  }
  let rows = service.store.responses.filter((row) => row.pollId === record.id).toSorted(byTroop)
  if (record.type === "troop" && !hasRole(caller.roles, resultRole)) {
    const ownTroops = roleSuffixes(caller.roles, "wsj27:al")
    rows = rows.filter((row) => row.troop !== undefined && ownTroops.has(row.troop))
  }
  const canSeeAll = (): boolean =>
    hasRole(caller.roles, individualResultRole) || caller.userId() === record.creatorId
  if (record.type === "individual" && !canSeeAll()) {
    rows = rows.filter((row) => row.respondentId === caller.userId())
  }
  return answer(
    context,
    rows.map((row) => responseJson(row)),
  )
}

function listTroopResponses({ store }: Service, context: Context, caller: Caller): Response {
  const troop = context.req.param("troop") ?? ""
  if (!(hasRole(caller.roles, resultRole) || roleSuffixes(caller.roles, "wsj27:al").has(troop))) {
    return detail(context, `Not a leader of troop ${troop}`, 403)
  }
  storable(troop)
  const pollsById = new Map(store.polls.map((record) => [record.id, record]))
  const opensAt = (row: ResponseRecord): number => pollsById.get(row.pollId)?.opensAt ?? 0
  return answer(
    context,
    store.responses
      .filter((row) => row.troop === troop)
      .toSorted(
        (left, right) =>
          opensAt(left) - opensAt(right) || left.pollId - right.pollId || left.id - right.id,
      )
      .map((row) => responseJson(row)),
  )
}

function respond(service: Service, context: Context, caller: Caller, body: PyValue): Response {
  let status = ""
  let comment = ""
  const record = onPoll(service, context, caller, (errors) => {
    const fields = modelOf(body, errors)
    status = (fields && bodyField(fields, "status", errors, toText, true)) ?? ""
    comment = (fields && bodyField(fields, "comment", errors, toText, false)) ?? ""
  })
  if (record instanceof Response) {
    return record
  }
  let troop: string | undefined
  if (record.type === "troop") {
    const troops = [...roleSuffixes(caller.roles, "wsj27:al")]
    if (troops.length === 0) {
      return detail(context, "Not a troop leader", 403)
    }
    // The service unpacks exactly one troop, and fails on more.
    if (troops.length > 1) {
      throw new ServiceFailure("more than one troop")
    }
    troop = troops[0]
  } else if (!hasAnyRole(caller.roles, audienceRoles(record))) {
    return detail(context, "Not in the poll's audience", 403)
  }
  if (stateOf(record, service.now()) !== "open") {
    return detail(context, "Poll is not open", 409)
  }
  if (!record.options.includes(status)) {
    return detail(context, "Not one of the poll's options", 422)
  }
  const respondentId = caller.userId()
  storable(respondentId, troop, status, comment)
  const row = service.store.upsertResponse(record, troop, {
    comment,
    respondedAt: service.now(),
    respondentId,
    status,
  })
  return answer(context, responseJson(row))
}

// Every path the service declares, in declaration order, with its methods in that order too,
// because the first match is what Starlette answers with.
const declared: readonly (readonly [string, readonly [Method, ...Method[]]])[] = [
  ["/polls", ["POST", "GET"]],
  ["/polls/:pollId", ["GET", "PUT", "DELETE"]],
  ["/polls/:pollId/responses", ["GET"]],
  ["/polls/troops/:troop/responses", ["GET"]],
  ["/polls/:pollId/response", ["PUT"]],
]

/**
 * Builds `/polls` and everything beneath it over a store of its own, seeded relative to the
 * clock as the app is built, so a demo always has an open poll and a test's writes stay in its
 * app.
 * @param dependencies The auth service's key and the clock that dates what is written.
 * @returns The routes, ready to be mounted at the project API's root.
 */
export function pollRoutes(dependencies: ProjectDependencies): Hono {
  const service: Service = {
    now: () => dependencies.now() * 1000,
    store: seededPollStore(dependencies.now()),
  }
  const user = { hasBody: false, isAdmin: false }
  const admin = { hasBody: false, isAdmin: true }
  const route = (
    requirement: typeof user,
    handle: Handler,
  ): ((context: Context) => Promise<Response>) => guarded(dependencies, requirement, handle)

  const router = new Hono()
  router.post(
    "/polls",
    route({ ...admin, hasBody: true }, (context, caller, body) =>
      createPoll(service, context, caller, body),
    ),
  )
  router.get(
    "/polls",
    route(user, (context, caller) => listPolls(service, context, caller)),
  )
  router.get(
    "/polls/:pollId",
    route(user, (context, caller) => getPoll(service, context, caller)),
  )
  router.put(
    "/polls/:pollId",
    route({ ...admin, hasBody: true }, (context, caller, body) =>
      updatePoll(service, context, caller, body),
    ),
  )
  router.delete(
    "/polls/:pollId",
    route(admin, (context, caller) => deletePoll(service, context, caller)),
  )
  router.get(
    "/polls/:pollId/responses",
    route(user, (context, caller) => listResponses(service, context, caller)),
  )
  router.get(
    "/polls/troops/:troop/responses",
    route(user, (context, caller) => listTroopResponses(service, context, caller)),
  )
  router.put(
    "/polls/:pollId/response",
    route({ ...user, hasBody: true }, (context, caller, body) =>
      respond(service, context, caller, body),
    ),
  )
  for (const [path, allowed] of declared) {
    refuseOtherMethods(router, path, allowed)
  }
  return router
}
