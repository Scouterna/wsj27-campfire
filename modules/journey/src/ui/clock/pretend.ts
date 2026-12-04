/**
 * The localStorage key that moves the journey's clock, for development and rehearsals. The
 * value is a moment `Date` can read: `localStorage.setItem("campfire-now",
 * "2027-07-22T08:00")` in the console, and this browser's journey cards and screens stand at
 * that moment from their next read of the clock and run on from it. Removing the key returns
 * the real clock.
 */
export const pretendKey = "campfire-now"

/**
 * The stored moment the pretended clock last started from, and when on the real clock it did,
 * so a changed key starts the clock over.
 */
const anchor: { current?: { readonly at: number; readonly stored: number } } = {}

/**
 * The moment the journey reads as now – the real clock, or the pretended one running on from
 * the stored moment since it was first read. Guarded, because storage can be absent, refuse to
 * answer, or hold something that is not a moment – each reads as the real clock rather than
 * a crash.
 * @returns The moment.
 */
export function currentMoment(): Date {
  const pretended = pretendedStart()
  if (pretended === undefined) {
    return new Date()
  }
  if (anchor.current?.stored !== pretended) {
    anchor.current = { at: Date.now(), stored: pretended }
  }
  return new Date(pretended + (Date.now() - anchor.current.at))
}

/**
 * The stored moment the pretended clock starts from.
 * @returns Milliseconds since the epoch, or undefined when nothing usable is stored.
 */
function pretendedStart(): number | undefined {
  try {
    const stored = localStorage.getItem(pretendKey)
    const at = stored === null ? NaN : new Date(stored).getTime()
    return Number.isNaN(at) ? undefined : at
  } catch {
    return undefined
  }
}
