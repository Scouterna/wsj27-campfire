import type { WidgetsFrom } from "@scouterna/wsj27-campfire-ui"

import { LagetBannerWidget } from "./ui/widgets/lagetbanner/LagetBannerWidget"
import { LagetOverviewWidget } from "./ui/widgets/overview/LagetOverviewWidget"
import { WaitingPollsWidget } from "./ui/widgets/waitingpolls/WaitingPollsWidget"

/**
 * The widgets the polls module fills, for the application to merge into its table. Held to
 * this module's own ids, so one another module declared cannot be filled here.
 */
export const pollsWidgets = {
  "polls:laget": LagetBannerWidget,
  "polls:overview": LagetOverviewWidget,
  "polls:waiting": WaitingPollsWidget,
} satisfies WidgetsFrom<"polls">
