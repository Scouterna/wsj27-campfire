#!/bin/sh
# What every start script needs in order to be trusted: a port is freed before it is
# taken, a process is reported as running only once it answers, and everything started
# is stopped together on Ctrl+C or the first failure. Sourced, never run.
#
# macOS is the target, because the shells' toolchains exist only there and continuous
# integration runs no start script, so lsof, ps, curl, and sed are the system's own.
#
# Every function prints for a person at the terminal, and none is quiet about killing a
# process – a server that vanished with no explanation is worse than a busy port.

# The repository root, so a sourcing script can run from anywhere.
repository=$(cd "$(dirname "$0")/../.." && pwd)

# What a checkout runs on, and what is its own. `die`, `listeners`, and `describe` live
# there, because the worktree scripts need them without the rest of this file.
# shellcheck source=scripts/worktree/checkout.sh
. "$repository/scripts/worktree/checkout.sh"
# shellcheck source=scripts/front-door/front-door.sh
. "$repository/scripts/front-door/front-door.sh"

# The processes the script started, as "name:pgid" pairs. Each runs in a process group
# of its own, so one signal stops everything under it – pnpm, the node it spawned, and
# the sed prefixing its output.
processes=""

pgid_of() {
  ps -o pgid= -p "$1" 2>/dev/null | tr -d ' '
}

# Runs compose for one of this checkout's environments: compose <dev|prod> <args…>.
# The project is named here and never by the compose file, so a worktree's containers
# and data are its own and the main checkout keeps the ones it has.
compose() {
  compose_environment=$1
  shift
  if [ "$compose_environment" = "prod" ]; then
    compose_project=$CAMPFIRE_PROJECT_PROD
  else
    compose_project=$CAMPFIRE_PROJECT_DEV
  fi
  docker_cli compose --project-name "$compose_project" \
    --file "$CAMPFIRE_ROOT/config/environments/$compose_environment/compose.yaml" "$@"
}

# Whether an environment's compose project is this checkout's to bring up or take down:
# project_is_ours <dev|prod>. It is not when another folder's containers, running or
# stopped, carry its name – another main checkout, such as a second clone, runs under
# the same names. `project_owner` is then that folder.
project_is_ours() {
  if [ "$1" = "prod" ]; then
    project_owner=$(project_foreign_folder "$CAMPFIRE_PROJECT_PROD" "$CAMPFIRE_ROOT")
  else
    project_owner=$(project_foreign_folder "$CAMPFIRE_PROJECT_DEV" "$CAMPFIRE_ROOT")
  fi
  [ -z "$project_owner" ]
}

# Whether a process is Docker's own: is_docker <pid>. One that holds a port holds it for
# a container, so stopping it frees nothing and takes every container on the machine
# with it. Read from the whole command line, which `describe` cuts short.
is_docker() {
  case "$(ps -o command= -p "$1" 2>/dev/null)" in
    *com.docker* | *Docker.app* | *docker-proxy* | *dockerd*) return 0 ;;
  esac
  return 1
}

# Frees a port this checkout is about to take, and says what held it: free_port <name>
# <port>. A process is stopped whatever it is – an earlier run, a server a crashed
# terminal left behind, or a node whose wrapper died.
#
# Docker and the shared front door are never signaled. Docker holds a port for a
# container: this checkout's own containers are taken down, and anyone else's fail the
# start with nothing stopped. The shared front door answers for every other checkout,
# and has already let go of the one port a main checkout shares with it.
free_port() {
  name=$1
  port=$2

  if docker_installed && docker_answers; then
    free_published=$(docker_publishes "$port")
    if [ -n "$free_published" ]; then
      free_containers "$name" "$port" "$free_published"
    fi
  fi

  pids=$(listeners "$port")
  [ -z "$pids" ] && return 0

  # Every holder is looked at before any is signaled, so a start that fails stops
  # nothing on its way.
  free_front_door=$(front_door_pid)
  for pid in $pids; do
    if [ "$pid" = "$free_front_door" ]; then
      die "Port $port ($name) is held by the shared front door, which a start never stops – pnpm stop:front-door does."
    fi
    if is_docker "$pid"; then
      die "Port $port ($name) is held by Docker, which would not say for which container – nothing was stopped.
  pid $pid, $(describe "$pid")"
    fi
  done

  for pid in $pids; do
    echo "Port $port ($name) is taken by pid $pid – stopping it."
    echo "  $(describe "$pid")"
    kill -TERM "$pid" 2>/dev/null || true
  done

  wait_for_port_to_free "$port" 50 && return 0

  echo "Still listening on $port after five seconds – killing."
  for pid in $(listeners "$port"); do
    # What took the port in the meantime is held to the same rule.
    [ "$pid" = "$(front_door_pid)" ] && continue
    is_docker "$pid" && continue
    kill -KILL "$pid" 2>/dev/null || true
  done
  wait_for_port_to_free "$port" 20 || die "Port $port could not be freed. Look at: lsof -nP -iTCP:$port"
}

