#!/usr/bin/env bash
set -euo pipefail
export VCR_MODE="${1:-full}"
case "$VCR_MODE" in
  native|full|without-abi|without-ecl|without-rme) ;;
  *) echo "Unknown VCR_MODE: $VCR_MODE" >&2; exit 2 ;;
esac
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export DSH_HOME="${DSH_HOME:-$root/.dsh}"
export PATH="${BENCH_HOME:-$DSH_HOME/benchmarks}/venv/bin:$PATH"
cd "${DSH_REPO:-$HOME/deepseek-harness}"
exec pnpm dsh --profile "${PROFILE:-web}" "${@:2}"
