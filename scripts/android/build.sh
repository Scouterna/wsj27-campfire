#!/bin/sh
# Build the shell's APK in one environment (Debug), carrying this checkout's build
# version and commit so the screen names what it was built from.
#
# Usage:
#   build.sh [local|dev|staging|prod] [assemble|install]
#
# The environment defaults to local and the task to assemble; install puts the build on
# the device ANDROID_SERIAL names. CAMPFIRE_BUILD_NUMBER, when set, becomes the version
# code, and CAMPFIRE_WEB_ORIGIN the origin the local flavor loads.

set -eu

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)

case "${1:-local}" in
  local) environment=Local ;;
  dev) environment=Dev ;;
  staging) environment=Staging ;;
  prod) environment=Prod ;;
  *)
    echo "Unknown environment: $1" >&2
    echo "Expected one of: local, dev, staging, prod." >&2
    exit 1
    ;;
esac

case "${2:-assemble}" in
  assemble | install) task=${2:-assemble} ;;
  *)
    echo "Unknown task: $2" >&2
    echo "Expected one of: assemble, install." >&2
    exit 1
    ;;
esac

# The version is the release this checkout follows and how many commits since, as the
# release scripts count them. A build that cannot ask – no tags fetched, a shallow clone –
# still builds, and the screen says 0.0.0 rather than nothing.
if version=$(cd "$root" && node scripts/release/build-version.ts android); then
  set -- "-Pcampfire.version=$version"
else
  echo "No build version – the shell will say 0.0.0." >&2
  set --
fi

# Gradle asks git itself when given no commit, but a value passed here is the one the
# version above was counted from.
if commit=$(git -C "$root" rev-parse HEAD 2>/dev/null); then
  set -- "$@" "-Pcampfire.commit=$commit"
fi

if [ -n "${CAMPFIRE_BUILD_NUMBER:-}" ]; then
  set -- "$@" "-Pcampfire.build=$CAMPFIRE_BUILD_NUMBER"
fi

# A worktree's local shell loads the worktree's own origin, which the start script hands
# in; without one the flavor keeps the origin it declares.
if [ -n "${CAMPFIRE_WEB_ORIGIN:-}" ]; then
  set -- "$@" "-Pcampfire.webOrigin=$CAMPFIRE_WEB_ORIGIN"
fi

echo "Building $environment ${version:-0.0.0} (${commit:-unknown})" >&2
exec "$root/apps/android/gradlew" -p "$root/apps/android" "${task}${environment}Debug" "$@"
