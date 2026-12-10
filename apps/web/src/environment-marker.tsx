import { host } from "@scouterna/wsj27-campfire-host"
import { EnvironmentMarker } from "@scouterna/wsj27-campfire-ui"
import type { ReactElement } from "react"

/**
 * The marker naming where this page runs, on every environment but prod. Only in a browser,
 * because a shell draws its own above the webview. Settled at module evaluation from the
 * host, so it is there from the first frame and never moves.
 */
export const marker: ReactElement | null =
  host.tier === "browser" && host.environment !== "prod" ? (
    <EnvironmentMarker environment={host.environment} />
  ) : null
