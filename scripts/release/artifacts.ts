// The parts of Campfire versioned on their own – the web application and each shell –
// and which commits count toward each one's version. An artifact is a tag prefix and a
// set of git pathspecs, so the release scripts ask git one question per artifact.

/**
 * A part of Campfire released under a version of its own.
 */
export type Artifact = "android" | "apple" | "web"

/**
 * An artifact's tag prefix and the git pathspecs whose commits count toward it.
 */
export type ArtifactSpec = {
  /**
   * The git pathspecs whose commits count toward the artifact's version.
   */
  readonly paths: readonly string[]
  /**
   * What the artifact's tags start with, followed by the version.
   */
  readonly prefix: string
}

/**
 * Every artifact, in the order a usage message names them.
 */
export const artifacts: readonly Artifact[] = ["android", "apple", "web"]

// Everything the web image is made from: the application and the workspace packages it
// bundles, the build's configuration and the release scripts it loads, the image's own
// files, the toolchain pins, and the workflows that build and release it. Git's glob magic lets `**` cross directories and keeps a bare
// name at the root, where a plain pathspec would treat `**` as two ordinary stars.
const webPaths = [
  "apps/web/**",
  "modules/**",
  "libraries/**",
  "config/vite/**",
  "scripts/release/**",
  "config/environments/prod/Dockerfile",
  "config/environments/prod/image.Caddyfile",
  "tsconfig.json",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  ".tool-versions",
  ".dockerignore",
  ".github/workflows/preview_web.yml",
  ".github/workflows/release_web.yml",
].map((path) => `:(glob)${path}`)

/**
 * Returns what an artifact's tags are called and which commits count toward it.
 * @param artifact - The artifact to describe.
 * @returns The artifact's tag prefix and pathspecs.
 */
export function artifactSpec(artifact: Artifact): ArtifactSpec {
  switch (artifact) {
    case "android": {
      return { paths: ["apps/android/"], prefix: "android-v" }
    }
    case "apple": {
      return { paths: ["apps/apple/"], prefix: "apple-v" }
    }
    case "web": {
      return { paths: webPaths, prefix: "web-v" }
    }
  }
}

/**
 * Finds the artifact a command-line argument names.
 * @param name - The argument, which may be missing.
 * @returns The artifact, or undefined when the argument names none.
 */
export function parseArtifact(name: string | undefined): Artifact | undefined {
  return artifacts.find((artifact) => artifact === name)
}
