import { useCallback, useEffect, useRef, useState } from "react"

import { onSlider, sliderStepMs, type SliderSpan } from "./days"

// How often the trip moves on while it plays – often enough to read as motion, and seldom
// enough for the map and the lists to redraw at every tick.
const tickMs = 50

// How long the whole trip takes to play, whatever its length, so a reader sees it all
// without waiting.
const wholeTripMs = 20_000

/**
 * The trip playing on its own, from start to end in about twenty seconds.
 */
export interface Playback {
  /**
   * Whether the trip is playing.
   */
  readonly isPlaying: boolean
  /**
   * Stops playing, for a reader who takes the moment into their own hands.
   */
  readonly stop: () => void
  /**
   * Starts playing from the moment looked at – from the start again when that is the
   * trip's end – or stops.
   */
  readonly toggle: () => void
}

/**
 * Plays the trip forward from the moment looked at, moving it a whole number of slider steps
 * per tick until the trip ends.
 * @param at The moment looked at.
 * @param span What the slider covers, or undefined for a trip with no days.
 * @param onMove Moves the moment.
 * @returns Whether it plays, and the controls.
 */
export function usePlayback(
  at: Date,
  span: SliderSpan | undefined,
  onMove: (at: Date) => void,
): Playback {
  const [isPlaying, setIsPlaying] = useState(false)
  // Where playback has reached, kept apart from the moment the screen shows, because the
  // screen takes the moment through the address and can lag a tick behind it.
  const cursor = useRef(0)
  // The latest mover, read by the timer so a screen that hands a new one every render does
  // not restart the timer.
  const move = useRef(onMove)
  useEffect(() => {
    move.current = onMove
  }, [onMove])

  // The span's ends as numbers, because a screen builds a new span every render.
  const start = span?.start.getTime()
  const end = span?.end.getTime()

  useEffect(() => {
    if (!isPlaying || start === undefined || end === undefined) {
      return
    }
    const steps = Math.max(1, Math.round((end - start) / sliderStepMs / (wholeTripMs / tickMs)))
    const timer = setInterval(() => {
      if (cursor.current >= end) {
        setIsPlaying(false)
        return
      }
      // Clamped, so the last tick lands on the trip's end rather than short of it.
      const next = Math.min(cursor.current + steps * sliderStepMs, end)
      cursor.current = next
      move.current(new Date(next))
    }, tickMs)
    return () => {
      clearInterval(timer)
    }
  }, [end, isPlaying, start])

  const stop = useCallback(() => {
    setIsPlaying(false)
  }, [])

  const toggle = useCallback(() => {
    if (isPlaying || span === undefined) {
      setIsPlaying(false)
      return
    }
    const from = onSlider(at, span).getTime()
    cursor.current = from >= span.end.getTime() ? span.start.getTime() : from
    move.current(new Date(cursor.current))
    setIsPlaying(true)
  }, [at, isPlaying, span])

  return { isPlaying, stop, toggle }
}
