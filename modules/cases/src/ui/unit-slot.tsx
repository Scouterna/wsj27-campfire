import { createContext, useContext, type ReactElement, type ReactNode } from "react"

/**
 * What another part of the product draws under the unit a case is about – the unit as a
 * whole, or the unit a person on the case belongs to – by unit number. The application
 * composes it, and what is drawn decides for itself what the reader may see of the unit.
 */
export type UnitSlot = (unitNumber: number) => ReactNode

/**
 * Nothing drawn, outside a provider – a story or a test sees the card alone.
 * @returns Nothing, whichever unit is asked about.
 */
const drawsNothing: UnitSlot = () => null

const UnitSlotContext = createContext<UnitSlot>(drawsNothing)

/**
 * What the slot draws, and the subtree whose case screens show it.
 */
export interface UnitSlotProviderProps {
  /**
   * The subtree whose case screens carry the slot.
   */
  readonly children: ReactNode
  /**
   * What to draw for a unit. Kept stable, because the case screens redraw on it.
   */
  readonly slot: UnitSlot
}

/**
 * Puts what other parts of the product draw under a case's unit where the case screens can
 * read it. Mounted once by the application's composition root.
 * @param props The slot, and the subtree that shows it.
 * @returns The subtree, with the slot in scope.
 */
export function UnitSlotProvider(props: UnitSlotProviderProps): ReactElement {
  return <UnitSlotContext value={props.slot}>{props.children}</UnitSlotContext>
}

/**
 * What the nearest provider draws under a unit, or nothing outside one.
 * @returns The slot, by unit number.
 */
export function useUnitSlot(): UnitSlot {
  return useContext(UnitSlotContext)
}
