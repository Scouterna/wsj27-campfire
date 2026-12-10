import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import { once } from "node:events"
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { createServer, type Server } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { checkout } from "./checkout.ts"

const here = path.dirname(fileURLToPath(import.meta.url))
const realRepository = path.join(here, "..", "..")

// The files the throwaway repository carries, so the scripts under test resolve their
// checkout as the throwaway one and never as this repository.
const copied = [
  ".githooks/post-checkout",
  "scripts/start/helpers.sh",
  "scripts/start/stop.sh",
  "scripts/worktree/checkout.sh",
  "scripts/worktree/remove.sh",
  "scripts/worktree/setup.sh",
]

const servers = ["web", "guidebook", "storybook", "arch", "front-door", "mock"] as const
const step = 10
const secret = "PLANTED-CREDENTIAL-0c5d1f"

// A stand-in for the Docker command line. It records every call, answers a call holding
// a rule's text with that rule's answer, fails a call holding a line of the fail file,
// and fails everything while the down file exists, as Docker does when it is not
// running.
const dockerStub = `#!/bin/sh
echo "$*" >>"$STUB_LOG"
[ -e "$STUB_DOWN" ] && exit 1
if [ -e "$STUB_FAIL" ]; then
  while IFS= read -r needle; do
    case "$*" in
      *"$needle"*) exit 1 ;;
    esac
  done <"$STUB_FAIL"
fi
while IFS='|' read -r needle answer; do
  case "$*" in
    *"$needle"*) echo "$answer" ;;
  esac
done <"$STUB_RULES"
exit 0
`

// The developer's or the runner's own Caddy, which the continuous integration of the
// checks does not install.
// eslint-disable-next-line sonarjs/no-os-command-from-path
const hasCaddy = spawnSync("caddy", ["version"]).status === 0

let template = ""
let base = ""
let home = ""
let main = ""
let stubLog = ""
let stubRules = ""
let stubDown = ""
let stubFail = ""
let basePort = 0
let env: NodeJS.ProcessEnv = {}
const servingProcesses: ChildProcess[] = []
const listeningServers: Server[] = []

/**
 * Listens on a port on every interface, as a dev server does.
 * @param port - The port to take.
 * @returns The listening server, or undefined when the port is taken.
 */
async function listen(port: number): Promise<Server | undefined> {
  const server = createServer()
  const outcome = new Promise<boolean>((resolve) => {
    server.once("error", () => {
      resolve(false)
    })
    server.once("listening", () => {
      resolve(true)
    })
  })
  server.listen(port)
  return (await outcome) ? server : undefined
}

/**
 * Finds a declaration's worth of ports nothing on the machine holds, so no case depends
 * on what the machine is running.
 * @returns The lowest of them, the main checkout's first port.
 */
async function reservePorts(): Promise<number> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    // Random only to stay out of the way of a second run of the suite.
    // eslint-disable-next-line sonarjs/pseudo-random
    const candidate = 20_000 + Math.floor(Math.random() * 2500) * step
    const wanted = [0, 1, 2, 3].flatMap((slot) =>
      servers.map((_server, index) => candidate + slot * step + index),
    )
    const taken = await Promise.all(wanted.map((port) => listen(port)))
    await Promise.all(
      taken.flatMap((server) => (server === undefined ? [] : [once(server.close(), "close")])),
    )
    if (taken.every((server) => server !== undefined)) {
      return candidate
    }
  }
  throw new Error("No free range of ports for the throwaway declaration")
}

/**
 * A server's port in a slot of the throwaway declaration.
 * @param server - The server's name.
 * @param slot - The slot, 0 for the main checkout.
 * @returns The port.
 */
function port(server: (typeof servers)[number], slot: number): number {
  return basePort + servers.indexOf(server) + slot * step
}

/**
 * Runs git in the throwaway main checkout, or in another folder, with an identity of
 * its own and without signing, so neither a runner nor a local config fails it.
 * @param args - The arguments to pass to `git`.
 * @param cwd - The folder to run it in, the main checkout unless given.
 * @returns What git printed, on both streams, since a hook's output arrives on either.
 */