# The Docker half of `free_port`: free_containers <name> <port> <what docker_publishes
# said>. Fails the script, with nothing stopped, when any container on the port is not
# this checkout's, or shares its compose project with another folder's containers,
# because a project is taken down whole.
free_containers() {
  while IFS='|' read -r free_container free_project free_folder free_label; do
    [ -n "$free_container" ] || continue
    container_is_ours "$free_project" "$free_folder" "$free_label" \
      || die "Port $2 ($1) is published by Docker for $free_container, which is not this checkout's – nothing was stopped.
  ${free_project:-no compose project}, ${free_folder:-no folder}"
    [ -z "$free_label" ] || continue
    free_foreign=$(project_foreign_folder "$free_project" "$CAMPFIRE_ROOT" </dev/null)
    [ -z "$free_foreign" ] \
      || die "Port $2 ($1) is published by Docker for $free_container, whose compose project $free_project also holds containers started from $free_foreign – nothing was stopped.
  Stop them from that folder first."
  done <<LIST
$3
LIST

  free_taken=""
  while IFS='|' read -r free_container free_project free_folder free_label; do
    [ -n "$free_container" ] || continue
    if [ -n "$free_label" ]; then
      echo "Port $2 ($1) is held by this checkout's architecture server – stopping its container."
      docker_cli stop "$free_container" </dev/null >/dev/null 2>&1 || true
      continue
    fi
    case " $free_taken " in
      *" $free_project "*) continue ;;
    esac
    free_taken="$free_taken $free_project"
    echo "Port $2 ($1) is held by this checkout's own containers – taking $free_project down."
    # By name alone and from a directory that always exists and is no checkout, so the
    # compose file's variables need no values.
    (cd / && docker_cli compose --project-name "$free_project" down) \
      </dev/null >/dev/null 2>&1 || true
  done <<LIST
$3
LIST

  wait_for_port_to_free "$2" 100 \
    || die "Port $2 ($1) is still published by Docker after this checkout's containers were taken down."
}

# Settles this checkout with the shared front door. A worktree is put behind it: its
# route written, and the front door running and knowing it. A main checkout has no name
# there, so it only claims the port it shares with the front door, before anything is
# freed or built, and keeps it until `leave_front_door`. A running front door lets go of
# the port, and none is started.
#
# `names_reason` is empty when the worktree's name answers, and why it does not
# otherwise. That never fails a start, because every checkout still answers on its own
# ports.
join_front_door() {
  names_reason=""
  if is_main "$CAMPFIRE_ROOT"; then
    machine_home_usable || return 0
    front_door_claim
    front_door_refresh || true
    return 0
  fi
  if ! machine_home_usable; then
    names_reason="the machine directory $(machine_home) cannot be written"
    echo "The names do not answer: $names_reason."
    return 0
  fi
  with_lock register_route "$CAMPFIRE_ROOT" || true
  front_door_ensure || names_reason=$front_door_reason
  if [ -n "$names_reason" ]; then
    echo "The names do not answer: $names_reason."
  fi
}

# Gives the shared port back once a main checkout's servers have stopped, so the front
# door carries the hand-off again. A worktree has nothing to give back.
leave_front_door() {
  is_main "$CAMPFIRE_ROOT" || return 0
  machine_home_usable || return 0
  front_door_unclaim
  front_door_refresh || true
}

# Polls in tenths of a second, up to the count given.
wait_for_port_to_free() {
  port=$1
  tries=$2
  while [ -n "$(listeners "$port")" ]; do
    tries=$((tries - 1))
    [ "$tries" -le 0 ] && return 1
    sleep 0.1
  done
  return 0
}

# Start a command in a process group of its own, every line of its output prefixed
# with its name so servers sharing a terminal stay readable. `set -m` gives each
# background job its own group, which also keeps the terminal's Ctrl+C from reaching
# the children directly, so the trap is the one place that stops them, with a report.
start_process() {
  name=$1
  shift
  set -m
  # `sed -l` is macOS's line-buffered flag; GNU sed spells it -u.
  "$@" </dev/null 2>&1 | sed -l "s/^/[$name] /" &
  set +m
  pgid=$(pgid_of "$!")
  processes="$processes $name:$pgid"
}

# Whether a started process is still alive.
is_running() {
  kill -0 -- "-$1" 2>/dev/null
}

