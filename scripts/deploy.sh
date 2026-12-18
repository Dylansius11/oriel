#!/usr/bin/env bash
set -euo pipefail

# POSIX entrypoint for Oriel Gate G2 deployment (INTEGRATIONS.md 3.11).
# Delegates to scripts/deploy.ps1 on Windows/PowerShell environments.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if command -v pwsh >/dev/null 2>&1; then
  exec pwsh -ExecutionPolicy Bypass -File "${SCRIPT_DIR}/deploy.ps1" "$@"
elif command -v powershell.exe >/dev/null 2>&1; then
  exec powershell.exe -ExecutionPolicy Bypass -File "${SCRIPT_DIR}/deploy.ps1" "$@"
else
  echo "Error: PowerShell (pwsh or powershell.exe) is required to run scripts/deploy.ps1" >&2
  exit 1
fi
