#!/data/data/com.termux/files/usr/bin/bash
# One-time setup on Android, in Termux. Run it with:   bash setup-termux.sh
# - installs Node.js and the helper
# - adds a "KarokNow helper" button for your home screen (needs the Termux:Widget app)
# - starts the helper when the device turns on (needs the Termux:Boot app)
set -e
cd "$(dirname "$0")"
DIR="$(pwd)"
# Update everything first: installing a new Node.js on top of older Termux packages fails
# with "CANNOT LINK EXECUTABLE node: library ... not found". Keep existing settings files.
pkg upgrade -y -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold"
pkg install -y nodejs
if ! node --version >/dev/null 2>&1; then
  echo "Node.js doesn't start. Run 'pkg upgrade', answer y, then run this setup again."
  exit 1
fi
npm install

mkdir -p ~/.shortcuts ~/.termux/boot
# Both get the newest KarokNow first (a few seconds; skipped when there's no internet),
# so the guest page on singers' phones is always the latest version.
cat > ~/.shortcuts/KarokNow-helper <<SCRIPT
#!/data/data/com.termux/files/usr/bin/bash
# Home-screen button: gets the newest KarokNow, starts the helper, and keeps the device from stopping it.
termux-wake-lock
echo "Getting the newest KarokNow..."
timeout 30 git -C "$DIR/.." pull --ff-only || echo "Couldn't update (no internet?). Starting the version already here."
cd "$DIR" && (npm install --silent >/dev/null 2>&1 || true) && node server.mjs
SCRIPT
cat > ~/.termux/boot/karoknow-helper <<SCRIPT
#!/data/data/com.termux/files/usr/bin/bash
# Starts the KarokNow helper in the background when the device turns on (newest version first).
termux-wake-lock
sleep 20
timeout 30 git -C "$DIR/.." pull --ff-only >> ~/karoknow-helper.log 2>&1
cd "$DIR" && (npm install --silent >/dev/null 2>&1 || true) && node server.mjs >> ~/karoknow-helper.log 2>&1
SCRIPT
chmod +x ~/.shortcuts/KarokNow-helper ~/.termux/boot/karoknow-helper

# Short commands you can type in Termux: karok, karok-update, karok-check
BIN="${PREFIX:-/data/data/com.termux/files/usr}/bin"
cat > "$BIN/karok-update" <<SCRIPT
#!/data/data/com.termux/files/usr/bin/bash
# Gets the newest KarokNow (and the helper's parts).
echo "Getting the newest KarokNow..."
timeout 30 git -C "$DIR/.." pull --ff-only || echo "Couldn't update (no internet?). Keeping the version already here."
cd "$DIR" && npm install --silent >/dev/null 2>&1 || true
SCRIPT
cat > "$BIN/karok" <<SCRIPT
#!/data/data/com.termux/files/usr/bin/bash
# Gets the newest KarokNow, then starts the helper. Stop it with CTRL, then c.
termux-wake-lock 2>/dev/null || true
karok-update
cd "$DIR" && node server.mjs
SCRIPT
cat > "$BIN/karok-check" <<SCRIPT
#!/data/data/com.termux/files/usr/bin/bash
# One test search, to find out why searching fails (stop the helper first).
cd "$DIR" && node check-search.mjs
SCRIPT
chmod +x "$BIN/karok" "$BIN/karok-update" "$BIN/karok-check"

echo
echo "Done."
echo "Home-screen button: install Termux:Widget (F-Droid), add its widget to your home screen,"
echo "  and tap 'KarokNow-helper'."
echo "Start when the device turns on: install Termux:Boot (F-Droid) and open it once."
echo "Or type:  karok         (gets the newest version and starts the helper)"
echo "         karok-update  (only gets the newest version)"
echo "         karok-check   (one test search, if searching fails)"
