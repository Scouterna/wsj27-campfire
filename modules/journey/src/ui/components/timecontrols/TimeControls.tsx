import { Button, PauseIcon, PlayIcon } from "@scouterna/wsj27-campfire-ui"
import type { ReactElement } from "react"

import { onSlider, sliderStepMs, type SliderSpan } from "../../screens/journey/days"
import { moment } from "../../screens/journey/format"
import type { Playback } from "../../screens/journey/use-playback"

import "./TimeControls.css"

export interface TimeControlsProps {
  /**
   * The moment looked at.
   */
  readonly at: Date
  /**
   * Moves the moment to where the slider was dragged, on a quarter of an hour.
   */
  readonly onMove: (at: Date) => void
  /**
   * The trip playing on its own, which a drag stops.
   */
  readonly playback: Playback
  /**
   * What the slider covers.
   */
  readonly span: SliderSpan
}

/**
 * The moment looked at as a slider over the whole trip, a quarter of an hour at a time,
 * with the moment beside it and the control that plays the trip forward. Drawn under the
 * days and over a map that fills the screen, from the one playback, so both show the same.
 * @param props The moment, what a drag does, the playback, and the span.
 * @returns The controls.
 */
export function TimeControls(props: TimeControlsProps): ReactElement {
  const { at, onMove, playback, span } = props
  const when = moment(at, "Europe/Stockholm")

  return (
    <div className="time-controls">
      <input
        aria-label="Tidpunkt på resan"
        aria-valuetext={when}
        max={span.end.getTime()}
        min={span.start.getTime()}
        step={sliderStepMs}
        type="range"
        value={onSlider(at, span).getTime()}
        onChange={(event) => {
          playback.stop()
          onMove(new Date(Number(event.target.value)))
        }}
      />
      {/* Hidden from a screen reader, which hears the same moment as the slider's own
          value. */}
      <output aria-hidden="true">{when}</output>
      <Button
        icon={playback.isPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
        label={playback.isPlaying ? "Pausa" : "Spela"}
        variant="secondary"
        onPress={playback.toggle}
      />
    </div>
  )
}
