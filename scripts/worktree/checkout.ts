// What a checkout runs on, for the configuration files that start a server. The shell
// scripts resolve the same thing in checkout.sh, from the same files: the port
// declaration in the checkout, and the slot recorded in the worktree's git
// administrative directory.

import { readFileSync, statSync } from "node:fs"
import path from "node:path"

/**
 * A server with a declared port.
 */
export type PortName = "arch" | "front-door" | "guidebook" | "mock" | "storybook" | "web"

/**
 * What a checkout runs on: its slot, its ports, and the address a browser uses.
 */
export type Checkout = {
  /**
   * The name the checkout answers at, undefined in the main checkout, which needs none.
   */
  readonly name: string | undefined
  /**
   * The address a browser uses, with the front door's port only in the main checkout.
   */
  readonly origin: string
  /**
   * Each server's port in this checkout's slot.
   */
  readonly ports: Readonly<Record<PortName, number>>
  /**
   * The host a server of this checkout is reached at beside its own port.
   */
  readonly serverHost: string
  /**
   * Zero in the main checkout, and the worktree's own slot otherwise.
   */
  readonly slot: number
}

const noPorts = "This worktree has no ports yet – run pnpm setup:worktree"

/**
 * Reads a file's text.
 * @param file - The file to read.
 * @returns The text, or nothing where the file cannot be read.
 */
function readText(file: string): string {
  try {
    return readFileSync(file, "utf8")
  } catch {
    return ""
  }
}

/**
 * Reads a file of `<name> <value>` lines, where `#` starts a comment.
 * @param file - The file to read.
 * @returns The value under each name, or nothing at all when the file cannot be read.
 */
function readPairs(file: string): Map<string, string> {
  const pairs = new Map<string, string>()
  for (const line of readText(file).split("\n")) {
    const [name, value] = line.replace(/#.*/, "").trim().split(/\s+/, 2)
    if (name !== undefined && value !== undefined) {
      pairs.set(name, value)
    }
  }
  return pairs
}

/**
 * Reads a whole number.
 * @param text - The text that should hold nothing but digits.
 * @returns The number, or undefined for anything else.
 */
function wholeNumber(text: string | undefined): number | undefined {
  return text !== undefined && /^\d+$/.test(text) ? Number(text) : undefined
}

/**
 * Reads where a worktree's `.git` file says its git administrative directory is. Git is
 * not asked, because it answers with the caller's directory when a hook exported
 * `GIT_DIR`.
 * @param root - The checkout's root.
 * @returns The directory, or undefined in a main checkout, whose `.git` is a directory,
 *   and in a tree with no repository, which is the image build.
 */
function gitDirectory(root: string): string | undefined {
  const gitFile = path.join(root, ".git")
  if (statSync(gitFile, { throwIfNoEntry: false })?.isFile() !== true) {
    return undefined
  }
  const named = /^gitdir: (.+)$/m.exec(readFileSync(gitFile, "utf8"))?.[1]
  if (named === undefined) {
    throw new Error(noPorts)
  }
  return path.resolve(root, named)
}

/**
 * Works out the slot a checkout holds and the name it answers at.
 * @param root - The checkout's root.
 * @param environment - The environment that may carry them.
 * @returns The slot, with a name wherever the slot is not the main checkout's.
 */
function slotAndName(
  root: string,
  environment: NodeJS.ProcessEnv,
): { name: string | undefined; slot: number } {
  const given = environment["CAMPFIRE_SLOT"]
  if (given !== undefined && given !== "") {
    const slot = wholeNumber(given)
    const name = environment["CAMPFIRE_NAME"]
    if (slot === undefined || (slot > 0 && (name === undefined || name === ""))) {
      throw new Error(
        "CAMPFIRE_SLOT needs a slot number, and CAMPFIRE_NAME beside it in a worktree",
      )
    }
    return { name: slot === 0 ? undefined : name, slot }
  }

  const directory = gitDirectory(root)
  if (directory === undefined) {
    return { name: undefined, slot: 0 }
  }
  const record = readPairs(path.join(directory, "campfire-checkout"))
  const slot = wholeNumber(record.get("slot"))
  const name = record.get("name")
  if (slot === undefined || slot === 0 || name === undefined) {
    throw new Error(noPorts)
  }
  return { name, slot }
}

/**
 * Resolves the checkout at a root. A slot in the environment wins, which is how a start
 * script hands its checkout to what it starts. Call it only where a server is about to
 * start, so a build or a check still runs in a worktree that has no ports.
 * @param root - The repository root, passed in because Vite and VitePress bundle their
 *   config to another file, so this module's own location is not the repository's.
 * @param environment - The environment to read, defaulting to the process's.
 * @returns The checkout's slot, ports, and address.
 * @throws {Error} When the checkout is a worktree that has not been set up, or the
 *   declaration lacks a port.
 */
export function checkout(root: string, environment: NodeJS.ProcessEnv = process.env): Checkout {
  const declared = readPairs(path.join(root, "config", "ports", "ports.txt"))
  const { name, slot } = slotAndName(root, environment)
  const step = wholeNumber(declared.get("step"))

  const port = (server: PortName): number => {
    const number = wholeNumber(declared.get(server))
    if (number === undefined || step === undefined) {
      throw new Error(`config/ports/ports.txt declares no number for ${server}, or no step`)
    }
    return number + slot * step
  }
  const ports = {
    arch: port("arch"),
    "front-door": port("front-door"),
    guidebook: port("guidebook"),
    mock: port("mock"),
    storybook: port("storybook"),
    web: port("web"),
  }

  if (name === undefined) {
    return {
      name,
      origin: `http://localhost:${String(ports["front-door"])}`,
      ports,
      serverHost: "localhost",
      slot,
    }
  }

  // The shared front door's port is in the address only when it is not the one a
  // browser assumes, which is a test or a scratch run.
  const frontDoor = environment["CAMPFIRE_FRONT_DOOR_PORT"] ?? "80"
  const serverHost = `${name}.localhost`
  const given =
    environment["CAMPFIRE_SLOT"] === undefined ? undefined : environment["CAMPFIRE_ORIGIN"]
  const suffix = frontDoor === "80" ? "" : `:${frontDoor}`
  return {
    name,
    origin: given ?? `http://${serverHost}${suffix}`,
    ports,
    serverHost,
    slot,
  }
}
