#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
npm run pack:runtime
export DSH_HOME="${DSH_HOME:-$PWD/.dsh}"
export PROFILE="${PROFILE:-web}"
exec bash ./setup.sh "$@"
