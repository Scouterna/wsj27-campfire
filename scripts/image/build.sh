#!/bin/sh
# Builds the web image as the workflows do, tagged wsj27-campfire for `pnpm start:prod`.
#
# The image names the build it is, but .dockerignore keeps the repository's history out
# of the build context, so the version and the commit are worked out here from git and
# passed in. Where git cannot answer – a shallow clone – the value is left empty and the
# page says `unknown` rather than the build failing.
#
# The image is linux/amd64 whatever machine builds it, because the cluster it deploys to
# is x86.
set -eu

repository=$(cd "$(dirname "$0")/../.." && pwd)
cd "$repository"

version=$(node scripts/release/build-version.ts web 2>/dev/null || true)
commit=$(git rev-parse HEAD 2>/dev/null || true)
echo "Building wsj27-campfire ${version:-unknown} (${commit:-unknown})" >&2

exec docker build \
  --platform linux/amd64 \
  --file config/environments/prod/Dockerfile \
  --build-arg "CAMPFIRE_VERSION=$version" \
  --build-arg "CAMPFIRE_COMMIT=$commit" \
  --tag wsj27-campfire \
  .
