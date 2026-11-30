#!/data/data/com.termux/files/usr/bin/bash
# One-time setup on Android, in Termux. Run it with:   bash setup-termux.sh
# - installs Node.js and the helper
# - adds a "KarokNow helper" button for your home screen (needs the Termux:Widget app)
# - starts the helper when the device turns on (needs the Termux:Boot app)
set -e
cd "$(dirname "$0")"
DIR="$(pwd)"
pkg install -y nodejs
npm install

mkdir -p ~/.shortcuts ~/.termux/boot
cat > ~/.shortcuts/KarokNow-helper <<SCRIPT
#!/data/data/com.termux/files/usr/bin/bash
# Home-screen button: starts the KarokNow helper and keeps the device from stopping it.
termux-wake-lock
cd "$DIR" && node server.mjs
SCRIPT
cat > ~/.termux/boot/karoknow-helper <<SCRIPT
#!/data/data/com.termux/files/usr/bin/bash
# Starts the KarokNow helper in the background when the device turns on.
termux-wake-lock
cd "$DIR" && node server.mjs >> ~/karoknow-helper.log 2>&1
SCRIPT
chmod +x ~/.shortcuts/KarokNow-helper ~/.termux/boot/karoknow-helper

echo
echo "Done."
echo "Home-screen button: install Termux:Widget (F-Droid), add its widget to your home screen,"
echo "  and tap 'KarokNow-helper'."
echo "Start when the device turns on: install Termux:Boot (F-Droid) and open it once."
echo "Or start it now:  node server.mjs"
