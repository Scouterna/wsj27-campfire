#!/bin/sh
# The dev and prod environments, in one command: generates the signing key on first run
# and brings this checkout's own containers up behind the address it prints –
# http://localhost:8000 in the main checkout, the worktree's name in a worktree.
#
# The environment is the first argument – dev or prod, dev when there is none. It selects
# the folder under config/environments/, and that folder is the whole difference – dev
# serves the web from Vite, prod from the built image.
#
# `--user-id <memberNo>` (dev only) fakes the sign-in. The auth service signs every login
# straight in as that member, with no ScoutID round trip, while the roles still come from
# the list of participants – so the session is real everywhere but the identity screens.
# `--roles <csv>` grants roles to a member the list of participants does not know. Prod
# stays real, because it exists to prove the artifact as deployed.
#
# The containers run under a compose project of the checkout's own, so a worktree has
# its own database, Scoutnet cache, and installed workspace, and starting or stopping
# one checkout leaves every other's containers running. A process on the checkout's
# front-door port is stopped and named, and another checkout's container there fails
# the start with nothing stopped. The stack is reported as up only once the web
# application and the back-end services answer through the ingress and the auth service
# has the roles it puts in a session, and Ctrl+C takes the containers down rather than
# leaving them stopped.
#
# A worktree's ScoutID sign-in returns under the main checkout's origin and is handed
# on from there, so the start says when nothing on that port hands off.
#
# The credentials are the machine's kept file, linked into the checkout, or the
# environment's own gitignored .env. You write either, and this never overwrites or
# prints one. On a machine that has none, the first run says what to write.
set -eu

environment="dev"
user_id=""
user_roles=""
while [ $# -gt 0 ]; do
  case "$1" in
    dev | prod)
      environment="$1"
      ;;
    --user-id)
      if [ $# -lt 2 ]; then
        echo "--user-id needs a Scoutnet member number." >&2
        exit 1
      fi
      shift
      user_id="$1"
      ;;
    --roles)
      if [ $# -lt 2 ]; then
        echo "--roles needs a comma-separated role list, like wsj27:cmt:admin." >&2
        exit 1
      fi
      shift
      user_roles="$1"
      ;;
    *)
      echo "Unknown argument: $1" >&2
      echo "Expected an environment (dev or prod), optionally with --user-id <memberNo>." >&2
      exit 1
      ;;
  esac
  shift
done

case "$user_id" in
  *[!0-9]*)
    echo "--user-id takes a Scoutnet member number, digits only – got: $user_id" >&2
    exit 1
    ;;
esac

if [ -n "$user_id" ] && [ "$environment" = "prod" ]; then
  echo "--user-id fakes the sign-in and is for dev only – prod proves the real flow." >&2
  exit 1
fi

if [ -n "$user_roles" ] && [ -z "$user_id" ]; then
  echo "--roles belongs to a faked sign-in – pass --user-id <memberNo> with it." >&2
  exit 1
fi

# shellcheck source=scripts/start/helpers.sh
. "$(dirname "$0")/helpers.sh"

checkout_load
cd "$CAMPFIRE_ROOT/config/environments/$environment"

if ! docker_answers; then
  echo "Docker is not running – start Docker Desktop first." >&2
  exit 1
fi

# prod runs the artifact rather than building one, so the image has to exist first.
if [ "$environment" = "prod" ] && ! docker_cli image inspect "$CAMPFIRE_IMAGE" >/dev/null 2>&1; then
  echo "No $CAMPFIRE_IMAGE image, which is the one this checkout runs – build it first:" >&2
  echo "  pnpm build:image" >&2
  exit 1
fi

