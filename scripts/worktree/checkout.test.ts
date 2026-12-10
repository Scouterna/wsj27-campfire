import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { checkout } from "./checkout.ts"

// A worktree's address is plain http on a name that never leaves the machine, and that
// address is what these cases assert.
/* eslint-disable unicorn/prefer-https */

const declaration = [
  "# The main checkout's numbers.",
  "step 10",
  "slots 19",
  "",
  "web 3000",
  "guidebook 3001",
  "storybook 3002 # Beside the guidebook.",
  "arch 3003",
  "front-door 8000",
  "mock 8003",
  "",
].join("\n")

const declaredPorts = {
  arch: 3003,
  "front-door": 8000,
  guidebook: 3001,
  mock: 8003,
  storybook: 3002,
  web: 3000,
}

let base = ""
let root = ""

/**
 * Writes a file under the temporary folder, with the folders above it.
 * @param file - The file's path.
 * @param text - What it holds.
 */
function write(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, text)
}

/**
 * Makes the checkout a worktree whose git administrative directory is elsewhere.
 * @param gitdir - What the `.git` file names, absolute or relative to the checkout.
 * @param record - The slot record to write there, or none.
 */
function asWorktree(gitdir: string, record?: string): void {
  write(path.join(root, ".git"), `gitdir: ${gitdir}\n`)
  const directory = path.resolve(root, gitdir)
  mkdirSync(directory, { recursive: true })
  if (record !== undefined) {
    write(path.join(directory, "campfire-checkout"), record)
  }
}

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), "campfire-checkout-"))
  root = path.join(base, "campfire-44-poll")
  write(path.join(root, "config", "ports", "ports.txt"), declaration)
})

afterEach(() => {
  rmSync(base, { force: true, recursive: true })
})

describe("the checkout a configuration file resolves", () => {
  it("is the main checkout on the declared ports where .git is a directory", () => {
    mkdirSync(path.join(root, ".git"))

    expect(checkout(root, {})).toEqual({
      name: undefined,
      origin: "http://localhost:8000",
      ports: declaredPorts,
      serverHost: "localhost",
      slot: 0,
    })
  })

  it("is the main checkout where there is no repository, as in the image build", () => {
    expect(checkout(root, {}).slot).toBe(0)
  })

  it("moves every port by the slot's step in a worktree, and answers at its name", () => {
    asWorktree(
      path.join(base, "main", ".git", "worktrees", "poll"),
      "name campfire-44-poll\nslot 2\n",
    )

    expect(checkout(root, {})).toEqual({
      name: "campfire-44-poll",
      origin: "http://campfire-44-poll.localhost",
      ports: {
        arch: 3023,
        "front-door": 8020,
        guidebook: 3021,
        mock: 8023,
        storybook: 3022,
        web: 3020,
      },
      serverHost: "campfire-44-poll.localhost",
      slot: 2,
    })
  })

  it("reads a git directory named relative to the worktree", () => {
    asWorktree("../main/.git/worktrees/poll", "name poll\nslot 1\n")

    expect(checkout(root, {}).ports.web).toBe(3010)
  })

  it("puts the shared front door's port in the address only when it is not 80", () => {
    asWorktree("../admin", "name poll\nslot 1\n")

    expect(checkout(root, { CAMPFIRE_FRONT_DOOR_PORT: "80" }).origin).toBe("http://poll.localhost")
    expect(checkout(root, { CAMPFIRE_FRONT_DOOR_PORT: "18080" }).origin).toBe(
      "http://poll.localhost:18080",
    )
  })

  it.each([
    ["no record", undefined],
    ["a record without a slot", "name poll\n"],
    ["a record without a name", "slot 1\n"],
    ["a record whose slot is no number", "name poll\nslot one\n"],
    ["a record holding the main checkout's slot", "name poll\nslot 0\n"],
  ])("refuses a worktree with %s, naming the setup", (_case, record) => {
    asWorktree("../admin", record)

    expect(() => checkout(root, {})).toThrow("run pnpm setup:worktree")
  })

  it("refuses a .git file that names no git directory", () => {
    write(path.join(root, ".git"), "not a worktree\n")

    expect(() => checkout(root, {})).toThrow("run pnpm setup:worktree")
  })

  it("takes the slot, the name, and the origin from the environment over the record", () => {
    asWorktree("../admin", "name poll\nslot 1\n")

    expect(
      checkout(root, {
        CAMPFIRE_NAME: "other",
        CAMPFIRE_ORIGIN: "http://localhost:8030",
        CAMPFIRE_SLOT: "3",
      }),
    ).toMatchObject({
      name: "other",
      origin: "http://localhost:8030",
      serverHost: "other.localhost",
      slot: 3,
    })
    expect(checkout(root, { CAMPFIRE_NAME: "other", CAMPFIRE_SLOT: "3" }).origin).toBe(
      "http://other.localhost",
    )
  })

  it("runs on the declared ports under slot 0 from the environment, in a worktree too", () => {
    asWorktree("../admin")

    expect(checkout(root, { CAMPFIRE_NAME: "ignored", CAMPFIRE_SLOT: "0" })).toEqual({
      name: undefined,
      origin: "http://localhost:8000",
      ports: declaredPorts,
      serverHost: "localhost",
      slot: 0,
    })
  })

  it("ignores an origin in the environment that came with no slot", () => {
    asWorktree("../admin", "name poll\nslot 1\n")

    expect(checkout(root, { CAMPFIRE_ORIGIN: "http://elsewhere.localhost" }).origin).toBe(
      "http://poll.localhost",
    )
  })

  it("reads an empty slot in the environment as none", () => {
    mkdirSync(path.join(root, ".git"))

    expect(checkout(root, { CAMPFIRE_SLOT: "" }).slot).toBe(0)
  })

  it.each([
    ["a slot that is no number", { CAMPFIRE_NAME: "poll", CAMPFIRE_SLOT: "two" }],
    ["a worktree's slot without a name", { CAMPFIRE_SLOT: "2" }],
    ["a worktree's slot with an empty name", { CAMPFIRE_NAME: "", CAMPFIRE_SLOT: "2" }],
  ])("refuses %s in the environment", (_case, environment) => {
    expect(() => checkout(root, environment)).toThrow("CAMPFIRE_SLOT")
  })

  it.each([
    ["a missing server", declaration.replace("mock 8003\n", "")],
    ["a port that is no number", declaration.replace("web 3000", "web three-thousand")],
    ["a missing step", declaration.replace("step 10\n", "")],
  ])("refuses a declaration with %s", (_case, text) => {
    write(path.join(root, "config", "ports", "ports.txt"), text)

    expect(() => checkout(root, {})).toThrow("config/ports/ports.txt")
  })

  it("refuses a checkout that has no declaration", () => {
    rmSync(path.join(root, "config"), { recursive: true })

    expect(() => checkout(root, {})).toThrow("config/ports/ports.txt")
  })

  it("reads the process's own environment when given none", () => {
    mkdirSync(path.join(root, ".git"))
    const kept = process.env["CAMPFIRE_SLOT"]
    delete process.env["CAMPFIRE_SLOT"]

    try {
      expect(checkout(root).slot).toBe(0)
    } finally {
      if (kept !== undefined) {
        process.env["CAMPFIRE_SLOT"] = kept
      }
    }
  })
})
