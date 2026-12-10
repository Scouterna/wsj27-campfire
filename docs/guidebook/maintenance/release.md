# Release

Campfire releases three things: the web image, the Android shell, and the Apple shell. The web changes often and must reach phones in minutes, while a shell changes rarely and waits on a store review, so each has its own version and its own way out ([ADR 010](/decisions/010-deliver-the-front-end-as-one-web-application-in-native-shells)).

## Versioning

Each artifact has a CalVer version, `YEAR.FEATURE.PATCH`, kept in a git tag – `web-v`, `android-v`, or `apple-v` followed by the version ([ADR 034](/decisions/034-version-each-artifact-from-its-own-commits)). The tag is the source of truth, and nothing in the tree carries a version.

The next version is worked out from the commits since the artifact's last tag that touch its paths – for the web, the paths the release scripts list for it; for a shell, its own directory. A commit that touches several artifacts counts toward each. Its type decides how far the version moves:

| Commits since the last tag       | Next version                                        |
| -------------------------------- | --------------------------------------------------- |
| Any `feat`, or any type with `!` | Feature segment up and patch reset to 0             |
| Otherwise, any `fix` or `revert` | Patch segment up                                    |
| Anything else                    | No version – `docs`, `refactor`, `chore`, and so on |

Several commits earn one version, the largest bump among them. A feature bump in a new year starts over at `<year>.1.0`, a patch stays on its version's year, and an artifact with no tag starts at `<year>.1.0`. The history is what the rule reads, which is why commits follow Conventional Commits without a scope and the history is kept linear by rebasing.

The rule is written once, tested on every pull request, and runnable locally. It reads the tags and the history, so it needs a full clone:

```sh
pnpm version:next web
```

The three numbers drift apart on purpose, because they name three binaries rather than one release. A newer web inside an older shell is the bridge working as designed, and the bridge's protocol version is a separate number again ([ADR 018](/decisions/018-bridge-the-web-application-and-the-shells-with-versioned-messages)). Wherever a person sees a version, the artifact is named beside it.

### The version in a build

The tree carries no version – every `package.json` says `0.0.0` – and a build is told its version, or works it out from git. A release build's version is the release, `2026.22.0`. Any other build names the newest release of its artifact that it builds on and how many of the artifact's commits follow it, `2026.22.0+3`, or just the release when none do. An artifact never released builds on `0.0.0`. `pnpm version:build web` prints the version a build of the web would carry now.

Every build also carries its commit. The root scripts and the workflows pass both into the web image and the shells. A web build given neither asks git itself and says `unknown` where git cannot answer. A shell build started from its IDE is given nothing, so it says `0.0.0` – its Android commit asked of git, its Apple commit `unknown`. A web build writes them into two meta tags in the page head, `campfire-version` and `campfire-commit`, so what a browser runs can be read from the page. The profile screen names them everywhere ([ADR 044](/decisions/044-show-the-environment-from-the-host-name)). A commit is stored in full and shown by its first seven characters.

## What a merge publishes

A merge to `main` releases nothing. It publishes what anyone may try, and what has no version to cut ([ADR 009](/decisions/009-check-and-release-with-small-github-actions-workflows)):

| What          | Publishes to                                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The web image | The GitHub Container Registry, as `ghcr.io/scouterna/wsj27-campfire:main` and `:sha-<short>` ([ADR 026](/decisions/026-publish-the-web-application-as-a-container-image)) |
| The skills    | A GitHub Release per skill whose version changed ([ADR 025](/decisions/025-publish-agent-skills-as-versioned-releases))                                                   |
| The guidebook | GitHub Pages ([ADR 029](/decisions/029-render-the-guidebook-with-vitepress))                                                                                              |

**The web image.** Every push to `main` builds the image with its build version and commit, and publishes it as `:main`, a moving pointer, and `:sha-<short>`, which always names that commit, and which a release of that commit publishes again with the release's version in it.

**The skills.** A skill is released when no tag exists for its version, and an unchanged version is skipped. A pull request that edits a skill without bumping its version fails its check, because that change would otherwise never ship.

**The guidebook.** A merge that touches the docs builds the site and deploys it to GitHub Pages, under the repository's project path.

## Cutting a release

