#!/bin/sh
# Build the shell in one environment (Debug), for the iOS Simulator – or for a device,
# when CAMPFIRE_DEVICE is set – carrying this checkout's build version and commit so the
# screen names what it was built from. CAMPFIRE_BUILD_NUMBER, when set, becomes the
# bundle's build number.
#
# Usage:
#   build.sh [local|dev|staging|prod]
#
# The environment defaults to local. A script rather than a line in package.json
# because xcodebuild needs the project directory as its working directory, and because
# the invocation is too long to read on one line.

set -eu

here=$(cd "$(dirname "$0")" && pwd)
cd "$here/../../apps/apple"

environment=$(sh "$here/environment.sh" "${1:-local}")

# The Local origin is localhost, the one host name the sign-in cookies work on, which a
# real phone cannot reach. CAMPFIRE_DEVICE=1 builds for a phone instead, with this
# machine's LAN address as the origin – read now rather than committed, because DHCP
# moves it. It is opt-in, because on a LAN address the app loads but sign-in cannot
# complete, since ScoutID sends the flow back only to localhost.
destination='generic/platform=iOS Simulator'
origin=""
if [ "$environment" = "Local" ] && [ -n "${CAMPFIRE_DEVICE:-}" ]; then
  address=$(ipconfig getifaddr en0 2>/dev/null || true)
  if [ -n "$address" ]; then
    # Port 8000, because it is the one origin every environment serves and Caddy answers
    # there on every interface, while the bare Vite server carries none of the back-end
    # paths.
    destination='generic/platform=iOS'
    origin="CAMPFIRE_WEB_ORIGIN=http://${address}:8000"
    echo "Web origin: http://${address}:8000 – sign-in will not complete on a device."
  else
    echo "Web origin: the xcconfig's localhost – no address on en0." >&2
  fi
fi

# The build version is the release this checkout follows and how many commits since, as
# the release scripts count them. The bundle's own version must be numeric, so it takes
# the release alone. A build that cannot ask – no tags fetched, a shallow clone – still
# builds, and the screen says 0.0.0 rather than nothing.
root=$(cd ../.. && pwd)
if version=$(cd "$root" && node scripts/release/build-version.ts apple); then
  set -- "CAMPFIRE_BUILD_VERSION=$version" "CAMPFIRE_VERSION_NUMBER=${version%%+*}"
else
  echo "No build version – the shell will say 0.0.0." >&2
  set --
fi

if commit=$(git -C "$root" rev-parse HEAD 2>/dev/null); then
  set -- "$@" "CAMPFIRE_COMMIT=$commit"
fi

if [ -n "${CAMPFIRE_BUILD_NUMBER:-}" ]; then
  set -- "$@" "CAMPFIRE_BUILD_NUMBER=$CAMPFIRE_BUILD_NUMBER"
fi

echo "Building $environment ${version:-0.0.0} (${commit:-unknown})" >&2

# Word splitting is what carries the optional override here, so globbing is off for the
# run rather than the expansion being quoted.
set -f
# shellcheck disable=SC2086
exec xcodebuild build \
  -project Campfire.xcodeproj \
  -scheme "Campfire $environment" \
  -configuration "$environment (Debug)" \
  -destination "$destination" \
  -derivedDataPath .build \
  -skipMacroValidation \
  -skipPackagePluginValidation \
  ${origin} \
  "$@"