# Without the Keycloak client nobody can sign in, and without the Scoutnet keys the
# project API refuses to start. The kept credentials are linked in first, for a checkout
# that was set up before they were written, and only a new link is worth a line here.
link_credentials "$CAMPFIRE_ROOT" | sed -n 's/^  linked/Linked/p'
if [ ! -f .env ]; then
  echo "No credentials for the $environment environment." >&2
  echo >&2
  echo "Write $(machine_home)/credentials/$environment.env, which every checkout on this" >&2
  echo "machine is then linked to, or config/environments/$environment/.env for this" >&2
  echo "checkout alone, with:" >&2
  echo "  OIDC_SERVER=<the ScoutID realm, e.g. https://dev1.id.scouterna.se/realms/scoutid>" >&2
  echo "  OIDC_CLIENT_ID=<a client that accepts http://localhost:$CAMPFIRE_HANDOFF_PORT/*>" >&2
  echo "  OIDC_CLIENT_SECRET=<its secret>" >&2
  echo "  SCOUTNET_PROJECTS=<the WSJ27 project's Scoutnet API config, one JSON line>" >&2
  echo "  SCOUTNET_BODYLIST_KEY=<optional, for the scout-group names>" >&2
  echo >&2
  echo "The values are the same ones the deployed services run with – ask whoever" >&2
  echo "operates them. Either file is yours, and nothing here will overwrite it." >&2
  exit 1
fi

# A throwaway key for local tokens, generated once. A leaked dev key would let anyone
# mint "valid" local sessions, so it is gitignored and readable only by its owner.
if [ ! -f signing-key.pem ]; then
  (umask 077 && openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out signing-key.pem 2>/dev/null)
fi
# Every run, so a key written with looser permissions is tightened too – a private key
# readable by anything on the machine is not private.
chmod 600 signing-key.pem

# The fake sign-in file is rewritten every run – written with the flag, removed without
# it – so a faked user never survives into the next plain start. The identity is only a
# placeholder, because the roles come from the list of participants by member number.
# A full identity belongs in your .env as FAKE_USER_ID when the name on the greeting
# matters.
rm -f fake-user.env
if [ -n "$user_id" ]; then
  printf 'FAKE_USER_ID={"name": "Testperson %s", "preferred_username": "scoutnet|%s"}\n' \
    "$user_id" "$user_id" > fake-user.env
  echo "Fake sign-in: every login lands as member $user_id, without ScoutID."
  if [ -n "$user_roles" ]; then
    # DEFAULT_ROLES reach only a member the list of participants does not know, so they
    # decide the session only for a member number outside it.
    printf 'DEFAULT_ROLES=%s\n' "$user_roles" >> fake-user.env
    echo "Fake roles: a member the list of participants does not know signs in with $user_roles."
  fi
fi

# Exported rather than written to the .env, so that file stays yours. The service reads a
# PEM as \n escapes, and compose substitutes this into the auth service's environment.
CAMPFIRE_SIGNING_KEY=$(awk 'NR>1{printf "\\n"} {printf "%s", $0}' signing-key.pem)
export CAMPFIRE_SIGNING_KEY

# Worked out here and handed to the web container, which has no git and cannot read a
# worktree's history through the mount, so the page names the build it serves. A value
# git cannot give is left empty, and the page says `unknown` rather than the stack
# failing to start.
CAMPFIRE_VERSION=$(cd "$repository" && node scripts/release/build-version.ts web 2>/dev/null || true)
CAMPFIRE_COMMIT=$(git -C "$repository" rev-parse HEAD 2>/dev/null || true)
export CAMPFIRE_VERSION CAMPFIRE_COMMIT

# A compose project under this name that another folder started is that checkout's, so
# it is neither taken down nor brought up over.
if ! project_is_ours "$environment"; then
  die "The $environment containers on this machine were started from $project_owner, under the compose project name this checkout would use – nothing was stopped.
Stop them from that folder first."
fi