function git(args: string[], cwd = main): string {
  const isolated = [
    "-c",
    "user.name=Campfire",
    "-c",
    "user.email=campfire@example.com",
    "-c",
    "commit.gpgsign=false",
  ]
  // The developer's or the runner's own git, as the scripts under test use.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  const result = spawnSync("git", [...isolated, ...args], { cwd, encoding: "utf8", env })
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`)
  }
  return `${result.stdout}${result.stderr}`
}

/**
 * Runs one of the throwaway repository's scripts.
 * @param script - The script, relative to the checkout it is run from.
 * @param args - Its arguments.
 * @param options - Where and how to run it.
 * @param options.from - The checkout whose copy of the script runs, the main one unless
 *   given.
 * @param options.extra - Variables to add to the environment.
 * @returns Its exit status and what it printed on both streams.
 */
function run(
  script: string,
  args: string[] = [],
  { extra = {}, from = main }: { extra?: NodeJS.ProcessEnv; from?: string } = {},
): { output: string; status: number | null } {
  // The system's own shell, as the pnpm scripts use.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  const result = spawnSync("sh", [path.join(from, script), ...args], {
    cwd: base,
    encoding: "utf8",
    env: { ...env, ...extra },
  })
  return { output: `${result.stdout}${result.stderr}`, status: result.status }
}

/**
 * Runs the stop command without blocking, so this process can reap a server it started
 * and the command sees it gone.
 * @param from - The checkout whose stop command runs.
 * @returns Its exit status and what it printed on both streams.
 */
async function stop(from: string): Promise<{ output: string; status: number | null }> {
  // The system's own shell, as the pnpm scripts use.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  const child = spawn("sh", [path.join(from, "scripts/start/stop.sh")], { cwd: base, env })
  let output = ""
  child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()))
  child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()))
  const [status] = (await once(child, "close")) as [number | null]
  return { output, status }
}

/**
 * Adds a worktree to the throwaway repository, which fires the hook as it does for a
 * developer.
 * @param name - The folder's name, and the branch's.
 * @param options - How to add it.
 * @param options.hook - False to add it with no hook, as a worktree made before the
 *   setup existed.
 * @param options.parent - The folder to add it in, beside the main checkout unless
 *   given.
 * @returns The worktree's path and what git and the hook printed.
 */
function addWorktree(
  name: string,
  { hook = true, parent = base }: { hook?: boolean; parent?: string } = {},
): { output: string; root: string } {
  mkdirSync(parent, { recursive: true })
  const root = path.join(parent, name)
  const branch = `${path.basename(parent)}-${name}`.replaceAll(/[^a-z0-9-]/gi, "-")
  const output = git([
    "-c",
    `core.hooksPath=${hook ? ".githooks" : "/dev/null"}`,
    "worktree",
    "add",
    "-b",
    branch,
    root,
  ])
  return { output, root }
}

/**
 * Reads a worktree's slot record, found the way the scripts find it.
 * @param root - The worktree's path.
 * @returns The record's text, or undefined when the worktree has none.
 */
function record(root: string): string | undefined {
  const gitdir = /^gitdir: (.+)$/m.exec(readFileSync(path.join(root, ".git"), "utf8"))?.[1] ?? ""
  const file = path.join(path.resolve(root, gitdir), "campfire-checkout")
  return existsSync(file) ? readFileSync(file, "utf8") : undefined
}

/**
 * Reads a checkout's route.
 * @param name - The checkout's name.
 * @returns The route's text, or undefined when the name has none.
 */
function route(name: string): string | undefined {
  const file = path.join(home, "routes", name)
  return existsSync(file) ? readFileSync(file, "utf8") : undefined
}

/**
 * Reads everything the setup writes, to compare one run with the next.
 * @param roots - The worktrees to read.
 * @returns Every route, and each worktree's record and credentials link.
 */
function written(roots: string[]): unknown {
  const routes = readdirSync(path.join(home, "routes")).toSorted((a, b) => a.localeCompare(b))
  return {
    checkouts: roots.map((root) => ({
      link: lstatSync(path.join(root, "config/environments/dev/.env"), {
        throwIfNoEntry: false,
      })?.isSymbolicLink(),
      record: record(root),
    })),
    routes: routes.map((name) => [name, route(name)]),
  }
}

/**
 * Reads what the scripts asked of Docker.
 * @returns Every call, one per line.
 */
function dockerCalls(): string {
  return existsSync(stubLog) ? readFileSync(stubLog, "utf8") : ""
}

/**
 * Starts a process that listens on a port, as a dev server a checkout started would.
 * @param cwd - The folder it runs in, which is what makes it a checkout's own.
 * @param listenOn - The port to listen on.
 * @param options - What the process looks like to whoever lists it.
 * @param options.executable - The file to run it as, this Node unless given.
 * @param options.label - A word to carry on its command line.
 * @returns The process, once it listens.
 */
async function serve(
  cwd: string,
  listenOn: number,
  { executable = process.execPath, label = "" }: { executable?: string; label?: string } = {},
): Promise<ChildProcess> {
  const program = `require("node:net").createServer().listen(${String(listenOn)}, () => console.log("up"))`
  const child = spawn(executable, ["-e", program, ...(label === "" ? [] : [label])], {
    cwd,
    stdio: ["ignore", "pipe", "inherit"],
  })
  servingProcesses.push(child)
  await once(child.stdout, "data")
  return child
}

/**
 * Exports a checkout the way a start script does, and reads the result back.
 * @param root - The checkout to load.
 * @returns The exit status and every `CAMPFIRE_` variable the load exported.
 */
function load(root: string): { status: number | null; values: Record<string, string> } {
  const program = 'repository="$1"; . "$1/scripts/worktree/checkout.sh"; checkout_load; env'
  // The system's own shell, as the pnpm scripts use.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  const result = spawnSync("sh", ["-c", program, "sh", root], { cwd: base, encoding: "utf8", env })
  const values = Object.fromEntries(
    result.stdout
      .split("\n")
      .filter((line) => line.startsWith("CAMPFIRE_"))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
  )
  return { status: result.status, values }
}

/**
 * Runs a few lines of shell as a start script of a checkout would, with the start
 * helpers sourced and the checkout loaded.
 * @param lines - The lines to run.
 * @param from - The checkout to run them in, the main one unless given.
 * @param extra - Variables to add to the environment.
 * @returns The exit status and what the lines printed on both streams.
 */
function start(
  lines: string,
  from = main,
  extra: NodeJS.ProcessEnv = {},
): { output: string; status: number | null } {
  const program = `set -eu\n. "$(dirname "$0")/helpers.sh"\ncheckout_load\n${lines}`
  // The helpers find their checkout from the script's own path, so the lines run under
  // the name of a script beside them. The system's own shell, as the pnpm scripts use.
  const script = path.join(from, "scripts", "start", "lines.sh")
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  const result = spawnSync("sh", ["-c", program, script], {
    cwd: base,
    encoding: "utf8",
    env: { ...env, ...extra },
  })
  return { output: `${result.stdout}${result.stderr}`, status: result.status }
}

/**
 * Runs a few lines of shell as `start` does, without blocking, so several scripts run at
 * once.
 * @param lines - The lines to run.
 * @returns The exit status and what the lines printed on both streams.
 */
async function startBeside(lines: string): Promise<{ output: string; status: number | null }> {
  const program = `set -eu\n. "$(dirname "$0")/helpers.sh"\ncheckout_load\n${lines}`
  const script = path.join(main, "scripts", "start", "lines.sh")
  // The system's own shell, as the pnpm scripts use.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  const child = spawn("sh", ["-c", program, script], { cwd: base, env })
  let output = ""
  child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()))
  child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()))
  const [status] = (await once(child, "close")) as [number | null]
  return { output, status }
}

/**
 * Names a process that has already ended.
 * @returns Its pid, which nothing holds any more.
 */
function deadPid(): number {
  return spawnSync(process.execPath, ["-e", ""]).pid
}

/**
 * Starts a stand-in for the shared front door: a process that lists as a caddy, listens
 * on a port, and is the one the machine directory records.
 * @param listenOn - The port to listen on.
 * @returns The process, once it listens.
 */
async function standInFrontDoor(listenOn: number): Promise<ChildProcess> {
  const executable = path.join(base, "caddy")
  symlinkSync(process.execPath, executable)
  const child = await serve(base, listenOn, { executable })
  mkdirSync(path.join(home, "front-door"), { recursive: true })
  writeFileSync(path.join(home, "front-door", "pid"), `${String(child.pid)}\n`)
  return child
}

/**
 * Reads the Caddyfile the shared front door would be given now.
 * @returns Its text.
 */
function generated(): string {
  const made = start("front_door_generate")
  if (made.status !== 0) {
    throw new Error(`The Caddyfile was not generated: ${made.output}`)
  }
  return readFileSync(path.join(home, "front-door", "Caddyfile"), "utf8")
}

/**
 * Commits the throwaway declaration with a number of slots.
 * @param slots - How many worktrees the machine has room for.
 */
function declare(slots: number): void {
  const lines = [
    "# A throwaway declaration.",
    `step ${String(step)}`,
    `slots ${String(slots)}`,
    ...servers.map((server) => `${server} ${String(port(server, 0))}`),
  ]
  mkdirSync(path.join(main, "config", "ports"), { recursive: true })
  writeFileSync(path.join(main, "config", "ports", "ports.txt"), `${lines.join("\n")}\n`)
  git(["add", "--all"])
  git(["commit", "--quiet", "--message", `chore: declare ${String(slots)} slots`])
}

/**
 * Points everything spawned at stand-ins inside one temporary folder: the machine
 * directory, the user's home, and Docker.
 *
 * Git exports GIT_DIR and its kin to a hook, so under the pre-push hook an inherited
 * environment points every git below at the real repository. Nothing spawned here
 * inherits them, nor a checkout a start script exported.
 * @param folder - The temporary folder.
 * @returns The environment to spawn with.
 */
function environmentIn(folder: string): NodeJS.ProcessEnv {
  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) => !name.startsWith("GIT_") && !name.startsWith("CAMPFIRE_"),
      ),
    ),
    CAMPFIRE_DOCKER: path.join(folder, "docker-stub"),
    CAMPFIRE_FRONT_DOOR_PORT: String(basePort + 9),
    CAMPFIRE_HOME: path.join(folder, "machine"),
    HOME: path.join(folder, "user"),
    STUB_DOWN: path.join(folder, "docker.down"),
    STUB_FAIL: path.join(folder, "docker.fail"),
    STUB_LOG: path.join(folder, "docker.log"),
    STUB_RULES: path.join(folder, "docker.rules"),
  }
}

// The throwaway repository is built once and copied for each case, because building it
// is most of what a case would otherwise spend.
beforeAll(async () => {
  basePort = await reservePorts()
  // Resolved, because git and `pwd -P` both name a worktree by its real path and macOS
  // keeps its temporary folder behind a link.
  const made = mkdtempSync(path.join(tmpdir(), "campfire-setup-template-"))
  template = realpathSync(made)
  env = environmentIn(template)
  main = path.join(template, "campfire")

  mkdirSync(main)
  git(["init", "--quiet", "--initial-branch=main"])
  for (const file of copied) {
    mkdirSync(path.dirname(path.join(main, file)), { recursive: true })
    copyFileSync(path.join(realRepository, file), path.join(main, file))
  }
  cpSync(
    path.join(realRepository, "scripts", "front-door"),
    path.join(main, "scripts", "front-door"),
    { recursive: true },
  )
  for (const environment of ["dev", "prod"]) {
    mkdirSync(path.join(main, "config", "environments", environment), { recursive: true })
    writeFileSync(path.join(main, "config", "environments", environment, "Caddyfile"), "")
  }
  declare(3)
})

afterAll(() => {
  rmSync(template, { force: true, recursive: true })
})

beforeEach(() => {
  const made = mkdtempSync(path.join(tmpdir(), "campfire-setup-"))
  base = realpathSync(made)
  env = environmentIn(base)
  home = path.join(base, "machine")
  main = path.join(base, "campfire")
  stubLog = path.join(base, "docker.log")
  stubRules = path.join(base, "docker.rules")
  stubDown = path.join(base, "docker.down")
  stubFail = path.join(base, "docker.fail")
  writeFileSync(path.join(base, "docker-stub"), dockerStub)
  chmodSync(path.join(base, "docker-stub"), 0o755)
  writeFileSync(stubRules, "")
  mkdirSync(path.join(base, "user"))
  cpSync(path.join(template, "campfire"), main, { recursive: true })

  // Every git call below writes, so the test refuses to go on unless git resolves to the
  // throwaway repository rather than one the environment points at.
  const resolved = git(["rev-parse", "--show-toplevel"]).trim()
  if (realpathSync(resolved) !== main) {
    throw new Error(`git does not resolve to the throwaway repository at ${main}`)
  }
})

afterEach(async () => {
  for (const child of servingProcesses) {
    child.kill("SIGKILL")
  }
  servingProcesses.length = 0
  await Promise.all(listeningServers.map((server) => once(server.close(), "close")))
  listeningServers.length = 0
  rmSync(base, { force: true, recursive: true })
})

describe("a worktree's slot", () => {
  it("is the lowest free one, given by the hook as the worktree is created", () => {
    const first = addWorktree("campfire-44-poll")
    const second = addWorktree("campfire-45-map")

    expect(record(first.root)).toBe("name campfire-44-poll\nslot 1\n")
    expect(record(second.root)).toBe("name campfire-45-map\nslot 2\n")
    expect(route("campfire-44-poll")).toBe(
      `path ${first.root}\nport ${String(port("front-door", 1))}\n`,
    )
    expect(first.output).toContain(
      `campfire-44-poll: slot 1 (new) – http://campfire-44-poll.localhost:${String(basePort + 9)} – web ${String(port("web", 1))}, `,
    )
  })

  it("leaves the main checkout on the declared ports, with no record and no route", () => {
    addWorktree("campfire-44-poll")

    const all = run("scripts/worktree/setup.sh", ["--all"])

    expect(all.status).toBe(0)
    expect(all.output).toContain(
      `campfire: the main checkout – http://localhost:${String(port("front-door", 0))} – web ${String(port("web", 0))}, `,
    )
    expect(existsSync(path.join(main, ".git", "campfire-checkout"))).toBe(false)
    expect(route("campfire")).toBeUndefined()
  })

  it("is kept when a branch is checked out in the worktree", () => {
    const { root } = addWorktree("campfire-44-poll")

    git(["-c", "core.hooksPath=.githooks", "switch", "--quiet", "--create", "another"], root)

    expect(record(root)).toBe("name campfire-44-poll\nslot 1\n")
    expect(existsSync(path.join(main, ".git", "campfire-checkout"))).toBe(false)
  })

  it("changes nothing when the setup runs again", () => {
    writeFileSync(path.join(main, "config/environments/dev/.env"), "A=1\n")
    mkdirSync(path.join(home, "credentials"), { recursive: true })
    writeFileSync(path.join(home, "credentials", "dev.env"), "A=2\n")
    const roots = [addWorktree("one").root, addWorktree("two", { hook: false }).root]

    const first = run("scripts/worktree/setup.sh", ["--all"])
    const before = written(roots)
    const again = run("scripts/worktree/setup.sh", ["--all"])

    expect(first.output).toContain("two: slot 2 (new)")
    expect(again.status).toBe(0)
    expect(again.output).toContain("one: slot 1 (kept)")
    expect(again.output).toContain("two: slot 2 (kept)")
    expect(again.output).not.toContain("linked")
    expect(written(roots)).toEqual(before)
  })

  it("is free again once the worktree is removed", () => {
    const first = addWorktree("one")
    addWorktree("two")

    git(["worktree", "remove", first.root])

    expect(record(addWorktree("three").root)).toBe("name three\nslot 1\n")
  })

  it("is not given when none is left, and the worktree says so", () => {
    declare(1)
    addWorktree("one")

    const second = addWorktree("two")

    expect(second.output).toContain("two: no free slot is left")
    expect(record(second.root)).toBeUndefined()
    expect(route("two")).toBeUndefined()
    expect(run("scripts/worktree/setup.sh", [second.root]).status).toBe(1)
    expect(run("scripts/worktree/setup.sh", ["--all"]).status).toBe(1)
    expect(load(second.root).status).toBe(1)
    expect(run("scripts/start/stop.sh", [], { from: second.root })).toEqual({
      output: "Nothing of this checkout was running.\n",
      status: 0,
    })
    expect(record(second.root)).toBeUndefined()
  })

  it("skips a slot one of whose ports something listens on", async () => {
    const server = await listen(port("mock", 1))
    if (server !== undefined) {
      listeningServers.push(server)
    }

    expect(record(addWorktree("one").root)).toBe("name one\nslot 2\n")
  })

  it("is each worktree's own under an inherited GIT_DIR", () => {
    const first = addWorktree("one", { hook: false })
    const second = addWorktree("two", { hook: false })
    const inherited = { GIT_DIR: path.join(main, ".git"), GIT_WORK_TREE: main }

    run("scripts/worktree/setup.sh", [first.root], { extra: inherited })
    run("scripts/worktree/setup.sh", [second.root], { extra: inherited, from: second.root })

    expect(record(first.root)).toBe("name one\nslot 1\n")
    expect(record(second.root)).toBe("name two\nslot 2\n")
    expect(existsSync(path.join(main, ".git", "campfire-checkout"))).toBe(false)
  })

  it("is given to a worktree with none by the start that needs it", () => {
    const { root } = addWorktree("one", { hook: false })

    const loaded = load(root)

    expect(loaded.status).toBe(0)
    expect(record(root)).toBe("name one\nslot 1\n")
    expect(loaded.values["CAMPFIRE_SLOT"]).toBe("1")
  })
})

