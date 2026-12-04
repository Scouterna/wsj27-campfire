import type { Meta, StoryObj } from "@storybook/react-vite"

import type { ItineraryItem, Place } from "../../../model/Itinerary"
import { TodayCard } from "./TodayCard"

const meta: Meta<typeof TodayCard> = {
  title: "Modules/Journey/Widgets/TodayCard",
  component: TodayCard,
}

export default meta

type Story = StoryObj<typeof TodayCard>

const riga: Place = { city: "Riga", name: "Riga", timeZone: "Europe/Riga" }
const camp: Place = { city: "Gdańsk", name: "Wyspa Sobieszewska", timeZone: "Europe/Warsaw" }
const nynashamn: Place = {
  city: "Nynäshamn",
  name: "Nynäshamns färjeterminal",
  timeZone: "Europe/Stockholm",
}

/**
 * An item as the plan has it, for one unit.
 * @param item What sets it apart.
 * @returns The item.
 */
function planned(
  item: Pick<ItineraryItem, "id" | "kind" | "title"> & Partial<ItineraryItem>,
): ItineraryItem {
  const start = item.start ?? new Date("2027-07-22T06:00:00Z")
  return { end: start, notes: [], plannedStart: start, start, units: ["avdelning-43"], ...item }
}

/**
 * A day in Riga, the morning and the afternoon each their own, with a delay posted this
 * morning leading the card.
 */
export const DayInRiga: Story = {
  args: {
    at: new Date("2027-07-22T05:30:00Z"),
    day: {
      day: "2027-07-22",
      items: [
        planned({
          id: "hike",
          kind: "activity",
          part: "morning",
          place: riga,
          title: "Kemeri Barfotavandring",
        }),
        planned({ id: "bog", kind: "activity", part: "afternoon", place: riga, title: "Mosse" }),
      ],
      tonight: planned({ id: "night", kind: "overnight", place: riga, title: "Natt i Riga" }),
    },
    update: {
      id: "late",
      items: [],
      kind: "delay",
      posted: new Date("2027-07-22T05:00:00Z"),
      title: "Bussen till Kemeri går en halvtimme senare",
      units: ["avdelning-43"],
    },
  },
}

/**
 * The day the unit leaves – a whole day to the terminal, the ferry at its own time, and the
 * night aboard, which has no city.
 */
export const DepartureDay: Story = {
  args: {
    at: new Date("2027-07-21T06:00:00Z"),
    day: {
      day: "2027-07-21",
      items: [
        planned({
          id: "bus",
          kind: "travel",
          part: "day",
          title: "Resa till Nynäshamn",
          to: nynashamn,
        }),
        planned({
          from: nynashamn,
          id: "ferry",
          kind: "travel",
          start: new Date("2027-07-21T19:30:00Z"),
          title: "Stena Line Nynäshamn–Ventspils 21 jul 21:30",
        }),
      ],
      tonight: planned({
        id: "aboard",
        kind: "overnight",
        place: { name: "Stena Line Nynäshamn–Ventspils", timeZone: "Europe/Stockholm" },
        title: "Natt på färjan",
      }),
    },
    isLink: true,
  },
}

/**
 * A quiet day at the camp, with only the night to show.
 */
export const AtCamp: Story = {
  args: {
    at: new Date("2027-08-02T08:00:00Z"),
    day: {
      day: "2027-08-02",
      items: [],
      tonight: planned({ id: "camp", kind: "overnight", place: camp, title: "Natt på lägret" }),
    },
  },
}

/**
 * The week before departure, counting down to the first day.
 */
export const WeekBefore: Story = {
  args: {
    at: new Date("2027-07-16T08:00:00Z"),
    day: {
      day: "2027-07-21",
      items: [
        planned({
          id: "bus",
          kind: "travel",
          part: "day",
          title: "Resa till Nynäshamn",
          to: nynashamn,
        }),
      ],
    },
  },
}
