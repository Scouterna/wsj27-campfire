#!/bin/sh
# One dev server, started the way the local environment starts its own: the port is
# freed first and the previous holder named, the server is reported only once it answers
# on its port, and Ctrl+C stops it – the node behind pnpm included, which a plain Ctrl+C
# on some wrappers does not reach. A second start of the same server therefore replaces
# the first rather than failing on a busy port.
#
#   sh scripts/start/server.sh <name> <command...>
#
# The name is the server's in config/ports/ports.txt, and its port is this checkout's
# own. An argument written {port} is replaced by that port, for a server that takes it
# on its command line. The others read the checkout from the environment this exports.
#
# In a worktree the address printed carries the worktree's name beside the port, so a
# browser keeps each worktree's pages apart.
set -eu

# shellcheck source=scripts/start/helpers.sh
. "$(dirname "$0")/helpers.sh"
cd "$repository"

[ $# -ge 2 ] || die "Usage: server.sh <name> <command...>"

name=$1
shift

checkout_load
port=$(port_of "$name" "$CAMPFIRE_SLOT" "$CAMPFIRE_ROOT")

for argument do
  shift
  if [ "$argument" = "{port}" ]; then
    argument=$port
  fi
  set -- "$@" "$argument"
done

# A main checkout's server answers at localhost, which needs no front door.
if ! is_main "$CAMPFIRE_ROOT"; then
  join_front_door
fi

free_port "$name" "$port"

arm_trap

start_process "$name" "$@"
wait_for "$name" "http://localhost:$port/" 90

echo
echo "$name: http://$CAMPFIRE_SERVER_HOST:$port"
echo "Ctrl+C stops it."
echo

supervise
