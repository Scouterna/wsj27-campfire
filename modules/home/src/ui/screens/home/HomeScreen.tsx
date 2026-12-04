import {
  PageTitle,
  unitsReveal,
  useIsRevealed,
  useSectionLookup,
  Widget,
} from "@scouterna/wsj27-campfire-ui"
import { hasAnyRole, leaderUnit, useRoles } from "@scouterna/wsj27-campfire-utils"
import type { ReactElement } from "react"

import { messages } from "../../../model/messages"
import { MessagesWidget } from "../../widgets/messages/MessagesWidget"
import { RevealWidget } from "../../widgets/reveal/RevealWidget"

/**
 * The start screen – the units reveal counting down, then the widgets the screen
 * places. What goes where, who sees it, and from when are this screen's own decisions,
 * while the widgets are other modules', placed by id, so home never learns which module
 * drew what (ADR 016).
 *
 * The contingent's messages are home's own, so they are imported rather than placed
 * by id. They sit over every other widget, because a word to the reader comes before
 * what they came to look up. They wait behind the units reveal like every other widget,
 * because the welcome says what the reader can do here and none of that is true before
 * the curtain opens.
 *
 * A leader's day leads during the trip, under the messages and ahead of the countdown,
 * because what the unit does today is what a leader opens the app for then; the card
 * itself stays away outside the trip. The countdown follows, as the one thing everyone
 * shares. A leader finds what waits for their answer under it – today's Läget first, then
 * the other polls – because answering takes a minute and the contingent is waiting on it.
 * The contingent management finds every unit's Läget there instead. Whoever follows cases
 * up finds their own and the latest ones that wait for someone under that.
 *
 * The title is a static välkommen on purpose – no name, because names run long, and no
 * clock.
 *
 * @returns The screen.
 */
export function HomeScreen(): ReactElement {
  const isUnitsRevealed = useIsRevealed(unitsReveal.id)
  const roles = useRoles()
  const isLeader = leaderUnit(roles) !== undefined
  const isCmt = hasAnyRole(roles, "cmt")
  // The cases' cards go to whoever has the section, which the cases service decides.
  const hasCases = useSectionLookup()("cases")

  return (
    <>
      <PageTitle title="Välkommen" />
      <RevealWidget reveal={unitsReveal} />
      {isUnitsRevealed && <MessagesWidget messages={messages} roles={roles} />}
      {isUnitsRevealed && isLeader && <Widget id="journey:today" />}
      {isUnitsRevealed && <Widget id="journey:countdown" />}
      {isUnitsRevealed && isLeader && <Widget id="polls:laget" />}
      {isUnitsRevealed && isLeader && <Widget id="polls:waiting" />}
      {isUnitsRevealed && isCmt && <Widget id="polls:overview" />}
      {isUnitsRevealed && hasCases && <Widget id="cases:mine" />}
      {isUnitsRevealed && hasCases && <Widget id="cases:waiting" />}
      {isUnitsRevealed && isLeader && <Widget id="participants:unit" />}
    </>
  )
}