describe("a checkout's name", () => {
  it("is its folder's name as a DNS label", () => {
    const { root } = addWorktree("My_Feature.X-")

    expect(record(root)).toBe("name my-feature-x\nslot 1\n")
    expect(route("my-feature-x")).toContain(`path ${root}\n`)
  })

  it("takes its slot when another checkout already answers at it", () => {
    addWorktree("feature")
    const second = addWorktree("feature", { parent: path.join(base, "elsewhere") })

    expect(record(second.root)).toBe("name feature-2\nslot 2\n")
    expect(route("feature-2")).toContain(`path ${second.root}\n`)

    run("scripts/worktree/setup.sh", ["--all"])

    expect(record(second.root)).toBe("name feature-2\nslot 2\n")
  })

  it("is a worktree's to take when the main checkout's folder carries it", () => {
    // A route to the main checkout's port, which no script writes, holds no name either.
    mkdirSync(path.join(home, "routes"), { recursive: true })
    writeFileSync(
      path.join(home, "routes", "campfire"),
      `path ${main}\nport ${String(port("front-door", 0))}\n`,
    )

    const { root } = addWorktree("campfire", { parent: path.join(base, "elsewhere") })

    expect(record(root)).toBe("name campfire\nslot 1\n")
    expect(route("campfire")).toBe(`path ${root}\nport ${String(port("front-door", 1))}\n`)
  })
})

