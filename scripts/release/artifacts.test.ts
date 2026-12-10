import { describe, expect, it } from "vitest"

import { artifactSpec, parseArtifact } from "./artifacts.ts"

describe("what each artifact's version counts", () => {
  it("counts each shell's own directory", () => {
    expect(artifactSpec("android")).toEqual({ paths: ["apps/android/"], prefix: "android-v" })
    expect(artifactSpec("apple")).toEqual({ paths: ["apps/apple/"], prefix: "apple-v" })
  })

  it("counts what the web image is made from, as glob pathspecs", () => {
    const spec = artifactSpec("web")

    expect(spec.prefix).toBe("web-v")
    expect(spec.paths).toContain(":(glob)apps/web/**")
    expect(spec.paths).toContain(":(glob)config/environments/prod/Dockerfile")
    for (const pathspec of spec.paths) {
      expect(pathspec.startsWith(":(glob)")).toBe(true)
    }
  })
})

describe("an artifact named on the command line", () => {
  it("finds each artifact by its name", () => {
    expect(parseArtifact("android")).toBe("android")
    expect(parseArtifact("apple")).toBe("apple")
    expect(parseArtifact("web")).toBe("web")
  })

  it("finds nothing for another name or a missing argument", () => {
    expect(parseArtifact("desktop")).toBeUndefined()
    expect(parseArtifact(undefined)).toBeUndefined()
  })
})