# Block until a URL answers – any HTTP status counts, because a 502 from Caddy still
# means Caddy is up. Fails fast when the process behind the URL has already died, and
# after the timeout otherwise, so a server that never comes up is a failure rather than
# a terminal that sits there.
wait_for() {
  name=$1
  url=$2
  limit=${3:-60}
  pgid=""
  for entry in $processes; do
    [ "${entry%%:*}" = "$name" ] && pgid=${entry#*:}
  done

  printf '%s' "Waiting for $name at $url "
  waited=0
  until curl -s -o /dev/null --max-time 2 "$url"; do
    if [ -n "$pgid" ] && ! is_running "$pgid"; then
      die "$name stopped before it answered – its output is above."
    fi
    waited=$((waited + 1))
    [ "$waited" -ge "$limit" ] && die "$name did not answer within ${limit}s – its output is above."
    printf '.'
    sleep 1
  done
  echo " up"
}

# Like `wait_for`, but only a 2xx will do – for the check through the front door, where
# a 502 would mean the proxy is up and the application is not.
wait_for_ok() {
  name=$1
  url=$2
  limit=${3:-60}
  printf '%s' "Waiting for $name at $url "
  waited=0
  until curl -sf -o /dev/null --max-time 2 "$url"; do
    waited=$((waited + 1))
    [ "$waited" -ge "$limit" ] && die "$name did not answer 2xx at $url within ${limit}s."
    printf '.'
    sleep 1
  done
  echo " ok"
}

# Like `wait_for`, but a 5xx does not count – for a back-end behind a proxy that answers
# 502 on its own behalf until the back-end starts. `wait_for` would take that 502 as an
# answer, and `wait_for_ok` never passes a back-end whose healthy reply is a 401.
wait_for_backend() {
  name=$1
  url=$2
  limit=${3:-60}
  printf '%s' "Waiting for $name at $url "
  waited=0
  while :; do
    # curl writes 000 as the status even when it fails, so a fallback of its own would
    # make a timed-out probe report "000000".
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 "$url" || true)
    [ "$code" -ge 100 ] && [ "$code" -lt 500 ] && break
    waited=$((waited + 1))
    [ "$waited" -ge "$limit" ] && die "$name did not answer within ${limit}s – the last status through the proxy was $code."
    printf '.'
    sleep 1
  done
  echo " up ($code)"
}

# Like `wait_for`, but only an answer holding the given text will do – for a service that
# answers before it is ready, and says in its health check when it is.
wait_for_text() {
  name=$1
  url=$2
  text=$3
  limit=${4:-60}
  printf '%s' "Waiting for $name at $url "
  waited=0
  while :; do
    curl -s --max-time 2 "$url" 2>/dev/null | grep -qF -- "$text" && break
    waited=$((waited + 1))
    [ "$waited" -ge "$limit" ] && die "$name was not ready within ${limit}s – $url never said $text."
    printf '.'
    sleep 1
  done
  echo " ready"
}

# Stop everything `start_process` started: TERM to each group, a few seconds' grace,
# then KILL for whatever ignored it. Runs from the trap, so it is idempotent and never
# exits early.
stop_processes() {
  [ -z "$processes" ] && return 0
  echo
  for entry in $processes; do
    name=${entry%%:*}
    pgid=${entry#*:}
    if is_running "$pgid"; then
      echo "Stopping $name."
      kill -TERM -- "-$pgid" 2>/dev/null || true
    fi
  done
  tries=50
  while [ "$tries" -gt 0 ]; do
    alive=0
    for entry in $processes; do
      is_running "${entry#*:}" && alive=1
    done
    [ "$alive" -eq 0 ] && break
    tries=$((tries - 1))
    sleep 0.1
  done
  for entry in $processes; do
    pgid=${entry#*:}
    if is_running "$pgid"; then
      echo "${entry%%:*} ignored TERM – killing."
      kill -KILL -- "-$pgid" 2>/dev/null || true
    fi
  done
  processes=""
}

# Keep the script in the foreground until Ctrl+C, or until one of the processes dies
# on its own – in which case the rest are stopped too and the exit code says so.
supervise() {
  while :; do
    for entry in $processes; do
      if ! is_running "${entry#*:}"; then
        die "${entry%%:*} stopped unexpectedly – its last output is above. Everything else is being stopped."
      fi
    done
    sleep 1
  done
}

# The EXIT handler. INT and TERM exit through it, so stopping happens once whichever
# way the script ends – Ctrl+C, a `die`, or the end of the script.
on_exit() {
  status=$?
  trap - INT TERM EXIT
  stop_processes
  # What a script does once its servers are gone, such as giving a port back.
  if command -v after_stop >/dev/null 2>&1; then
    after_stop
  fi
  echo "Stopped."
  exit "$status"
}

# Arms the trap. Ctrl+C is how a dev server is meant to end, so it exits 0, because the
# conventional 130 would have pnpm print an ELIFECYCLE failure banner over the "Stopped."
# it just printed.
# TERM keeps its code, because that is somebody else stopping the script.
arm_trap() {
  trap on_exit EXIT
  trap 'exit 0' INT
  trap 'exit 143' TERM
}
