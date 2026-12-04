import { isRecord, toId } from "./validation"

/**
 * One row of the leaders' listing at the name level, with only the keys this module reads.
 */
export interface LeaderDto {
  readonly member_no?: unknown
  readonly name?: unknown
}

/**
 * Every leader's name by member number. A row without a member number or a name is left
 * out, because the answer it would name says "a leader" without it.
 * @param value The listing the participants service answered with.
 * @returns The names.
 */
export function toLeaderNames(value: unknown): ReadonlyMap<string, string> {
  const names = new Map<string, string>()
  if (!Array.isArray(value)) {
    return names
  }
  for (const row of value as readonly unknown[]) {
    if (!isRecord(row)) {
      continue
    }
    const dto: LeaderDto = row
    const memberNo = toId(dto.member_no)
    const name = typeof dto.name === "string" ? dto.name.trim() : ""
    if (memberNo !== undefined && name !== "") {
      names.set(memberNo, name)
    }
  }
  return names
}
