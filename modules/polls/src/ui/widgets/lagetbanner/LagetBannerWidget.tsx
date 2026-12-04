import { unitName, type WidgetFrom } from "@scouterna/wsj27-campfire-ui"
import { Link } from "@tanstack/react-router"
import type { ReactElement } from "react"

import { progressOf, type Poll } from "../../../model/Poll"
import { formatClock, useNow } from "../../use-now"
import { useWaitingPolls } from "../../use-waiting-polls"

import "./LagetBannerWidget.css"

declare module "@scouterna/wsj27-campfire-ui" {
  interface WidgetRegistry {
    /**
     * The leader's unit's Läget for today, while it waits for an answer.
     */
    "polls:laget": WidgetFrom<"polls">
  }
}

/**
 * What the banner says, which hardens as the poll's window runs out – at the same points the
 * service sends its reminders.
 */
interface BannerWords {
  readonly line: string
  readonly title: string
  readonly urgency: "calm" | "late" | "reminded"
}

function wordsFor(poll: Poll, unit: string, now: Date): BannerWords {
  const closes = formatClock(poll.closesAt)
  const progress = progressOf(poll, now)
  if (progress >= 0.95) {
    return {
      line: `Läget stänger kl. ${closes}. Det tar en minut.`,
      title: "Hinner ni svara på läget?",
      urgency: "late",
    }
  }
  if (progress >= 0.5) {
    return {
      line: `Ingen i ${unit} har svarat ännu. Svara före kl. ${closes}.`,
      title: "Glöm inte läget",
      urgency: "reminded",
    }
  }
  return {
    line: `Svara före kl. ${closes}.`,
    title: `Hur är läget i ${unit}?`,
    urgency: "calm",
  }
}

/**
 * The leader's way into today's Läget, at the top of the start screen while their unit has not
 * answered it – and gone once any of the unit's leaders has, because the answer is the
 * unit's. The whole banner leads to the answer, which has a screen of its own.
 * @returns The banner, or nothing.
 */
export function LagetBannerWidget(): ReactElement | null {
  const { laget, unitNumber } = useWaitingPolls()
  const now = useNow()
  if (laget === undefined || unitNumber === undefined) {
    return null
  }
  const unit = unitName(unitNumber) ?? `avdelning ${String(unitNumber)}`
  const words = wordsFor(laget, unit, now)

  return (
    <Link
      className={`laget-banner laget-banner-${words.urgency}`}
      params={{ pollId: laget.id }}
      to="/polls/$pollId"
    >
      <span aria-hidden="true" className="laget-banner-marks">
        <span className="laget-banner-mark laget-banner-mark-green" />
        <span className="laget-banner-mark laget-banner-mark-yellow" />
        <span className="laget-banner-mark laget-banner-mark-red" />
      </span>
      <span className="laget-banner-text">
        <strong>{words.title}</strong>
        <small>{words.line}</small>
      </span>
      <span aria-hidden="true" className="laget-banner-go">
        Svara
      </span>
    </Link>
  )
}