The web, the Android shell, and the Apple shell each release only when someone starts their release workflow, from the Actions tab or the command line ([ADR 043](/decisions/043-release-on-demand-and-let-the-infrastructure-repository-pin-staging-and-prod)):

```sh
gh workflow run release_web.yml
```

A release works out the next version from the commits since the last one. When none earns a version, it says so in its summary and makes nothing. Otherwise it creates a GitHub Release tagged `<artifact>-v<version>`, whose notes are the changelog: every commit the release covers, under Features, Fixes, or Other by what it earned, each with its subject and short commit, and nothing left out. `pnpm version:changelog web` prints the notes the next release would carry.

Releases queue rather than race, and one in flight is never canceled, because a canceled release can leave a tag without the thing it names. The release is created last, and it creates the tag, so a failed run is retried by running it again and works out the same version.

| Artifact | What its release makes                                                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web      | The image, built with the version and the commit and pushed as `:<version>` and `:sha-<short>` before the release exists, so a tag never names an image that failed to publish |
| Android  | The staging and prod builds, with the version, the commit, and the run's number as the build number, attached to the release                                                   |
| Apple    | The tag and the notes. The build is made on a Mac, and the run's summary gives the command that builds that version with that build number                                     |

## Dev, staging, and prod

The web runs on Scouterna's Kubernetes cluster in Azure, behind the same ingress as the back-end services ([ADR 027](/decisions/027-run-the-web-beside-the-back-end-on-scouternas-cluster)). The cluster is applied by ArgoCD from the WSJ27 infrastructure repository, which people outside this repository look after, and what each site runs is decided there ([Environments](../development/environments#the-deployed-sites)):

- **Dev follows `:dev`.** Anyone pushes whatever they want to show to the `dev` branch, and every push, force-pushes included, builds the image as `:dev`, which an image updater on the cluster picks up within minutes. The branch never merges into `main` and is recreated from it whenever it has drifted too far. A dev build is not a release – it creates no tag, and its version names the release it builds on. Each push is recorded as a deployment in the repository's `dev` environment, linking to `campfire.wsj27.scouterna.net` ([ADR 038](/decisions/038-run-the-dev-branch-on-dev-and-every-release-on-staging)).
- **Staging and prod run a pinned version.** A release's summary says how to pin it. A maintainer pins the version on staging in the infrastructure repository, and staging, scaled to zero between acceptance rounds, is brought up for the round. Once it is accepted, the same pin goes to prod. Nothing is rebuilt between the two, so prod runs byte for byte the image staging ran. A release that is not accepted is fixed and released again, never retagged.

Rolling back is pinning an earlier version. There is no `:latest`, `:staging`, or `:prod`, because ArgoCD cannot see a moving tag, and nothing in this repository records what staging and prod run – the infrastructure repository is that record. GitHub holds no credentials for the cluster or for that repository. `pnpm start:prod` is the same shape on one machine: the built image behind one origin with the real back-end ([Environments](../development/environments)).

## The shells

A shell is released by hand, one platform at a time, and neither touches the other's version. The release works out that platform's version from the shell's own commits and stops when there is none, and takes its build number from the release run, so a store never sees the same build number twice ([ADR 034](/decisions/034-version-each-artifact-from-its-own-commits)).

Each shell has a build per deployed site – dev, staging, and prod – beside the local one, and every build but prod's draws the environment marker natively above the web application ([ADR 044](/decisions/044-show-the-environment-from-the-host-name)).

Two decisions stand between that and a phone, and both are open:

- **Signing and store upload from continuous integration.** The shells build – the Android shell on every pull request and in its release, the Apple shell on a developer's Mac, since no runner is spent on Xcode – but neither build is signed.
- **How leaders install Campfire.** Public stores, TestFlight, or managed distribution each bring their own accounts, beta track, and cadence. Whatever is chosen has to keep installing to one instruction, "search for Campfire in the store", because hundreds of leaders will follow it ([ADR 010](/decisions/010-deliver-the-front-end-as-one-web-application-in-native-shells)).

The builds share one app identity on each platform, so a dev build and a prod build cannot sit on a phone side by side. That is the accepted cost of not keeping an identity per site for a difference that is one URL.
