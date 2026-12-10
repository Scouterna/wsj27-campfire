// The one pinned way to work with the architecture diagrams. Wraps the Structurizr
// tool so an author never types a raw `docker run`, and a missing prerequisite fails
// with a message that names it.
//
// Subcommands:
//   layout  – serve Structurizr local on the checkout's own port to arrange each view's layout
//   export  – render every view to a self-contained SVG under docs/architecture/diagrams
//   check   – validate the workspace parses, then inspect it for missing descriptions
//             and unlabeled relationships
//
// TypeScript rather than shell, so a Windows developer can run it too, and tsc and
// ESLint check it like the rest of the repository.

import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync, realpathSync, rmSync, utimesSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { checkout } from "../worktree/checkout.ts"

const here = path.dirname(fileURLToPath(import.meta.url))
// Resolved, because the label below is compared with the path the stop command resolves
// for the same checkout.
const repoRoot = realpathSync(path.join(here, "..", ".."))
const archDir = path.join(repoRoot, "docs", "architecture")

// The container's data directory, which is also where Structurizr local looks for the
// workspace. Mounting the model here serves every subcommand.
const dataDir = "/usr/local/structurizr"

// The label the layout server's container carries, naming the checkout that started it,
// so a checkout stops its own container and never another's.
const checkoutLabel = "se.scouterna.wsj27-campfire.checkout"

// The pinned local image, tagged with a digest of the Dockerfile, so a bumped `FROM` line
// builds the new image instead of finding the old one under a stable name.
const dockerfile = path.join(here, "Dockerfile")
const imageTag = `wsj27-campfire-structurizr:${createHash("sha256")
  .update(readFileSync(dockerfile))
  .digest("hex")
  .slice(0, 12)}`

const dockerMissingMessage =
  "Docker is required to work with the architecture diagrams – install Docker and retry"

/**
 * Run a Docker command and return its exit status. Docker is the only executable this
 * script runs, so a spawn failure means Docker is missing.
 * @param args - The arguments to pass to `docker`.
 * @param options - How to run it.
 * @param options.quiet - Discard the output rather than inheriting stdio, for a probe
 *   whose status is all that matters.
 * @returns The process exit code, or 1 when the process gave none.
 */
function docker(args: string[], { quiet = false }: { quiet?: boolean } = {}): number {
  // Resolving `docker` on PATH is the point, because the developer's own installation is
  // what this drives, and there is no fixed location to pin it to across platforms.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  const result = spawnSync("docker", args, { stdio: quiet ? "ignore" : "inherit" })
  if (result.error) {
    // spawnSync types the failure as a plain Error, but the ENOENT that means "no docker
    // on this machine" is on the `code` every Node system error carries.
    const error: NodeJS.ErrnoException = result.error
    console.error(
      error.code === "ENOENT" ? dockerMissingMessage : `Failed to run docker: ${error.message}`,
    )
    process.exit(1)
  }
  return result.status ?? 1
}

/**
 * Build the pinned image if it is not already present locally.
 */
function ensureImage(): void {
  if (docker(["image", "inspect", imageTag], { quiet: true }) === 0) {
    return
  }
  console.log(`Building the pinned Structurizr image (${imageTag}) – once per pinned version…`)
  const status = docker(["build", "-t", imageTag, here])
  if (status !== 0) {
    process.exit(status)
  }
}

/**
 * Frees the layout port of an earlier run by this checkout: a container publishing it
 * that carries this checkout's label is stopped and named, so a second start replaces
 * the first rather than failing on a busy port, as the other servers do. Any other
 * container there is another checkout's or another project's, so it is named and the
 * start fails with nothing stopped. A holder that is not a container is left to
 * Docker's own busy-port error, because finding an arbitrary process by port has no
 * cross-platform way.
 * @param port - The checkout's port for the layout server.
 */
function freePort(port: number): void {
  const format = `{{.ID}} {{.Image}} {{.Label "${checkoutLabel}"}}`
  const args = ["ps", "--filter", `publish=${port.toString()}`, "--format", format]
  // Resolved on PATH for the reason given in docker().
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  const result = spawnSync("docker", args, { encoding: "utf8" })
  if (result.error !== undefined || result.status !== 0) {
    return
  }
  for (const line of result.stdout.split("\n")) {
    const [id, image, owner] = line.split(" ", 3)
    if (!id) {
      continue
    }
    const holder = `container ${id} (${image ?? "unknown image"})`
    if (owner !== repoRoot) {
      console.error(
        `Port ${port.toString()} (arch) is published by Docker for ${holder}, which is not this checkout's – nothing was stopped.`,
      )
      process.exit(1)
    }
    console.log(`Port ${port.toString()} (arch) is held by ${holder} – stopping it.`)
    docker(["stop", id], { quiet: true })
  }
}

