#!/bin/sh
# The shared front door: one detached Caddy for the whole machine, which answers at
# every worktree's name and passes each request to that worktree's own front door. It
# carries the hand-off too, while no main checkout wants that port for itself. Sourced,
# never run, after scripts/worktree/checkout.sh.
#
# Only a worktree's start script starts it. Everything else – a main checkout's start,
# the setup, the removal, the stop command, an exit handler – tells one that already
# runs about a change, and does nothing when none runs.
#
# Its files are in the machine directory's front-door folder: the generated Caddyfile,
# its pid, its log, its admin socket, and the claim a main checkout's script holds while
# it wants the hand-off port.

# The same rule every environment's Caddyfile carries: a ScoutID sign-in that returned
# under the main checkout's origin is passed on to the worktree its path names. The
# name is one DNS label and the target is always under .localhost, which resolves to
# this machine, so the rule cannot send a browser anywhere else.
front_door_handoff_rule='	@handoff path_regexp handoff ^/api/__worktree__/([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(/.*)?$
	handle @handoff {
		map {query} {handoff_query} {
			"" ""
			default "?{query}"
		}
		map {re.handoff.3} {handoff_path} {
			"" "/"
			default "{re.handoff.3}"
		}
		redir http://{re.handoff.1}.localhost{handoff_path}{handoff_query} 302
	}'

front_door_folder() {
  echo "$(machine_home)/front-door"
}

front_door_port() {
  echo "${CAMPFIRE_FRONT_DOOR_PORT:-80}"
}

# The pid of the main checkout's script that claims the hand-off port, when that script
# is alive. A claim whose script died counts as none, so a crash blocks nothing.
front_door_claimant() {
  claimant_pid=$(cat "$(front_door_folder)/claim" 2>/dev/null || true)
  case "$claimant_pid" in
    '' | *[!0-9]*) return 0 ;;
  esac
  if kill -0 "$claimant_pid" 2>/dev/null; then
    echo "$claimant_pid"
  fi
}

# Whether the front door carries the hand-off: only while no main checkout's script
# claims the port, and nothing but the front door itself listens there – a server these
# scripts did not start takes the port without claiming it.
front_door_takes_handoff() {
  [ -z "$(front_door_claimant)" ] || return 1
  takes_own=$(front_door_pid)
  for takes_pid in $(listeners "$(declared front-door)"); do
    [ "$takes_pid" = "$takes_own" ] || return 1
  done
  return 0
}

