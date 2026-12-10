# The scripts

Everything runs through a named root script. Nobody changes into a subdirectory, calls Gradle by hand, or remembers an `xcodebuild` line – the root `package.json` is the one front door, and the native directories stay purely native. `pnpm run` lists the live set, and `package.json` settles any disagreement with this page.

## How the names work

The names follow one grammar: `<verb>:<target>`, and `<verb>:<target>:<flavor>` where a target has variants.

The target of a `start:` script is the size of what it runs. The three environments – `start:local`, `start:dev`, and `start:prod` – each bring up a whole stack on the checkout's one origin ([ADR 012](/decisions/012-run-campfire-in-three-environments-on-one-origin), [ADR 045](/decisions/045-serve-each-checkout-on-an-origin-of-its-own)); every other `start:` script starts one thing, a single server or a shell.

The flavor belongs to `build:`, not to `start:`, and the difference is deliberate. The environment scripts choose which stack answers on this machine, while `build:android:dev` and `build:apple:prod` bake a remote site into an artifact that ships. Running a shell has no flavor at all: `start:android` and `start:apple` always point at this machine.

Every `start:` script prints the address it answers at, which carries the worktree's name in a worktree ([Worktrees](./worktrees)).

## Run

| Script            | What it does                                                                     |
| ----------------- | -------------------------------------------------------------------------------- |
| `start:local`     | The local environment – Caddy, the mock, and Vite                                |
| `start:dev`       | The dev environment – the real back-end in containers                            |
| `start:prod`      | The prod environment – the built image                                           |
| `start:web`       | The web application's Vite dev server alone                                      |
| `start:mock`      | The mock back-end alone                                                          |
| `start:guidebook` | This guidebook                                                                   |
| `start:storybook` | Storybook – every component, widget, and screen                                  |
| `start:arch`      | Structurizr, for arranging the architecture diagrams                             |
| `start:android`   | Builds and runs the Android shell on a device or emulator, against this checkout |
| `start:apple`     | Builds and launches the Apple shell on a simulator, against this checkout        |
| `stop`            | Stops this checkout's running servers and containers, and nothing else           |
| `stop:front-door` | Stops the shared front door that answers at every worktree's name                |

## Check and test

| Script                 | What it does                                                             |
| ---------------------- | ------------------------------------------------------------------------ |
| `check:format`         | Prettier, in check mode                                                  |
| `check:lint`           | ESLint, failing on any warning                                           |
| `check:markdown`       | markdownlint                                                             |
| `check:types`          | The TypeScript compiler, without output                                  |
| `check:arch`           | Validates the architecture model                                         |
| `check:android:format` | ktlint                                                                   |
| `check:android:lint`   | Detekt and Android Lint                                                  |
| `check:apple:format`   | SwiftFormat, in lint mode                                                |
| `check:apple:lint`     | SwiftLint, strict                                                        |
| `test`                 | The TypeScript unit tests, with coverage                                 |
| `test:web:ui`          | The Playwright walks, starting this checkout's local stack or reusing it |
| `test:android`         | The Android unit tests, and a compile of the instrumented tests          |
| `test:android:ui`      | The Android instrumented tests, on an emulator                           |
| `test:apple`           | The Apple unit tests, on a simulator                                     |
| `test:apple:ui`        | The Apple UI tests, on a simulator                                       |

[The checks](./checks) says which of these run before a push and in continuous integration.

## Fix and generate

| Script           | What it does                                                   |
| ---------------- | -------------------------------------------------------------- |
| `format`         | Prettier, writing fixes                                        |
| `format:android` | ktlint, writing fixes                                          |
| `format:apple`   | SwiftFormat, writing fixes                                     |
| `format:svg`     | svgo, rewriting the SVG icons in place                         |
| `generate:apple` | XcodeGen, regenerating `Campfire.xcodeproj` from `project.yml` |

## Build and release

