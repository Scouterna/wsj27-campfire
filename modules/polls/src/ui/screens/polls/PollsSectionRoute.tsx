import { leaderUnit, useRoles } from "@scouterna/wsj27-campfire-utils"
import type { ReactElement } from "react"

import { LagetScreen } from "../laget/LagetScreen"
import { PollsScreen } from "./PollsScreen"

/**
 * The Läget section, as the reader's role has it: a unit's leaders get their unit's Läget,
 * because they answer for it, and the contingent management gets every poll and the way to
 * schedule one.
 * @returns The screen.
 */
export function PollsSectionRoute(): ReactElement {
  return leaderUnit(useRoles()) === undefined ? <PollsScreen /> : <LagetScreen />
}
