# KarokNow helper

An optional small program for your computer. It lets KarokNow search YouTube **without an API key**, and it can also open KarokNow for a tablet or TV on the same Wi-Fi.

KarokNow works fully without it. Only use it if you want the search box inside the app.

## Before you start

- This way of searching isn't allowed by YouTube's rules. Keep it for yourself and your friends at home, and don't share the helper publicly.
- It searches slowly on purpose: one search every 10 seconds for each device, at least 3 seconds apart overall, and at most 300 a day. If YouTube refuses a search, it rests for 15 minutes, then 30, then 60, and so on, until a search works again.
- It never signs in to YouTube, never uses your browser's cookies, never downloads videos or sound, and has nothing to do with ads. It only finds the videos; they still play through YouTube's normal player.

## Start it

You need [Node.js](https://nodejs.org) (version 20 or newer) on your computer.

In this `karoknow-helper` folder, run these once:

```bash
npm install
```

Then, each time you want it:

```bash
npm start
```

It prints the addresses it's using. Press Ctrl+C to stop it.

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

## Check it works

```bash
npm test
```

This checks the limits and the web answers with a stand-in for YouTube, so it doesn't use any real searches.
