/**
 * Where the web application is running, answered once and never again.
 *
 * The facts this reads – the webview's User-Agent, the page's host name, and the build's
 * meta tags – are fixed before the document runs, so every answer is available
 * synchronously at module evaluation, before React renders anything. There is no message
 * to wait for, and therefore no frame in which the wrong chrome is on screen.
 */

/**
 * The place the web application runs in – an ordinary browser, or a webview inside a
 * native shell.
 */
export type Tier = "browser" | "shell"

/**
 * The deployment a page was served from, told apart by its host name only so the page
 * can say on screen where it runs. Nothing else may branch on it, because the image is
 * the same in every environment (ADR 012, ADR 044).
 */
export type Environment = "dev" | "local" | "prod" | "staging"

/**
 * The build a page belongs to, as its head names it – `unknown` for a value the build
 * could not tell.
 */
export interface Build {
  /**
   * The full commit the build was made from.
   */
  readonly commit: string
  /**
   * The release, or the release it builds on and how many commits follow it –
   * `2026.22.0+3`.
   */
  readonly version: string
}

/**
 * The length a commit is shown at – long enough to find it, short enough to read.
 */
const shortCommitLength = 7

/**
 * Shortens a commit to the form every screen shows it in, so a marker and a profile
 * name a build the same way.
 *
 * @param commit the full commit, or `unknown`
 * @returns Its first seven characters, or `unknown` as it is.
 */
export function shortCommit(commit: string): string {
  return commit.slice(0, shortCommitLength)
}

/**
 * What the shells append to the webview's User-Agent to announce themselves.
 */
const shellToken = "CampfireShell"

/**
 * The one host name that is prod. Everything else shows a marker, so an address nobody
 * listed still says it is not the real thing.
 */
const productionHost = "campfire.wsj27.se"

/**
 * Reads the tier off the User-Agent. Node and a worker may have no `navigator`, so an
 * absent one is the browser tier rather than a crash at import time.
 *
 * @returns The tier this document is running in.
 */
function detectTier(): Tier {
  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent
  return userAgent.includes(shellToken) ? "shell" : "browser"
}

/**
 * Names the environment a host name belongs to: prod's own name is prod, a name with a
 * `staging` label is staging, a machine's own name or address is local, and any other
 * name is dev – so an unknown host shows a marker rather than passing for prod.
 *
 * @param hostname the host name as `location.hostname` spells it, an IPv6 address in
 * brackets; an empty one, as where there is no location, is local
 * @returns The environment that host serves.
 */
export function environmentOf(hostname: string): Environment {
  const name = hostname.toLowerCase().replace(/\.$/u, "")
  if (name === productionHost) {
    return "prod"
  }
  const labels = name.split(".")
  if (labels.includes("staging")) {
    return "staging"
  }
  const isAddress = /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(name) || name.startsWith("[")
  const isLocalName =
    name === "" ||
    name === "localhost" ||
    labels.at(-1) === "localhost" ||
    labels.at(-1) === "local"
  return isAddress || isLocalName ? "local" : "dev"
}

/**
 * Reads the build out of the page head's meta tags. A tag that is missing or empty is
 * `unknown`, never an error, because a page served without them – the dev server before
 * the build is told its version, a test – still runs.
 *
 * @param read answers a meta tag's content by its name, or nothing when there is none
 * @returns The build's version and commit.
 */
export function buildOf(read: (name: string) => string | undefined): Build {
  return { commit: known(read("campfire-commit")), version: known(read("campfire-version")) }
}

/**
 * Settles one value read from the head.
 *
 * @param value the tag's content, if there was a tag
 * @returns The value trimmed, or `unknown` for nothing or blank.
 */
function known(value: string | undefined): string {
  const trimmed = value?.trim() ?? ""
  return trimmed === "" ? "unknown" : trimmed
}

/**
 * Reads a meta tag's content from this document, where there is one.
 *
 * @param name the tag's `name`
 * @returns Its content, or undefined without a document or a tag.
 */
function readMeta(name: string): string | undefined {
  if (typeof document === "undefined") {
    return undefined
  }
  const tags = [...document.querySelectorAll("meta")]
  return tags.find((tag) => tag.name === name)?.content
}

/**
 * The host, frozen at module evaluation so every reader sees the same answer and no two
 * components can disagree about it.
 */
export const host: {
  readonly build: Build
  readonly environment: Environment
  readonly tier: Tier
} = Object.freeze({
  build: Object.freeze(buildOf(readMeta)),
  environment: environmentOf(typeof location === "undefined" ? "" : location.hostname),
  tier: detectTier(),
})