/**
 * The base `docker run` arguments shared by every subcommand: remove the container on
 * exit, and mount the model into the data directory.
 * @param extra - Extra `docker run` flags (before the image).
 * @returns The full argument list up to and including the image tag.
 */
function dockerRun(extra: string[]): string[] {
  return ["run", "--rm", ...extra, "-v", `${archDir}:${dataDir}`, "-w", dataDir, imageTag]
}

/**
 * Serve Structurizr local so a developer can arrange each view by hand.
 */
function layout(): void {
  // The server re-parses the model only when the root file is newer than its last parse,
  // never on a change to a file it includes, which is where the model is written. Touching
  // the root file makes the next page load read the model as it is on disk.
  const now = new Date()
  utimesSync(path.join(archDir, "workspace.dsl"), now, now)

  // Resolved here rather than as the script loads, so an export or a check still runs
  // in a worktree that has no ports yet.
  const { ports, serverHost } = checkout(repoRoot)
  const port = ports.arch
  freePort(port)
  console.log(
    `Structurizr local is starting on http://${serverHost}:${port.toString()} – press Ctrl+C to stop.`,
  )
  console.log("Open the diagrams, arrange each view, and the layout is saved to workspace.json.")
  // A terminal is attached only when there is one, because Docker refuses `-it` on a
  // stdin or stdout that is not a TTY – what an IDE task runner, an agent, or a pipe
  // hands the script – and the server needs no terminal to run or to stop on Ctrl+C.
  const terminal = process.stdin.isTTY && process.stdout.isTTY ? ["-it"] : []
  const publish = ["-p", `${port.toString()}:8080`, "--label", `${checkoutLabel}=${repoRoot}`]
  const status = docker([...dockerRun([...terminal, ...publish]), "local"])
  process.exit(status)
}

/**
 * Render every view to a self-contained SVG, dropping the legend files.
 *
 * The render source is workspace.json, not the DSL, because it carries each view's
 * committed layout, so hand-arranged views export as arranged, and it holds a stable
 * last-modified date, so re-exporting an unchanged workspace produces byte-identical
 * images rather than restamping the render time. `local` compiles the DSL into
 * workspace.json, so refresh it there after editing the DSL and before exporting. A
 * checkout without a workspace.json falls back to the DSL, which renders every view
 * unarranged.
 */
function exportDiagrams(): void {
  const workspace = existsSync(path.join(archDir, "workspace.json"))
    ? "workspace.json"
    : "workspace.dsl"
  const status = docker([
    ...dockerRun([]),
    "export",
    "-format",
    "svg",
    "-workspace",
    workspace,
    "-output",
    "diagrams",
    "-mode",
    "light",
  ])
  if (status !== 0) {
    process.exit(status)
  }
  // The renderer writes a legend beside each diagram, and the guidebook embeds only the
  // diagrams, so the legends are removed to keep one committed SVG per view.
  const diagrams = path.join(archDir, "diagrams")
  for (const file of readdirSync(diagrams)) {
    if (file.endsWith("-key.svg")) {
      rmSync(path.join(diagrams, file))
    }
  }
  console.log(`Exported the view diagrams from ${workspace} to docs/architecture/diagrams/.`)
}

/**
 * Validate the workspace parses, then inspect it for real violations.
 */
function check(): void {
  const validate = docker([...dockerRun([]), "validate", "-workspace", "workspace.dsl"])
  if (validate !== 0) {
    process.exit(validate)
  }
  // The inspect exit code is the number of violations shown, so the inspections the
  // workspace relaxes to `ignore` are filtered out here or they would fail a clean model.
  const inspect = docker([
    ...dockerRun([]),
    "inspect",
    "-workspace",
    "workspace.dsl",
    "-severity",
    "error,warning",
  ])
  process.exit(inspect)
}

const subcommand = process.argv[2]

// The image is ensured inside each real branch rather than above the switch, because it
// is several gigabytes, and a typo needs Docker no more than the usage line does.
switch (subcommand) {
  case "layout": {
    ensureImage()
    layout()
    break
  }
  case "export": {
    ensureImage()
    exportDiagrams()
    break
  }
  case "check": {
    ensureImage()
    check()
    break
  }
  default: {
    console.error(`Unknown subcommand: ${subcommand ?? "(none)"}`)
    console.error("Usage: node scripts/structurizr/run.ts <layout|export|check>")
    process.exit(1)
  }
}