| Script                  | What it does                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| `build:web`             | The web application                                                                           |
| `build:image`           | The deployable web image, for linux/amd64, tagged with the worktree's name in a worktree      |
| `build:guidebook`       | This guidebook                                                                                |
| `build:storybook`       | Storybook                                                                                     |
| `build:arch`            | Renders the architecture diagrams as SVGs                                                     |
| `build:android:dev`     | The Android shell against the dev site                                                        |
| `build:android:prod`    | The Android shell against the prod site                                                       |
| `build:android:staging` | The Android shell against the staging site                                                    |
| `build:apple:dev`       | The Apple shell against the dev site                                                          |
| `build:apple:prod`      | The Apple shell against the prod site                                                         |
| `build:apple:staging`   | The Apple shell against the staging site                                                      |
| `version:next`          | Prints the next version of `android`, `apple`, or `web` ([Release](../maintenance/release))   |
| `version:build`         | Prints the version a build of `android`, `apple`, or `web` carries now, such as `2026.22.0+3` |
| `version:changelog`     | Prints the notes the next release of `android`, `apple`, or `web` would carry                 |

## Housekeeping

| Script            | What it does                                                                    |
| ----------------- | ------------------------------------------------------------------------------- |
| `ide:android`     | Opens the Android shell in Android Studio                                       |
| `ide:apple`       | Opens the Apple shell in Xcode                                                  |
| `clean`           | Removes every build output, and Gradle's working directories                    |
| `prepare`         | Points git at `.githooks`, run by `pnpm install`                                |
| `setup:worktree`  | Gives one worktree its ports, its name, and its links to the kept credentials   |
| `setup:worktrees` | The same for every checkout, and removes what a deleted worktree left in Docker |
| `remove:worktree` | Removes what a worktree holds outside its folder, for a worktree tool to call   |

## The ports

Every server has a port of its own, chosen rather than defaulted, so two can run at once without either taking the other's address. Each is declared once, in `config/ports/ports.txt`, under the server's name, and everything that binds, proxies to, or prints a port reads it from there. The numbers are the main checkout's. A worktree runs every server a whole number of steps above them, so two checkouts never share a port ([Worktrees](./worktrees)).

| Port | What holds it                                                                  |
| ---- | ------------------------------------------------------------------------------ |
| 8000 | The one origin – Caddy on the host in local, a Caddy container in dev and prod |
| 8003 | The mock back-end, reached through Caddy                                       |
| 3000 | The web application's Vite dev server                                          |
| 3001 | This guidebook                                                                 |
| 3002 | Storybook                                                                      |
| 3003 | Structurizr, for the C4 model                                                  |

Each port is strict, so a server that cannot have its port fails instead of quietly moving to the next one and leaving a link wrong. Starting the same server twice is handled the other way: the environment and server scripts free their port first and name whatever held it, so a second `pnpm start:web` replaces the first rather than failing. A port Docker publishes for another checkout's container fails the start instead, with nothing stopped.

Port 80 is not a server's. The shared front door holds it, which is what lets a worktree's address carry no port.

## What is behind them

The shell scripts live in `scripts/`, grouped by what they start, build, or set up. The Structurizr runner and the version rule behind `pnpm version:next` are Node rather than shell, so they run on any machine, and a missing Docker fails the Structurizr runner with a message that names it.

The start scripts share one set of helpers that make them trustworthy: a port is freed before it is taken – a process holding it is stopped and named, and only the checkout's own containers are taken down for it – a server is reported only once it actually answers rather than once its process exists, and everything a script started stops together on Ctrl+C or when any one of them dies. Waiting comes in several kinds – any answer, a 2xx, any status the back-end produced itself rather than a proxy's 502, and an answer that says the service is ready – because a stack reported as up before it is up costs more than the wait.

Shell scripts are the one kind of source nothing formats. Prettier has no parser for them and no shell formatter is in the toolchain, so they are held to review instead.
