import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  commitsSince,
  headCommit,
  isAncestorOfHead,
  newestRelease,
  readBuildVersion,
  requireFullHistory,
} from "./history.ts"

const here = path.dirname(fileURLToPath(import.meta.url))
const thisYear = new Date().getUTCFullYear()
const year = String(thisYear)

// Git exports GIT_DIR and its kin to a hook, so under the pre-push hook an inherited
// environment points every git below at the real repository, whatever `cwd` says –
// and the throwaway commits and tags land on the branch being pushed. Nothing spawned
// here inherits them.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
)

let repo = ""

/**
 * Runs git in the throwaway repository with an identity of its own and without the
 * developer's hooks or signing, so neither a CI runner nor a local config fails it.
 * @param args - The arguments to pass to `git`.
 * @returns What git printed.
 */
function git(...args: string[]): string {
  const isolated = [
    "-c",
    "user.name=Campfire",
    "-c",
    "user.email=campfire@example.com",
    "-c",
    "commit.gpgsign=false",
    "-c",
    "tag.gpgsign=false",
    "-c",
    "core.hooksPath=/dev/null",
  ]
  // The developer's or the runner's own git, as the code under test uses.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  const result = spawnSync("git", [...isolated, ...args], { cwd: repo, encoding: "utf8", env })
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`)
  }
  return result.stdout.trim()
}

/**
 * Commits a change to each of the given files under a subject.
 * @param subject - The commit's subject.
 * @param files - The repository-relative files to touch.
 * @returns The new commit's full SHA.
 */
function commit(subject: string, ...files: string[]): string {
  for (const file of files) {
    const target = path.join(repo, file)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, `${subject}\n`, { flag: "a" })
  }
  git("add", "--all")
  git("commit", "--quiet", "--message", subject)
  return git("rev-parse", "HEAD")
}

/**
 * Runs one of the release scripts inside the throwaway repository, or a clone of it.
 * @param script - The script's file name, beside this test.
 * @param artifact - The artifact argument.
 * @param cwd - The repository to run it in, the throwaway one unless given.
 * @returns Its exit status and what it printed.
 */
function run(
  script: string,
  artifact: string,
  cwd = repo,
): { output: string; status: number | null } {
  const result = spawnSync(process.execPath, [path.join(here, script), artifact], {
    cwd,
    encoding: "utf8",
    env,
  })
  return { output: result.stdout.trim(), status: result.status }
}

/**
 * Makes a shallow clone of the throwaway repository and hands it to a callback.
 * @param use - What to do with the clone's path.
 */
function withShallowClone(use: (clone: string) => void): void {
  const shallow = mkdtempSync(path.join(tmpdir(), "campfire-release-shallow-"))
  try {
    git("clone", "--quiet", "--depth", "1", `file://${repo}`, shallow)
    use(shallow)
  } finally {
    rmSync(shallow, { force: true, recursive: true })
  }
}

beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), "campfire-release-"))
  git("init", "--quiet", "--initial-branch=main")
  // Every git call below writes, so the test refuses to go on unless git resolves to the
  // throwaway repository rather than one the environment points at.
  if (realpathSync(git("rev-parse", "--show-toplevel")) !== realpathSync(repo)) {
    throw new Error(`git does not resolve to the throwaway repository at ${repo}`)
  }
  commit("chore: start", "README.md")
})

afterEach(() => {
  rmSync(repo, { force: true, recursive: true })
})

