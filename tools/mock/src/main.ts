import { serve } from "@hono/node-server"

import { createApp } from "./app.ts"
import { signingKeyFromPem } from "./keys.ts"

/**
 * Where the mock listens. The local Caddy proxies the mock's paths here from the one origin
 * everything shares, and the dev ingress proxies the journey spike's.
 */
const port = 8003

// The journey spike reads Airtable with the local environment's token, kept in the ignored
// env file rather than the tree. Without the file the mock runs as before, and the journey
// routes answer 500.
try {
  // eslint-disable-next-line n/no-unsupported-features/node-builtins -- .tool-versions pins a Node that has it
  process.loadEnvFile(new URL("../../../config/environments/local/.env", import.meta.url))
} catch {
  process.stderr.write("No config/environments/local/.env – the journey spike has no Airtable\n")
}

// The dev environment runs the mock only for the journey spike, behind the real auth
// service, so the spike has to verify the tokens that service signs. The start script
// exports its key as one line with \n escapes, the form the service itself reads.
const authKey = process.env["CAMPFIRE_SIGNING_KEY"]
const key =
  authKey === undefined ? undefined : signingKeyFromPem(authKey.replaceAll(String.raw`\n`, "\n"))

serve({ fetch: createApp(key === undefined ? {} : { key }).fetch, port }, (info) => {
  process.stdout.write(`Mock back-end listening on http://localhost:${String(info.port)}\n`)
})
