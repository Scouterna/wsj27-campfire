import {
  bodyField,
  fieldError,
  listOf,
  toDatetime,
  toText,
  type FieldError,
  type Fields,
  type Loc,
  type Validator,
} from "../pydantic.ts"
import type { PyValue } from "../python.ts"

/**
 * The request models of `poll.py`, validated as pydantic's lax mode validates them.
 */

function quoted(values: readonly string[]): string {
  const names = values.map((value) => `'${value}'`)
  return names.length === 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} or ${names.at(-1) ?? ""}`
}

/**
 * Makes the validator of a `Literal`.
 * @param values The values it allows, in declaration order, which its refusal lists them in.
 * @returns The validator.
 */
export function literal(values: readonly string[]): Validator<string> {
  return (input, loc, errors) => {
    if (typeof input === "string" && values.includes(input)) {
      return input
    }
    const expected = quoted(values)
    errors.push(
      fieldError("literal_error", loc, `Input should be ${expected}`, input, { expected }),
    )
    return ""
  }
}

// `str` with `Field(min_length=1, pattern=r"\S")`: the length is checked before the pattern.
function nonBlank(input: PyValue, loc: Loc, errors: FieldError[]): string {
  const before = errors.length
  const text = toText(input, loc, errors)
  if (errors.length > before) {
    return text
  }
  if (text === "") {
    const message = "String should have at least 1 character"
    errors.push(fieldError("string_too_short", loc, message, input, { min_length: 1 }))
  } else if (!/\S/u.test(text)) {
    const message = String.raw`String should match pattern '\S'`
    errors.push(
      fieldError("string_pattern_mismatch", loc, message, input, { pattern: String.raw`\S` }),
    )
  }
  return text
}

// `AwareDatetime`: a datetime with an offset, or a Unix timestamp, which pydantic makes in UTC.
function awareDatetime(input: PyValue, loc: Loc, errors: FieldError[]): number {
  const before = errors.length
  const value = toDatetime(input, loc, errors)
  const text = typeof input === "string" ? input : ""
  const isTimestamp = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/u.test(text)
  const hasZone = /(?:z|[+-]\d{2}:?\d{2})$/iu.test(text.slice(10))
  if (errors.length === before && !isTimestamp && !hasZone) {
    errors.push(fieldError("timezone_aware", loc, "Input should have timezone info", input))
  }
  return value
}

const truths = new Set(["1", "on", "t", "true", "y", "yes"])
const falsehoods = new Set(["0", "f", "false", "n", "no", "off"])

function isLaxTrue(input: PyValue, loc: Loc, errors: FieldError[]): boolean {
  if (typeof input === "boolean") {
    return input
  }
  if (input === 0n || input === 1n) {
    return input === 1n
  }
  if (typeof input === "string") {
    const text = input.toLowerCase()
    if (truths.has(text) || falsehoods.has(text)) {
      return truths.has(text)
    }
    const message = "Input should be a valid boolean, unable to interpret input"
    errors.push(fieldError("bool_parsing", loc, message, input))
    return false
  }
  errors.push(fieldError("bool_type", loc, "Input should be a valid boolean", input))
  return false
}

// A list with `Field(min_length=1)`, which counts the items only once they are valid.
function nonEmpty<T>(item: Validator<T>): Validator<readonly T[]> {
  const list = listOf(item)
  return (input, loc, errors) => {
    const before = errors.length
    const value = list(input, loc, errors)
    if (errors.length === before && value.length === 0) {
      const message = "List should have at least 1 item after validation, not 0"
      errors.push(
        fieldError("too_short", loc, message, input, {
          field_type: "List",
          min_length: 1,
          actual_length: 0,
        }),
      )
    }
    return value
  }
}

function nullable<T>(validate: Validator<T>): Validator<T | undefined> {
  return (input, loc, errors) => (input === undefined ? undefined : validate(input, loc, errors))
}

const pollType = literal(["troop", "individual"])
const options = nonEmpty(nonBlank)
const audience = listOf(literal(["al", "cmt"]))

function hasRepeats(values: readonly string[] | undefined): boolean {
  return values !== undefined && new Set(values).size !== values.length
}

// A `model_validator` refusal, which pydantic reports on the whole body.
function modelError(fields: Fields, message: string): FieldError {
  return fieldError("value_error", ["body"], `Value error, ${message}`, fields, {
    error: new Map(),
  })
}

/**
 * A new poll, as `PollCreate` validates it.
 */
export interface PollCreate {
  readonly audience: readonly string[]
  readonly closesAt: number
  readonly description: string
  readonly openingMessage: boolean
  readonly opensAt: number
  readonly options: readonly string[]
  readonly reminders: boolean
  readonly title: string
  readonly type: string
}

// The service's `model_validator` on `PollCreate`.
function createRefusal(created: PollCreate): string | undefined {
  if (created.closesAt <= created.opensAt) {
    return "closes_at must be after opens_at"
  }
  if (hasRepeats(created.options)) {
    return "options must not repeat"
  }
  if (hasRepeats(created.audience)) {
    return "audience must not repeat"
  }
  if (created.type === "individual" && created.audience.length === 0) {
    return "an individual poll needs an audience"
  }
  if (created.type === "troop" && created.audience.length > 0) {
    return "a troop poll has no audience"
  }
  return undefined
}

// A model that passed its fields' checks, or undefined once its own refusal is pushed.
function checked<T>(
  fields: Fields,
  errors: FieldError[],
  model: T,
  refusal: string | undefined,
): T | undefined {
  if (refusal === undefined) {
    return model
  }
  errors.push(modelError(fields, refusal))
  return undefined
}

/**
 * Validates the body of a new poll as the service's `PollCreate` model does, its own checks
 * after its fields'.
 * @param fields The body's fields.
 * @param errors Where a refusal goes.
 * @returns The poll, or undefined beside a refusal.
 */
export function pollCreate(fields: Fields, errors: FieldError[]): PollCreate | undefined {
  const before = errors.length
  const created = {
    type: bodyField(fields, "type", errors, pollType, false) ?? "troop",
    title: bodyField(fields, "title", errors, nonBlank, true) ?? "",
    description: bodyField(fields, "description", errors, toText, false) ?? "",
    opensAt: bodyField(fields, "opens_at", errors, awareDatetime, true) ?? 0,
    closesAt: bodyField(fields, "closes_at", errors, awareDatetime, true) ?? 0,
    options: bodyField(fields, "options", errors, options, true) ?? [],
    audience: bodyField(fields, "audience", errors, audience, false) ?? [],
    openingMessage: bodyField(fields, "opening_message", errors, isLaxTrue, false) ?? true,
    reminders: bodyField(fields, "reminders", errors, isLaxTrue, false) ?? true,
  }
  return errors.length > before
    ? undefined
    : checked(fields, errors, created, createRefusal(created))
}

/**
 * A change to a poll, as `PollUpdate` validates it, with every field it leaves out undefined.
 */
export type PollUpdate = {
  readonly [Key in keyof Omit<PollCreate, "type">]: PollCreate[Key] | undefined
}

/**
 * Validates the body of a change to a poll as the service's `PollUpdate` model does, where every
 * field may be left out or null.
 * @param fields The body's fields.
 * @param errors Where a refusal goes.
 * @returns The change, or undefined beside a refusal.
 */
export function pollUpdate(fields: Fields, errors: FieldError[]): PollUpdate | undefined {
  const before = errors.length
  const optional = <T>(name: string, validate: Validator<T>): T | undefined =>
    bodyField(fields, name, errors, nullable(validate), false)
  const update = {
    title: optional("title", nonBlank),
    description: optional("description", toText),
    opensAt: optional("opens_at", awareDatetime),
    closesAt: optional("closes_at", awareDatetime),
    options: optional("options", options),
    audience: optional("audience", audience),
    openingMessage: optional("opening_message", isLaxTrue),
    reminders: optional("reminders", isLaxTrue),
  }
  let refusal: string | undefined
  if (hasRepeats(update.options)) {
    refusal = "options must not repeat"
  } else if (hasRepeats(update.audience)) {
    refusal = "audience must not repeat"
  }
  return errors.length > before ? undefined : checked(fields, errors, update, refusal)
}
