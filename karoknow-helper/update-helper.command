#!/bin/bash
# Gets the newest KarokNow (the helper and the pages it serves) without starting the helper.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js isn't installed. Get it from https://nodejs.org and try again."
  read -r -p "Press Enter to close."
  exit 1
fi
node update.mjs
[ -d node_modules ] && npm install --silent --no-audit --no-fund >/dev/null 2>&1
echo
echo "Done. Start the helper with start-helper.command."
read -r -p "Press Enter to close."
