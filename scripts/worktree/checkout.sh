#!/bin/sh
# What a checkout runs on – its slot, its ports, its name, and its address – and the
# machine directory every checkout shares. Sourced, never run, by a script that has set
# `repository` to its own checkout's root.
#
# Runs on macOS and on Linux, because the tests run the setup on both.
#
# The machine directory, the shared front door's port, and the Docker command line each
# have a variable a test or a scratch run sets to stay off the real machine:
# CAMPFIRE_HOME, CAMPFIRE_FRONT_DOOR_PORT, and CAMPFIRE_DOCKER. Nothing here sets them.
#
# POSIX sh has no `local`, so every function prefixes its variables with a word of its
# own, and a caller's variables survive the call.
#
# A function here never leans on `set -e` and never trips it by accident. Shells differ
# on whether it holds inside a command substitution whose status is tested, so a
# function checks what can fail and ends on a status it means.

# Git exports these to a hook, and with them set every git below answers for the
# repository the hook fired in, whatever directory it is pointed at.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX GIT_COMMON_DIR

# The prod image's repository. The main checkout's image carries no tag of its own, and
# a worktree's is tagged with its name.
image_repository="wsj27-campfire"

die() {
  echo >&2
  echo "$*" >&2
  exit 1
}

# The machine directory, created on first use and readable only by its owner, because
# the credentials are kept in it. It is tightened on every use, since a developer's own
# mkdir makes it readable by everyone. Where it cannot be made its path is still the
# answer, so a caller that only reads finds nothing there and goes on.
machine_home() {
  home_directory=${CAMPFIRE_HOME:-$HOME/.config/wsj27-campfire}
  [ -d "$home_directory" ] || (umask 077 && mkdir -p "$home_directory") 2>/dev/null || true
  chmod 700 "$home_directory" 2>/dev/null || true
  echo "$home_directory"
}

# Whether the machine directory is there to write to. Without it nothing can be locked,
# routed, or claimed, so no name answers.
machine_home_usable() {
  usable_directory=$(machine_home)
  [ -d "$usable_directory" ] && [ -w "$usable_directory" ]
}

docker_cli() {
  "${CAMPFIRE_DOCKER:-docker}" "$@"
}

docker_installed() {
  command -v "${CAMPFIRE_DOCKER:-docker}" >/dev/null 2>&1
}

docker_answers() {
  docker_cli info >/dev/null 2>&1
}

# --- The port declaration ---

# The declaration a checkout reads: its own, or this script's where the checkout is on a
# branch that has none.
ports_file() {
  if [ -f "$1/config/ports/ports.txt" ]; then
    echo "$1/config/ports/ports.txt"
  else
    echo "$repository/config/ports/ports.txt"
  fi
}

# A declared number: declared <name> [<root>].
declared() {
  declared_file=$(ports_file "${2:-$repository}")
  declared_number=$(awk -v name="$1" '{ sub(/#.*/, "") } $1 == name { print $2; exit }' "$declared_file" 2>/dev/null)
  case "$declared_number" in
    '' | *[!0-9]*) die "$declared_file declares no number for $1." ;;
  esac
  echo "$declared_number"
}

# The names of the servers a checkout has a port for: declared_servers [<root>].
declared_servers() {
  awk '{ sub(/#.*/, "") } NF == 2 && $1 != "step" && $1 != "slots" { print $1 }' \
    "$(ports_file "${1:-$repository}")"
}

# A server's port in a slot: port_of <server> <slot> [<root>].
port_of() {
  echo $(($(declared "$1" "${3:-$repository}") + $2 * $(declared step "${3:-$repository}")))
}

# The pids listening on a TCP port. Empty when the port is free.
listeners() {
  if command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | sort -u
  else
    ss -ltnpH "sport = :$1" 2>/dev/null | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | sort -u
  fi
}

