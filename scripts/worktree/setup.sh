#!/bin/sh
# Sets a checkout up to run beside the others: a worktree gets the lowest free slot of
# ports and its route at the shared front door, and every checkout gets its links to
# the kept credentials. One line says what each checkout has, and running it again
# changes nothing.
#
#   sh scripts/worktree/setup.sh [<path>]   one checkout, this one when there is no path
#   sh scripts/worktree/setup.sh --all      the main checkout and every worktree
#
# --all also removes what a worktree whose folder is gone left behind – its route, and
# its containers, data, and image in Docker – and any route to a main checkout's port,
# and says what it removed.
#
# A worktree tool calls the first form after it creates a worktree. It needs neither
# Node nor pnpm, so it runs before the worktree's dependencies are installed. The slot
# is recorded in the worktree's git administrative directory, which git deletes with the
# worktree, so a removed worktree's slot is free again with nothing to run. It exits 1
# when a worktree could not be given a slot, and writes nothing for it.
set -eu

repository=$(cd "$(dirname "$0")/../.." && pwd -P)
# shellcheck source=scripts/worktree/checkout.sh
. "$repository/scripts/worktree/checkout.sh"

# The slots held around a worktree, one per line: by every worktree of its repository
# whose folder exists, and by every route to another checkout that still exists and is
# not a main one – which covers a worktree of a second clone.
held_slots() {
  held_front_door=$(declared front-door "$1")
  held_step=$(declared step "$1")
  held_worktrees=$(git -C "$1" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p')
  while IFS= read -r held_path; do
    [ -n "$held_path" ] && [ -f "$held_path/.git" ] || continue
    held_record=$(record_of "$held_path") || continue
    record_value "$held_record" slot
  done <<LIST
$held_worktrees
LIST
  for held_route in "$(machine_home)/routes"/*; do
    [ -f "$held_route" ] || continue
    held_path=$(route_path "$held_route")
    held_port=$(route_port "$held_route")
    [ -d "$held_path" ] && [ "$held_path" != "$1" ] || continue
    case "$held_port" in
      '' | *[!0-9]* | "$held_front_door") continue ;;
    esac
    echo $(((held_port - held_front_door) / held_step))
  done
}

# The lowest slot no checkout holds and none of whose ports anything listens on. Fails
# when there is none.
free_slot() {
  free_held=" $(held_slots "$1" | tr '\n' ' ') "
  free_last=$(declared slots "$1")
  free_servers=$(declared_servers "$1")
  free_candidate=1
  while [ "$free_candidate" -le "$free_last" ]; do
    free_busy=0
    case "$free_held" in
      *" $free_candidate "*) free_busy=1 ;;
    esac
    if [ "$free_busy" -eq 0 ]; then
      free_ports=""
      for free_server in $free_servers; do
        free_ports="$free_ports $(port_of "$free_server" "$free_candidate" "$1")"
      done
      # Unquoted on purpose: one port per word.
      # shellcheck disable=SC2086
      if port_in_use $free_ports; then
        free_busy=1
      fi
    fi
    if [ "$free_busy" -eq 0 ]; then
      echo "$free_candidate"
      return 0
    fi
    free_candidate=$((free_candidate + 1))
  done
  return 1
}

# A slot's ports, as "web 3010, guidebook 3011, …".
ports_line() {
  ports_text=""
  for ports_server in $(declared_servers "$1"); do
    ports_text="$ports_text, $ports_server $(port_of "$ports_server" "$2" "$1")"
  done
  echo "${ports_text#, }"
}

# Sets one checkout up and prints its line. The caller holds the lock.
setup_one() {
  if is_main "$1"; then
    echo "$(name_for "$1"): the main checkout – http://localhost:$(declared front-door "$1") – $(ports_line "$1" 0)"
    link_credentials "$1"
    return 0
  fi

  one_record=$(record_of "$1") || {
    echo "$(name_for "$1"): its .git file names no git directory, so it has no ports." >&2
    return 1
  }
  if [ ! -d "$(dirname "$one_record")" ]; then
    echo "$(name_for "$1"): its git directory is gone, so it has no ports – git worktree repair may bring it back." >&2
    return 1
  fi
  one_slot=$(record_value "$one_record" slot)
  one_name=$(record_value "$one_record" name)
  one_state="kept"
  case "$one_slot" in
    '' | *[!0-9]*) one_slot="" ;;
  esac
  if [ -z "$one_slot" ] || [ "$one_slot" -lt 1 ] || [ "$one_slot" -gt "$(declared slots "$1")" ]; then
    one_slot=$(free_slot "$1") || {
      echo "$(name_for "$1"): no free slot is left, so it has no ports – remove a worktree, or free the ports another program holds, and run pnpm setup:worktree here." >&2
      return 1
    }
    one_state="new"
    one_name=""
  fi

  # A recorded name is kept while the folder still carries it, because the containers
  # and their data are named after it. A moved folder gets its new name.
  one_base=$(name_for "$1")
  if [ "$one_name" != "$one_base" ] && [ "$one_name" != "$(name_with_slot "$one_base" "$one_slot")" ]; then
    one_name=$one_base
  fi
  if route_taken "$one_name" "$1"; then
    one_name=$(name_with_slot "$one_base" "$one_slot")
  fi

  one_text=$(printf 'name %s\nslot %s' "$one_name" "$one_slot")
  if [ "$(cat "$one_record" 2>/dev/null)" != "$one_text" ]; then
    printf '%s\n' "$one_text" >"$one_record" || return 1
  fi
  register_route "$1" || return 1

  one_origin="http://$one_name.localhost"
  if [ "${CAMPFIRE_FRONT_DOOR_PORT:-80}" != "80" ]; then
    one_origin="$one_origin:$CAMPFIRE_FRONT_DOOR_PORT"
  fi
  echo "$one_name: slot $one_slot ($one_state) – $one_origin – $(ports_line "$1" "$one_slot")"
  link_credentials "$1"
}

# Removes what every worktree whose folder is gone left behind, and says what.
clean_up() {
  clean_front_door=$(declared front-door)
  clean_changed=0
  for clean_route in "$(machine_home)/routes"/*; do
    [ -f "$clean_route" ] || continue
    clean_name=$(basename "$clean_route")
    # A route to a main checkout's port names no worktree, so it goes wherever it
    # leads, and nothing in Docker goes with it: a main checkout's containers run under
    # the names every main checkout uses.
    if [ "$(route_port "$clean_route")" = "$clean_front_door" ]; then
      with_lock rm -f "$clean_route"
      clean_changed=1
      echo "$clean_name: a main checkout has no name – removed its route."
      continue
    fi
    clean_path=$(route_path "$clean_route")
    [ -n "$clean_path" ] && [ ! -e "$clean_path" ] || continue
    clean_removed="its route"
    clean_worktree=1
    case "$clean_name" in
      *[!a-z0-9-]*) clean_worktree=0 ;;
    esac
    if [ "$clean_worktree" -eq 1 ] && docker_installed; then
      if ! docker_answers; then
        echo "$clean_name: its folder is gone, but Docker is not running – its containers and data were left, and its route stays until the next run."
        continue
      fi
      if ! delete_containers "$clean_name" "$clean_path"; then
        echo "$clean_name: its folder is gone, but $deleted_note – its route stays until the next run."
        continue
      fi
      clean_removed="$clean_removed${deleted_note:+, $deleted_note}"
      if [ -n "$deleted_left" ]; then
        echo "$clean_name: $deleted_left."
      fi
    fi
    with_lock rm -f "$clean_route"
    clean_changed=1
    echo "$clean_name: its folder is gone – removed $clean_removed."
  done
  if [ "$clean_changed" -eq 1 ]; then
    refresh_front_door
  fi
}

# Read once outside the lock, so a declaration that cannot be read fails the script
# rather than a locked function whose failures are only returned.
declared step >/dev/null
declared slots >/dev/null
declared front-door >/dev/null

if [ "${1:-}" = "--all" ]; then
  status=0
  worktrees=$(git -C "$repository" worktree list --porcelain | sed -n 's/^worktree //p')
  while IFS= read -r worktree; do
    [ -d "$worktree" ] || continue
    with_lock setup_one "$(cd "$worktree" && pwd -P)" || status=1
  done <<LIST
$worktrees
LIST
  refresh_front_door
  clean_up
  exit "$status"
fi

root=${1:-$repository}
[ -d "$root" ] || die "No folder at $root."
root=$(cd "$root" && pwd -P)
[ -e "$root/.git" ] || die "$root is not a checkout."
with_lock setup_one "$root" || exit 1
refresh_front_door
