#!/bin/bash
# Starts the KarokNow helper (Mac or Linux). On a Mac, double-click this file.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js isn't installed. Get it from https://nodejs.org and try again."
  read -r -p "Press Enter to close."
  exit 1
fi
[ -d node_modules ] || npm install
node server.mjs