# Writes the Caddyfile from the routes, each a worktree's name proxied to its front
# door. A main checkout has no name here, so a route to its port is passed over.
front_door_generate() {
  generate_folder=$(front_door_folder)
  generate_home=$(machine_home)
  generate_handoff=$(declared front-door)
  mkdir -p "$generate_folder" || return 1
  {
    echo "# Generated from $generate_home/routes by scripts/front-door/front-door.sh."
    echo "# Never edited, because the next start writes it again."
    echo "{"
    # Relative, because a socket's path has a short limit and the machine directory's
    # own path would count against it.
    echo "	admin unix/admin.sock"
    echo "	auto_https off"
    echo "	persist_config off"
    # Ahead of every handle, which would otherwise answer first and leave the abort
    # below unreached.
    echo "	order abort first"
    echo "}"
    echo
    echo ":$(front_door_port) {"
    # The port is bound on every interface, because an unprivileged process cannot bind
    # port 80 on loopback alone, so a request from another machine is dropped here.
    # The matcher's name holds a character no checkout's name can.
    echo "	@not_local not remote_ip 127.0.0.1 ::1"
    echo "	abort @not_local"
    echo
    # How a start script tells this front door from another server on the port.
    echo "	handle /__campfire__/front-door {"
    # In a block, because a first argument that starts with a slash is read as a path
    # to match rather than a body.
    echo "		respond 200 {"
    echo "			body \"$generate_home\""
    echo "		}"
    echo "	}"
    for generate_route in "$generate_home/routes"/*; do
      [ -f "$generate_route" ] || continue
      generate_name=$(basename "$generate_route")
      generate_port=$(route_port "$generate_route")
      case "$generate_name" in
        *[!a-z0-9-]*) continue ;;
      esac
      case "$generate_port" in
        '' | *[!0-9]* | "$generate_handoff") continue ;;
      esac
      echo
      echo "	@$generate_name host $generate_name.localhost"
      echo "	handle @$generate_name {"
      echo "		reverse_proxy localhost:$generate_port"
      echo "	}"
    done
    echo
    echo "	handle {"
    echo "		respond \"No checkout is named {host} – pnpm setup:worktrees lists them.\" 404"
    echo "	}"
    echo
    # A worktree that is set up and runs nothing, which is also what a browser meets
    # when ScoutID returns to one that has stopped.
    echo "	handle_errors 502 {"
    echo "		respond \"{http.request.host.labels.1} is not running – start it in its folder, then try again.\" 502"
    echo "	}"
    echo "}"
    if front_door_takes_handoff; then
      echo
      echo ":$generate_handoff {"
      echo "	@not_local not remote_ip 127.0.0.1 ::1"
      echo "	abort @not_local"
      echo
      echo "$front_door_handoff_rule"
      echo
      echo "	handle {"
      echo "		respond \"The main checkout is not running.\" 404"
      echo "	}"
      echo "}"
    fi
  } >"$generate_folder/Caddyfile.new" || return 1
  mv "$generate_folder/Caddyfile.new" "$generate_folder/Caddyfile"
}

# Whether the server on the front door's port is this machine directory's front door.
# A second Caddy binds a port another already holds with no error, so a successful start
# proves nothing, and only the answer does.
front_door_answers() {
  answers_tries=30
  while [ "$answers_tries" -gt 0 ]; do
    answers_body=$(curl -s --max-time 2 "http://127.0.0.1:$(front_door_port)/__campfire__/front-door" 2>/dev/null || true)
    [ "$answers_body" = "$(machine_home)" ] && return 0
    answers_tries=$((answers_tries - 1))
    sleep 0.1
  done
  return 1
}

# Starts the front door detached. Job control gives it a process group of its own and
# nohup outlives the terminal, so neither Ctrl+C nor the starting script's trap reaches
# it, and it keeps answering for every other checkout once its starter stops.
front_door_start() {
  start_folder=$(front_door_folder)
  (
    cd "$start_folder" || exit 1
    rm -f admin.sock
    set -m
    nohup caddy run --config Caddyfile --adapter caddyfile >>log 2>&1 </dev/null &
    echo $! >pid
  ) || return 1
  # A Caddy that cannot bind – the holder being one lsof does not show, such as another
  # user's server – exits within its first second.
  sleep 1
  [ -n "$(front_door_pid)" ]
}

# Brings the front door in line with the routes and the claim: front_door_apply
# <start|refresh>. `refresh` does nothing when no front door runs. The caller holds the
# lock. Returns 1 with the reason in `front_door_reason` when the names do not answer.
front_door_apply() {
  front_door_reason=""
  apply_pid=$(front_door_pid)
  if [ -z "$apply_pid" ] && [ "$1" = "refresh" ]; then
    return 0
  fi
  if ! command -v caddy >/dev/null 2>&1; then
    front_door_reason="caddy is not installed – brew install caddy"
    return 1
  fi
  apply_folder=$(front_door_folder)
  apply_port=$(front_door_port)
  if ! front_door_generate; then
    front_door_reason="$apply_folder/Caddyfile could not be written"
    return 1
  fi

  if [ -n "$apply_pid" ]; then
    if ! (cd "$apply_folder" && caddy reload --config Caddyfile --adapter caddyfile --address unix/admin.sock) >>"$apply_folder/log" 2>&1; then
      front_door_reason="the shared front door did not take its new routes – see $apply_folder/log, or pnpm stop:front-door and start again"
      return 1
    fi
    # A reload that drops the hand-off answers before the port is released, and what
    # asked for the port binds it next.
    if ! grep -q '^:'"$(declared front-door)"' {$' "$apply_folder/Caddyfile"; then
      apply_tries=50
      while [ "$apply_tries" -gt 0 ]; do
        case " $(listeners "$(declared front-door)" | tr '\n' ' ') " in
          *" $apply_pid "*) ;;
          *) break ;;
        esac
        apply_tries=$((apply_tries - 1))
        sleep 0.1
      done
    fi
  else
    for apply_holder in $(listeners "$apply_port"); do
      front_door_reason="port $apply_port is held by pid $apply_holder, $(describe "$apply_holder")"
      return 1
    done
    if ! front_door_start; then
      front_door_reason=$(tail -n 1 "$apply_folder/log" 2>/dev/null || true)
      front_door_reason=${front_door_reason:-caddy stopped as it started}
      rm -f "$apply_folder/pid"
      return 1
    fi
  fi

  if ! front_door_answers; then
    front_door_reason="another server answers on port $apply_port"
    # One this call started serves nobody, so it is not left behind.
    if [ -z "$apply_pid" ]; then
      front_door_stop >/dev/null
    fi
    return 1
  fi
  return 0
}

# Makes sure the front door runs and knows every route: reloads a running one, or starts
# one. Returns 1 with the reason in `front_door_reason` when the names do not answer.
front_door_ensure() {
  with_lock front_door_apply start
}

# Tells a running front door about a change to the routes or the claim. Never starts
# one.
front_door_refresh() {
  [ -n "$(front_door_pid)" ] || return 0
  with_lock front_door_apply refresh
}

# Claims the hand-off port for this script, which is a main checkout's, replacing any
# claim there. The front door lets go of the port at its next ensure or refresh, and
# stays off it for as long as this script lives – through an image build, or a restart
# over an earlier run – which a probe of the port could not promise.
front_door_claim() {
  with_lock front_door_write_claim
}

front_door_write_claim() {
  mkdir -p "$(front_door_folder)" && echo $$ >"$(front_door_folder)/claim"
}

# Gives the claim up, when it is still this script's. A later run that replaced it
# keeps the port when this one exits.
front_door_unclaim() {
  with_lock front_door_drop_claim
}

front_door_drop_claim() {
  if [ "$(cat "$(front_door_folder)/claim" 2>/dev/null || true)" = "$$" ]; then
    rm -f "$(front_door_folder)/claim"
  fi
  return 0
}

# Stops the front door, by the pid it recorded and never by its port. Prints whether
# one was running.
front_door_stop() {
  stop_recorded=$(front_door_pid)
  if [ -z "$stop_recorded" ]; then
    rm -f "$(front_door_folder)/pid"
    echo "The shared front door was not running."
    return 0
  fi
  kill -TERM "$stop_recorded" 2>/dev/null || true
  stop_wait=50
  while kill -0 "$stop_recorded" 2>/dev/null && [ "$stop_wait" -gt 0 ]; do
    stop_wait=$((stop_wait - 1))
    sleep 0.1
  done
  rm -f "$(front_door_folder)/pid" "$(front_door_folder)/admin.sock"
  echo "Stopped the shared front door – pid $stop_recorded. The next start in a worktree brings it back."
}
