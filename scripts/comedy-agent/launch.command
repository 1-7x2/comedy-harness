#!/usr/bin/env bash
# Double-click launcher for the ComedyAgent Model Switcher app on macOS.
# Needs Node.js 20 or newer. It downloads and installs nothing.
set -euo pipefail
cd "$(dirname "$0")/../.."

if ! command -v node >/dev/null 2>&1; then
  echo "ComedyAgent needs Node.js 20 or newer. Install it from https://nodejs.org, then double-click this file again."
  exit 1
fi

exec node "scripts/comedy-agent/app.mjs" "$@"