describe("the checkout a start script loads", () => {
  it("is the one the configuration files resolve", () => {
    const { root } = addWorktree("campfire-44-poll")

    const { values } = load(root)
    const resolved = checkout(root, env)

    expect(values).toMatchObject({
      CAMPFIRE_AUTH_PUBLIC_URL: `http://localhost:${String(port("front-door", 0))}/api/__worktree__/campfire-44-poll/api/auth`,
      CAMPFIRE_CONTAINER_WEB_PORT: String(port("web", 0)),
      CAMPFIRE_HANDOFF_PORT: String(port("front-door", 0)),
      CAMPFIRE_IMAGE: "wsj27-campfire:campfire-44-poll",
      CAMPFIRE_NAME: resolved.name,
      CAMPFIRE_ORIGIN: resolved.origin,
      CAMPFIRE_PORT_ARCH: String(resolved.ports.arch),
      CAMPFIRE_PORT_FRONT_DOOR: String(resolved.ports["front-door"]),
      CAMPFIRE_PORT_GUIDEBOOK: String(resolved.ports.guidebook),
      CAMPFIRE_PORT_MOCK: String(resolved.ports.mock),
      CAMPFIRE_PORT_STORYBOOK: String(resolved.ports.storybook),
      CAMPFIRE_PORT_WEB: String(resolved.ports.web),
      CAMPFIRE_PROJECT_DEV: "campfire-44-poll-dev",
      CAMPFIRE_PROJECT_PROD: "campfire-44-poll-prod",
      CAMPFIRE_WORKTREE: resolved.name,
      CAMPFIRE_ROOT: root,
      CAMPFIRE_SERVER_HOST: resolved.serverHost,
      CAMPFIRE_SLOT: String(resolved.slot),
    })
    expect(resolved.ports.web).toBe(port("web", 1))
  })

  it("keeps the main checkout's compose projects, image, and address as they were", () => {
    addWorktree("campfire-44-poll")

    const { values } = load(main)
    const resolved = checkout(main, env)

    expect(values).toMatchObject({
      CAMPFIRE_AUTH_PUBLIC_URL: `http://localhost:${String(port("front-door", 0))}/api/auth`,
      CAMPFIRE_IMAGE: "wsj27-campfire",
      CAMPFIRE_NAME: "campfire",
      CAMPFIRE_ORIGIN: resolved.origin,
      CAMPFIRE_PORT_FRONT_DOOR: String(resolved.ports["front-door"]),
      CAMPFIRE_PORT_WEB: String(port("web", 0)),
      CAMPFIRE_PROJECT_DEV: "dev",
      CAMPFIRE_PROJECT_PROD: "prod",
      // No folder's name, so no front door rule for a worktree's own name matches.
      CAMPFIRE_WORKTREE: "-",
      CAMPFIRE_SERVER_HOST: "localhost",
      CAMPFIRE_SLOT: "0",
    })
  })
})

/**
 * Names the kept dev credentials.
 * @returns The file's path in the stand-in machine directory.
 */
function kept(): string {
  return path.join(home, "credentials", "dev.env")
}

/**
 * Names a checkout's own dev credentials.
 * @param root - The checkout's path.
 * @returns The path of its `.env`.
 */
function own(root: string): string {
  return path.join(root, "config/environments/dev/.env")
}

describe("the credentials", () => {
  beforeEach(() => {
    mkdirSync(path.join(home, "credentials"), { recursive: true })
    writeFileSync(kept(), `OIDC_CLIENT_SECRET=${secret}\n`)
  })

  it("reach a new worktree as a link to the kept file, and never the output", () => {
    const { output, root } = addWorktree("one")

    expect(readlinkSync(own(root))).toBe(kept())
    expect(output).toContain(`linked config/environments/dev/.env to ${kept()}`)
    expect(existsSync(path.join(root, "config/environments/prod/.env"))).toBe(false)

    const again = run("scripts/worktree/setup.sh", ["--all"])
    const removed = run("scripts/worktree/remove.sh", [root])

    expect(`${output}${again.output}${removed.output}${dockerCalls()}`).not.toContain(secret)
  })

  it("leave a checkout's own .env as it is", () => {
    const { root } = addWorktree("one", { hook: false })
    writeFileSync(own(root), `OWN=${secret}\n`)
    writeFileSync(own(main), `MAIN=${secret}\n`)

    const all = run("scripts/worktree/setup.sh", ["--all"])

    expect(lstatSync(own(root)).isSymbolicLink()).toBe(false)
    expect(readFileSync(own(root), "utf8")).toBe(`OWN=${secret}\n`)
    expect(readFileSync(own(main), "utf8")).toBe(`MAIN=${secret}\n`)
    expect(all.output).toContain("keeps its own config/environments/dev/.env")
    expect(all.output).not.toContain(secret)
  })

  it("replace a link that leads nowhere, and keep one that leads elsewhere", () => {
    const { root } = addWorktree("one", { hook: false })
    const elsewhere = path.join(base, "elsewhere.env")
    writeFileSync(elsewhere, "")
    symlinkSync(path.join(base, "gone.env"), own(root))
    symlinkSync(elsewhere, own(main))

    run("scripts/worktree/setup.sh", ["--all"])

    expect(readlinkSync(own(root))).toBe(kept())
    expect(readlinkSync(own(main))).toBe(elsewhere)
  })

  it("link nothing where none are kept, and say how a main checkout hands its own over", () => {
    rmSync(kept())
    const { root } = addWorktree("one")
    writeFileSync(own(main), "")

    const all = run("scripts/worktree/setup.sh", ["--all"])

    expect(lstatSync(own(root), { throwIfNoEntry: false })).toBeUndefined()
    expect(all.output).toContain(
      `mkdir -p ${home}/credentials && mv config/environments/dev/.env ${kept()} && pnpm setup:worktrees`,
    )
  })
})

