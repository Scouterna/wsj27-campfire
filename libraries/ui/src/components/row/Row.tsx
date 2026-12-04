import { Link } from "@tanstack/react-router"
import type { ReactElement, ReactNode } from "react"

import { BackIcon } from "../../foundations/icons/set/BackIcon"
import { linkPropsOf, type LinkTarget } from "../../routing/routes"

import "./Row.css"

export interface RowProps {
  /**
   * A control at the row's end, before the trailing value, pressed on its own rather than
   * opening the row – taking a case on from a list of them. A navigating row with one
   * leads from its text, and keeps its chevron after the value.
   */
  readonly action?: ReactNode
  /**
   * An address outside the application the row opens instead – a mail to write, a
   * number to call, a web page – with no chevron, because the row starts something rather
   * than going somewhere in the application. A web page opens in a tab of its own, so the
   * application stays where the reader left it. Never together with `link` or `action`.
   */
  readonly href?: string
  /**
   * Where the row leads. A row without it does not react to a press.
   */
  readonly link?: LinkTarget
  /**
   * Called the moment a press on a linked row begins, before it navigates, so what the
   * row opens can start loading while the finger is still down.
   */
  readonly onPressStart?: () => void
  /**
   * The tile at the head of the row – an avatar, a mark.
   */
  readonly leading: ReactNode
  /**
   * A value at the row's end – an age, a date. A navigating row keeps its chevron after
   * it, so a value never costs the row its doorway.
   */
  readonly trailing?: ReactNode
  /**
   * An extra class on the row, for a row of its own shape. The rule lives in the
   * caller's own stylesheet.
   */
  readonly className?: string
  /**
   * The text column – a strong line, then the quiet ones under it.
   */
  readonly children: ReactNode
}

/**
 * A list row: a leading tile, the text column, and an optional trailing value, with the
 * chevron implied when the row navigates. Inside a `Card` the row bleeds to the card's
 * edges, so a press fills the full width and the dividers run edge to edge.
 *
 * @param props The tile, the text, the trailing value and any control beside it, and where
 *   the row leads.
 * @returns The row.
 */
export function Row(props: RowProps): ReactElement {
  const chevron = props.link ? (
    <span className="row-chevron" aria-hidden="true">
      <BackIcon size={16} strokeWidth={2.1} />
    </span>
  ) : undefined
  // The row is three columns whatever it ends in, so a control, a value, and the chevron
  // share the last one.
  const end =
    props.action !== undefined || (props.trailing !== undefined && chevron !== undefined) ? (
      <span className="row-end">
        {props.action !== undefined && <span className="row-action">{props.action}</span>}
        {props.trailing}
        {chevron}
      </span>
    ) : (
      (props.trailing ?? chevron ?? <span />)
    )
  const content = (
    <>
      {props.leading}
      <span>{props.children}</span>
      {end}
    </>
  )

  const className = props.className === undefined ? "row" : `row ${props.className}`

  // A control cannot sit inside a link, so a row with both leads from its text, whose link
  // stretches over the whole row, with the control raised above it.
  if (props.action !== undefined && props.link !== undefined) {
    return (
      <div className={`${className} row-actionable`}>
        {props.leading}
        <Link className="row-stretched" {...linkPropsOf(props.link)}>
          {props.children}
        </Link>
        {end}
      </div>
    )
  }

  if (props.href !== undefined) {
    const isPage = /^https?:/u.test(props.href)
    return (
      <a
        className={className}
        href={props.href}
        {...(isPage && { rel: "noopener noreferrer", target: "_blank" })}
      >
        {content}
      </a>
    )
  }

  return props.link ? (
    <Link className={className} onPointerDown={props.onPressStart} {...linkPropsOf(props.link)}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  )
}
