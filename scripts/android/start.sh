#!/bin/sh
# Build the Android shell in the Local flavor (Debug), install it on an emulator, and
# launch it against whatever this checkout is running – `pnpm start:local`,
# `start:dev`, or `start:prod`.
#
# The shell always points at this machine, so the environment is a property of the
# stack rather than of the build: the Local flavor is what start uses, and the other
# flavors exist for the `pnpm build:android:<environment>` scripts.
#
# In a worktree the shell is built with the worktree's name and its front door's port
# as its origin, so it loads the checkout it was started from. In the main checkout it
# is built as any other local build is, with the origin the flavor names.

set -eu

here=$(cd "$(dirname "$0")" && pwd)
repository=$(cd "$here/../.." && pwd -P)
# shellcheck source=scripts/worktree/checkout.sh
. "$repository/scripts/worktree/checkout.sh"
cd "$repository/apps/android"

checkout_load
# The emulator cannot forward the port a bare name means, so a worktree's shell goes to
# the worktree's own front door by port, which answers for any host name.
origin=""
if ! is_main "$CAMPFIRE_ROOT"; then
  origin="http://$CAMPFIRE_SERVER_HOST:$CAMPFIRE_PORT_FRONT_DOOR"
fi

# The stack has to be up – a shell that opens on a blank webview says nothing about
# which side is missing. Asked on the host at the port the emulator is bridged to, which
# is what the shell reaches whatever name it uses.
if ! curl -sf -o /dev/null --max-time 2 "http://localhost:$CAMPFIRE_PORT_FRONT_DOOR/"; then
  echo "Nothing answers on http://localhost:$CAMPFIRE_PORT_FRONT_DOOR, which ${origin:-$CAMPFIRE_ORIGIN} loads from – start a stack in this checkout first:" >&2
  echo "  pnpm start:local   the mock backend" >&2
  echo "  pnpm start:dev     the real backend" >&2
  echo "  pnpm start:prod    the built image" >&2
  exit 1
fi

# One device, addressed by serial from here on – see emulator.sh for why.
serial=$(sh "$here/emulator.sh")

# The Local flavor's origin is on localhost, because sign-in cookies only work on the
# host name ScoutID sends the flow back to – and localhost inside an emulator is the
# emulator, as every name under it is. So bridge the checkout's front door straight into
# the emulator's localhost with an adb reverse tunnel, which the shell's origin points
# at.
adb -s "$serial" reverse "tcp:$CAMPFIRE_PORT_FRONT_DOOR" "tcp:$CAMPFIRE_PORT_FRONT_DOOR"

# The app module's build file sits under config/, not src/ – settings.gradle.kts says why.
namespace=$(sed -n 's/^ *namespace = "\(.*\)"/\1/p' config/app/build.gradle.kts)

# ANDROID_SERIAL scopes the Gradle install to the resolved device; without it, the
# install task targets every connected device.
if [ -n "$origin" ]; then
  echo "Web origin: $origin"
fi
CAMPFIRE_WEB_ORIGIN="$origin" ANDROID_SERIAL="$serial" sh "$here/build.sh" local install
adb -s "$serial" shell am start -n "$namespace/$namespace.MainActivity"
