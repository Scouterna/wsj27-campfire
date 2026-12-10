# 043. Release on demand, and let the infrastructure repository pin staging and prod

::: info Status
<p><Badge type="tip" text="Accepted" /> <Badge type="info" text="2026-12-06" /></p>
:::

## Context

[ADR 035](035-promote-the-web-by-moving-environment-tags.md) and [ADR 038](038-run-the-dev-branch-on-dev-and-every-release-on-staging.md) had every merge that earned a version release the web and move `:staging`, and a promotion move `:prod`. The cluster follows neither tag, because ArgoCD runs staging and prod at a version pinned in the WSJ27 infrastructure repository. So the tags moved nothing, every `feat` or `fix` cut a version whether or not anyone meant to ship it, and the people accepting a release on staging had no list of what it held.

## Decision

We release every artifact by hand, and leave what staging and prod run to the infrastructure repository.

- **A merge to `main` releases nothing.** A preview publishes the web image as `:main` and `:sha-<short>`, and creates no tag.
- **A release runs only when someone starts it**, one workflow per artifact. It versions by [ADR 034](034-version-each-artifact-from-its-own-commits.md)'s rule, stops when nothing is earned, and otherwise creates a GitHub Release tagged `<artifact>-v<version>` whose notes list the commits it covers. The web image is pushed as `:<version>` first.
- **Staging and prod run the version pinned in the infrastructure repository**, staging first, then prod. No workflow moves `:staging` or `:prod`, records their deployments, or publishes `:latest`.
- **Staging is its own site**, at `campfire.staging.wsj27.scouterna.net`, with its own copy of the services on prod's data, up only for an acceptance round.
- **A build that is not a release names the release it builds on** and how many of its artifact's commits follow it – `2026.22.0+3` – and its commit, both read from git where nothing passes them in.

This supersedes ADR 035, and amends [ADR 009](009-check-and-release-with-small-github-actions-workflows.md), which loses `promote_*`, [ADR 026](026-publish-the-web-application-as-a-container-image.md), ADR 034, and ADR 038.

## Consequences

- A version is cut on purpose, with notes that say what it holds.
- Merged work waits until someone runs a release, and a forgotten one ships nothing.
- What staging and prod run is read in the infrastructure repository.
- Every build says where it stands, so a report can be placed against the history.

## Alternatives considered

- Moving `:staging` and `:prod` as before – nothing on the cluster follows them.
- Writing the pin from a workflow – credentials for the infrastructure repository here, and acceptance taken out of human hands.