# Whether anything listens on any of the ports given, whoever owns it. With neither tool
# this fails the script rather than call a port free.
port_in_use() {
  if command -v lsof >/dev/null 2>&1; then
    in_use_query=""
    for in_use_port in "$@"; do
      in_use_query="$in_use_query -iTCP:$in_use_port"
    done
    # Unquoted on purpose: one option per port.
    # Tested by its output, because lsof fails when any one port has no listener.
    # shellcheck disable=SC2086
    [ -n "$(lsof -nP $in_use_query -sTCP:LISTEN -t 2>/dev/null)" ]
  elif command -v ss >/dev/null 2>&1; then
    for in_use_port in "$@"; do
      if ss -ltnH "sport = :$in_use_port" 2>/dev/null | grep -q .; then
        return 0
      fi
    done
    return 1
  else
    die "Neither lsof nor ss is installed, so a free port cannot be told from a busy one."
  fi
}

describe() {
  ps -o command= -p "$1" 2>/dev/null | cut -c1-100
}

# --- A checkout ---

# Whether a checkout is a main one – a repository's first working tree, or a tree with
# no repository at all, which is the image build.
is_main() {
  [ ! -f "$1/.git" ]
}

# A worktree's git administrative directory, read from its .git file rather than asked
# of git, which answers with the caller's directory when a hook exported GIT_DIR.
git_dir_of() {
  git_dir_path=$(sed -n 's/^gitdir: //p' "$1/.git" 2>/dev/null | head -n 1)
  [ -n "$git_dir_path" ] || return 1
  case "$git_dir_path" in
    /*) ;;
    *) git_dir_path="$1/$git_dir_path" ;;
  esac
  echo "$git_dir_path"
}

# Where a worktree's slot is recorded. Git deletes the directory with the worktree, so
# a removed worktree's slot is free without anything having to run.
record_of() {
  record_directory=$(git_dir_of "$1") || return 1
  echo "$record_directory/campfire-checkout"
}

# A value from a record: record_value <file> <key>. Empty, and no failure, where the
# record or the value is missing.
record_value() {
  [ -f "$1" ] || return 0
  awk -v key="$2" '$1 == key { print $2; exit }' "$1"
}

# A checkout's name before it is made unique: its folder's name as a DNS label.
name_for() {
  name_label=$(basename "$1" | LC_ALL=C tr '[:upper:]' '[:lower:]' \
    | LC_ALL=C sed 's/[^a-z0-9-]/-/g; s/^-*//; s/-*$//' | cut -c1-63 | sed 's/-*$//')
  echo "${name_label:-checkout}"
}

# A name with its slot appended, still a DNS label: name_with_slot <name> <slot>.
name_with_slot() {
  echo "$(echo "$1" | cut -c1-$((62 - ${#2})) | sed 's/-*$//')-$2"
}

route_path() {
  sed -n 's/^path //p' "$1" 2>/dev/null | head -n 1
}

route_port() {
  sed -n 's/^port //p' "$1" 2>/dev/null | head -n 1
}

# Whether a name is routed to another worktree that still exists:
# route_taken <name> <root>. A route to a main checkout's port takes no name, because a
# main checkout has none.
route_taken() {
  taken_path=$(route_path "$(machine_home)/routes/$1")
  [ -n "$taken_path" ] && [ "$taken_path" != "$2" ] && [ -d "$taken_path" ] \
    && [ "$(route_port "$(machine_home)/routes/$1")" != "$(declared front-door "$2")" ]
}