describe("what a removed worktree leaves", () => {
  it("is deleted by the removal, for that worktree's projects only", () => {
    const done = addWorktree("done")
    const other = addWorktree("other")
    writeFileSync(
      stubRules,
      [
        "volume ls --quiet --filter label=com.docker.compose.project=done-dev|done-dev_data",
        "volume ls --quiet --filter label=com.docker.compose.project=done-prod|done-prod_data",
        "",
      ].join("\n"),
    )

    const removed = run("scripts/worktree/remove.sh", [done.root])

    expect(removed.status).toBe(0)
    expect(removed.output).toContain(
      "done: removed the containers and data of done-dev and done-prod, the image wsj27-campfire:done, its route and its slot.",
    )
    expect(dockerCalls()).toContain(
      "compose --project-name done-dev down --volumes --remove-orphans",
    )
    expect(dockerCalls()).toContain(
      "compose --project-name done-prod down --volumes --remove-orphans",
    )
    expect(dockerCalls()).toContain("volume rm done-dev_data")
    expect(dockerCalls()).toContain("image rm wsj27-campfire:done")
    expect(dockerCalls()).not.toContain("other-")
    expect(dockerCalls()).not.toMatch(/--project-name (dev|prod) /)
    expect(record(done.root)).toBeUndefined()
    expect(route("done")).toBeUndefined()
    expect(record(other.root)).toBe("name other\nslot 2\n")
    expect(record(addWorktree("next").root)).toBe("name next\nslot 1\n")
  })

  it("is deleted by name once the folder is gone", () => {
    const { root } = addWorktree("done")
    rmSync(root, { recursive: true })
    writeFileSync(
      stubRules,
      "ps --all --quiet --filter label=com.docker.compose.project=done-dev|1a2b\n",
    )

    const removed = run("scripts/worktree/remove.sh", ["done"])

    expect(removed.status).toBe(0)
    expect(dockerCalls()).toContain(
      "compose --project-name done-dev down --volumes --remove-orphans",
    )
    expect(route("done")).toBeUndefined()
  })

  it("is left where the project now belongs to another folder", () => {
    const { root } = addWorktree("done")
    const another = path.join(base, "another")
    mkdirSync(another)
    writeFileSync(
      stubRules,
      `ps --all --filter label=com.docker.compose.project=done-prod|${another}\n`,
    )

    const removed = run("scripts/worktree/remove.sh", [root])

    expect(removed.output).toBe(
      [
        `done: its containers and data were left, because done-prod now belongs to ${another}.`,
        "done: removed its route and its slot.",
        "",
      ].join("\n"),
    )
    expect(dockerCalls()).not.toContain("down")
    expect(dockerCalls()).not.toContain(" rm ")
  })

  it("is left where its route names no folder to tell its containers by", () => {
    mkdirSync(path.join(home, "routes"), { recursive: true })
    writeFileSync(path.join(home, "routes", "torn"), "")

    const removed = run("scripts/worktree/remove.sh", ["torn"])
    const asked = start('project_foreign_folder torn-dev ""')

    expect(removed.status).toBe(0)
    expect(removed.output).toBe(
      `torn: its route names no folder, so nothing was removed and its containers and data were left. Delete ${path.join(home, "routes", "torn")} by hand.\n`,
    )
    expect(dockerCalls()).toBe("")
    expect(route("torn")).toBeDefined()
    expect(asked.output).toBe("an unknown folder\n")
  })

  it("is said to be removed only where there was something, and Docker removed it", () => {
    const nothing = addWorktree("nothing")
    const stuck = addWorktree("stuck")
    writeFileSync(
      stubRules,
      "ps --all --quiet --filter label=com.docker.compose.project=stuck-dev|1a2b\n",
    )
    writeFileSync(stubFail, "image inspect\ncompose --project-name stuck-dev down\n")

    const clean = run("scripts/worktree/remove.sh", [nothing.root])
    const failed = run("scripts/worktree/remove.sh", [stuck.root])

    expect(clean.output).toBe("nothing: removed its route and its slot.\n")
    expect(dockerCalls()).not.toContain("--project-name nothing-")
    expect(failed.output).toContain(
      "stuck: Docker would not delete the containers and data of stuck-dev. Its route stays",
    )
    expect(failed.output).toContain("stuck: removed its slot.")
    expect(route("stuck")).toBeDefined()

    rmSync(stuck.root, { recursive: true })
    const all = run("scripts/worktree/setup.sh", ["--all"])

    expect(all.output).toContain(
      "stuck: its folder is gone, but Docker would not delete the containers and data of stuck-dev – its route stays until the next run.",
    )
    expect(all.output).not.toContain("stuck: its folder is gone – removed")
    expect(route("stuck")).toBeDefined()
  })

  it("is named apart from what was deleted, where Docker deleted only some of it", () => {
    const half = addWorktree("half")
    const kept = addWorktree("kept")
    writeFileSync(
      stubRules,
      [
        "ps --all --quiet --filter label=com.docker.compose.project=half-dev|1a2b",
        "ps --all --quiet --filter label=com.docker.compose.project=half-prod|3c4d",
        "ps --all --quiet --filter label=com.docker.compose.project=kept-dev|5e6f",
        "",
      ].join("\n"),
    )
    writeFileSync(stubFail, "compose --project-name half-dev down\nimage rm wsj27-campfire:kept\n")

    const project = run("scripts/worktree/remove.sh", [half.root])
    const image = run("scripts/worktree/remove.sh", [kept.root])

    expect(project.output).toContain(
      "half: Docker would not delete the containers and data of half-dev, though it deleted the containers and data of half-prod. Its route stays",
    )
    expect(image.output).toContain(
      "kept: Docker would not delete the image wsj27-campfire:kept, which was left, though it deleted the containers and data of kept-dev. Its route stays",
    )
    expect(image.output).toContain("kept: removed its running servers, its slot.")
    expect(route("half")).toBeDefined()
    expect(route("kept")).toBeDefined()
  })

  it("is never the main checkout's", () => {
    addWorktree("done")

    expect(run("scripts/worktree/remove.sh", [main]).status).toBe(1)
    run("scripts/worktree/setup.sh")
    expect(run("scripts/worktree/remove.sh", ["campfire"]).status).toBe(1)
    expect(run("scripts/worktree/remove.sh", ["nothing-by-this-name"]).status).toBe(1)
    // A route to the main checkout's port, which no script writes, makes it no worktree.
    writeFileSync(
      path.join(home, "routes", "campfire"),
      `path ${main}\nport ${String(port("front-door", 0))}\n`,
    )
    expect(run("scripts/worktree/remove.sh", ["campfire"]).status).toBe(1)
    expect(dockerCalls()).toBe("")
  })

  it("is deleted when every worktree is brought up to date, and said", () => {
    const gone = addWorktree("gone")
    addWorktree("stays")
    mkdirSync(path.join(home, "routes"), { recursive: true })
    // Routes to a main checkout's port, which no script writes: one whose folder is gone,
    // and one whose folder is there.
    writeFileSync(
      path.join(home, "routes", "old-clone"),
      `path ${path.join(base, "old-clone")}\nport ${String(port("front-door", 0))}\n`,
    )
    writeFileSync(
      path.join(home, "routes", "campfire"),
      `path ${main}\nport ${String(port("front-door", 0))}\n`,
    )
    rmSync(gone.root, { recursive: true })
    writeFileSync(
      stubRules,
      [
        "ps --all --quiet --filter label=com.docker.compose.project=gone-dev|1a2b",
        "volume ls --quiet --filter label=com.docker.compose.project=gone-prod|gone-prod_data",
        "",
      ].join("\n"),
    )

    const all = run("scripts/worktree/setup.sh", ["--all"])

    expect(all.status).toBe(0)
    expect(all.output).toContain(
      "gone: its folder is gone – removed its route, the containers and data of gone-dev and gone-prod, the image wsj27-campfire:gone.",
    )
    expect(all.output).toContain("old-clone: a main checkout has no name – removed its route.")
    expect(all.output).toContain("campfire: a main checkout has no name – removed its route.")
    expect(dockerCalls()).toContain(
      "compose --project-name gone-dev down --volumes --remove-orphans",
    )
    expect(dockerCalls()).not.toContain("stays-")
    expect(dockerCalls()).not.toContain("old-clone")
    expect(dockerCalls()).not.toContain("campfire-")
    expect(dockerCalls()).not.toMatch(/--project-name (dev|prod) /)
    expect(route("gone")).toBeUndefined()
    expect(route("old-clone")).toBeUndefined()
    expect(route("campfire")).toBeUndefined()
    expect(route("stays")).toBeDefined()
  })

  it("keeps its route while Docker is not running, for the next run to delete", () => {
    const { root } = addWorktree("gone")
    rmSync(root, { recursive: true })
    writeFileSync(
      stubRules,
      "ps --all --quiet --filter label=com.docker.compose.project=gone-dev|1a2b\n",
    )
    writeFileSync(stubDown, "")

    const down = run("scripts/worktree/setup.sh", ["--all"])

    expect(down.output).toContain("gone: its folder is gone, but Docker is not running")
    expect(route("gone")).toBeDefined()
    expect(dockerCalls()).not.toContain("down")

    rmSync(stubDown)
    run("scripts/worktree/setup.sh", ["--all"])

    expect(route("gone")).toBeUndefined()
    expect(dockerCalls()).toContain(
      "compose --project-name gone-dev down --volumes --remove-orphans",
    )
  })
})

