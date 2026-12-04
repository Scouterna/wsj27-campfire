import type { ReactElement } from "react"

import type { LagetTone } from "../../../model/laget"

import "./LagetMark.css"

/**
 * The tone a mark is drawn in, and how big.
 */
export interface LagetMarkProps {
  /**
   * The answer's tone, or undefined for a day the unit never answered.
   */
  readonly tone: LagetTone | undefined
  /**
   * How big it is drawn: inline beside text, the square a choice carries, or a row's leading
   * tile. Inline when left out.
   */
  readonly size?: "choice" | "row" | "tile"
}

/**
 * A unit's answer to Läget as a square in its tone, gray when there is none. Decorative,
 * because the answer is always written out beside it.
 * @param props The tone and the size.
 * @returns The square.
 */
export function LagetMark(props: LagetMarkProps): ReactElement {
  const size = props.size === undefined || props.size === "row" ? "" : ` laget-mark-${props.size}`
  return (
    <span aria-hidden="true" className={`laget-mark laget-mark-${props.tone ?? "none"}${size}`} />
  )
}
