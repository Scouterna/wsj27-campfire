#!/bin/sh
# Stops the shared front door, the one server every worktree's name answers through.
# Each checkout's own servers keep running, and a main checkout still answers at its
# own origin. The next start in a worktree brings the front door back.
set -eu

repository=$(cd "$(dirname "$0")/../.." && pwd -P)
# shellcheck source=scripts/worktree/checkout.sh
. "$repository/scripts/worktree/checkout.sh"
# shellcheck source=scripts/front-door/front-door.sh
. "$repository/scripts/front-door/front-door.sh"

with_lock front_door_stop