describe("the stop command", () => {
  it("stops what was started inside its checkout, and names and leaves the rest", async () => {
    const { root } = addWorktree("one")
    const mine = await serve(path.join(root, "config"), port("web", 1))
    const foreign = await serve(base, port("mock", 1))
    const neighbor = await serve(main, port("web", 0))
    const mineExit = once(mine, "exit")

    const stopped = await stop(root)
    await mineExit

    expect(stopped.status).toBe(0)
    expect(stopped.output).toContain(
      `Stopping web on port ${String(port("web", 1))} – pid ${String(mine.pid)}.`,
    )
    expect(stopped.output).toContain(
      `Port ${String(port("mock", 1))} (mock) is held by pid ${String(foreign.pid)}, which was not started in this checkout – left alone.`,
    )
    expect(stopped.output).not.toContain(String(neighbor.pid))
    expect(foreign.exitCode).toBeNull()
    expect(neighbor.exitCode).toBeNull()
  })

  it("takes down the checkout's own compose projects, and leaves a namesake's", () => {
    const { root } = addWorktree("one")
    const another = path.join(base, "another")
    mkdirSync(another)
    writeFileSync(
      stubRules,
      [
        "ps --all --quiet --filter label=com.docker.compose.project=one-dev|1a2b",
        "ps --all --quiet --filter label=com.docker.compose.project=one-prod|3c4d",
        `ps --all --filter label=com.docker.compose.project=one-dev --format|${root}/config/environments/dev`,
        `ps --all --filter label=com.docker.compose.project=one-prod --format|${another}`,
        `ps --quiet --filter label=se.scouterna.wsj27-campfire.checkout=${root}|5e6f`,
        "",
      ].join("\n"),
    )

    const stopped = run("scripts/start/stop.sh", [], { from: root })

    expect(stopped.output).toContain("Taking the containers of one-dev down.")
    expect(stopped.output).toContain(
      `The containers of one-prod belong to ${another} – left alone.`,
    )
    expect(dockerCalls()).toContain("compose --project-name one-dev down\n")
    expect(dockerCalls()).not.toContain("compose --project-name one-prod down")
    expect(dockerCalls()).toContain("stop 5e6f\n")
    expect(dockerCalls()).not.toContain("--volumes")
  })

  it("takes down a compose project left by a folder that no longer exists", async () => {
    await serve(base, port("front-door", 0))
    writeFileSync(
      stubRules,
      [
        `ps --filter publish=${String(port("front-door", 0))} --format|dev-ingress-1|dev|${base}/moved/config/environments/dev|`,
        "ps --all --quiet --filter label=com.docker.compose.project=dev|1a2b",
        `ps --all --filter label=com.docker.compose.project=dev --format|${base}/moved/config/environments/dev`,
        "",
      ].join("\n"),
    )

    const stopped = run("scripts/start/stop.sh")

    expect(stopped.output).not.toContain("left alone")
    expect(stopped.output).toContain("Taking the containers of dev down.")
    expect(dockerCalls()).toContain("compose --project-name dev down\n")
  })

  it("leaves a port Docker publishes for another checkout's container alone", async () => {
    const { root } = addWorktree("one")
    const proxy = await serve(path.join(root, "config"), port("front-door", 1))
    writeFileSync(
      stubRules,
      `ps --filter publish=${String(port("front-door", 1))} --format|dev-ingress-1|dev|/older/config/environments/dev|\n`,
    )

    const stopped = run("scripts/start/stop.sh", [], { from: root })

    expect(stopped.output).toContain(
      `Port ${String(port("front-door", 1))} (front-door) is published by Docker for dev-ingress-1, which is not this checkout's – left alone.`,
    )
    expect(stopped.output).toContain("Nothing of this checkout was running.")
    expect(proxy.exitCode).toBeNull()
  })

  it("says so when nothing of the checkout was running", () => {
    expect(run("scripts/start/stop.sh")).toEqual({
      output: "Nothing of this checkout was running.\n",
      status: 0,
    })
  })
})

