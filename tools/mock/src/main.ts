import { serve } from "@hono/node-server"

import { createApp } from "./app.ts"

// The mock has no workspace dependencies, so it is told its port and its origin rather
// than reading the port declaration. Both differ between the checkouts on a machine, and
// a guess would take another checkout's port or send its sign-ins to another address.
const given = process.env["CAMPFIRE_PORT_MOCK"]
if (given === undefined || !/^\d+$/.test(given) || !process.env["CAMPFIRE_ORIGIN"]) {
  throw new Error(
    "The mock needs CAMPFIRE_PORT_MOCK and CAMPFIRE_ORIGIN, which pnpm start:mock and pnpm start:local set.",
  )
}
const port = Number(given)

serve({ fetch: createApp().fetch, port }, (info) => {
  process.stdout.write(`Mock back-end listening on http://localhost:${String(info.port)}\n`)
})
