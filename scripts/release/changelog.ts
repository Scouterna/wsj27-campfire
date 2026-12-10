// A release's notes: every commit it covers, grouped by what the commit earned under the
// version rule, so the notes and the version can never disagree about what counts as a
// feature. Nothing is dropped, because a reader looking for a change should find it here
// whatever its type.

import type { Commit } from "./history.ts"
import { bumpOf } from "./version.ts"

// In the order a reader scans them, each with the bump that files a commit under it.
const groups = [
  { bump: "feature", heading: "Features" },
  { bump: "patch", heading: "Fixes" },
  { bump: "none", heading: "Other" },
] as const

// What Markdown would read as markup in a bullet, escaped so the notes show the subject as
// it was written – an HTML tag would otherwise vanish and a pair of stars turn to emphasis.
const markup = /[&*<>[\\\]_`~]/g

/**
 * Writes the Markdown notes for the commits a release covers.
 * @param commits - The commits, in the order they are to be listed within each group.
 * @returns A heading per group that has commits, each commit a bullet with its subject
 *   and short SHA, and a breaking change marked; empty when there are no commits.
 */
export function changelog(commits: readonly Commit[]): string {
  return groups
    .flatMap(({ bump, heading }) => {
      const members = commits.filter((commit) => bumpOf(commit.subject) === bump)
      if (members.length === 0) {
        return []
      }
      const bullets = members.map((commit) => {
        const breaking = /^\w+!: /.test(commit.subject) ? "**Breaking:** " : ""
        const subject = commit.subject.replaceAll(markup, (mark) => `\\${mark}`)
        return `- ${breaking}${subject} (${commit.sha.slice(0, 7)})`
      })
      return [`## ${heading}\n\n${bullets.join("\n")}\n`]
    })
    .join("\n")
}
