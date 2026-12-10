# The environments

Campfire runs in three environments on a developer's machine – local, dev, and prod – and they differ in one thing: what sits behind the back-end paths. All three serve one origin, with Caddy as the front door, so the web application and the shells never know which one is running ([ADR 012](/decisions/012-run-campfire-in-three-environments-on-one-origin)). Neither does sign-in, whose cookies live on the app's own origin ([ADR 019](/decisions/019-authenticate-on-the-app-origin-through-scoutid)).

The origin is the checkout's own. The main checkout answers at `http://localhost:8000`, and a worktree at its folder's name, such as `http://campfire-44-poll.localhost`, on ports of its own, so several checkouts run side by side ([ADR 045](/decisions/045-serve-each-checkout-on-an-origin-of-its-own), [Worktrees](./worktrees)). The numbers on this page are the main checkout's.

| Environment | Start with         | The web application  | `/api/auth` and `/api/project`   | Sign-in                         |
| ----------- | ------------------ | -------------------- | -------------------------------- | ------------------------------- |
| local       | `pnpm start:local` | Vite, on the host    | The mock, on the host            | A persona picker                |
| dev         | `pnpm start:dev`   | Vite, in a container | The real back-end, in containers | Real ScoutID, or a faked member |
| prod        | `pnpm start:prod`  | The built image      | The real back-end, in containers | Real ScoutID                    |

The environment is a property of the running stack, not of the build. The web application reads its host name only to mark where it runs, so on this machine every stack is marked local ([ADR 044](/decisions/044-show-the-environment-from-the-host-name)). A start script frees its checkout's ports first, naming what held them, and reports the stack ready only once it answers at the address it prints.

## The front door

Each environment's front door routes the same paths to different places. Every back-end has its own prefix under `/api/`, named for the service, and everything else is the web application's.

| Path            | local                                           | dev                 | prod                  |
| --------------- | ----------------------------------------------- | ------------------- | --------------------- |
| `/api/auth`     | The mock                                        | The auth service    | The auth service      |
| `/api/project`  | The mock                                        | The project API     | The project API       |
| `/__mock__`     | The mock's ScoutID stand-in and control surface | –                   | –                     |
| Everything else | Vite on the host                                | Vite in a container | The image's own Caddy |

Dev and prod strip the prefix before a request reaches a service, because the real services serve their endpoints at their own root, as they do behind the deployed ingress. The mock serves every service at its full path, so local passes them through unchanged.

Everything about running Campfire lives in `config/environments/`, one folder per environment – a `Caddyfile` in each, and a `compose.yaml` besides for dev and prod. The folders duplicate rather than share, so each environment reads top to bottom on its own. The files name none of the checkout's ports. Each reads them from the start script, which takes them from the one declaration in `config/ports/ports.txt`.

