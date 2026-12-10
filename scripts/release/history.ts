// What git says about an artifact's releases: its newest release tag, the commits that
// count toward it since, and the version a build of the current commit carries. The
// release scripts and the web build ask through here, so all of them read the same tags
// the same way.
//
// The repository is always the one `cwd` is in. Git exports GIT_DIR and its kin to a
// hook, and an inherited one would point every call at whichever repository ran the hook,
// so nothing here passes them on.

import { spawnSync, type SpawnSyncReturns } from "node:child_process"

import { type Artifact, artifactSpec } from "./artifacts.ts"
import { buildVersion, compareVersions, parseVersion, type Version } from "./version.ts"

/**
 * An artifact's release, as its tag names it.
 */
export type Release = {
  /**
   * The tag, such as `web-v2026.22.0`.
   */
  readonly tag: string
  /**
   * The version the tag carries.
   */
  readonly version: Version
}

/**
 * A commit as a changelog lists it.
 */
export type Commit = {
  /**
   * The full SHA.
   */
  readonly sha: string
  /**
   * The first line of its message.
   */
  readonly subject: string
}

const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
)

/**
 * Runs git in a directory.
 * @param args - The arguments to pass to `git`.
 * @param cwd - The directory to run it in, inside the repository.
 * @returns The finished process, its output as text.
 */
function spawnGit(args: readonly string[], cwd: string): SpawnSyncReturns<string> {
  // Resolving `git` on PATH is the point, because the developer's or the runner's own
  // installation is what this asks, and there is no fixed location to pin it to.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  return spawnSync("git", args, { cwd, encoding: "utf8", env })
}

/**
 * Runs git and returns what it printed.
 * @param args - The arguments to pass to `git`.
 * @param cwd - The directory to run it in, inside the repository.
 * @returns What git printed, without the trailing newline.
 * @throws {Error} When git is missing or fails, with its reason.
 */
function git(args: readonly string[], cwd: string): string {
  const result = spawnGit(args, cwd)
  if (result.error !== undefined || result.status !== 0) {
    const reason = result.error?.message ?? result.stderr.trim()
    throw new Error(`git ${args.join(" ")} failed: ${reason}`)
  }
  return result.stdout.trimEnd()
}

/**
 * Refuses a shallow clone, which sees no tags and would answer as though nothing was
 * ever released.
 * @param cwd - A directory inside the repository.
 * @throws {Error} When the repository is shallow, or git cannot answer.
 */
export function requireFullHistory(cwd: string): void {
  if (git(["rev-parse", "--is-shallow-repository"], cwd) === "true") {
    throw new Error("The repository is a shallow clone; the version needs its full history")
  }
}

/**
 * Returns the commit the repository is at.
 * @param cwd - A directory inside the repository.
 * @returns The full SHA of HEAD.
 * @throws {Error} When git cannot answer, as outside a repository.
 */
export function headCommit(cwd: string): string {
  return git(["rev-parse", "HEAD"], cwd)
}

/**
 * Finds an artifact's newest release. A tag whose suffix is not a version is someone
 * else's business, not a release, and is skipped.
 * @param artifact - The artifact whose tags to read.
 * @param cwd - A directory inside the repository.
 * @param options - Which tags to consider.
 * @param options.reachable - True to consider only the tags HEAD descends from.
 * @returns The newest release, or undefined when there is none.
 * @throws {Error} When git cannot answer.
 */
export function newestRelease(
  artifact: Artifact,
  cwd: string,
  options: { readonly reachable: boolean },
): Release | undefined {
  const { prefix } = artifactSpec(artifact)
  const merged = options.reachable ? ["--merged", "HEAD"] : []
  return git(["tag", "--list", ...merged, `${prefix}*`], cwd)
    .split("\n")
    .flatMap((tag) => {
      const version = parseVersion(tag.slice(prefix.length))
      return version === undefined ? [] : [{ tag, version }]
    })
    .toSorted((a, b) => compareVersions(b.version, a.version))
    .at(0)
}

/**
 * Tells whether HEAD descends from a release, or is the release itself.
 * @param release - The release to test.
 * @param cwd - A directory inside the repository.
 * @returns True when the release's tag is reachable from HEAD.
 * @throws {Error} When git fails to answer either way.
 */
export function isAncestorOfHead(release: Release, cwd: string): boolean {
  const result = spawnGit(["merge-base", "--is-ancestor", release.tag, "HEAD"], cwd)
  // 0 and 1 are answers; anything else is git failing to answer.
  if (result.error !== undefined || (result.status !== 0 && result.status !== 1)) {
    throw new Error(`git merge-base --is-ancestor ${release.tag} HEAD failed`)
  }
  return result.status === 0
}

/**
 * Lists the commits since a release that count toward an artifact, newest first.
 * @param artifact - The artifact whose paths decide what counts.
 * @param release - The release to start after, or undefined for the whole history.
 * @param cwd - A directory inside the repository.
 * @returns The counted commits from the release, exclusive, up to HEAD.
 * @throws {Error} When git cannot answer.
 */
export function commitsSince(
  artifact: Artifact,
  release: Release | undefined,
  cwd: string,
): readonly Commit[] {
  const { paths } = artifactSpec(artifact)
  const range = release === undefined ? "HEAD" : `${release.tag}..HEAD`
  const log = git(["log", "--format=%H %s", range, "--", ...paths], cwd)
  return log === ""
    ? []
    : log.split("\n").map((line) => {
        const space = line.indexOf(" ")
        return { sha: line.slice(0, space), subject: line.slice(space + 1) }
      })
}

/**
 * Works out the version a build of HEAD carries: the newest release HEAD descends from,
 * and how many of the artifact's commits follow it.
 * @param artifact - The artifact being built.
 * @param cwd - A directory inside the repository.
 * @returns The build version, such as `2026.22.0` or `2026.22.0+3`.
 * @throws {Error} When the repository is a shallow clone, or git cannot answer.
 */
export function readBuildVersion(artifact: Artifact, cwd: string): string {
  requireFullHistory(cwd)
  const last = newestRelease(artifact, cwd, { reachable: true })
  const count = commitsSince(artifact, last, cwd).length
  return buildVersion({ count, last: last?.version })
}
