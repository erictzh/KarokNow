# KarokNow helper

An optional small program for your computer. It lets KarokNow search YouTube **without an API key**, and it can also open KarokNow for a tablet or TV on the same Wi-Fi.

KarokNow works fully without it. Only use it if you want the search box inside the app.

## Before you start

- This way of searching isn't allowed by YouTube's rules. Keep it for yourself and your friends at home, and don't share the helper publicly.
- It searches slowly on purpose: one search every 10 seconds for each device, at least 3 seconds apart overall, and at most 300 a day. If YouTube refuses a search, it rests for 15 minutes, then 30, then 60, and so on, until a search works again.
- It never signs in to YouTube, never uses your browser's cookies, never downloads videos or sound, and has nothing to do with ads. It only finds the videos; they still play through YouTube's normal player.

## Start it

You need [Node.js](https://nodejs.org) (version 20 or newer). The first start installs the rest by itself.

### Windows

- **Start:** double-click `start-helper.cmd`. It first gets the newest KarokNow, then starts the helper. A window opens; leave it open while you sing.
- **Only update:** double-click `update-helper.cmd`. **Test search:** double-click `check-search.cmd` (close the helper first).
- **Or type commands:** open Command Prompt in this folder and type `karok` (gets the newest KarokNow, then starts the helper), `karok-update` (only updates) or `karok-check` (one test search). In PowerShell type `.\karok`. To get KarokNow this way: `winget install OpenJS.NodeJS.LTS`, `winget install Git.Git`, reopen Command Prompt, then `git clone https://github.com/erictzh/KarokNow`, `cd KarokNow\karoknow-helper`, `npm install`.
- **Start from KarokNow's Settings:** double-click `setup-windows.cmd` once. After that, the **Start the helper** button in Settings opens the helper for you (your browser asks "Open KarokNow helper?"; you can tick "always allow"). `remove-windows.cmd` undoes it. If you move this folder, run the setup again.

### Mac

Double-click `start-helper.command`. It first gets the newest KarokNow, then starts the helper. (The first time, macOS may say it's from an unknown developer: right-click it, choose Open, then Open again.) `update-helper.command` only updates; `check-search.command` does one test search.

### Android (in Termux)

1. Install **Termux** from F-Droid (https://f-droid.org/packages/com.termux/), not the Play Store.
2. In Termux, get KarokNow and run the setup once:

   ```bash
   pkg install git
   ```

   ```bash
   git clone https://github.com/erictzh/KarokNow
   ```

   ```bash
   bash KarokNow/karoknow-helper/setup-termux.sh
   ```

   If Termux ever says `CANNOT LINK EXECUTABLE "node": library ... not found`, run `pkg upgrade`, answer y, and run the setup again.

   The home-screen button and the start-when-the-device-turns-on option fetch the newest KarokNow each time before starting, so singers' phones get the latest guest page. To update by hand: `cd ~/KarokNow && git pull`, then start the helper again.

   The setup also adds short commands you can type in Termux: **`karok`** (gets the newest version and starts the helper), **`karok-update`** (only gets the newest version) and **`karok-check`** (one test search, if searching fails).

3. **A button on your home screen:** install **Termux:Widget** from F-Droid, add its widget to your home screen, and tap **KarokNow-helper**.
4. **Start when the device turns on (optional):** install **Termux:Boot** from F-Droid and open it once.

Chrome on Android can't start Termux, so KarokNow's **Start the helper** button there just reminds you to tap the home-screen button.

### iPhone and iPad

The helper can't run on them. Run it on a computer or an Android device on the same Wi-Fi.

### Next time

| | Start (gets the newest first) | Only update | Test search |
| --- | --- | --- | --- |
| Windows | `start-helper.cmd` | `update-helper.cmd` | `check-search.cmd` |
| Windows (command line) | `karok` | `karok-update` | `karok-check` |
| Mac | `start-helper.command` | `update-helper.command` | `check-search.command` |
| Android (Termux) | `karok` | `karok-update` | `karok-check` |

Updating means `update.mjs`: a git copy runs `git pull`; a downloaded ZIP is downloaded again and copied over (your `node_modules` and other files are left alone). With no internet it says so and starts the version already there.

### By hand (any computer)

In this folder, run `npm install` once, then `npm start` each time. Press Ctrl+C to stop it. `node update.mjs` gets the newest KarokNow.

## Use it

- **KarokNow on the same computer** (opened from GitHub Pages): open Settings, choose "With the KarokNow helper on my computer" and press Check. The address is `http://localhost:8787`.
- **KarokNow on a tablet or TV:** with the helper running, open the "On your Wi-Fi" address it printed (like `http://192.168.1.20:8787`) on the tablet. That opens KarokNow from your computer, and the search box finds the helper by itself. (Copied-link checking doesn't work at this kind of address; pasting does.)

## Room: friends add songs from their phones

While the helper runs, KarokNow can open a room (Settings → **Open a room**). Friends on the same Wi-Fi scan the QR code on the TV, or open the "Guests join at" address the helper printed, and type the room code. They can then search and add songs, and see what's playing and who's next.

- **Using your phone's hotspot:** connect the computer and your friends' phones to the hotspot. Start (or restart) the helper after the computer joins the hotspot, so it shows the right address.
- **If phones can't open the address:** some Wi-Fi networks (often in hotels, offices and cafés) don't let devices see each other. A phone hotspot or your home Wi-Fi usually works. Your computer's firewall may also ask whether to allow Node to accept connections: allow it on private networks.
- Guests can add a song every 1.5 seconds and search once every 10 seconds each.
- Only the screen that opened the room can run it; guests can't take it over.

## Changing the numbers

All the limits are in one place at the top of `server.mjs` (`LIMITS`). You can also change:

- the port: `PORT=9000 npm start`
- which web pages may use the helper. KarokNow on `https://erictzh.github.io` and on this computer are allowed already. To add another address: `KAROKNOW_ORIGINS=https://example.github.io npm start`

## When search doesn't work

Stop the helper and run `node check-search.mjs` in this folder. It does one real search and says what went wrong: YouTube refusing this internet connection (common on mobile data), no connection at all, or a problem between the search library and this Node.js version.

## Check it works

```bash
npm test
```

This checks the limits and the web answers with a stand-in for YouTube, so it doesn't use any real searches.
