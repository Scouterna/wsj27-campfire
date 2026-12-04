import type { ReactElement, ReactNode, RefObject } from "react"

import "./MapFrame.css"

export interface MapFrameProps {
  /**
   * The map.
   */
  readonly children: ReactNode
  /**
   * What the map shows along its foot once it fills the screen – the slider and the play
   * control, which the page under it no longer shows.
   */
  readonly controls?: ReactNode
  /**
   * The frame's element, which the full screen lifts out of its place.
   */
  readonly frame: RefObject<HTMLDivElement | null>
  /**
   * Receives the control that toggles, which takes the focus once the frame fills the
   * screen and keeps it once the frame is back in its place.
   */
  readonly fullScreenToggle: (control: HTMLButtonElement | null) => void
  /**
   * Whether the frame fills the screen.
   */
  readonly isFullScreen: boolean
  /**
   * Grows the frame to fill the screen, or shrinks it back into its place.
   */
  readonly onFullScreenToggle: () => void
}

/**
 * A map that grows out of its place to fill the screen and shrinks back into it, as a
 * unit's map does, with the control that does it in its corner, and the controls the
 * map needs along its foot once it fills the screen.
 * The map inside makes the full screen, because it takes every gesture once the frame
 * fills the screen, and hands the frame its parts.
 * @param props The map, its controls, the frame's element, and the full screen's parts.
 * @returns The frame, with the map inside.
 */
export function MapFrame(props: MapFrameProps): ReactElement {
  const { children, controls, frame, fullScreenToggle, isFullScreen, onFullScreenToggle } = props

  return (
    // A popover only so it can be lifted into the top layer to fill the screen, without
    // leaving its place in the tree and rebuilding the map. Full screen, it is a modal
    // layer of its own, as a native full-screen map is, with the page behind it inert.
    <div
      className="map-frame"
      popover="manual"
      ref={frame}
      {...(isFullScreen && {
        "aria-label": "Karta i helskärm",
        "aria-modal": true,
        role: "dialog",
      })}
    >
      {children}
      {isFullScreen && controls !== undefined ? (
        <div className="map-frame-controls">{controls}</div>
      ) : null}
      <button
        className="map-frame-toggle"
        onClick={onFullScreenToggle}
        ref={fullScreenToggle}
        type="button"
      >
        <span>{isFullScreen ? "Stäng helskärm" : "Helskärm"}</span>
      </button>
    </div>
  )
}
