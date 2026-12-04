import { useEffect, useState } from "react"

/**
 * The time now, read again every minute, so wording that follows the clock moves on while
 * the screen stays open.
 * @returns The moment, at most a minute old.
 */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date())
    }, 60_000)
    return () => {
      clearInterval(timer)
    }
  }, [])
  return now
}

const clock = new Intl.DateTimeFormat("sv-SE", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Stockholm",
})

const day = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  month: "long",
  timeZone: "Europe/Stockholm",
  weekday: "long",
})

/**
 * A moment as the clock on the wall reads it in camp, which keeps Swedish time – "18:00".
 * @param moment The moment.
 * @returns The time of day.
 */
export function formatClock(moment: Date): string {
  return clock.format(moment)
}

/**
 * A moment as a day and a time – "torsdag 5 december kl. 18:00".
 * @param moment The moment.
 * @returns The day and the time.
 */
export function formatDayAndClock(moment: Date): string {
  return `${day.format(moment)} kl. ${clock.format(moment)}`
}

const longDay = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  month: "long",
  timeZone: "Europe/Stockholm",
  weekday: "long",
})

const dayOfMonth = new Intl.DateTimeFormat("sv-SE", {
  day: "numeric",
  timeZone: "Europe/Stockholm",
})

const weekdayInitial = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  weekday: "narrow",
})

/**
 * A moment's day – "torsdag 3 december".
 * @param moment The moment.
 * @returns The day.
 */
export function formatDay(moment: Date): string {
  return longDay.format(moment)
}

/**
 * A moment's day as a column in a strip of days labels it – its weekday's letter and the day
 * of the month, "T" and "3".
 * @param moment The moment.
 * @returns The letter and the number.
 */
export function formatStripDay(moment: Date): { readonly letter: string; readonly number: string } {
  return {
    letter: weekdayInitial.format(moment).toLocaleUpperCase("sv"),
    number: dayOfMonth.format(moment),
  }
}
