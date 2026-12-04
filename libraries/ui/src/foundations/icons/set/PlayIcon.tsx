import type { ReactElement } from "react"

import type { IconProps } from "../IconProps"
import { stroke } from "../stroke"

/**
 * Start: the triangle pointing forward.
 * @param props The size and line weight asked for.
 * @returns The icon.
 */
export function PlayIcon(props: IconProps): ReactElement {
  return stroke(<path d="M7 4.5v15l12-7.5z" />, props)
}
