import type { ReactElement } from "react"

import type { IconProps } from "../IconProps"
import { stroke } from "../stroke"

/**
 * How things are going – a dial with its needle leaning toward good.
 * @param props The size and line weight asked for.
 * @returns The icon.
 */
export function GaugeIcon(props: IconProps): ReactElement {
  return stroke(
    [
      <path d="M4.2 18.4a8.6 8.6 0 1 1 15.6 0" key="dial" />,
      <path d="m12 14.8 3.6-4.4" key="needle" />,
      <circle cx="12" cy="14.8" fill="currentColor" key="hub" r="1.5" stroke="none" />,
    ],
    props,
  )
}