describe("a start freeing its port", () => {
  it("stops a process that holds it, whoever started it, and names it", async () => {
    const earlier = await serve(base, port("web", 0))
    const exit = once(earlier, "exit")

    const freed = start(`free_port web ${String(port("web", 0))}`)
    await exit

    expect(freed.status).toBe(0)
    expect(freed.output).toContain(
      `Port ${String(port("web", 0))} (web) is taken by pid ${String(earlier.pid)} – stopping it.`,
    )
  })

  it("stops nothing, and fails, where Docker holds it for another checkout's container", async () => {
    const proxy = await serve(base, port("front-door", 0))
    const older = path.join(base, "older")
    mkdirSync(older)
    writeFileSync(
      stubRules,
      `ps --filter publish=${String(port("front-door", 0))} --format|dev-ingress-1|dev|${older}|\n`,
    )

    const freed = start(`free_port ingress ${String(port("front-door", 0))}`)

    expect(freed.status).toBe(1)
    expect(freed.output).toContain(
      `Port ${String(port("front-door", 0))} (ingress) is published by Docker for dev-ingress-1, which is not this checkout's – nothing was stopped.`,
    )
    expect(freed.output).toContain(`dev, ${older}`)
    expect(freed.output).not.toContain("stopping it")
    expect(proxy.exitCode).toBeNull()
    expect(dockerCalls()).not.toContain("down")
    expect(dockerCalls()).not.toContain("stop")
  })

  it("takes this checkout's own containers down where Docker holds it for them", () => {
    const { root } = addWorktree("one")
    writeFileSync(
      stubRules,
      `ps --filter publish=${String(port("front-door", 1))} --format|one-dev-ingress-1|one-dev|${root}/config/environments/dev|\n`,
    )

    const freed = start(`free_port ingress ${String(port("front-door", 1))}`, root)

    expect(freed.status).toBe(0)
    expect(freed.output).toContain(
      "is held by this checkout's own containers – taking one-dev down.",
    )
    expect(dockerCalls()).toContain("compose --project-name one-dev down\n")
  })

  it("takes down containers under its project's name that a folder now gone left", () => {
    writeFileSync(
      stubRules,
      `ps --filter publish=${String(port("front-door", 0))} --format|dev-ingress-1|dev|${base}/moved/config/environments/dev|\n`,
    )

    const freed = start(`free_port ingress ${String(port("front-door", 0))}`)

    expect(freed.status).toBe(0)
    expect(dockerCalls()).toContain("compose --project-name dev down\n")
  })

  it("stops nothing, and fails, where its compose project holds another folder's container", () => {
    const { root } = addWorktree("one")
    const another = path.join(base, "another")
    mkdirSync(another)
    writeFileSync(
      stubRules,
      [
        `ps --filter publish=${String(port("front-door", 1))} --format|one-dev-ingress-1|one-dev|${root}/config/environments/dev|`,
        `ps --all --filter label=com.docker.compose.project=one-dev --format|${another}`,
        "",
      ].join("\n"),
    )

    const freed = start(`free_port ingress ${String(port("front-door", 1))}`, root)

    expect(freed.status).toBe(1)
    expect(freed.output).toContain(
      `whose compose project one-dev also holds containers started from ${another} – nothing was stopped.`,
    )
    expect(dockerCalls()).not.toContain("down")
  })

  it("never signals Docker where Docker cannot say what holds the port", async () => {
    const proxy = await serve(base, port("front-door", 0), { label: "com.docker.backend" })
    writeFileSync(stubDown, "")

    const freed = start(`free_port ingress ${String(port("front-door", 0))}`)

    expect(freed.status).toBe(1)
    expect(freed.output).toContain(
      `Port ${String(port("front-door", 0))} (ingress) is held by Docker, which would not say for which container – nothing was stopped.`,
    )
    expect(proxy.exitCode).toBeNull()
  })

  it("never signals the shared front door", async () => {
    const frontDoor = await standInFrontDoor(port("front-door", 0))
    const other = await serve(base, port("mock", 0))

    const freed = start(
      `free_port caddy ${String(port("front-door", 0))}\nfree_port mock ${String(port("mock", 0))}`,
    )

    expect(freed.status).toBe(1)
    expect(freed.output).toContain("is held by the shared front door, which a start never stops")
    expect(freed.output).toContain("pnpm stop:front-door")
    expect(frontDoor.exitCode).toBeNull()
    expect(other.exitCode).toBeNull()
  })
})

describe("the shared front door", () => {
  it("passes a worktree's name to its front door, and answers at no main checkout's", () => {
    addWorktree("one")
    run("scripts/worktree/setup.sh", ["--all"])
    // A route to the main checkout's port, which no script writes, is no name either.
    writeFileSync(
      path.join(home, "routes", "old-clone"),
      `path ${base}\nport ${String(port("front-door", 0))}\n`,
    )

    const caddyfile = generated()

    expect(caddyfile).toContain(`:${String(basePort + 9)} {`)
    expect(caddyfile).toContain(
      `\t@one host one.localhost\n\thandle @one {\n\t\treverse_proxy localhost:${String(port("front-door", 1))}\n\t}`,
    )
    expect(caddyfile.match(/ host /g)).toHaveLength(1)
    expect(caddyfile).not.toContain("campfire.localhost")
    expect(caddyfile).not.toContain("old-clone")
    expect(caddyfile).not.toContain("redir http://localhost:")
    expect(caddyfile).toContain(`body "${home}"`)
  })

  it("is neither started nor given a route by a main checkout's start, which only claims", () => {
    const claim = path.join(home, "front-door", "claim")
    const lines = [
      "join_front_door",
      'echo "reason: [$names_reason]"',
      `[ "$(cat "${claim}")" = "$$" ] && echo claimed`,
      "leave_front_door",
      `[ -f "${claim}" ] || echo given-up`,
    ]

    expect(start(lines.join("\n"))).toEqual({
      output: "reason: []\nclaimed\ngiven-up\n",
      status: 0,
    })
    expect(route("campfire")).toBeUndefined()
    expect(existsSync(path.join(home, "front-door", "pid"))).toBe(false)
    expect(existsSync(path.join(home, "front-door", "Caddyfile"))).toBe(false)
  })

  it("drops a request from another machine before any name is answered", () => {
    // A folder's name that is also a word the Caddyfile could have used for itself.
    addWorktree("elsewhere")
    mkdirSync(path.join(home, "front-door"), { recursive: true })
    // A live claim, so the file holds the one site.
    writeFileSync(path.join(home, "front-door", "claim"), `${String(process.pid)}\n`)

    const caddyfile = generated()

    expect(caddyfile).toContain("\torder abort first\n")
    expect(caddyfile).toContain("\t@not_local not remote_ip 127.0.0.1 ::1\n\tabort @not_local\n")
    expect(caddyfile).toContain("\t@elsewhere host elsewhere.localhost\n")
  })

  // Caddy's own reading of the file, where a machine has one: the routes run in the
  // order they are listed, so the abort has to be listed before every answer.
  it.skipIf(!hasCaddy)("is a file Caddy reads with the abort first", () => {
    addWorktree("elsewhere")
    mkdirSync(path.join(home, "front-door"), { recursive: true })
    writeFileSync(path.join(home, "front-door", "claim"), `${String(process.pid)}\n`)
    generated()

    // The developer's or the runner's own Caddy, as the scripts under test use.
    const read = ["adapt", "--config", path.join(home, "front-door", "Caddyfile")]
    // eslint-disable-next-line sonarjs/no-os-command-from-path
    const adapted = spawnSync("caddy", [...read, "--adapter", "caddyfile"], {
      encoding: "utf8",
      env,
    })

    expect(adapted.status).toBe(0)
    expect(adapted.stdout).toContain('"abort":true')
    expect(adapted.stdout.indexOf('"abort":true')).toBeLessThan(
      adapted.stdout.indexOf('"status_code"'),
    )
  })

  it("carries the hand-off while no main checkout claims the port and nothing holds it", async () => {
    const handOff = `\n:${String(port("front-door", 0))} {\n\t@not_local not remote_ip 127.0.0.1 ::1\n\tabort @not_local\n\n\t@handoff path_regexp handoff ^/api/__worktree__/([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(/.*)?$`
    mkdirSync(path.join(home, "front-door"), { recursive: true })
    const claim = path.join(home, "front-door", "claim")

    expect(generated()).toContain(handOff)

    // This process stands for a main checkout's start script that is still running.
    writeFileSync(claim, `${String(process.pid)}\n`)
    expect(generated()).not.toContain(handOff)

    // A script that died left its claim, which blocks nothing.
    const gone = await serve(base, port("mock", 0))
    const exit = once(gone, "exit")
    gone.kill("SIGKILL")
    await exit
    writeFileSync(claim, `${String(gone.pid)}\n`)
    expect(generated()).toContain(handOff)

    // A server these scripts did not start takes the port without claiming it.
    rmSync(claim)
    await serve(base, port("front-door", 0))
    expect(generated()).not.toContain(handOff)
  })

  it("is claimed by one script at a time, which gives up only its own claim", () => {
    const claim = path.join(home, "front-door", "claim")
    const lines = [
      "front_door_claim",
      `[ "$(cat "${claim}")" = "$$" ] && echo claimed`,
      `echo 1 >"${claim}"`,
      "front_door_unclaim",
      `[ -f "${claim}" ] && echo kept`,
      "front_door_claim",
      "front_door_unclaim",
      `[ -f "${claim}" ] || echo given-up`,
    ]

    expect(start(lines.join("\n"))).toEqual({ output: "claimed\nkept\ngiven-up\n", status: 0 })
  })

  it("is only told of a change when it runs, and never started for one", () => {
    const told = start("front_door_refresh && echo done")

    expect(told).toEqual({ output: "done\n", status: 0 })
    expect(existsSync(path.join(home, "front-door"))).toBe(false)
  })

  it("is stopped by its own command, which says when there was none", async () => {
    expect(run("scripts/front-door/stop.sh")).toEqual({
      output: "The shared front door was not running.\n",
      status: 0,
    })

    const frontDoor = await standInFrontDoor(port("front-door", 0))
    const exit = once(frontDoor, "exit")
    // The system's own shell, as the pnpm scripts use.
    // eslint-disable-next-line sonarjs/no-os-command-from-path
    const child = spawn("sh", [path.join(main, "scripts/front-door/stop.sh")], { cwd: base, env })
    let output = ""
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()))
    await Promise.all([exit, once(child, "close")])

    expect(output).toContain(`Stopped the shared front door – pid ${String(frontDoor.pid)}.`)
    expect(existsSync(path.join(home, "front-door", "pid"))).toBe(false)
  })

  it("gets the hand-off port back from a main checkout's script that died", async () => {
    const claim = path.join(home, "front-door", "claim")
    mkdirSync(path.join(home, "front-door"), { recursive: true })
    const gone = await serve(base, port("mock", 0))
    const exit = once(gone, "exit")
    gone.kill("SIGKILL")
    await exit

    writeFileSync(claim, `${String(process.pid)}\n`)
    run("scripts/start/stop.sh")
    expect(existsSync(claim)).toBe(true)

    writeFileSync(claim, `${String(gone.pid)}\n`)
    run("scripts/start/stop.sh")
    expect(existsSync(claim)).toBe(false)
  })
})

