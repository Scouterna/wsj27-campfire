import { useParams } from "@tanstack/react-router"
import type { ReactElement } from "react"

import { EditPollScreen } from "./EditPollScreen"

/**
 * The screen with the router attached, reading the poll from the address.
 * @returns The screen, for the poll the address names.
 */
export function EditPollRoute(): ReactElement {
  const { pollId } = useParams({ from: "/polls/$pollId/edit" })
  // Keyed, so a move straight from one poll to another starts the form afresh.
  return <EditPollScreen key={pollId} pollId={pollId} />
}
