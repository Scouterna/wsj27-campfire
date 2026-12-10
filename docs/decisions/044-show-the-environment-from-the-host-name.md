# 044. Show the environment from the host name

::: info Status
<p><Badge type="tip" text="Accepted" /> <Badge type="info" text="2026-12-06" /></p>
:::

## Context

[ADR 012](012-run-campfire-in-three-environments-on-one-origin.md) keeps the web image the same everywhere and the application blind to where it runs, because the back-end paths are the same on every origin. Staging reads prod's real data and is tried by real members of the contingent management team, so a page there looks exactly like prod, and so do dev and a developer's machine. A person has to see at a glance that they are not on prod, and a report has to name the build it came from.

## Decision

We let the web read its host name at run time for one purpose: to say on screen where it runs.

- **The host name decides.** `campfire.wsj27.se` is prod, a host with a `staging` label is staging, `localhost`, an IP address, or a `.local` name is local, and any other host is dev, so an unknown host shows a marker rather than passing for prod.
- **Every screen outside prod carries a marker** – a line across the top in the environment's color, with a tab naming it. Prod shows none. The version and the commit are in the page head, and the profile screen names them in every environment.
- **Nothing else branches on it.** Every request stays origin-relative, and the image stays the same in every environment.
- **A shell names its flavor's environment beside its origin**, and draws the same marker natively, because in a shell the top of the screen is the shell's.

This amends ADR 012: the image and the one origin stand, and the application now knows where it runs, for this alone.

## Consequences

- A tester on staging cannot mistake it for prod, and a screenshot carries its build.
- A new prod host name has to be added to the rule, or prod shows a dev marker.
- The marker's line takes room at the top of every screen outside prod, and its tab hangs over the page, so layouts are tried with it.

## Alternatives considered

- Configuration per environment, at build or run time – the image would no longer be the one tried, and the container is given no environment.
- Asking the back-end – a request before the first paint, and the mock would have to pretend to be an environment.
