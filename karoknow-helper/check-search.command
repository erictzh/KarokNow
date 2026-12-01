#!/bin/bash
# One test search, to find out why searching fails. Close the helper first.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js isn't installed. Get it from https://nodejs.org and try again."
  read -r -p "Press Enter to close."
  exit 1
fi
[ -d node_modules ] || npm install
node check-search.mjs
read -r -p "Press Enter to close."
