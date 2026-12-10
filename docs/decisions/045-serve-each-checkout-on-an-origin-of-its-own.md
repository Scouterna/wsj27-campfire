# 045. Serve each checkout on an origin of its own

::: info Status
<p><Badge type="tip" text="Accepted" /> <Badge type="info" text="2026-12-06" /></p>
:::

## Context

[ADR 012](012-run-campfire-in-three-environments-on-one-origin.md) has every environment serve `http://localhost:8000`, and [ADR 019](019-authenticate-on-the-app-origin-through-scoutid.md) binds the session to that host name. One fixed origin means one checkout at a time: two worktrees want the same ports, and a browser keeps one cookie jar per host name whatever the port, so two checkouts on `localhost` would share one sign-in.

Dev ScoutID returns a sign-in only under `http://localhost:8000/` and allows no wildcard host, and the auth service returns a browser over plain http only to `localhost`.

## Decision

We serve each checkout on an origin of its own, and keep one origin within a checkout.

- **The main checkout keeps `http://localhost:8000`** and the declared ports, so a plain clone runs with no setup. It answers at no name.
- **A worktree holds a slot of ports and answers at `http://<folder>.localhost`.** A shared front door on port 80 passes each name to that worktree's own front door.
- **Every port is declared once**, in `config/ports/ports.txt`, and a slot moves them all by the same step.
- **ScoutID returns a worktree's sign-in to `http://localhost:8000/api/__worktree__/<name>/…`.** Whatever answers on port 8000 redirects that prefix to the name, and to no other host.

Within a checkout, the path rules of ADR 012 and the cookie session of ADR 019 stand.

## Consequences

- Several branches run side by side, each with a session of its own. Through real ScoutID a browser profile is still one person.
- The back-end services and the deployed sites are unchanged.
- Port 80 is taken on a developer's machine, and a worktree's ScoutID sign-in needs something answering on port 8000.
- A worktree's front door rewrites where sign-in and sign-out return to, a rule the front doors keep in step by hand.
- A shell's local build takes its origin from the start script in a worktree.

## Alternatives considered

- A port per worktree on `localhost` – one cookie jar, so one sign-in across every checkout, and ScoutID refuses the port.
- A ScoutID redirect per worktree – a client edit for every folder, since no wildcard host is allowed.
- A worktree rule in the auth service – a deployed service would carry a rule only a developer's machine needs.