# The containers outlive this script by design, so the trap takes them down rather
# than signaling a process group – nothing here went through `start_process`. Armed
# before the front door is joined, so a main checkout's claim on its port is always
# given back, and it takes down only what this run brought up and another folder has
# not started over since.
brought_up=0
down() {
  status=$?
  trap - INT TERM EXIT
  echo
  if [ "$brought_up" -eq 1 ]; then
    if project_is_ours "$environment"; then
      echo "Taking the containers down."
      compose "$environment" down || true
    else
      echo "The $environment containers now belong to $project_owner – left running."
    fi
  fi
  leave_front_door
  echo "Stopped."
  exit "$status"
}
trap down EXIT
trap 'exit 0' INT
trap 'exit 143' TERM

join_front_door

# An earlier run of this environment is taken down before the port check, because its
# running containers hold the port. Only then is the port freed, so another checkout's
# containers on it are found still running and fail the start.
compose "$environment" down >/dev/null 2>&1 || true
free_port ingress "$CAMPFIRE_PORT_FRONT_DOOR"

brought_up=1
compose "$environment" up --build --detach

# Asked on the checkout's own front door, which the containers publish, so a wait never
# depends on the shared front door.
ingress="http://localhost:$CAMPFIRE_PORT_FRONT_DOOR"
wait_for ingress "$ingress/" 60

# The auth service boots on its own schedule and answers 401 without a session.
wait_for_backend "the auth service through the ingress" "$ingress/api/auth/user" 120

# The project API answers its health check without authentication, so any status it
# produced means it is up – it fetches Scoutnet data during startup, which takes a
# while on a cold cache.
wait_for_backend "the project API through the ingress" "$ingress/api/project/" 300

# The auth service puts a session's roles in its token from a map it fetches from the
# participants service, retrying every half minute until the first fetch lands. The
# ingress holds the web back until then, so this is also the wait for the page to open.
wait_for_text "the auth service's roles" "$ingress/api/auth/" '"stale":false' 120

# In dev the web container installs the workspace before it serves, which is a while on
# the first run; in prod the image is already built. Only a 2xx through the ingress
# means the application is really there.
wait_for_ok "the web through the ingress" "$ingress/" 600

# Once more at the address a browser uses, which in a worktree is the shared front
# door's to answer.
address=$CAMPFIRE_ORIGIN
if [ -n "$names_reason" ]; then
  address=$ingress
fi
if [ "$address" != "$ingress" ]; then
  wait_for_ok "the web at its address" "$address/" 10
fi

# A worktree's ScoutID sign-in leaves and returns under the main checkout's origin,
# and whatever answers there has to pass it on to this worktree's name.
if ! is_main "$CAMPFIRE_ROOT"; then
  handoff="http://localhost:$CAMPFIRE_HANDOFF_PORT/api/__worktree__/$CAMPFIRE_NAME"
  bare=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 2 "$handoff" || true)
  below=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 2 "$handoff/x" || true)
  if [ "$bare" != "302 http://$CAMPFIRE_NAME.localhost/" ] || [ "$below" != "302 http://$CAMPFIRE_NAME.localhost/x" ]; then
    holder=$(docker_publishes "$CAMPFIRE_HANDOFF_PORT" | sed -n '1s/^[^|]*|\([^|]*\)|\([^|]*\)|.*/the \1 containers of \2/p')
    if [ -z "$holder" ]; then
      for pid in $(listeners "$CAMPFIRE_HANDOFF_PORT"); do
        holder=$(describe "$pid")
      done
    fi
    echo
    echo "A ScoutID sign-in cannot return here – port $CAMPFIRE_HANDOFF_PORT is held by ${holder:-nothing}, which does not hand off."
  fi
fi

echo
echo "Campfire $environment: $address"
if [ "$address" != "$CAMPFIRE_ORIGIN" ]; then
  echo "  $CAMPFIRE_ORIGIN does not answer: $names_reason."
  echo "  Sign-in needs the name, so it will not complete here."
fi
echo "Ctrl+C takes the containers down."
echo

compose "$environment" logs --follow
