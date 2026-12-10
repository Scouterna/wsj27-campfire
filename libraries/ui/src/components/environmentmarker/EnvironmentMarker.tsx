import { useLayoutEffect, useRef, type ReactElement } from "react"

import "./EnvironmentMarker.css"

/**
 * An environment that is not the real thing, each wearing a tone of its own – staging
 * red, because it runs on real data, dev a muted brown, and local a plain neutral.
 */
export type MarkedEnvironment = "dev" | "local" | "staging"

export type EnvironmentMarkerProps = {
  /**
   * The environment the page runs in, which names the tab and picks its tone.
   */
  readonly environment: MarkedEnvironment
}

/**
 * What each environment is called on the tab.
 */
const labels: Readonly<Record<MarkedEnvironment, string>> = {
  dev: "Dev",
  local: "Local",
  staging: "Staging",
}

/**
 * A line across the top in the environment's tone, flowing into a tab at the right that
 * names the environment, so nobody mistakes a test copy for the real one. It sizes itself
 * and stretches under the top safe area, and while it is on the page it tells the layout
 * how much of the top it took, through `--environment-marker-block` and
 * `--safe-area-top`. Where it sits – pinned over the top edge – is the consumer's
 * business.
 *
 * It lives in the top layer and steps back on top whenever a popover opens there, so a
 * surface lifted over the page, such as a map grown to full screen, does not hide the tab.
 * A modal dialog still covers it, because it shuts out the page the marker belongs to.
 *
 * @param props The environment.
 * @returns The line and its tab.
 */
export function EnvironmentMarker(props: EnvironmentMarkerProps): ReactElement {
  const label = labels[props.environment]
  const ref = useRef<HTMLElement>(null)

  // Shown before the first paint, so the page never draws without its tab.
  useLayoutEffect(() => {
    const marker = ref.current
    if (marker === null) {
      return
    }
    marker.showPopover()
    // The top layer stacks in the order things enter it, so the marker leaves and
    // enters again after a popover. Both happen in one task, so nothing paints between.
    const onToggle = (event: Event): void => {
      const isOpening = event instanceof ToggleEvent && event.newState === "open"
      if (
        !isOpening ||
        event.target === marker ||
        event.target instanceof HTMLDialogElement ||
        document.querySelector("dialog:modal") !== null
      ) {
        return
      }
      marker.hidePopover()
      marker.showPopover()
    }
    // The toggle event does not bubble, so it is caught on its way down.
    document.addEventListener("toggle", onToggle, { capture: true })
    return () => {
      document.removeEventListener("toggle", onToggle, { capture: true })
      if (marker.matches(":popover-open")) {
        marker.hidePopover()
      }
    }
  }, [])

  return (
    <aside
      aria-label={`Miljö: ${label}`}
      className={`environment-marker environment-marker-${props.environment}`}
      popover="manual"
      ref={ref}
    >
      <span className="environment-marker-tab">
        <span className="environment-marker-name">{label}</span>
        <span className="environment-marker-initial" aria-hidden="true">
          {label.charAt(0)}
        </span>
      </span>
    </aside>
  )
}