# Exports a checkout's values: checkout_values <root> <slot> <name>.
checkout_values() {
  CAMPFIRE_ROOT=$1
  CAMPFIRE_SLOT=$2
  CAMPFIRE_NAME=$3
  for values_server in $(declared_servers "$1"); do
    values_variable=CAMPFIRE_PORT_$(echo "$values_server" | tr 'a-z-' 'A-Z_')
    export "$values_variable=$(port_of "$values_server" "$2" "$1")"
  done
  CAMPFIRE_HANDOFF_PORT=$(declared front-door "$1")
  CAMPFIRE_CONTAINER_WEB_PORT=$(declared web "$1")
  if [ "$2" -eq 0 ]; then
    CAMPFIRE_SERVER_HOST="localhost"
    CAMPFIRE_ORIGIN="http://localhost:$CAMPFIRE_HANDOFF_PORT"
    CAMPFIRE_AUTH_PUBLIC_URL="$CAMPFIRE_ORIGIN/api/auth"
    CAMPFIRE_PROJECT_DEV="dev"
    CAMPFIRE_PROJECT_PROD="prod"
    CAMPFIRE_IMAGE="$image_repository"
    # A main checkout has no name, so its dev and prod front doors are handed one that
    # no folder's name can be, and none of their rules for a worktree's own name match.
    CAMPFIRE_WORKTREE="-"
  else
    CAMPFIRE_SERVER_HOST="$3.localhost"
    CAMPFIRE_ORIGIN="http://$CAMPFIRE_SERVER_HOST"
    if [ "${CAMPFIRE_FRONT_DOOR_PORT:-80}" != "80" ]; then
      CAMPFIRE_ORIGIN="$CAMPFIRE_ORIGIN:$CAMPFIRE_FRONT_DOOR_PORT"
    fi
    # ScoutID returns a sign-in only under the main checkout's origin, so a worktree's
    # auth service is public there, under a prefix that names the worktree.
    CAMPFIRE_AUTH_PUBLIC_URL="http://localhost:$CAMPFIRE_HANDOFF_PORT/api/__worktree__/$3/api/auth"
    CAMPFIRE_PROJECT_DEV="$3-dev"
    CAMPFIRE_PROJECT_PROD="$3-prod"
    CAMPFIRE_IMAGE="$image_repository:$3"
    CAMPFIRE_WORKTREE=$3
  fi
  export CAMPFIRE_ROOT CAMPFIRE_SLOT CAMPFIRE_NAME CAMPFIRE_HANDOFF_PORT \
    CAMPFIRE_CONTAINER_WEB_PORT CAMPFIRE_SERVER_HOST CAMPFIRE_ORIGIN CAMPFIRE_AUTH_PUBLIC_URL \
    CAMPFIRE_PROJECT_DEV CAMPFIRE_PROJECT_PROD CAMPFIRE_IMAGE CAMPFIRE_WORKTREE
}

# Exports the checkout at a root as it is recorded, whatever the environment says. Fails
# for a worktree that has no slot yet.
checkout_export() {
  if is_main "$1"; then
    checkout_values "$1" 0 "$(name_for "$1")"
    return 0
  fi
  export_record=$(record_of "$1") || return 1
  export_slot=$(record_value "$export_record" slot)
  export_name=$(record_value "$export_record" name)
  case "$export_slot" in
    '' | *[!0-9]*) return 1 ;;
  esac
  [ -n "$export_name" ] || return 1
  checkout_values "$1" "$export_slot" "$export_name"
}

# Exports the checkout a script runs for: checkout_load [<root>], this script's own
# checkout when there is none. A slot already in the environment wins, since that is
# what a start script hands its children. A worktree with no slot is set up first.
checkout_load() {
  load_root=$(cd "${1:-$repository}" && pwd -P)
  if [ -n "${CAMPFIRE_SLOT:-}" ]; then
    case "$CAMPFIRE_SLOT" in
      *[!0-9]*) die "CAMPFIRE_SLOT is not a slot: $CAMPFIRE_SLOT" ;;
    esac
    load_origin=${CAMPFIRE_ORIGIN:-}
    checkout_values "$load_root" "$CAMPFIRE_SLOT" "${CAMPFIRE_NAME:-$(name_for "$load_root")}"
    if [ -n "$load_origin" ]; then
      CAMPFIRE_ORIGIN=$load_origin
    fi
    return 0
  fi
  checkout_export "$load_root" && return 0
  sh "$repository/scripts/worktree/setup.sh" "$load_root" \
    || die "This worktree has no ports, so nothing can start in it."
  checkout_export "$load_root" || die "This worktree has no ports, so nothing can start in it."
}

