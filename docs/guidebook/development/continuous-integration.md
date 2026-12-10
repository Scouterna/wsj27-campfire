# Continuous integration

Every check runs on a developer's machine first, through [the git hooks](./checks#the-git-hooks). Continuous integration runs them again on GitHub Actions, on every pull request, so nothing reaches `main` without passing them – the local hook is best effort, and this is the hard gate. After a merge, workflows publish what changed, and the web and the shells release when someone starts them.

The workflows in `.github/workflows/` are small and single-purpose, and the prefix of each name says what kind it is ([ADR 009](/decisions/009-check-and-release-with-small-github-actions-workflows)). Checking and shipping want different triggers, permissions, and failure behavior, so they never share a workflow.

| Kind        | Runs on                      | What the workflows do                                                                                                                                                 |
| ----------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check_*`   | Pull requests                | Validate without building – the shared checks and `pnpm test`, the Android checks and JVM tests, the architecture model, and the agent skills                         |
| `test_*`    | Pull requests                | Walk each module's screens in a browser, one job per module ([ADR 024](/decisions/024-walk-through-the-web-application-per-module-with-playwright))                   |
| `build_*`   | Pull requests                | Build the web application and Storybook, the container image when its files changed, the guidebook, and the Android shell – proof that each builds, published nowhere |
| `preview_*` | Pushes to `dev` and `main`   | Publish the web image with its build version – from `dev` as `:dev`, and from `main` as `:main` and `:sha-<short>`                                                    |
| `release_*` | Merges to `main`, or by hand | Publish each agent skill whose version is new and deploy the guidebook on a merge; release the web, the Android shell, or the Apple shell when started by hand        |

Only previews and releases write anywhere.

## How a check decides to run

A check that concerns only part of the repository still triggers on every pull request, and decides inside the job whether the change touches that part. A workflow skipped by a path filter reports no status at all, and a required check waits on that status forever, while a job whose steps are skipped reports as passing. The skill and guidebook releases, which nothing waits on, filter at their trigger instead, and a release started by hand selects its commits by its artifact's paths.

The flow below is what a check does on each pull request.

```mermaid
flowchart TD
  PR(["Pull request opened or updated"]) --> Ask["List the pull request's files"]
  Ask --> Match{"Touches paths<br/>this job cares about?"}
  Match -->|No| Green(["Reports as passing"])
  Match -->|Yes| Run["Check out, install, run"]
  Run --> Ok{"Every step green?"}
  Ok -->|Yes| Green
  Ok -->|No| Red(["Reports as failing"])

  Green:::pass
  Red:::fail

  classDef pass fill:#98b147,stroke:#000000,color:#000000
  classDef fail fill:#ce4a17,stroke:#000000,color:#ffffff
```

The file listing is a step of its own, so a failed API call fails the job instead of reading as "nothing changed" and skipping the work. Every filter includes the workflow's own file, so a change to how a job runs is checked by that job.

The rules that hold across the workflows:

- **Every check reports separately.** Each check is its own step and runs even after a sibling failed, so one run reports every problem rather than the first.
- **Least privilege.** A read-only workflow declares `contents: read`, and a write permission is scoped to the one job that needs it.
- **Pull request runs and previews of `dev` cancel when superseded; releases queue and never cancel**, because a canceled release can leave an image without its release, or a tag without what it names.

## What the checks prove

- **The walk-throughs** run one job per module, and each asks whether the change touches that module, the web application, a library, or the tooling beneath them. A change to one module walks only that module – except authentication, which every walk signs in through, so a change there walks them all. One module's failure does not cancel the others, and a failed walk uploads its traces.
- **The web build** includes Storybook, so a story that no longer bundles fails the pull request. When the Dockerfile or the image's Caddy configuration changed, it also builds the image the way the release does and stops short of publishing it, so a broken image fails the pull request rather than the release after the merge.
- **The Android check** runs ktlint, Detekt, Android Lint, and the JVM tests, and compiles the instrumented tests without running them, so they cannot rot unnoticed. A failed run uploads Gradle's reports, because a lint finding is unreadable from a log line.
- **The skills check** has no local counterpart. It validates each skill's frontmatter and links, and fails a pull request that changed a skill without bumping its version, because the skills release skips a version that is already tagged and the change would otherwise never ship ([ADR 025](/decisions/025-publish-agent-skills-as-versioned-releases)).

## Publishing and releasing

A push to `dev` or `main` runs `preview_web.yml`, which builds the image with the build version and the commit and publishes it, whatever the push touched – `:dev` from `dev`, recorded as a deployment in the repository's `dev` environment, and `:main` and `:sha-<short>` from `main`, recorded nowhere. A newer push to `dev` cancels the build in flight, because only the newest is worth publishing. A build on `main` finishes, so every commit keeps its `:sha-<short>` ([ADR 038](/decisions/038-run-the-dev-branch-on-dev-and-every-release-on-staging)).

`release_web.yml`, `release_android.yml`, and `release_apple.yml` run only when someone starts them ([ADR 043](/decisions/043-release-on-demand-and-let-the-infrastructure-repository-pin-staging-and-prod)). Each works out the next version from the commits since its artifact's last tag ([ADR 034](/decisions/034-version-each-artifact-from-its-own-commits)), stops with a summary saying so when there is none, and otherwise creates a GitHub Release whose notes are the changelog. The web's release pushes `:<version>` before it, Android's attaches the staging and prod builds, and Apple's creates only the tag and the notes, since no runner builds the Apple shell. [Release](../maintenance/release) describes the versions, the changelog, and each release in full.

The pipeline ends at the image and the release. No workflow touches the cluster or holds credentials for it, or for the infrastructure repository that pins what staging and prod run ([ADR 027](/decisions/027-run-the-web-beside-the-back-end-on-scouternas-cluster)). The image is built for `linux/amd64` only, the cluster's platform, while the build stage runs on the builder's own platform, so the install and the Vite build never run under emulation ([ADR 026](/decisions/026-publish-the-web-application-as-a-container-image)).

The skills and the guidebook release on a merge that touches them. A skill is released when its `metadata.version` has no tag, because a skill's version tracks its content rather than the commits ([ADR 025](/decisions/025-publish-agent-skills-as-versioned-releases)). The guidebook is built and then deployed to GitHub Pages in a separate job, so only the deploy holds the permission to publish ([ADR 029](/decisions/029-render-the-guidebook-with-vitepress)).

## What is not covered

- **No Apple continuous integration.** A macOS runner bills far above a Linux one, and the shell is thin, so the `pre-push` hook is the Swift gate. A Swift change is checked only on the machine that made it ([ADR 008](/decisions/008-check-commits-with-git-hooks)).
- **No emulator.** The Android instrumented tests are compiled but not run, because emulators on hosted runners are slow and flaky. `pnpm test:android:ui` runs them locally.
- **No diagram check.** `check:arch` validates the model, but nothing compares the committed SVGs with it, so re-export after a model change and read the diff.
- **No record of what staging and prod run.** They run the version pinned in the infrastructure repository, which no workflow here reads or writes.
- **No re-validation on `main`.** Releases trust the pull request gate. That holds while one change at a time is merged onto an up-to-date branch, and stops holding when two changes pass alone and break together.
