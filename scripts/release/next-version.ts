// Prints the version an artifact's next release gets, or nothing when its commits since
// the last release earn none.
//
// The last release is the artifact's newest tag, so git is the only state. A shallow
// clone is refused, because it sees no tags and would answer as though nothing was ever
// released.
//
// The repository is the one the current directory is in, not the one this file sits in,
// so a test can run it inside a throwaway repository.

import { artifacts, parseArtifact } from "./artifacts.ts"
import { commitsSince, isAncestorOfHead, newestRelease, requireFullHistory } from "./history.ts"
import { formatVersion, nextVersion } from "./version.ts"

const artifact = parseArtifact(process.argv[2])
if (artifact === undefined) {
  console.error(`Usage: next-version <${artifacts.join("|")}>`)
  process.exit(1)
}

try {
  const cwd = process.cwd()
  requireFullHistory(cwd)
  const newest = newestRelease(artifact, cwd, { reachable: false })

  // A commit that does not descend from the newest release has nothing left to release,
  // because re-running an older commit must not cut a version below one that already
  // shipped.
  if (newest === undefined || isAncestorOfHead(newest, cwd)) {
    const next = nextVersion({
      last: newest?.version,
      subjects: commitsSince(artifact, newest, cwd).map((commit) => commit.subject),
      year: new Date().getUTCFullYear(),
    })
    if (next !== undefined) {
      console.log(formatVersion(next))
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
