#!/bin/sh
set -eu
case "${1:-serve}" in
  serve) exec node dist/main ;;
  migrate) exec ./node_modules/.bin/typeorm migration:run -d dist/database/data-source.js ;;
  apartment:prepare) exec node dist/database/prepare-apartment ;;
  *) echo 'Expected serve, migrate or apartment:prepare' >&2; exit 2 ;;
esac
