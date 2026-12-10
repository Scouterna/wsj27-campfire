#!/bin/sh
# The local environment, in one command: Caddy as this checkout's front door, the mock
# back-end, and the Vite dev server, each on the checkout's own port. Browse the address
# it prints – http://localhost:8000 in the main checkout, the worktree's name in a
# worktree – where sign-in is the persona picker, with no password and no network
# beyond this machine.
#
# CAMPFIRE_CMS reads the handbook from a deployed CMS instead of the mock's seed – for
# example CAMPFIRE_CMS=https://campfire.wsj27.se pnpm start:local – and then that read
# needs the internet.
#
# A process that holds one of the checkout's ports – an earlier run, a server a closed
# terminal left behind – is stopped first and named, and so are the checkout's own dev
# or prod containers. Another checkout's containers fail the start instead, with nothing
# stopped. Each server is reported only once it answers, and the whole stack is checked
# at the address printed before the prompt says it is up. Ctrl+C stops everything, and
# so does any one server dying.
#
# The shared front door is what answers at a worktree's name. A start in a worktree
# starts it when it is not running, and it outlives this script. When it cannot run, the
# script says why, and the environment still answers on its own front door's port.
set -eu

# shellcheck source=scripts/start/helpers.sh
. "$(dirname "$0")/helpers.sh"
cd "$repository"

if ! command -v caddy >/dev/null 2>&1; then
  echo "caddy is not installed – brew install caddy" >&2
  exit 1
fi

checkout_load

# Armed before the front door is joined, so a main checkout's claim on its port is
# always given back, whatever ends this script.
after_stop() {
  leave_front_door
}
arm_trap
join_front_door

free_port caddy "$CAMPFIRE_PORT_FRONT_DOOR"
free_port mock "$CAMPFIRE_PORT_MOCK"
free_port web "$CAMPFIRE_PORT_WEB"

# The handbook's upstream, which the Caddyfile reads: the mock unless a CMS was named.
export CAMPFIRE_CMS="${CAMPFIRE_CMS:-localhost:$CAMPFIRE_PORT_MOCK}"

start_process caddy caddy run --config config/environments/local/Caddyfile --adapter caddyfile
start_process mock pnpm --filter @scouterna/wsj27-campfire-mock start
start_process web pnpm --filter @scouterna/wsj27-campfire-web start

wait_for caddy "http://localhost:$CAMPFIRE_PORT_FRONT_DOOR/" 15
wait_for mock "http://localhost:$CAMPFIRE_PORT_MOCK/__mock__/state" 30
wait_for web "http://localhost:$CAMPFIRE_PORT_WEB/" 60

# Checked again at the address a browser and the shells use. A worktree whose name does
# not answer is checked through its own front door instead.
address=$CAMPFIRE_ORIGIN
if [ -n "$names_reason" ]; then
  address="http://localhost:$CAMPFIRE_PORT_FRONT_DOOR"
fi
wait_for_ok "the mock through Caddy" "$address/__mock__/state" 10
wait_for_ok "the web through Caddy" "$address/" 10

echo
echo "Campfire local: $address"
if [ "$address" != "$CAMPFIRE_ORIGIN" ]; then
  echo "  $CAMPFIRE_ORIGIN does not answer: $names_reason."
  echo "  Sign-in needs the name, so it will not complete here."
fi
echo "  caddy  $CAMPFIRE_PORT_FRONT_DOOR   mock  $CAMPFIRE_PORT_MOCK   web  $CAMPFIRE_PORT_WEB"
echo "Ctrl+C stops all three."
echo

supervise
