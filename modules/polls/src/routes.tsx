import type { Address, Routes } from "@scouterna/wsj27-campfire-ui"

import { EditPollRoute } from "./ui/screens/editpoll/EditPollRoute"
import { NewPollScreen } from "./ui/screens/newpoll/NewPollScreen"
import { PollRoute } from "./ui/screens/poll/PollRoute"
import { PollsSectionRoute } from "./ui/screens/polls/PollsSectionRoute"

declare module "@scouterna/wsj27-campfire-ui" {
  interface RouteRegistry {
    /**
     * The leader's unit's Läget – today, the trend, and every answer – and the other questions
     * put to the unit or the leader; for the contingent management, every poll.
     */
    "/polls": Address<"polls">
    /**
     * Scheduling a poll, for the contingent management.
     */
    "/polls/new": Address<"polls">
    /**
     * One poll and the way to answer it – the address the poll service's messages link to.
     */
    "/polls/$pollId": Address<"polls">
    /**
     * Changing or deleting a poll, for the contingent management.
     */
    "/polls/$pollId/edit": Address<"polls">
  }
}

/**
 * The polls module's screens, by address. `satisfies` rather than a type annotation, so the
 * table's keys stay the narrow literals the router checks links against.
 *
 * Scheduling a poll is a literal segment where one poll is a parameter, which keeps `new` from
 * being read as a poll's identifier. A poll sits under the Läget section, so back from one leads to the section. A poll is also
 * opened from the start screen, and the answer screen goes back to wherever it was opened from.
 */
export const pollsRoutes = {
  "/polls": {
    Component: PollsSectionRoute,
    tab: "polls",
  },
  "/polls/new": {
    Component: NewPollScreen,
    parent: "/polls",
    tab: "polls",
  },
  "/polls/$pollId": {
    Component: PollRoute,
    parent: "/polls",
    tab: "polls",
  },
  "/polls/$pollId/edit": {
    Component: EditPollRoute,
    parent: "/polls",
    tab: "polls",
  },
} satisfies Routes