describe("the machine's lock", () => {
  it("is not taken from the next holder when the one read has let go and ended", async () => {
    const marker = path.join(base, "held")
    const hold = (seconds: string): string =>
      `hold() { mkdir "${marker}" 2>/dev/null || echo clash; sleep ${seconds}; rmdir "${marker}" 2>/dev/null || true; }`
    // The first holder ends while the slow script is between reading who holds the lock
    // and asking whether that process is alive, and the next holder has it by then.
    const first = startBeside([hold("0.7"), "with_lock hold"].join("\n"))
    await new Promise((resolve) => setTimeout(resolve, 50))
    const slow = startBeside(
      [hold("0.05"), 'cat() { command cat "$@"; sleep 0.4; }', "with_lock hold"].join("\n"),
    )
    await new Promise((resolve) => setTimeout(resolve, 50))
    const next = startBeside([hold("1.5"), "with_lock hold"].join("\n"))

    expect(await Promise.all([first, slow, next])).toEqual(
      Array.from({ length: 3 }, () => ({ output: "", status: 0 })),
    )
    expect(existsSync(path.join(home, "lock"))).toBe(false)
  })

  it("is taken over from a script that died by one script at a time", async () => {
    const lock = path.join(home, "lock")
    const marker = path.join(base, "held")
    const lines = [
      `hold() { mkdir "${marker}" 2>/dev/null || echo clash; sleep 0.05; rmdir "${marker}" 2>/dev/null || true; }`,
      "with_lock hold",
    ].join("\n")

    for (let round = 0; round < 5; round += 1) {
      mkdirSync(lock, { recursive: true })
      writeFileSync(path.join(lock, "pid"), `${String(deadPid())}\n`)

      const held = await Promise.all(Array.from({ length: 8 }, () => startBeside(lines)))

      expect(held).toEqual(Array.from({ length: 8 }, () => ({ output: "", status: 0 })))
      expect(existsSync(lock)).toBe(false)
    }
  })

  it("is taken again by a script whose own hold was interrupted", () => {
    const lock = path.join(home, "lock")
    const lines = [`mkdir -p "${lock}"`, `echo $$ >"${lock}/pid"`, "with_lock echo taken"]

    expect(start(lines.join("\n"))).toEqual({ output: "taken\n", status: 0 })
  })
})

describe("the machine directory", () => {
  it("is made the owner's alone, even when the developer made it first", () => {
    mkdirSync(path.join(home, "credentials"), { recursive: true })
    chmodSync(home, 0o755)

    run("scripts/worktree/setup.sh", ["--all"])

    expect(lstatSync(home).mode & 0o777).toBe(0o700)
  })

  it("fails no start of a main checkout when it cannot be made", () => {
    const blocked = path.join(base, "a-file")
    writeFileSync(blocked, "")
    const lines = [
      "join_front_door",
      'echo "reason: $names_reason"',
      `free_port web ${String(port("web", 0))}`,
      "leave_front_door",
      "echo went-on",
    ]

    const started = start(lines.join("\n"), main, { CAMPFIRE_HOME: path.join(blocked, "machine") })

    expect(started.status).toBe(0)
    expect(started.output).toContain("reason: \n")
    expect(started.output).not.toContain("The names do not answer")
    expect(started.output).toContain("went-on")
  })

  it("keeps no start from taking its own containers down when it cannot be made", () => {
    const blocked = path.join(base, "a-file")
    writeFileSync(blocked, "")
    writeFileSync(
      stubRules,
      `ps --filter publish=${String(port("front-door", 0))} --format|dev-ingress-1|dev|${main}/config/environments/dev|\n`,
    )

    const freed = start(`free_port ingress ${String(port("front-door", 0))}`, main, {
      CAMPFIRE_HOME: path.join(blocked, "machine"),
    })

    expect(freed.status).toBe(0)
    expect(dockerCalls()).toContain("compose --project-name dev down\n")
  })
})

/**
 * The rules a front door keeps for its own worktree and for the hand-off.
 * @param environment - The environment whose Caddyfile is read.
 * @returns The lines that name the worktree or the hand-off, comments left out.
 */
function rules(environment: string): string[] {
  return readFileSync(
    path.join(here, "../../config/environments", environment, "Caddyfile"),
    "utf8",
  )
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => !line.startsWith("#") && /CAMPFIRE_NAME|handoff/u.test(line))
}

describe("the dev and prod front doors", () => {
  it("carry the same rules for a worktree's name and the hand-off", () => {
    expect(rules("dev").length).toBeGreaterThan(0)
    expect(rules("prod")).toEqual(rules("dev"))
  })

  it("turn a return with a path, a query, or a fragment back into the name", () => {
    const returns = rules("dev").filter((line) => line.startsWith("header_down Location"))

    expect(returns.length).toBeGreaterThan(0)
    for (const line of returns) {
      expect(line).toContain("|#.*)?$ http://{$CAMPFIRE_NAME}.localhost$1")
    }
  })
})

describe("the scripts under test", () => {
  it("start no shared front door, and write only inside the temporary folder", () => {
    addWorktree("one")
    run("scripts/worktree/setup.sh", ["--all"])
    run("scripts/start/stop.sh")

    expect(existsSync(path.join(home, "front-door", "pid"))).toBe(false)
    expect(existsSync(path.join(base, "user", ".config"))).toBe(false)
    expect(existsSync(path.join(home, "lock"))).toBe(false)
  })
})
