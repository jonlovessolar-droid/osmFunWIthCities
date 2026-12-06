#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -d "${SCRIPT_DIR}/tests" ]]; then
  APP_DIR="${SCRIPT_DIR}"
elif [[ -d "${SCRIPT_DIR}/osm/tests" ]]; then
  APP_DIR="${SCRIPT_DIR}/osm"
else
  echo "Error: could not locate tests directory relative to ${SCRIPT_DIR}" >&2
  exit 1
fi

PYTHON_BIN="${PYTHON:-python3}"

cd "${APP_DIR}"

if [[ "${1:-}" == "--pytest" ]]; then
  shift
  exec "${PYTHON_BIN}" -m pytest -v "$@"
fi

exec "${PYTHON_BIN}" -m unittest discover -s tests -v "$@"
