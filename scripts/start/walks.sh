#!/bin/sh
# The walk-throughs, driving this checkout's own address and servers. Every argument is
# Playwright's, such as --project=participants, and the exit code is Playwright's too.
#
# Playwright starts the local environment's servers on the checkout's ports, or reuses
# the ones already there. A reused server is this checkout's own: a port held by another
# checkout's server, or published by Docker, ends the run before a browser opens, with
# the holder named and nothing stopped. A walk therefore never passes against another
# branch's code.
#
# A worktree's walks drive its name, so the shared front door is started when it is not
# running, and the run ends when it cannot be. A main checkout's walks drive its own
# front door, and keep the shared one off that port for as long as they run.
#
# In continuous integration there is one checkout on the declared ports, so nothing here
# runs but Playwright, and the runner needs none of the tools the checks use.
set -eu

playwright() {
  "$(dirname "$0")/../../node_modules/.bin/playwright" test \
    --config "$(dirname "$0")/../../config/playwright/playwright.config.ts" "$@"
}

if [ -n "${CI:-}" ]; then
  playwright "$@"
  exit $?
fi

# shellcheck source=scripts/start/helpers.sh
. "$(dirname "$0")/helpers.sh"

checkout_load

# A main checkout shares its front door's port with the shared front door, so the claim
# is given back however the run ends.
give_back() {
  status=$?
  trap - INT TERM EXIT
  leave_front_door
  exit "$status"
}

if is_main "$CAMPFIRE_ROOT"; then
  trap give_back EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  if machine_home_usable; then
    front_door_claim
    front_door_refresh || true
  fi
else
  with_lock register_route "$CAMPFIRE_ROOT" || true
  front_door_ensure || die "The names do not answer: $front_door_reason."
fi

# Whether a port is free or held by this checkout's own server: check_port <name>.
# Docker is asked first, because the process behind a published port is Docker's proxy
# whichever checkout the container belongs to.
check_port() {
  check_number=$(port_of "$1" "$CAMPFIRE_SLOT" "$CAMPFIRE_ROOT")
  if docker_installed && docker_answers; then
    check_published=$(docker_publishes "$check_number")
    if [ -n "$check_published" ]; then
      IFS='|' read -r check_container check_project check_folder check_label <<LIST
$check_published
LIST
      die "Port $check_number ($1) is published by Docker for $check_container, so the walks would drive it instead of this checkout – nothing was stopped.
  ${check_project:-no compose project}, ${check_folder:-no folder}
  pnpm stop in that folder takes it down."
    fi
  fi
  for check_pid in $(listeners "$check_number"); do
    owned_by_checkout "$check_pid" && continue
    die "Port $check_number ($1) is held by pid $check_pid, which was not started in this checkout, so the walks would drive it instead – nothing was stopped.
  $(describe "$check_pid")
  pnpm stop in its own folder stops it."
  done
}

check_port front-door
check_port mock
check_port web

# Not through exec, so a main checkout's claim is given back once Playwright is done.
status=0
playwright "$@" || status=$?
exit "$status"
