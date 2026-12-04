import { useParams } from "@tanstack/react-router"
import type { ReactElement } from "react"

import { PollScreen } from "./PollScreen"

/**
 * The screen with the router attached. It reads the address's parameter and hands it to the
 * screen as an ordinary prop, so a story can render the screen with no router underneath it.
 * @returns The screen, for the poll the address names.
 */
export function PollRoute(): ReactElement {
  const { pollId } = useParams({ from: "/polls/$pollId" })
  // Keyed, so a move straight from one poll to another starts the form afresh.
  return <PollScreen key={pollId} pollId={pollId} />
}