describe("an artifact's history, read from a repository", () => {
  it("finds the newest release by version rather than by tag order", () => {
    git("tag", "web-v2026.9.0")
    git("tag", "web-v2026.10.0")
    git("tag", "web-vnext")

    expect(newestRelease("web", repo, { reachable: false })?.tag).toBe("web-v2026.10.0")
    expect(newestRelease("apple", repo, { reachable: false })).toBeUndefined()
  })

  it("considers only the releases HEAD descends from when asked to", () => {
    const behind = commit("feat: first", "apps/apple/a.swift")
    commit("feat: second", "apps/apple/b.swift")
    git("tag", "apple-v2026.2.0")
    git("checkout", "--quiet", behind)
    git("tag", "apple-v2026.1.0")

    const newest = newestRelease("apple", repo, { reachable: false })
    expect(newest?.tag).toBe("apple-v2026.2.0")
    expect(newest !== undefined && isAncestorOfHead(newest, repo)).toBe(false)
    expect(newestRelease("apple", repo, { reachable: true })?.tag).toBe("apple-v2026.1.0")
  })

  it("lists the commits since a release that touch the artifact, newest first", () => {
    git("tag", "android-v2026.1.0")
    const fix = commit("fix: a crash", "apps/android/a.kt")
    commit("docs: a page", "docs/page.md")
    const feat = commit("feat: a screen", "apps/android/b.kt")

    const release = newestRelease("android", repo, { reachable: true })
    expect(commitsSince("android", release, repo)).toEqual([
      { sha: feat, subject: "feat: a screen" },
      { sha: fix, subject: "fix: a crash" },
    ])
    expect(commitsSince("android", undefined, repo)).toHaveLength(2)
  })

  it("reads the web's paths as globs", () => {
    commit("fix: a deep module file", "modules/participants/src/data/list.ts")
    commit("feat: a nested package manifest", "apps/android/package.json")

    expect(commitsSince("web", undefined, repo).map((c) => c.subject)).toEqual([
      "fix: a deep module file",
    ])
  })

  it("gives a build the release it is, or the release it follows and the count", () => {
    expect(readBuildVersion("web", repo)).toBe("0.0.0")

    commit("feat: a screen", "apps/web/src/screen.tsx")
    expect(readBuildVersion("web", repo)).toBe("0.0.0+1")

    git("tag", "web-v2026.22.0")
    expect(readBuildVersion("web", repo)).toBe("2026.22.0")

    commit("docs: a page", "docs/page.md")
    commit("chore: a tweak", "apps/web/src/screen.tsx")
    commit("fix: a bug", "libraries/ui/src/a.ts")
    expect(readBuildVersion("web", repo)).toBe("2026.22.0+2")
  })

  it("names the commit the repository is at", () => {
    expect(headCommit(repo)).toMatch(/^[0-9a-f]{40}$/)
  })

  it("refuses a shallow clone, and a directory outside any repository", () => {
    git("tag", "web-v2026.8.1")
    commit("fix: a screen", "apps/web/src/screen.tsx")

    withShallowClone((clone) => {
      expect(() => {
        requireFullHistory(clone)
      }).toThrow("shallow")
      expect(() => readBuildVersion("web", clone)).toThrow("shallow")
    })

    const outside = mkdtempSync(path.join(tmpdir(), "campfire-release-outside-"))
    try {
      expect(() => headCommit(outside)).toThrow("git rev-parse HEAD failed")
    } finally {
      rmSync(outside, { force: true, recursive: true })
    }
  })

  it("fails rather than answer when a release's tag is gone", () => {
    expect(() =>
      isAncestorOfHead(
        { tag: "web-v2026.1.0", version: { feature: 1, patch: 0, year: 2026 } },
        repo,
      ),
    ).toThrow("merge-base")
  })
})

describe("the next version, printed by next-version.ts", () => {
  it("counts a commit toward the artifacts whose paths it touches, and no others", () => {
    commit("feat: add a shell screen", "apps/android/Screen.kt")

    expect(run("next-version.ts", "android").output).toBe(`${year}.1.0`)
    expect(run("next-version.ts", "apple").output).toBe("")
    expect(run("next-version.ts", "web").output).toBe("")
  })

  it("answers the same on a re-run, and nothing once the version is tagged", () => {
    git("tag", "web-v2026.8.1")
    commit("feat: a screen", "apps/web/src/screen.tsx")

    const earned = thisYear > 2026 ? `${year}.1.0` : "2026.9.0"
    expect(run("next-version.ts", "web").output).toBe(earned)
    expect(run("next-version.ts", "web").output).toBe(earned)

    git("tag", `web-v${earned}`)
    expect(run("next-version.ts", "web")).toEqual({ output: "", status: 0 })
  })

  it("releases nothing from a commit behind the newest release", () => {
    commit("feat: first", "apps/apple/a.swift")
    const behind = git("rev-parse", "HEAD")
    commit("feat: second", "apps/apple/b.swift")
    git("tag", "apple-v2026.1.0")
    git("checkout", "--quiet", behind)

    expect(run("next-version.ts", "apple")).toEqual({ output: "", status: 0 })
  })

  it("refuses a shallow clone and an unknown artifact", () => {
    git("tag", "web-v2026.8.1")
    commit("fix: a screen", "apps/web/src/screen.tsx")

    withShallowClone((clone) => {
      expect(run("next-version.ts", "web", clone)).toEqual({ output: "", status: 1 })
    })
    expect(run("next-version.ts", "desktop").status).toBe(1)
  })
})

describe("the build version, printed by build-version.ts", () => {
  it("prints the release and the count of commits since it", () => {
    git("tag", "web-v2026.22.0")
    commit("fix: a screen", "apps/web/src/screen.tsx")

    expect(run("build-version.ts", "web")).toEqual({ output: "2026.22.0+1", status: 0 })
  })

  it("refuses a shallow clone and an unknown artifact", () => {
    withShallowClone((clone) => {
      expect(run("build-version.ts", "web", clone).status).toBe(1)
    })
    expect(run("build-version.ts", "desktop").status).toBe(1)
  })
})

describe("the release notes, printed by release-notes.ts", () => {
  it("lists the commits since the last release, grouped", () => {
    git("tag", "apple-v2026.1.0")
    commit("fix: a crash", "apps/apple/a.swift")
    const feat = commit("feat: a screen", "apps/apple/b.swift")

    const { output, status } = run("release-notes.ts", "apple")
    expect(status).toBe(0)
    expect(output).toContain(`## Features\n\n- feat: a screen (${feat.slice(0, 7)})`)
    expect(output).toContain("## Fixes")
  })

  it("refuses a shallow clone and an unknown artifact", () => {
    withShallowClone((clone) => {
      expect(run("release-notes.ts", "web", clone).status).toBe(1)
    })
    expect(run("release-notes.ts", "desktop").status).toBe(1)
  })
})
