# Scripts

Read the [root `AGENTS.md`](../AGENTS.md) first. This file is what is true only of `scripts/`, the command line behind the root `package.json`. What each script guarantees is the guidebook's [The scripts](../docs/guidebook/development/scripts.md) page.

- `start/` – the environments, the single servers, the walk-throughs, and the stop command, and `helpers.sh` they share.
- `worktree/` – what a checkout runs on, in shell and in TypeScript, and the setup and removal of a worktree ([ADR 045](../docs/decisions/045-serve-each-checkout-on-an-origin-of-its-own.md)).
- `front-door/` – the shared front door that answers at every worktree's name.
- `android/` and `apple/` – the shells' own start, build, and test scripts.
- `image/` – the web image's build, with the version and the commit it names.
- `release/` – the version rule, the build version, and the release notes, in TypeScript ([ADR 034](../docs/decisions/034-version-each-artifact-from-its-own-commits.md)). `history.ts` is the one place that reads an artifact's tags and commits from git, for the scripts and for the web build alike.
- `structurizr/` – the pinned image and the runner behind `start:arch`, `build:arch`, and `check:arch`.

A root script runs one of these rather than carrying logic inline, so `package.json` stays a list of names.

## Shell scripts

- **POSIX `sh`, never bash.** Every script opens with `#!/bin/sh` and `set -eu`, so an unset variable or a failed command stops it. A sourced library sets nothing, because the sourcing script already has.
- **A header comment says what the script guarantees**, and what arguments it takes. A required argument fails with its usage – `"${1:?usage: test.sh <CampfireTests|CampfireUITests>}"` – and an optional one has a default – `"${1:-local}"`.
- **Run from anywhere.** A script resolves the repository from its own path, never from the working directory.
- **macOS is the target.** The shells' toolchains exist only there, and continuous integration runs no start script, so the system's own `lsof`, `ps`, `curl`, and `sed` are enough. Two things run on Linux too: `worktree/`, because `pnpm test` runs the setup on the runner, and `start/walks.sh`, which there goes straight to Playwright and sources nothing.
- **No script names a port.** A script loads its checkout with `checkout_load` from `worktree/checkout.sh` and reads `CAMPFIRE_PORT_*`, `CAMPFIRE_ORIGIN`, and the rest from what it exports. A script that only builds or checks never loads it, so it still runs in a worktree that has no ports.
- **Only what is the checkout's own is stopped.** A start stops a process on one of its ports and takes its own containers down. It never signals Docker or the shared front door, and another checkout's container fails it with nothing stopped. `pnpm stop` also leaves a process that was not started inside the checkout.
- **Docker is called through `docker_cli`**, and the machine directory is `machine_home`, so a test or a scratch run sets `CAMPFIRE_DOCKER`, `CAMPFIRE_HOME`, and `CAMPFIRE_FRONT_DOOR_PORT` and never reaches the real machine. No script sets them.
- **A function in a sourced library never leans on `set -e`.** Shells differ on whether it holds inside a command substitution whose status is tested, so a function checks what can fail and ends on a status it means. POSIX `sh` has no `local`, so each prefixes its variables with a word of its own.
- **A start script goes through `start/helpers.sh`.** It frees a port before taking it and names what held it, reports a process only once it answers, and stops everything it started on Ctrl+C or the first failure. A new start script calls `free_port`, `start_process`, `wait_for`, `arm_trap`, and `supervise` rather than growing its own versions.
- **Nothing is killed quietly.** Output is for a person at the terminal, and a server that vanished with no explanation is worse than a busy port.
- **The shells' start scripts start no server.** They check that something answers at their checkout's address and say what to start when nothing does.
- No tool formats or lints shell here – Prettier ignores it – so match the scripts beside it by hand.

## TypeScript scripts

- Node runs them directly by stripping types, so there is no build step, and every relative import carries its `.ts` extension. ESLint's `import-x/extensions` catches a missing one.
- A script's output is its interface and its exit code its result, so `console` and `process.exit` are allowed here and nowhere else.
- A script reads its state from git or the environment and writes nothing to the tree. The release scripts refuse a shallow clone, because one sees no tags and would answer as though nothing was ever released.
- Tests are `*.test.ts` beside the code, in the `release` and `worktree` Vitest projects, and both folders' TypeScript is inside the coverage ratchet. A command-line entry point is left out of it, because its test runs it as a subprocess in a throwaway repository, where coverage cannot see it – so an entry point stays thin, and what it drives is tested in-process. The shell scripts under `worktree/` and `front-door/` are tested that way too, with the machine directory, the Docker command line, and every port the test's own.
