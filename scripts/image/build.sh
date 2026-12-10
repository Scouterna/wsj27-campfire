#!/bin/sh
# Builds the web image as the workflows do, tagged for this checkout: wsj27-campfire in
# the main checkout, and wsj27-campfire:<name> in a worktree. The prod environment of a
# checkout therefore runs the image that checkout built, whichever checkout built last.
# Further arguments go to docker build.
#
# The image names the build it is, but .dockerignore keeps the repository's history out
# of the build context, so the version and the commit are worked out here from git and
# passed in. Where git cannot answer – a shallow clone – the value is left empty and the
# page says `unknown` rather than the build failing.
#
# The image is linux/amd64 whatever machine builds it, because the cluster it deploys to
# is x86.
set -eu

# shellcheck source=scripts/start/helpers.sh
. "$(dirname "$0")/../start/helpers.sh"
cd "$repository"

# A worktree that has no ports yet still builds, under the name it would be given.
root=$(pwd -P)
if ! checkout_export "$root"; then
  CAMPFIRE_IMAGE="$image_repository:$(name_for "$root")"
fi

version=$(node scripts/release/build-version.ts web 2>/dev/null || true)
commit=$(git rev-parse HEAD 2>/dev/null || true)
echo "Building $CAMPFIRE_IMAGE ${version:-unknown} (${commit:-unknown})" >&2

docker_cli build \
  --platform linux/amd64 \
  --file config/environments/prod/Dockerfile \
  --build-arg "CAMPFIRE_VERSION=$version" \
  --build-arg "CAMPFIRE_COMMIT=$commit" \
  --tag "$CAMPFIRE_IMAGE" \
  "$@" \
  .

echo
echo "Built $CAMPFIRE_IMAGE – pnpm start:prod runs it."
