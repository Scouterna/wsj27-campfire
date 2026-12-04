/**
 * The polls module's public surface – the route table the application mounts, with the unit's
 * Läget and the screen a poll is answered on, the section's label, the widget table it merges
 * for the start screen, with Läget's banner and the other polls that wait for an answer, and
 * the dots of a unit's latest Läget, which the application places on the cases section's
 * cards. The domain types and the queries stay inside, because the screens arrive through the
 * tables rather than by name.
 */

export { pollsRoutes } from "./routes"
export { LagetDots } from "./ui/components/lagetdots/LagetDots"
export type { LagetDotsProps } from "./ui/components/lagetdots/LagetDots"
export { pollsSectionLabel } from "./ui/section-label"
export { pollsWidgets } from "./widgets"
