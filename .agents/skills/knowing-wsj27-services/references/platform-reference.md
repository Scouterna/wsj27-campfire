# Platform Reference

Where the WSJ27 services run, how they reach Campfire, and the two neighbors beside them – the CMS and Discord.

## Contents

- [The cluster](#the-cluster)
- [Paths on one origin](#paths-on-one-origin)
- [Deploying](#deploying)
- [Staging](#staging)
- [The CMS](#the-cms)
- [Discord](#discord)

## The cluster

The services run on Scouterna's shared Kubernetes cluster in Azure, set up from the public `azure-webservices` repository. It is one cluster for many Scouterna projects, not a WSJ27 cluster.

- **Ingress** is Traefik, with certificates from cert-manager and Let's Encrypt. Kong runs on the cluster too, so a manifest names `ingressClassName: traefik` or lands on the wrong controller.
- **Cluster services** – ingress, certificates, the shared Postgres, monitoring, backups – are managed with ArgoCD from `azure-webservices`, which also registers each project's own workloads with ArgoCD.
- **Secrets** reach the cluster through External Secrets Operator from Key Vault, with the Key Vault CSI driver kept as an opt-in fallback. The WSJ27 workloads commit theirs as sealed secrets beside the workloads instead, which only the cluster can decrypt.
- **Namespaces** – a project gets `<project>-dev` and `<project>-prod`, and occasionally `-staging`. WSJ27 uses all three, `proj-wsj27-dev`, `proj-wsj27-staging`, and `proj-wsj27-prod`, each holding Campfire, the services, and the CMS. The Discord bots run in prod only.

## Paths on one origin

Campfire's environments all answer on one origin, and the back-end paths are the same in each (Campfire's ADR 012):

| Path                | Reaches                                                      |
| ------------------- | ------------------------------------------------------------ |
| `/api/auth`         | `wsj27-auth-api`, prefix stripped                            |
| `/api/project`      | `wsj27-project-api`, prefix stripped                         |
| `/services/cms`     | `wsj27-cms`, with the base path built into its image         |
| `/services/handbok` | The public handbook, rewritten by the CMS onto its own pages |

The dev origin is `campfire.wsj27.scouterna.net`, the staging origin `campfire.staging.wsj27.scouterna.net`, and the prod origin `campfire.wsj27.se`. Locally, Caddy stands in for the ingress with the same rules.

## Deploying

- **Images** are built and published by each repository's workflow on a push. The workflows build images and do not run tests.
- **What runs** is applied by ArgoCD from the private `wsj27-infra` repository, one directory of manifests per environment. The application repositories only publish images, and none of them holds credentials for the cluster.
- **Dev** follows each app's `:dev` image through ArgoCD's image updater, so a push to an app's `dev` branch reaches the dev site within minutes. The CMS has no `:dev` image and is pinned in dev too. Dev does not self-heal, so a hand edit lasts until the next sync.
- **Staging and prod** pin an exact version of every app, never a moving tag, because ArgoCD cannot see a tag move. A release is pinned on staging first, tried there, and the same pin is then copied to prod, so prod runs the image staging ran. Both self-heal, so the repository is the truth and a hand edit is reverted.
- **The services** follow a branch model: work merges into `dev`, which publishes a `:dev` image, then `dev` into `main`, where a release is tagged and then pinned.
- **The web image** is published as `:dev` from Campfire's `dev` branch, as `:main` and `:sha-<short>` from its `main`, and as `:<version>` when someone runs its release (Campfire's ADR 043). Nothing moves a `:staging` or `:prod` tag.

## Staging

Staging is prod without its side effects – the step before prod, and where members of the contingent management team accept a release.

- **Its own copy of everything.** The auth service, the participants and cases services, and the CMS run again in staging's own namespace, at the versions pinned for staging.
- **Prod's real data, kept in.** The participants service reads the same real Scoutnet project as prod, with no write key, so every write stays in its overlay and reads back only in staging. Sign-in goes through ScoutID's production realm. The CMS serves a copy of prod's content, refreshed for each round. Cases are synthetic and never copied from prod. Nothing that would reach the outside world – Discord messages, email – leaves staging.
- **Up only for a round.** Between acceptance rounds staging is scaled to zero pods, so it answers nothing; its data and the overlay survive the scale-down.

## The CMS

`wsj27-cms` is a Payload and Next.js content system, forked from Jamboree 2026's, holding the leader handbook – chapters and ordered pages that editors manage as data, so a new audience is a new chapter rather than a deploy.

- **Reading** the handbook under `/services/handbok` is public.
- **Editing** under `/services/cms` signs in only through `wsj27-auth-api`, on the same host, because the session cookie is scoped to it. Anyone with a `wsj27:cmt` role may edit; others need `wsj27-cms:editor`, and managing users needs `wsj27-cms:admin`.
- If the CMS's discovery URL answers with an HTML page rather than JSON, it treats everyone as signed out instead of failing. When everyone appears signed out, check that URL's content type, not its status.

## Discord

Discord is each unit's main channel for day-to-day communication. The contingent's server gives deltagare, ledare, IST, and the CMT separate spaces, with channels per unit and per IST patrol, and roles assigned automatically from Scoutnet registration data.

- **The server's shape** – its roles, channels, permissions, and moderation – is Terraform in `wsj27-infra`, applied by hand. A nightly plan reports when the live server drifts from it, and never applies anything.
- **Linking** runs through the public `discord-scoutid-linked-role` bot. A member starts Discord's own Linked Role flow, signs in with ScoutID, and the bot reads their member number, looks their registration up in Scoutnet's participant API, and assigns the matching roles and nickname. It stores the link between Discord account and member number, and the member's Discord tokens, in an Azure storage table, and resyncs the whole server nightly.
- **Neither Discord bot calls the WSJ27 services.** The linking bot reads ScoutID and Scoutnet directly, so its roles come from the registration data, not from the participants service's `wsj27:` roles.
- **`wsj27-discord-bot`** is a separate gateway bot for the contingent's own needs: a unit's leaders mute a participant in the unit's channels for a while (`/tysta`), a leader gets a DM when their unit writes (`/bevaka`), and the patrols' private threads are kept from archiving. It keeps no store – its state is in Discord – and logs what it does to a moderators' channel.
