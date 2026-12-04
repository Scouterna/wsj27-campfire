import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState, type ReactElement } from "react"

import type { ItineraryItem } from "../../../model/Itinerary"
import { TimeControls } from "../../components/timecontrols/TimeControls"
import { sliderSpan, tripDays } from "./days"
import { JourneyStrip } from "./JourneyStrip"
import { usePlayback } from "./use-playback"

/**
 * A rundresa's items, enough for the strip to span the road, the camp, and home.
 */
const items: readonly ItineraryItem[] = [
  {
    end: new Date("2027-07-26T12:00:00+02:00"),
    id: "road",
    kind: "travel",
    notes: [],
    plannedStart: new Date("2027-07-26T09:00:00+02:00"),
    start: new Date("2027-07-26T09:00:00+02:00"),
    title: "Resa till Karlskrona",
    units: ["avdelning-1"],
  },
  {
    end: new Date("2027-08-09T10:00:00+02:00"),
    id: "camp",
    kind: "overnight",
    notes: [],
    plannedStart: new Date("2027-07-29T16:00:00+02:00"),
    start: new Date("2027-07-29T16:00:00+02:00"),
    title: "Lägret",
    units: ["avdelning-1"],
  },
]

// The trip's days run from the first item to homecoming, so the fixture always has some.
const span = sliderSpan(tripDays(items)) ?? {
  end: new Date("2027-08-10T21:45:00Z"),
  start: new Date("2027-07-25T22:00:00Z"),
}

const meta: Meta<typeof JourneyStrip> = {
  title: "Modules/Journey/Screens/JourneyStrip",
  component: JourneyStrip,
  render: (args) => <Draggable start={args.at} />,
}

export default meta

type Story = StoryObj<typeof JourneyStrip>

/**
 * A day of the camp, with the slider to drag a quarter of an hour at a time and the days
 * to tap.
 */
export const AtCamp: Story = {
  args: { at: new Date("2027-08-01T14:15:00+02:00"), items },
}

/**
 * Months before the trip, with the slider held at its start.
 */
export const BeforeTheTrip: Story = {
  args: { at: new Date("2026-10-17T09:00:00+02:00"), items },
}

/**
 * The strip holding its own moment and playback, so the story answers a drag, a tap, or
 * play as the screens do.
 * @param props Where the moment starts.
 * @param props.start The moment the story opens at.
 * @returns The strip.
 */
function Draggable(props: { readonly start: Date }): ReactElement {
  const [at, setAt] = useState(props.start)
  const playback = usePlayback(at, span, setAt)
  return (
    <JourneyStrip
      at={at}
      controls={<TimeControls at={at} onMove={setAt} playback={playback} span={span} />}
      items={items}
      onPick={(when) => {
        playback.stop()
        setAt(when)
      }}
    />
  )
}