# --- The lock ---

# Makes a file holding this script's pid, or fails when the path is taken. The shell
# makes it itself under `set -C`, which either creates the file or fails. mkdir is no
# substitute, because the one in Ubuntu 26.04 can succeed for two scripts at once.
take_file() {
  (set -C && echo $$ >"$1") 2>/dev/null
}

# Runs a command while holding the machine's lock, and returns its status. The lock is
# a file only one script can make, with the holder's pid in it so a lock left by a
# script that died is taken over at once. So is one holding this script's own pid,
# which an interrupted hold left for the exit handler to meet.
#
# The takeover is itself guarded by such a file, and the holder is read again under the
# guard, so of the scripts that saw a dead holder only one removes its lock, and none
# removes the lock the next holder has made since.
#
# It installs no trap, because a script has one EXIT trap and the start helpers own it.
# It is never nested, so a function that needs the lock has an unlocked twin for a
# caller that already holds it. The command runs with `set -e` suspended, as any command
# whose status is tested does, so what it calls checks its own failures.
with_lock() {
  machine_home_usable || die "The machine directory $(machine_home) cannot be written, so nothing can be set up or routed."
  lock_file="$(machine_home)/lock"
  lock_tries=100
  until take_file "$lock_file"; do
    lock_holder=$(cat "$lock_file" 2>/dev/null || true)
    if take_file "$lock_file.takeover"; then
      lock_stale=$(cat "$lock_file" 2>/dev/null || true)
      lock_taken=0
      if [ -n "$lock_stale" ]; then
        # A holder that is gone either died holding the lock or let it go and ended
        # since it was read, and then the lock may already be the next holder's. Only
        # a lock that still names the dead holder was left behind, so it is read again.
        if [ "$lock_stale" = "$$" ] || {
          ! kill -0 "$lock_stale" 2>/dev/null \
            && [ "$(cat "$lock_file" 2>/dev/null || true)" = "$lock_stale" ]
        }; then
          rm -f "$lock_file"
          lock_taken=1
        fi
      fi
      rm -f "$lock_file.takeover"
      [ "$lock_taken" -eq 1 ] && continue
    fi
    lock_tries=$((lock_tries - 1))
    if [ "$lock_tries" -le 0 ]; then
      die "Another Campfire script holds $lock_file (pid ${lock_holder:-unknown}) – remove it and $lock_file.takeover if that process is gone."
    fi
    sleep 0.1
  done
  lock_status=0
  "$@" </dev/null || lock_status=$?
  rm -f "$lock_file"
  return "$lock_status"
}

# --- The shared front door ---

# The shared front door's pid, when the recorded process is alive and is a caddy. Empty
# otherwise, so a pid the system gave to something else is never taken for it.
front_door_pid() {
  front_door_file="$(machine_home)/front-door/pid"
  [ -f "$front_door_file" ] || return 0
  front_door_recorded=$(cat "$front_door_file")
  case "$front_door_recorded" in
    '' | *[!0-9]*) return 0 ;;
  esac
  kill -0 "$front_door_recorded" 2>/dev/null || return 0
  # The whole command line, because the short name is the main thread's on Linux,
  # which a program may rename.
  case "$(ps -o command= -p "$front_door_recorded" 2>/dev/null)" in
    caddy | caddy\ * | */caddy | */caddy\ *) echo "$front_door_recorded" ;;
  esac
}

# Tells a running shared front door that the routes changed. It never starts one, and
# does nothing in a checkout that has no front door script.
refresh_front_door() {
  [ -f "$repository/scripts/front-door/front-door.sh" ] || return 0
  # shellcheck source=/dev/null
  . "$repository/scripts/front-door/front-door.sh"
  front_door_refresh
}

# --- Routes and credentials ---

