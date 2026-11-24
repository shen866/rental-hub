#!/usr/bin/env bash
# Build and install this checkout using the same release layout as GitHub Actions.
set -euo pipefail
cd "$(dirname "$0")/.."
install_dir=${1:?Usage: scripts/install-docker.sh /opt/rental-hub}
mkdir -p "$install_dir/releases"
install_dir=$(cd "$install_dir" && pwd)
release=$(mktemp -d "$install_dir/releases/local.XXXXXXXX")
tag=$(basename "$release")
cp -R deploy docker-compose.yml "$release/"
printf 'API_IMAGE=rental-hub/api:%s\nWEB_IMAGE=rental-hub/web:%s\n' "$tag" "$tag" > "$release/images.env"
printf '%s\n' "${VITE_BASE_PATH:-/}" > "$release/base-path"
"$release/deploy/init.sh"
docker compose --env-file "$install_dir/.env" --env-file "$release/images.env" \
  -f docker-compose.yml -f docker-compose.build.yml build
exec "$release/deploy/deploy.sh"
