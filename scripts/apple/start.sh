#!/bin/sh
# Build the shell in the Local configuration (Debug), install it on a simulator, and
# launch it against whatever this checkout is running – `pnpm start:local`,
# `start:dev`, or `start:prod`.
#
# The shell always points at this machine, so the environment is a property of the
# stack rather than of the build: the Local configuration is what start uses, and the
# others exist for the `pnpm build:apple:<environment>` scripts.
#
# In a worktree the shell is built with the worktree's name as its origin, so it loads
# the checkout it was started from. In the main checkout it is built as any other local
# build is, with the origin the configuration names.
#
# The simulator is resolved rather than named – see simulator.sh – so this works on a
# machine with a different set of runtimes installed.

set -eu

here=$(cd "$(dirname "$0")" && pwd)
repository=$(cd "$here/../.." && pwd -P)
# shellcheck source=scripts/worktree/checkout.sh
. "$repository/scripts/worktree/checkout.sh"
cd "$repository/apps/apple"

checkout_load
# The simulator shares this machine's network, so a worktree's name reaches the shared
# front door from inside it as it does from a browser.
if ! is_main "$CAMPFIRE_ROOT"; then
  export CAMPFIRE_ORIGIN_OVERRIDE="$CAMPFIRE_ORIGIN"
fi

environment=Local
# The stack has to be up – a shell that opens on a blank webview says nothing about
# which side is missing. Only a 2xx counts, because the shared front door answers at a
# worktree's name whether or not the worktree runs anything.
if ! curl -sf -o /dev/null --max-time 2 "$CAMPFIRE_ORIGIN/"; then
  echo "Nothing answers on $CAMPFIRE_ORIGIN – start a stack in this checkout first:" >&2
  echo "  pnpm start:local   the mock backend" >&2
  echo "  pnpm start:dev     the real backend" >&2
  echo "  pnpm start:prod    the built image" >&2
  exit 1
fi

device=$(sh "$here/simulator.sh")

echo "Simulator: $device"

# Already booted is not a failure, it is the common case.
xcrun simctl boot "$device" 2>/dev/null || true
open -a Simulator

sh "$here/build.sh" local

# Asked of the build rather than constructed or read out of an xcconfig, because the
# products directory is named after the configuration, spaces and parentheses included,
# and the bundle identifier and product name are whatever the xcconfig chain resolved.
# The settings the build itself used are the one answer that cannot drift.
settings=$(
  xcodebuild \
    -project Campfire.xcodeproj \
    -scheme "Campfire $environment" \
    -configuration "$environment (Debug)" \
    -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath .build \
    -showBuildSettings 2>/dev/null
)
setting() { printf '%s\n' "$settings" | sed -n "s/^ *$1 = //p" | head -1; }

products=$(setting BUILT_PRODUCTS_DIR)
product=$(setting FULL_PRODUCT_NAME)
bundle=$(setting PRODUCT_BUNDLE_IDENTIFIER)

xcrun simctl install "$device" "$products/$product"
xcrun simctl launch "$device" "$bundle"
