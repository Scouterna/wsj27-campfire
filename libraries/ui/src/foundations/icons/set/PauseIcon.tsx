import type { ReactElement } from "react"

import type { IconProps } from "../IconProps"
import { stroke } from "../stroke"

/**
 * Hold: the two upright bars.
 * @param props The size and line weight asked for.
 * @returns The icon.
 */
export function PauseIcon(props: IconProps): ReactElement {
  return stroke([<path key="left" d="M8 5v14" />, <path key="right" d="M16 5v14" />], props)
}
