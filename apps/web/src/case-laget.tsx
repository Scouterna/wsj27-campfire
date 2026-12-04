import { UnitSlotProvider, type UnitSlot } from "@scouterna/wsj27-campfire-cases"
import { LagetDots } from "@scouterna/wsj27-campfire-polls"
import type { ReactElement, ReactNode } from "react"

/**
 * What `CaseLaget` wraps.
 */
export interface CaseLagetProps {
  /**
   * The subtree whose case screens carry the units' Läget.
   */
  readonly children: ReactNode
}

/**
 * What the polls section draws under a unit on a case. It decides for itself whether the
 * reader may see the unit's answers.
 * @param unitNumber The unit.
 * @returns The unit's latest days of Läget, which draw nothing for anybody who may not.
 */
const lagetOnCase: UnitSlot = (unitNumber) => <LagetDots unitNumber={unitNumber} />

/**
 * Puts the polls section's Läget under the units on the cases section's cards. Composed
 * here, because a case and a unit's Läget belong to different modules.
 * @param props The subtree that shows the Läget.
 * @returns The subtree, with the Läget in scope.
 */
export function CaseLaget(props: CaseLagetProps): ReactElement {
  return <UnitSlotProvider slot={lagetOnCase}>{props.children}</UnitSlotProvider>
}
