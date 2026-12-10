// Prints the notes for an artifact's next release in Markdown: every commit since the
// newest release the current commit descends from that counts toward the artifact,
// grouped by what it earned. Prints nothing when there are none.
//
// A shallow clone is refused, because it sees no tags and would list the whole history.
// The repository is the one the current directory is in.

import { artifacts, parseArtifact } from "./artifacts.ts"
import { changelog } from "./changelog.ts"
import { commitsSince, newestRelease, requireFullHistory } from "./history.ts"

const artifact = parseArtifact(process.argv[2])
if (artifact === undefined) {
  console.error(`Usage: release-notes <${artifacts.join("|")}>`)
  process.exit(1)
}

try {
  const cwd = process.cwd()
  requireFullHistory(cwd)
  const last = newestRelease(artifact, cwd, { reachable: true })
  process.stdout.write(changelog(commitsSince(artifact, last, cwd)))
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
