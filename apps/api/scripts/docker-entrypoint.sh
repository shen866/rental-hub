#!/bin/sh
set -eu
case "${1:-serve}" in
  serve) exec node dist/main ;;
  bootstrap)
    export APARTMENT_RUNTIME_URL="$DATABASE_URL"
    export DATABASE_URL="${MIGRATION_DATABASE_URL:?}"
    ./node_modules/.bin/typeorm migration:run -d dist/database/data-source.js
    exec node dist/database/prepare-apartment ;;
  migrate) exec ./node_modules/.bin/typeorm migration:run -d dist/database/data-source.js ;;
  apartment:prepare) exec node dist/database/prepare-apartment ;;
  *) echo 'Expected serve, bootstrap, migrate or apartment:prepare' >&2; exit 2 ;;
esac
