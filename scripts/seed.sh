#!/usr/bin/env bash
set -euo pipefail

# POSIX entrypoint for Oriel Gate G2 seed & demo flow (INTEGRATIONS.md 3.11 / LB-22).
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if command -v pwsh >/dev/null 2>&1; then
  exec pwsh -ExecutionPolicy Bypass -File "${SCRIPT_DIR}/seed-and-demo.ps1" "$@"
elif command -v powershell.exe >/dev/null 2>&1; then
  exec powershell.exe -ExecutionPolicy Bypass -File "${SCRIPT_DIR}/seed-and-demo.ps1" "$@"
else
  echo "Error: PowerShell (pwsh or powershell.exe) is required to run scripts/seed-and-demo.ps1" >&2
  exit 1
fi
