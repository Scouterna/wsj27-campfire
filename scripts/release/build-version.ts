// Prints the version a build of the current commit carries: the release itself when the
// commit is one, and otherwise the newest release it descends from and how many of the
// artifact's commits follow it, such as `2026.22.0+3`.
//
// A shallow clone is refused, because it sees no tags and would answer `0.0.0+1` for any
// commit. The repository is the one the current directory is in.

import { artifacts, parseArtifact } from "./artifacts.ts"
import { readBuildVersion } from "./history.ts"

const artifact = parseArtifact(process.argv[2])
if (artifact === undefined) {
  console.error(`Usage: build-version <${artifacts.join("|")}>`)
  process.exit(1)
}

try {
  console.log(readBuildVersion(artifact, process.cwd()))
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
