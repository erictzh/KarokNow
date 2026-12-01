#!/bin/bash
# Starts the KarokNow helper (Mac or Linux). It first gets the newest KarokNow, then starts the helper.
# On a Mac, double-click this file. To start without updating, run:  ./start-helper.command noupdate
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js isn't installed. Get it from https://nodejs.org and try again."
  read -r -p "Press Enter to close."
  exit 1
fi
[ "$1" = "noupdate" ] || node update.mjs
if [ -d node_modules ]; then npm install --silent --no-audit --no-fund >/dev/null 2>&1; else npm install; fi
node server.mjs