Every front door also carries the rule that hands a ScoutID sign-in on to the worktree that started it ([Worktrees](./worktrees#signing-in)).

## Local

Local is the everyday environment. It needs nothing beyond the machine and starts in seconds: Caddy on 8000, [the mock](../testing/mock) on 8003, and Vite on 3000. The mock answers as the back-end services do, and serves a ScoutID stand-in whose sign-in page is a persona picker, so signing in is tapping a name – no password, and no network ([ADR 021](/decisions/021-develop-against-a-mock-back-end)).

The mock serves a short seeded handbook. `CAMPFIRE_CMS=https://campfire.wsj27.se pnpm start:local` reads a deployed CMS's handbook instead, so a persona can show the real one.

![Deployment diagram of the local environment. On a developer's machine, Caddy on port 8000 is the one origin, proxying /api/auth and /api/project to the mock back-end and every other path to the web app on Vite. The Apple shell in the iOS Simulator and the Android shell in the emulator load the application from Caddy.](../../architecture/diagrams/deploymentLocal.svg)

## Dev

Dev exists for the one thing the mock cannot do: the real sign-in flow. The back-end services are built from their `dev` branches – the ones the deployed dev site runs – on every start, beside a container running the same Vite dev server over the repository, so hot reload still works through the front door. The first start is slow while that container installs the workspace. A Postgres container beside them holds the cases, because the cases service is there only when a database is named, and they survive a restart of the stack.

Credentials never enter the repository. The Keycloak client and the Scoutnet keys are kept once on the machine, in `~/.config/wsj27-campfire/credentials/dev.env`, and linked into every checkout as the gitignored `.env` beside the compose file. A checkout may hold an `.env` of its own instead. You write either and nothing overwrites it, and the first run on a machine without one prints what to write. The values are the ones the deployed services run with, so dev reads the real Scoutnet project. A write never reaches it, because the participants service keeps what is written – a patrol, for one – in an overlay of its own unless it is told to write through, and only prod tells it.

Dev can skip ScoutID. `pnpm start:dev --user-id <memberNo>` signs every sign-in straight in as that member, with the roles still taken from the list of participants, so the session behaves as that person's would – only the identity screens are skipped. Adding `--roles` grants the named roles to a member the list of participants does not know, which is how to test a role nobody at hand holds. The faked member lasts only for the run that asked for it.

On a cold start, a session made before the auth service has loaded the roles from the participants service would carry none, and read as a participant's. So in dev and prod the front door holds the web back, answering a page that reloads itself, until the auth service's health check says its roles are loaded, and the start script reports the stack ready only then. The roles arrive only once the participants service answers, and it answers only once its database and Scoutnet are read, so the one check waits for every service.

## Prod

Prod is dev with the web served by the image `pnpm build:image` produced in the same checkout, so the production build, the image's own Caddy, and its single-page fallback all run before a deploy ([ADR 026](/decisions/026-publish-the-web-application-as-a-container-image)). `start:prod` never builds the image, because a stale image would run and mislead – a missing one is an error telling you to build it. It refuses `--user-id`, because prod is there to prove the real flow.

The CMS runs in neither. Dev and prod read the handbook from the deployed dev environment's CMS, which publishes it openly, so both need the internet for the handbook and show the content that is on dev. Its editor cannot be reached from either, because the CMS signs its editors in through the deployed auth service.

The image is `linux/amd64`, the cluster's platform, so an Apple-silicon machine runs it under emulation. Prod runs the same back-end containers as dev, Postgres included, except that they are built from their `main`, as the deployed prod site's are. It proves the image rather than the deployment.

## Running a shell against it

`pnpm start:android` and `pnpm start:apple` boot an emulator or a simulator, build the shell, and launch it against the checkout they run in. They take no environment – whichever stack the checkout runs is the environment – and refuse to start when nothing answers at its address, which they name. The Android emulator reaches the checkout's front door on the host through `adb reverse`, so `localhost` means the same machine on both sides and sign-in keeps its one host name.

In the main checkout the shell loads `http://localhost:8000`, the origin its local build carries, and so does a local build made from Xcode or Android Studio. In a worktree the start script builds the shell with the worktree's origin instead – its name on Apple, and its name with its front door's port on Android, because the emulator cannot forward port 80.

The shells' dev, staging, and prod builds – `pnpm build:android:dev` and its siblings – bake in a deployed site's origin instead, and the name of its environment for the marker, for a build meant to leave the machine.

## The deployed sites

The web image runs on Scouterna's Kubernetes cluster in Azure, behind the same ingress as the back-end services – dev at `campfire.wsj27.scouterna.net`, staging at `campfire.staging.wsj27.scouterna.net`, and prod at `campfire.wsj27.se`. The ingress is the deployed form of the local front door, routing the same prefixes the same way ([ADR 027](/decisions/027-run-the-web-beside-the-back-end-on-scouternas-cluster)). ArgoCD applies each site from the WSJ27 infrastructure repository. Dev follows `:dev`, the `dev` branch's newest build, through an image updater, while staging and prod run the version pinned for each there – staging first, and then the same pin on prod ([ADR 043](/decisions/043-release-on-demand-and-let-the-infrastructure-repository-pin-staging-and-prod), [Release](../maintenance/release)).

Staging is prod without its side effects, for trying a release before prod gets it. It runs its own auth service, participants service, cases service, and CMS, in a namespace of its own. They read prod's real Scoutnet project and keep every write in the participants service's overlay, sign in through ScoutID's production realm, keep synthetic cases in a Postgres of their own, and serve a copy of prod's handbook. Staging runs only during an acceptance round, and is scaled to zero between rounds.

Every site but prod marks itself. A line across the top of every screen, in the environment's color with a tab at the right naming it, marks it in the browser and in the shells alike, so nobody takes staging's real data for prod's. The version and the commit are not on it – the page head and the profile screen name them ([ADR 044](/decisions/044-show-the-environment-from-the-host-name)). The web reads the environment from its host name, and a shell from its build.

![Deployment diagram of the deployed dev environment. In Azure, a Kubernetes cluster runs an ingress as the one origin over HTTPS, routing /api/auth to the auth service, /api/project to the participants service, /api/project/cases to the cases service, which keeps its cases in Postgres, and every other path to the web app. The auth service runs the OpenID round trip with ScoutID, and the participants service reads member data from and stores patrols in Scoutnet. The Apple and Android shells on a member's phone load the application from the ingress.](../../architecture/diagrams/deploymentDev.svg)

![Deployment diagram of the deployed staging environment, the same shape as prod with services of its own: an ingress in the Kubernetes cluster in Azure routes /api/auth to staging's auth service, /api/project to its participants service, /api/project/cases to its cases service, which keeps synthetic cases in staging's own Postgres, and every other path to the pinned web image. The auth service signs in through ScoutID's production realm, the participants service reads prod's real Scoutnet project and keeps its writes in an overlay, and the shells on a member's phone load the application from the ingress.](../../architecture/diagrams/deploymentStaging.svg)

![Deployment diagram of the deployed prod environment, the same shape as dev: an ingress in the Kubernetes cluster in Azure routes /api/auth to the auth service, /api/project to the participants service, /api/project/cases to the cases service, which keeps its cases in Postgres, and every other path to the web app. The auth service signs in through ScoutID, the participants service reads Scoutnet and stores patrols in it, and the shells on a member's phone load the application from the ingress.](../../architecture/diagrams/deploymentProd.svg)
