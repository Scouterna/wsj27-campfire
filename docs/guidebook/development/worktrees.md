# Worktrees

Several checkouts of the repository run side by side on one machine, each with its own ports, its own address, its own sign-in, and its own containers ([ADR 045](/decisions/045-serve-each-checkout-on-an-origin-of-its-own)). The main checkout – the clone every worktree is added from – runs at `http://localhost:8000` on the declared ports, with no setup beyond `pnpm install`. A worktree answers at `http://<folder>.localhost`, such as `http://campfire-44-poll.localhost`.

## Once on a machine

```bash
brew install caddy
mkdir -p ~/.config/wsj27-campfire/credentials
mv config/environments/dev/.env ~/.config/wsj27-campfire/credentials/dev.env
pnpm setup:worktrees
```

Caddy is both a checkout's own front door and the shared one. The second and third lines are for a machine whose main checkout already holds the dev environment's credentials. On a machine that has none, write `~/.config/wsj27-campfire/credentials/dev.env` directly – `pnpm start:dev` prints what goes in it. `pnpm setup:worktrees` then links the credentials into every checkout and gives every existing worktree its ports. It says what each checkout has, and running it again changes nothing.

## What a worktree gets

`git worktree add` sets the new worktree up through the `post-checkout` hook, with no step from the developer. A worktree tool that skips hooks calls `sh scripts/worktree/setup.sh <path>` instead, which needs neither Node nor pnpm.

- **A slot of ports.** Every server's port is declared once, in `config/ports/ports.txt`, with the number the main checkout uses. A worktree holds a slot and runs each server on its declared number plus the slot times the step, so slot 1 has Vite on 3010 and its front door on 8010. It gets the lowest slot that no other worktree holds and that nothing on the machine listens on. With none left, the setup says so and the worktree gets no ports, where builds and checks still run and nothing starts.
- **A name.** The folder's name as a host name – lowercased, with anything but letters, digits, and hyphens turned into a hyphen. Where another worktree already answers at that name, the slot is appended. The main checkout has no name, whatever its folder is called.
- **The credentials**, as a link from `config/environments/dev/.env` to the kept file, and the same for prod where one is kept. A change to the kept file therefore reaches every checkout. A checkout's own `.env` is never replaced, and no script reads or prints either file.

The slot is recorded in the worktree's git administrative directory, which git deletes with the worktree, so a removed worktree's slot is free again with nothing to run. A branch switch changes none of it, and `pnpm install` is still the worktree's own to run.

Everything the checkouts share lives in `~/.config/wsj27-campfire/`, outside every repository: the kept credentials, one route per worktree, and the shared front door's files.

## The shared front door

A worktree's address has no port, because one Caddy on port 80 – the shared front door – answers at every worktree's name and passes each request to that worktree's own front door. Anything started in a worktree – an environment, a single server, or a walk-through – starts it when it is not running. It outlives them, so it keeps answering for every other worktree when the one that started it stops. The main checkout never starts it. It refuses any client that is not this machine.

A name whose worktree runs nothing answers 502 and says which worktree to start. Any other name, the main checkout's folder name included, answers 404.

When the shared front door cannot run – Caddy is missing, or another server holds port 80 – the start script says why the names do not answer. The main checkout is unaffected, and a worktree still runs on its own front door's port, where sign-in cannot complete, because the session belongs to the name.

The guidebook, Storybook, the architecture server, and the mock alone are not behind a front door. Each is reached at the worktree's name with its own port, which its script prints.

## Signing in

A browser keeps one set of cookies per host name whatever the port, so the name is what gives each worktree a session of its own. In the local environment the whole sign-in happens at the worktree's name, and each worktree picks its own persona.

Real ScoutID returns a sign-in only under `http://localhost:8000/`. A worktree's dev and prod sign-in therefore leaves and returns as `http://localhost:8000/api/__worktree__/<name>/…`, and whatever answers on port 8000 – the main checkout's front door while it runs, the shared front door otherwise – redirects that prefix to the worktree's name. The name is a single host label and the target is always under `.localhost`, so the rule sends a browser nowhere but this machine. `pnpm start:dev` in a worktree warns when what holds port 8000 does not hand off.

The round trip of a ScoutID sign-in from a worktree named `wt`:

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as wt.localhost
  participant K as ScoutID
  participant H as localhost:8000

  B->>W: /api/auth/login, returning to wt.localhost/people
  Note over W: The front door rewrites the return address to localhost:8000/api/__worktree__/wt/people
  W-->>B: 302 to ScoutID, state cookies on wt.localhost
  B->>K: Sign in
  K-->>B: 302 localhost:8000/api/__worktree__/wt/api/auth/callback
  B->>H: That address
  H-->>B: 302 wt.localhost/api/auth/callback
  B->>W: The callback, with wt.localhost's cookies
  Note over W: The front door turns the auth service's return to localhost:8000/api/__worktree__/wt/people back into the name
  W-->>B: Session cookies, 302 wt.localhost/people
```

Only ScoutID's own return crosses port 8000. A sign-out that ScoutID is not part of, and a faked sign-in – `pnpm start:dev --user-id` – never leave the worktree's name.

ScoutID keeps a session of its own, so through real ScoutID one browser profile is one person in every worktree. Two people at once take the local environment, a faked sign-in per worktree, or a second browser profile.

## Containers

A worktree's dev and prod environments run under compose projects of their own, `<name>-dev` and `<name>-prod`, so each has its own cases database, Scoutnet cache, and installed workspace, and a first dev start installs the workspace afresh. The main checkout keeps the projects `dev` and `prod` and the data in them. `pnpm build:image` tags the image with the worktree's name, and `pnpm start:prod` runs the image its own checkout built.

## Starting and stopping

A start script frees its checkout's own ports first. A process holding one is stopped and named, and the checkout's own containers are taken down. A port Docker publishes for another checkout's container fails the start with nothing stopped, and neither Docker nor the shared front door is ever signaled.

| Command                               | What it stops or removes                                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `pnpm stop`                           | This checkout's running servers and containers, whichever terminal started them, and nothing else                      |
| `pnpm stop:front-door`                | The shared front door, until the next start in a worktree brings it back                                               |
| `pnpm remove:worktree <path-or-name>` | What a worktree holds outside its folder – its servers, containers, data, image, route, and slot – for a worktree tool |
| `pnpm setup:worktrees`                | The containers, data, image, and route of every worktree whose folder is gone, beside setting the existing ones up     |

`pnpm stop` tells this checkout's servers from another's by where they were started, so a server on one of its ports that belongs elsewhere is named and left running.

## The walk-throughs and the shells

`pnpm test:web:ui` drives the checkout it runs in, at its own address, and reuses a running server only when it is that checkout's ([UI tests](../testing/ui)). `pnpm start:apple` and `pnpm start:android` build the shell with the worktree's origin ([The environments](./environments#running-a-shell-against-it)).
