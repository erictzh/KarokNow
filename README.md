# KarokNow

A karaoke player that runs in the browser. It plays YouTube karaoke videos from a playlist you control: paste links, load a YouTube playlist, or search.

It is built as a ZineNow app, with the same look and the same folder layout, so `apps/KarokNow/` can later be copied into ZineNow.

## Open it

KarokNow has to be opened from a web address. YouTube's player won't play videos on a page opened straight from a file.

- **GitHub Pages:** in the repository's Settings → Pages, publish from the `main` branch, root folder. Then open https://erictzh.github.io/KarokNow/ (the address is case-sensitive: capital K and N).
- **On your computer:** in this folder, run `npx serve` and open the address it shows.

## User manual

How to use it on a computer, tablet or phone, the helper, and party setups: [apps/KarokNow/manual.md](apps/KarokNow/manual.md), shown in the app from Settings → **Open the user manual**.

## What's in the folder

| Path | What it is |
| --- | --- |
| `apps/KarokNow/index.html` | The app page |
| `apps/KarokNow/style.css` | KarokNow's own styles |
| `apps/KarokNow/js/player.js` | The YouTube player |
| `apps/KarokNow/js/playlist.js` | Song lists, order, adding and removing, YouTube playlist import |
| `apps/KarokNow/js/sources.js` | Reading YouTube links, song titles, clipboard, `?add=` links |
| `apps/KarokNow/js/search.js` | Optional search with your own YouTube API key |
| `apps/KarokNow/js/layout.js` | The two columns and the divider between them |
| `apps/KarokNow/js/storage.js` | Saving in the browser, export and import |
| `apps/KarokNow/js/app.js` | Connects the parts |
| `apps/KarokNow/js/room.js` | The video screen's side of the room |
| `apps/KarokNow/guest.html`, `guest.css`, `js/guest.js` | The page guests open on their phones |
| `apps/KarokNow/vendor/qrcode.js` | QR codes (MIT; see THIRD-PARTY-NOTICES.md) |
| `apps/KarokNow/app-logo.png`, `app-desc.txt`, `readme.md` | For the ZineNow dashboard card |
| `apps/KarokNow/manifest.webmanifest`, `sw.js`, `icons/` | Let it be installed as an app and appear in the Android Share menu |
| `shared/styles/` | Copies of ZineNow's shared styles (colours, buttons, top bar, switches, scrollbars) |
| `karoknow-helper/` | Optional program for your computer: search without an API key (see its README) |

## Build number

The top bar shows `build xxxxxxx`, a fingerprint of the app's files, so you can tell whether a device has the latest version. After changing anything in `apps/KarokNow/` or `shared/`, run `node tools/build-number.mjs` before publishing (`--check` tells you if it's out of date).

## Adding it to ZineNow later

1. Copy `apps/KarokNow/` into ZineNow's `apps/` folder (ZineNow already has `shared/styles/`).
2. Add this to `config/apps-config.js`:

   ```js
   {
     folder: "KarokNow",
     desc: "Karaoke from YouTube playlists"
   },
   ```

## Room for guests

With the helper running, friends on the same Wi-Fi (or a phone hotspot) join from their phones with a QR code and a room code, and add songs. `apps/KarokNow/guest.html` is their page; `karoknow-helper/room.mjs` passes the messages. Details are in `karoknow-helper/README.md`.

If you add KarokNow to ZineNow, leave `karoknow-helper/` out: it isn't allowed by YouTube's rules, so it should stay personal.
