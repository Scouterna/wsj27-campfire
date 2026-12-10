#!/bin/sh
# Stops this checkout's running servers and containers, and nothing else – whichever
# terminal or agent started them. Everything stopped is named, and so is anything on one
# of the checkout's ports that is left alone because it is not this checkout's.
#
# A listener is this checkout's when it was started inside it, and a container when its
# compose project and folder are. The shared front door is never stopped here, since
# every other checkout answers through it.
set -eu

repository=$(cd "$(dirname "$0")/../.." && pwd -P)
# shellcheck source=scripts/worktree/checkout.sh
. "$repository/scripts/worktree/checkout.sh"

# A worktree with no slot has no ports, so nothing of it can be running, and a stop is
# no reason to give it one.
if [ -n "${CAMPFIRE_SLOT:-}" ]; then
  checkout_load
elif ! checkout_export "$repository"; then
  echo "Nothing of this checkout was running."
  exit 0
fi

stop_checkout

# The main checkout's start scripts claim the hand-off port from the shared front door
# while they run. A claim whose script died is dropped, so the front door takes the port
# back.
if is_main "$CAMPFIRE_ROOT"; then
  claim="$(machine_home)/front-door/claim"
  drop_dead_claim() {
    claimant=$(cat "$claim" 2>/dev/null || true)
    if [ -n "$claimant" ] && ! kill -0 "$claimant" 2>/dev/null; then
      rm -f "$claim"
    fi
  }
  if [ -f "$claim" ]; then
    with_lock drop_dead_claim
  fi
  refresh_front_door
fi

if [ "$stopped_anything" -eq 0 ]; then
  echo "Nothing of this checkout was running."
fi