# Writes a worktree's route, the line the shared front door reads to pass a name to the
# worktree's own front door: register_route <root>. The caller holds the lock. A main
# checkout has no name, so it has no route and this fails for one.
register_route() {
  route_directory="$(machine_home)/routes"
  mkdir -p "$route_directory" || return 1
  route_record=$(record_of "$1") || return 1
  route_name=$(record_value "$route_record" name)
  route_slot=$(record_value "$route_record" slot)
  [ -n "$route_name" ] && [ -n "$route_slot" ] || return 1
  route_number=$(port_of front-door "$route_slot" "$1")
  route_text=$(printf 'path %s\nport %s' "$1" "$route_number")
  if [ "$(cat "$route_directory/$route_name" 2>/dev/null)" != "$route_text" ]; then
    printf '%s\n' "$route_text" >"$route_directory/$route_name"
  fi
}

# Links the kept credentials into a checkout: link_credentials <root>. A checkout's own
# .env is never replaced, and no file is opened – only tested and linked – so nothing a
# credentials file holds can reach the output.
link_credentials() {
  link_home=$(machine_home)
  for link_environment in dev prod; do
    link_directory="$1/config/environments/$link_environment"
    link_file="$link_directory/.env"
    link_kept="$link_home/credentials/$link_environment.env"
    [ -d "$link_directory" ] || continue
    if [ -L "$link_file" ]; then
      # A link that leads somewhere is the kept file, or one the developer chose.
      [ -e "$link_file" ] && continue
      [ -f "$link_kept" ] || continue
      rm "$link_file"
    elif [ -e "$link_file" ]; then
      echo "  keeps its own config/environments/$link_environment/.env"
      if is_main "$1" && [ ! -e "$link_kept" ]; then
        echo "  to hand it to every worktree, run once in $1:"
        echo "    mkdir -p $link_home/credentials && mv config/environments/$link_environment/.env $link_kept && pnpm setup:worktrees"
      fi
      continue
    fi
    [ -f "$link_kept" ] || continue
    ln -s "$link_kept" "$link_file" || continue
    echo "  linked config/environments/$link_environment/.env to $link_kept"
  done
}

# --- What is this checkout's ---

