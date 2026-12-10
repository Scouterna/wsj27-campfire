#!/bin/sh
# Removes what a worktree holds outside its folder, for a worktree tool to call when it
# finishes one, before or after it deletes the folder: its running servers, its
# containers, data, and image in Docker, its route, and its slot. It says what it
# removed, and refuses the main checkout.
#
#   sh scripts/worktree/remove.sh <path-or-name>
#
# The folder and the git worktree are the tool's to remove. With Docker installed and
# not running, or refusing a deletion, the containers and data are still there, so the
# route is kept and `pnpm setup:worktrees` deletes them once the folder is gone. A route
# that names no folder is kept too, with everything in Docker left, because nothing then
# tells this worktree's containers from another checkout's under the same name. Nothing
# clears such a route, so the script names the file to delete by hand.
set -eu

repository=$(cd "$(dirname "$0")/../.." && pwd -P)
# shellcheck source=scripts/worktree/checkout.sh
. "$repository/scripts/worktree/checkout.sh"

target="${1:?usage: remove.sh <path-or-name>}"
routes="$(machine_home)/routes"

# The worktree, as a folder that exists, a name with a route, or a folder that is gone
# and still has a route.
root=""
name=""
if [ -d "$target" ]; then
  root=$(cd "$target" && pwd -P)
  is_main "$root" && die "$root is the main checkout – only a worktree is removed."
  if record=$(record_of "$root"); then
    name=$(record_value "$record" name)
  fi
elif [ -f "$routes/$target" ]; then
  name=$target
else
  for route in "$routes"/*; do
    [ -f "$route" ] || continue
    if [ "$(route_path "$route")" = "$target" ]; then
      name=$(basename "$route")
    fi
  done
fi
[ -n "$root" ] || [ -n "$name" ] || die "No worktree is set up as $target."

path=$root
if [ -n "$name" ] && [ -f "$routes/$name" ]; then
  [ "$(route_port "$routes/$name")" = "$(declared front-door)" ] \
    && die "$name is a main checkout – only a worktree is removed."
  path=${root:-$(route_path "$routes/$name")}
  if [ -z "$root" ] && [ -d "$path" ]; then
    root=$path
  fi
fi

if [ -z "$name" ]; then
  echo "$(name_for "$root"): it was never set up, so there is nothing to remove."
  exit 0
fi
case "$name" in
  *[!a-z0-9-]*) die "$name is not a checkout's name." ;;
esac

removed=""
if [ -n "$root" ] && checkout_export "$root"; then
  stop_checkout
  if [ "$stopped_anything" -eq 1 ]; then
    removed="its running servers, "
  fi
fi

keep_route=0
if docker_installed; then
  if [ -z "$path" ]; then
    keep_route=1
    echo "$name: its route names no folder, so nothing was removed and its containers and data were left. Delete $routes/$name by hand."
  elif docker_answers; then
    if delete_containers "$name" "$path"; then
      removed="$removed${deleted_note:+$deleted_note, }"
      if [ -n "$deleted_left" ]; then
        echo "$name: $deleted_left."
      fi
    else
      keep_route=1
      echo "$name: $deleted_note. Its route stays, and pnpm setup:worktrees tries again once the folder is gone."
    fi
  else
    keep_route=1
    echo "$name: Docker is not running – its containers and data were left. Its route stays, and pnpm setup:worktrees deletes them once the folder is gone."
  fi
fi

# The record and the route go together under the lock, so a setup running beside this
# never sees the slot half free.
forget() {
  if [ "$keep_route" -eq 0 ]; then
    rm -f "$routes/$name"
  fi
  if [ -n "$root" ] && forget_record=$(record_of "$root"); then
    rm -f "$forget_record"
  fi
}
with_lock forget
refresh_front_door

if [ "$keep_route" -eq 0 ]; then
  echo "$name: removed ${removed}its route and its slot."
elif [ -n "$path" ]; then
  echo "$name: removed ${removed}its slot."
fi