# Whether a process was started inside a checkout: owned_by_checkout <pid> [<root>].
# Every server a checkout starts runs from inside it, so the working directory tells
# this checkout's server from another's on the same port.
owned_by_checkout() {
  owned_root=${2:-$CAMPFIRE_ROOT}
  if command -v lsof >/dev/null 2>&1; then
    owned_directory=$(lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1)
  else
    owned_directory=$(readlink "/proc/$1/cwd" 2>/dev/null || true)
  fi
  case "$owned_directory" in
    "$owned_root" | "$owned_root"/*) return 0 ;;
  esac
  return 1
}

# The containers publishing a port, one per line, as
# <name>|<compose project>|<its folder>|<checkout label>.
docker_publishes() {
  docker_cli ps --filter "publish=$1" --format \
    '{{.Names}}|{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.project.working_dir"}}|{{.Label "se.scouterna.wsj27-campfire.checkout"}}' \
    2>/dev/null
}

# Whether a container is this checkout's:
# container_is_ours <compose project> <its folder> <checkout label>.
#
# The folder is what tells this checkout's project from another main checkout's under
# the same name. A folder that no longer exists is nobody's, so a container it left
# under this checkout's project name is this checkout's to take down.
container_is_ours() {
  [ -n "$3" ] && [ "$3" = "$CAMPFIRE_ROOT" ] && return 0
  [ "$1" = "$CAMPFIRE_PROJECT_DEV" ] || [ "$1" = "$CAMPFIRE_PROJECT_PROD" ] || return 1
  case "$2" in
    "$CAMPFIRE_ROOT" | "$CAMPFIRE_ROOT"/*) return 0 ;;
  esac
  [ -d "$2" ] || return 0
  return 1
}

# The folder of another checkout whose containers, running or not, carry a compose
# project's name: project_foreign_folder <project> <root>. Empty when the project is
# this checkout's or has no containers.
#
# With no root to compare with, every project is someone else's. A folder that no longer
# exists is nobody's, so the containers it left go with the name.
project_foreign_folder() {
  if [ -z "$2" ]; then
    echo "an unknown folder"
    return 0
  fi
  docker_cli ps --all --filter "label=com.docker.compose.project=$1" \
    --format '{{.Label "com.docker.compose.project.working_dir"}}' 2>/dev/null \
    | while IFS= read -r foreign_folder; do
      case "$foreign_folder" in
        '' | "$2" | "$2"/*) ;;
        *)
          [ -d "$foreign_folder" ] || continue
          echo "$foreign_folder"
          break
          ;;
      esac
    done
}

# Stops the servers and containers of the exported checkout, and nothing else. Sets
# `stopped_anything` to 1 when something was stopped.
#
# A listener is stopped only when it was started inside the checkout, so another
# checkout's server on the same port is named and left alone. A compose project is taken
# down by its name alone, from a directory that always exists and is no checkout, so the
# compose file's variables need no values.
stop_checkout() {
  stopped_anything=0
  stop_docker=0
  if docker_installed && docker_answers; then
    stop_docker=1
  fi
  stop_front_door=$(front_door_pid)
  stop_signaled=""

  for stop_server in $(declared_servers "$CAMPFIRE_ROOT"); do
    stop_port=$(port_of "$stop_server" "$CAMPFIRE_SLOT" "$CAMPFIRE_ROOT")
    stop_pids=$(listeners "$stop_port")
    [ -n "$stop_pids" ] || continue

    # A published port is Docker's, and its listener is Docker's proxy. Whatever the
    # process is called it is never signaled: the containers behind it are taken down
    # below when they are this checkout's.
    if [ "$stop_docker" -eq 1 ]; then
      stop_published=$(docker_publishes "$stop_port")
      if [ -n "$stop_published" ]; then
        echo "$stop_published" | while IFS='|' read -r stop_container stop_project stop_folder stop_label; do
          container_is_ours "$stop_project" "$stop_folder" "$stop_label" && continue
          echo "Port $stop_port ($stop_server) is published by Docker for $stop_container, which is not this checkout's – left alone."
          echo "  ${stop_project:-no compose project}, ${stop_folder:-no folder}"
        done
        continue
      fi
    fi

    for stop_pid in $stop_pids; do
      [ "$stop_pid" = "$stop_front_door" ] && continue
      if owned_by_checkout "$stop_pid"; then
        echo "Stopping $stop_server on port $stop_port – pid $stop_pid."
        echo "  $(describe "$stop_pid")"
        kill -TERM "$stop_pid" 2>/dev/null || true
        stop_signaled="$stop_signaled $stop_pid"
        stopped_anything=1
      elif kill -0 "$stop_pid" 2>/dev/null; then
        # Still alive, so it is somebody else's. One that went since it was listed was
        # this checkout's own, taken down by the start script whose server just stopped.
        echo "Port $stop_port ($stop_server) is held by pid $stop_pid, which was not started in this checkout – left alone."
        echo "  $(describe "$stop_pid")"
      fi
    done
  done

  stop_tries=50
  while [ -n "$stop_signaled" ] && [ "$stop_tries" -gt 0 ]; do
    stop_alive=""
    for stop_pid in $stop_signaled; do
      kill -0 "$stop_pid" 2>/dev/null && stop_alive="$stop_alive $stop_pid"
    done
    stop_signaled=$stop_alive
    stop_tries=$((stop_tries - 1))
    [ -n "$stop_signaled" ] && sleep 0.1
  done
  for stop_pid in $stop_signaled; do
    echo "pid $stop_pid ignored TERM – killing."
    kill -KILL "$stop_pid" 2>/dev/null || true
  done

  [ "$stop_docker" -eq 1 ] || return 0

  for stop_project in "$CAMPFIRE_PROJECT_DEV" "$CAMPFIRE_PROJECT_PROD"; do
    stop_containers=$(docker_cli ps --all --quiet --filter "label=com.docker.compose.project=$stop_project" 2>/dev/null)
    [ -n "$stop_containers" ] || continue
    stop_foreign=$(project_foreign_folder "$stop_project" "$CAMPFIRE_ROOT")
    if [ -n "$stop_foreign" ]; then
      echo "The containers of $stop_project belong to $stop_foreign – left alone."
      continue
    fi
    echo "Taking the containers of $stop_project down."
    if (cd / && docker_cli compose --project-name "$stop_project" down) >/dev/null 2>&1; then
      stopped_anything=1
    else
      echo "  docker compose --project-name $stop_project down failed – run it to see why." >&2
    fi
  done

  stop_containers=$(docker_cli ps --quiet --filter "label=se.scouterna.wsj27-campfire.checkout=$CAMPFIRE_ROOT" 2>/dev/null)
  if [ -n "$stop_containers" ]; then
    echo "Stopping the architecture server's container."
    # Unquoted on purpose: one id per word.
    # shellcheck disable=SC2086
    docker_cli stop $stop_containers >/dev/null 2>&1 || true
    stopped_anything=1
  fi
}

# Deletes what a removed worktree left in Docker – the containers and data of its two
# compose projects, and its image: delete_containers <name> <path>. Called outside the
# lock, because it can take a while. Sets `deleted_note` to what it deleted, which is
# empty when it deleted nothing.
#
# A project whose containers were started from another folder belongs to a checkout
# that took the name since, so everything is left, and `deleted_left` says so. Returns
# 1, with the note saying what Docker would not delete and what it did, so the caller
# keeps the route and a later run tries again.
delete_containers() {
  deleted_note=""
  deleted_left=""
  for delete_project in "$1-dev" "$1-prod"; do
    delete_foreign=$(project_foreign_folder "$delete_project" "$2")
    if [ -n "$delete_foreign" ]; then
      deleted_left="its containers and data were left, because $delete_project now belongs to $delete_foreign"
      return 0
    fi
  done
  delete_done=""
  delete_left=""
  for delete_project in "$1-dev" "$1-prod"; do
    delete_label="label=com.docker.compose.project=$delete_project"
    delete_found="$(docker_cli ps --all --quiet --filter "$delete_label" 2>/dev/null)$(docker_cli volume ls --quiet --filter "$delete_label" 2>/dev/null)"
    [ -n "$delete_found" ] || continue
    delete_failed=0
    (cd / && docker_cli compose --project-name "$delete_project" down --volumes --remove-orphans) \
      >/dev/null 2>&1 || delete_failed=1
    # Compose removes the volumes its own model names, and a project read back from its
    # containers alone may name none, so whatever still carries the label goes by name.
    for delete_volume in $(docker_cli volume ls --quiet --filter "$delete_label" 2>/dev/null); do
      docker_cli volume rm "$delete_volume" >/dev/null 2>&1 || delete_failed=1
    done
    if [ "$delete_failed" -eq 1 ]; then
      delete_left="$delete_left and $delete_project"
    else
      delete_done="$delete_done and $delete_project"
    fi
  done
  if [ -n "$delete_done" ]; then
    deleted_note="the containers and data of ${delete_done# and }"
  fi
  if [ -n "$delete_left" ]; then
    deleted_note="Docker would not delete the containers and data of ${delete_left# and }${deleted_note:+, though it deleted $deleted_note}"
    return 1
  fi
  if docker_cli image inspect "$image_repository:$1" >/dev/null 2>&1; then
    if docker_cli image rm "$image_repository:$1" >/dev/null 2>&1; then
      deleted_note="${deleted_note:+$deleted_note, }the image $image_repository:$1"
    else
      deleted_note="Docker would not delete the image $image_repository:$1, which was left${deleted_note:+, though it deleted $deleted_note}"
      return 1
    fi
  fi
  return 0
}
