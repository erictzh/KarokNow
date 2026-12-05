# KarokNow user manual

KarokNow is a karaoke player that runs in your web browser. It plays **karaoke versions** of songs from YouTube (the singing already taken out, the words on screen) from a song list you control. Friends can add songs from their own phones.

Open it here: **https://erictzh.github.io/KarokNow/**

You don't need to install anything to sing. The extra parts (searching without a key, and friends adding songs from their phones) need a small free program called **the helper**, explained below.

## Which device can do what

| Device | Play songs | Run the helper | Add songs as a guest |
| --- | --- | --- | --- |
| Windows PC or laptop | Yes | Yes | Yes |
| Mac | Yes | Yes | Yes |
| Android tablet or phone | Yes | Yes (with the Termux app) | Yes |
| iPhone or iPad | Yes | No | Yes |
| TV browser app | Usually (depends on the TV) | No | No |

## Quick start: just singing

1. Open **https://erictzh.github.io/KarokNow/** in Chrome, Edge, Safari or Firefox.
2. On YouTube, find a karaoke version of a song and copy its link.
3. Paste the link into **Add songs** and press **Add**. You can paste several links at once.
4. Click a song to play it. Songs play one after another, with "Up next" shown for a moment between them.
5. Press **Full screen** for the TV.

That's all you need. Everything below is extra.

## Adding songs

- **Paste a link:** works with any kind of YouTube video link. Songs already in the list are skipped.
- **Search on YouTube:** type a song or singer and press the button. YouTube opens in a new tab with "karaoke" added to your search. Copy the link you want and come back.
- **Copied links:** in Settings, switch on **Offer to add copied links**. When you come back to KarokNow after copying a YouTube link, it asks whether to add the song. (Works in Chrome and Edge on the github.io link.)
- **Bookmark button:** in Settings, drag **+ KarokNow** to your bookmarks bar. On any YouTube video page, click the bookmark and the song is added.
- **Android Share menu:** install KarokNow (see [Install it as an app](#install-it-as-an-app)). Then in the YouTube app, tap **Share** on a video and choose **KarokNow**.
- **A whole YouTube playlist:** press **Load a whole YouTube playlist…** under the add box, paste the playlist's link and press **Load**. To reorder or remove songs, press **Copy into a local playlist**.
- **Search inside KarokNow:** see [Search inside KarokNow](#search-inside-karoknow).

## Playing

- **Click a song** to play it now. The song playing is outlined in orange.
- **Buttons:** previous, play/pause, next, start the song again, shuffle, and repeat (off, all, this song).
- **Move a song:** drag the ⋮⋮ handle. **Remove a song:** press ✕.
- **Several playlists:** press the **Playlist** tab (the one with the playlist name and ▾) to pick a playlist or make a **New playlist…**. The **⋯** button next to it has **Rename…** and **Delete this playlist** (press twice to confirm), for example "Party" and "Malay hits".
- **Songs marked ⚠** can't be played inside other websites (the uploader doesn't allow it) or were removed. KarokNow skips them by itself.
- **Resize the two sides:** drag the line between the video and the list. Double-click it to go back to normal.
- **Add songs and Playlist as two tabs:** on every screen, **Add songs** and **Playlist** are the two tabs above the songs (the Playlist tab shows the playlist name and how many songs there are; press it again to switch playlist). The tab you choose is remembered; it opens on Add songs while the playlist is empty. If you'd rather have the add box above the list, choose **Together**: the **Add songs** tab goes away and only the playlist picker row stays above in **Settings → Add songs and playlist**. On a phone or a very narrow window it's always two tabs.
- **Make buttons and text bigger or smaller:** press the **gear** at the bottom left and move **Interface size** (75% to 175%). The video isn't affected. It's remembered in that browser; singers' phones have their own gear on the guest page.

## Two screens: the playlist in its own window

Handy with a laptop plugged into a TV.

1. Press **Playlist in its own window** at the top.
2. Drag the new window to your laptop screen. The first window now shows only the video: put it on the TV and press **Full screen**.
3. Everything you do in the playlist window controls the video, and both windows always show the same songs.
4. To go back to one window, close the playlist window or press **Bring the playlist back**.

If nothing opens, your browser blocked the pop-up: allow pop-ups for the site and try again.

## Search inside KarokNow

In **Settings → Search inside KarokNow**, choose one of these:

| Choice | What you need | Good to know |
| --- | --- | --- |
| **Off** | Nothing | Use the **Search on YouTube** button instead. |
| **With my YouTube API key** | A free key from Google Cloud | About 100 searches a day. The key stays in your browser. In Google Cloud, limit the key to this site's address. |
| **With the KarokNow helper** | The helper running on a computer or Android device | No key. Searches slowly on purpose (one every 10 seconds) and rests if YouTube complains. |

"karaoke" is added to every search unless you switch that off.

## The helper

### What it does

The helper is a small free program that runs on a computer or Android device next to KarokNow. It does two things a web page isn't allowed to do on its own:

- **Search YouTube without a key.** Browsers don't let one website read another website's pages, so KarokNow asks the helper to search for it.
- **Run the room** where friends add songs from their phones. A web page can't receive messages from other phones; the helper passes them along.

It never signs in to YouTube, never downloads videos or sound, and has nothing to do with ads.

**Please note:** searching this way isn't allowed by YouTube's rules. Keep it for yourself and your friends.

### Set it up on Windows

Pick one way. Both give the same result.

**Way 1: double-click (no typing)**

1. Install **Node.js** from https://nodejs.org (the **LTS** button), then restart the computer.
2. [Download KarokNow](https://github.com/erictzh/KarokNow/archive/refs/heads/main.zip), right-click the ZIP and choose **Extract All**.
3. Open the extracted folder, then **karoknow-helper**.
4. Double-click **setup-windows.cmd** once. This lets the **Start the helper** button in KarokNow's Settings open the helper next time.
5. Double-click **start-helper.cmd**. It first gets the newest KarokNow, then starts the helper. The first time it also spends a minute installing. Leave its window open while you sing.
   - If a blue "Windows protected your PC" box appears, click **More info**, then **Run anyway**.
6. Open **https://erictzh.github.io/KarokNow/** (not the files you downloaded), go to Settings, choose the helper and press **Check**. If the browser asks to reach devices on your network, allow it.

**Next time:** double-click **start-helper.cmd** again, or press **Start the helper** in KarokNow's Settings (after the one-time **setup-windows.cmd**). Each start gets the newest KarokNow first, so you never have to download the ZIP again. The same folder also has **update-helper.cmd** (only gets the newest version, without starting) and **check-search.cmd** (one test search, if searching stops working).

**Way 2: type commands (like on Android)**

1. Press the Windows key, type `cmd` and press Enter to open **Command Prompt**. Install Node.js and Git, one command at a time. Run each, wait for it to finish, then the next:

   ```
   winget install OpenJS.NodeJS.LTS
   ```

   ```
   winget install Git.Git
   ```

   If `winget` isn't found, install them from https://nodejs.org and https://git-scm.com instead. Then **close Command Prompt and open it again**, so Windows finds the new programs.

2. Get KarokNow and go into its helper folder, one command at a time:

   ```
   git clone https://github.com/erictzh/KarokNow
   ```

   ```
   cd KarokNow\karoknow-helper
   ```

   ```
   npm install
   ```

3. Start the helper:

   ```
   karok
   ```

   It gets the newest KarokNow, then starts the helper. Leave the window open while you sing; stop it with CTRL+C. (In PowerShell, type `.\karok` instead.)

4. Open **https://erictzh.github.io/KarokNow/**, go to Settings, choose the helper and press **Check**.

**Next time:** open Command Prompt and type these two, one at a time:

```
cd KarokNow\karoknow-helper
```

```
karok
```

(If you cloned somewhere else, `cd` into that folder.) Two more commands, typed in the same folder: `karok-update` (only gets the newest KarokNow) and `karok-check` (one test search, if searching stops working).

### Set it up on a Mac

1. Install **Node.js** from https://nodejs.org.
2. [Download KarokNow](https://github.com/erictzh/KarokNow/archive/refs/heads/main.zip) and open the ZIP.
3. In the **karoknow-helper** folder, double-click **start-helper.command**. It first gets the newest KarokNow, then starts the helper. The first time, macOS may say it's from an unknown developer: right-click it, choose **Open**, then **Open** again. Leave its window open.
4. On https://erictzh.github.io/KarokNow/, go to Settings, choose the helper and press **Check**.

**Next time:** double-click **start-helper.command** again. The same folder also has **update-helper.command** (only gets the newest version) and **check-search.command** (one test search).

### Set it up on an Android tablet or phone

1. Install **Termux** from F-Droid: https://f-droid.org/packages/com.termux/ (not the Play Store version, which is out of date).
2. Open Termux and run these three commands **one at a time**. Copy the first, paste it into Termux, press Enter and wait for it to finish; then do the same with the next:

   ```
   pkg install git
   ```

   ```
   git clone https://github.com/erictzh/KarokNow
   ```

   ```
   bash KarokNow/karoknow-helper/setup-termux.sh
   ```

   The last one takes a few minutes and ends with "Done."

3. **Home-screen button:** install **Termux:Widget** from F-Droid, add its widget to your home screen, and tap **KarokNow-helper** whenever you want the helper.
4. **Optional:** install **Termux:Boot** from F-Droid and open it once, and the helper starts by itself when the device turns on.
5. Keep the device plugged in. In Termux's notification, tap **Acquire wakelock** so Android doesn't stop the helper.

**Next time:** open Termux and type `karok`, or tap the home-screen button.

### Commands at a glance

| | Start the helper (gets the newest KarokNow first) | Only get the newest KarokNow | One test search (if searching fails) |
| --- | --- | --- | --- |
| **Windows** | double-click `start-helper.cmd` | double-click `update-helper.cmd` | double-click `check-search.cmd` |
| **Windows (command line)** | type `karok` | type `karok-update` | type `karok-check` |
| **Mac** | double-click `start-helper.command` | double-click `update-helper.command` | double-click `check-search.command` |
| **Android (Termux)** | type `karok` (or tap the home-screen button) | type `karok-update` | type `karok-check` |

On Windows and Mac these files are in the **karoknow-helper** folder (for the Windows command line, open Command Prompt and `cd` into it first). To stop the helper, close its window; in Termux, press CTRL, then c.

When the helper starts, it shows its addresses, for example `http://192.168.1.20:8787`.

**Keeping it up to date:** the page singers' phones and extra screens open comes from the helper's own copy of KarokNow, not from the github.io site, so it updates only when the helper's copy does. Every start above fetches the newest version first (it needs internet; if it can't, it says so and starts the version already there). If your copy is older than this feature (a ZIP you downloaded earlier has no `update.mjs` file), download the ZIP once more, or on Android type `cd ~/KarokNow && git pull`.

### Starting it next time (every session)

1. **Same network as before.** If the device running the helper shares a hotspot, turn the hotspot on first. Everyone (screens and singers) joins that hotspot or the same Wi-Fi.
2. **Start the helper** with the command in the table above. Read the address it prints (**On your hotspot** or **On your Wi-Fi**): it can be different from last time.
3. **On the screen that plays the songs,** open that address (bookmark it). KarokNow remembers your settings, so the room opens by itself with the same code (unless you pressed **Make a new code**).
4. **On an extra screen (car, TV):** open its address again (bookmark it, or copy it from **Room** on the main screen), then press **Start with sound** or **Start without sound**.
5. **Singers** scan the QR code on the main screen.
6. **When you're done:** close the helper window, or press CTRL then c in Termux.

If the helper's address changed, the old bookmarks won't open. Use the new address it printed.

### iPhone and iPad

The helper can't run on them: Apple doesn't allow apps that run programs like this. iPhones and iPads work fine for playing songs and as guests.

## Party room: friends add songs from their phones

### How it works

- One device runs **the helper**.
- One screen **plays the songs** and opens the room.
- Everyone's phones join the room by scanning a QR code, and add songs. Each song shows who added it, so everyone knows whose turn is next.

Everyone must be on **the same Wi-Fi**, or connected to the same **phone or tablet hotspot**.

### Open the room

1. Start the helper.
2. On the screen that plays the songs, open **Settings** and switch on **Open a room**. A 4-digit room code appears.
3. Between songs, the screen shows a QR code and the code. Press **Room** at the top to show them big at any time.
4. Optional: make people **admins** (see "Roles" below), or switch on **Make everyone an admin** so every phone can work as a remote.
5. **Make a new code** sends everyone out, for example when the party's over.

### Join as a singer (on your phone)

1. Connect to the same Wi-Fi or hotspot.
2. Scan the QR code on the TV with your phone's camera and open the link (or type the address shown under the code into your browser).
3. Type your name and the room code, then press **Join**.
4. **Search** for a song, or paste a YouTube link, and press **Add**. Your phone says how many songs are before yours.
   - If search is resting or not working, use the small **Search on YouTube yourself** link under the results: it opens YouTube with your words. Copy the link of the video you want, come back and paste it.
5. Under "Now playing" there are two tabs: **Add a song** (search, Manual search and pasting a link) and **Queue**, which shows how many songs are waiting, for example "Queue 3". Open **Queue** to see what's coming up; your songs are outlined. The phone remembers which tab you were on.

### Extra screens (the video on a second TV or tablet)

One screen plays with sound and runs the room (the **main screen**). Any other device on the same Wi-Fi can show the same video, following the main screen: same song, same second, same "Up next".

- **On a TV or a tablet you won't use for adding songs:** open the **extra screen link**. Press **Room** on the main screen to see it; it looks like `http://192.168.43.1:8787/tv/1234` (short, so it is easy to type on a TV or car screen). Bookmark it on the TV. It opens straight into the video, without asking for a name.
- **Make the TV set the pace:** in **Room**, switch on **The extra screen (TV) sets the pace; this screen follows it**. The TV then plays on its own clock and the tablet's video catches up to it, so the TV never has to jump or wait. Choosing songs, pause, skip and restart still work from the tablet. If the TV stalls, the tablet just keeps going and comes back in line when the TV plays again. When a new song starts, the TV waits at the very beginning while the tablet gets through its own YouTube ad, then both start the song together (the TV never starts halfway).
- **On a singer's phone or tablet:** join the room as usual, then tap the gear (bottom left) and choose the small link **Show the video on this device**. The same gear lets a singer change **Your name**: type it and press **Save**. **Back to the room** returns to adding songs.
- An extra screen first asks you to press **Start with sound** or **Start without sound**. That press is what lets the browser play sound, so choosing it here works better than switching the sound on later (on a slow screen, changing the sound makes the video stall for a moment). Pick **with sound** on the screen that should be heard (usually only one screen should), and **without sound** on the others to avoid an echo. On a TV or car screen, use the remote or touch screen to press it.
- Tap the video to show the buttons (**Unmute** or **Mute**, **Full screen**, **Back to the room**); they hide again after a few seconds.
- The main screen shows how many extra screens are connected, for example "Room 1234 · 3 guests · 1 screen".

**Sound from the extra screen only (for example the car's speakers):** press **Start with sound** on the extra screen, and press **Sound: on** at the bottom of the main screen so it reads **Sound: off**. The main screen then plays silently and the extra screen has the sound. The main screen remembers this. Press it again to hear the main screen. Singers' phones never play sound.

Good to know: screens stay within about a quarter to half a second of each other, and each screen plays its own YouTube video, so ads can appear at different times; the extra screen catches up after an ad. If you make a new room code, the extra screen link changes too.

### Roles: users and admins

Everyone who joins is a **user**. You (the main screen) decide who is an **admin**.

| | User | Admin |
|---|---|---|
| Search and add songs | yes | yes |
| Player buttons (previous, play / pause, next, start again) | only while one of **their own songs** is playing | any time |
| Show words and scroll them on the screens | only while one of their own songs is playing | any time |
| Play any song from the queue now, play it next, remove it | no | yes |
| Save words to the playing song | no | yes |
| Make other people admins | no | yes |

- **Make someone an admin:** press the **People** button at the top (next to **Room …**) to open a small floating window you can drag anywhere. It shows everyone who joined, with their name, device, when they joined and how many songs they added. With more than eight people a **Find a name** box appears, and the list scrolls inside the window. A room holds up to 50 phones and screens at once. Tick **Admin** next to a name. **Remove** sends someone away, and they can't come back until you press **Make a new code**.
- **By scanning (in person):** on the person's phone, tap the gear and choose **Show my code to an admin**. On an admin phone, open **People** and press **Scan** (top right), take a photo of the code, then press **Yes, make admin**. The code works for two minutes and only once, and nobody is promoted until the admin confirms. The code is also a link, so an admin can use the ordinary camera app instead: opening the link asks the same question. (The live camera can't be used inside the page because the room address isn't a secure https address; taking a photo works everywhere.)
- An admin phone shows an **Admin** tag and a **People** tab, where they can make others admins too. A phone keeps its role when the page is reloaded or reopened, until the code changes or the helper is restarted.
- **Song limit:** **Songs a normal guest can have waiting at once** (in the tablet's Settings, and in an admin phone's Settings) stops one person from filling the queue. **0** means no limit, **1** means one song at a time, **2** means two, and so on. Only songs that haven't played yet count, and real admins are never limited (phones that are admins only because of **Make everyone an admin** are still limited). A guest who is over the limit is told to wait until one of their songs has played. (With shuffle on, "waiting" means the songs after the current one in the list.)
- **Make everyone an admin** is one switch for a relaxed party: every phone gets the admin powers, except making other people admins.
- Two people with the same name get "(2)" after the second name, so you can tell them apart. A song counts as someone's own by who added it (or by the name on it).
- Tap a song in the **Queue** tab on an admin phone to get **Play now**, **Play next** and **Remove**.
- An admin phone has a **Settings** button next to **Leave**. It opens **Room settings** (the room code at the bottom is a link: tap it to show the QR code others can scan to join): make everyone an admin (only a real admin can change this), sound from the main screen, the extra screen (TV) sets the pace, shuffle and repeat. The **People** tab also has **Remove** for normal guests (an admin can't remove another admin; only the tablet can).

### Words for songs that have no lyrics on screen

Some karaoke videos only have the music. A singer can put the words on the screens from their own phone:

1. On the phone (joined to the room), open the **Lyrics** tab and paste the words. Copy them from Google or any lyrics site.
2. Press **Show on the screens**. The words appear in a see-through black box over the whole video, centred, on the tablet and on every extra screen (TV, car).
3. **Scroll on the phone** and the tablet and TV scroll with it. Or press **Start scrolling** and the words move by themselves. Use the **Slower / Faster** slider to match the song, and drag the words with your finger any time to catch up. Scrolling carries on from where you leave it. The **Tight / Roomy** slider changes the space between lines and the **See-through / Solid** slider changes how dark the box is, on every screen, and **Bigger view** makes the words fill the phone's screen (press **Close** to come back).

The words go away when the song changes. Press **Remove them** to take them off earlier, or **Change the words** to fix a mistake. On the TV, tap the top edge and press **Words: on** to hide them there; on the tablet, press the **x** on the words. Any singer's phone can do this; the last phone to scroll is the one everyone follows. The helper needs to be up to date for this (run the update, then start it again).

### The three dots on a song

Every song in the playlist (and every search result) has a **⋮** button:

- **Play next:** the song plays right after the one now playing (a small **Next** tag shows on it). Press it on several songs and they play in the order you pressed. This is forgotten when the page is closed.
- **Add to current playlist** (search results): puts the song in the playlist you are looking at.
- **Add to playlist…:** choose one of your playlists, or **+ New playlist…**. A song already in that playlist is not added twice.
- **Add lyrics / Edit lyrics / Remove lyrics:** type or paste the words for this song. They are saved with the song, show a small **Lyrics** tag, and come up on the tablet and every extra screen by themselves whenever the song plays. They are also kept in **Save playlists to a file**.

A singer can also paste words on their phone (Lyrics tab) and press **Save to this song**, or the tablet's **Save to this song** button under the words. The speed, line spacing and darkness are saved too.

### Party setups

**A. Laptop plugged into the TV (HDMI)**

1. Start the helper on the laptop.
2. Open https://erictzh.github.io/KarokNow/ on the laptop and open the room.
3. Optional: press **Playlist in its own window**, keep the list on the laptop and put the video on the TV.
4. Singers join from their phones.

**B. TV browser + Android tablet as the helper (no cable)**

1. Turn on the tablet's hotspot and connect the TV and phones to it (or put everyone on the same home Wi-Fi).
2. On the tablet, start the helper. Note the address it shows, like `http://192.168.43.1:8787`.
3. On the TV's browser app, type **that address** (not the github.io link: a TV page opened from github.io can't talk to the tablet). Bookmark it.
4. With the TV remote, open **Settings**, switch on **Open a room** and **Make everyone an admin** (or make your phone an admin later). The TV remembers these.
5. Singers (and you, on the tablet) join from the QR code.
6. **Press Play once with the TV remote** at the start. TVs often won't play sound until someone presses something on the TV itself; after that, phones can play and skip.

TV browsers vary, and some older ones struggle with YouTube's player, so try one song before the party.

**C. One Android tablet does everything**

1. Start the helper on the tablet.
2. In Chrome on the tablet, open `http://localhost:8787`.
3. Open the room. Singers join from the QR code. Cast or mirror the tablet to the TV if you like.

**About playlists:** KarokNow keeps playlists separately for each address. Songs saved on the github.io link don't appear at `http://...:8787`. Move them with **Settings → Save playlists to a file** and **Open a saved file**.

## Install it as an app

- **Android (Chrome):** press **Install app** at the top, or **Add to Home screen** in Chrome's menu. KarokNow then also appears in the **Share** menu of the YouTube app.
- **Computer (Chrome or Edge):** press **Install app** at the top, or the install icon in the address bar.
- **iPhone or iPad (Safari):** tap **Share**, then **Add to Home Screen**.

## Back up your playlists

Your playlists are kept in the browser only. Clearing your browsing data deletes them.

- **Settings → Save playlists to a file** downloads them as `karoknow-playlists.json`.
- **Settings → Open a saved file** brings them back: choose **Add to my playlists** or **Replace all my playlists**.

Use the same file to move playlists to another device.

## Build number

The top bar (and the bottom of Settings) shows **build** and a short code. It changes whenever KarokNow is updated.

To make sure a device has the newest version, open **Settings** and, at the very bottom, press **Get the latest version**. It fetches every file fresh and reloads; your playlists and settings are kept. When a newer version is out, Settings says so next to that button.

## Problems and fixes

**"This page was opened from a file on your computer…"**
You opened the downloaded files. You don't need to: the download is only for the helper. Use https://erictzh.github.io/KarokNow/.

**"The helper didn't answer" (or "Looking for the helper…" and nothing happens)**
On a phone or tablet, Android freezes or stops Termux when it's in the background, so the helper stops answering even though the page still opens. Open Termux and check it says "KarokNow helper is running"; if not, type `karok`. To keep it alive: in Termux's notification tap **Acquire wakelock**; set Termux's battery use to **No restrictions**; in **Developer options** turn on **Disable child process restrictions** and turn off **Suspend execution for cached apps** (if your phone has them); and lock Termux in the recent apps screen. If Android still stops it, run the helper on a computer instead.

**"Couldn't reach the helper from this web page"**
You're on the github.io site, and browsers often stop a website from reaching a program on the same device (or ask permission first), even when the helper is running. Open KarokNow **from the helper** instead: `http://localhost:8787/apps/KarokNow/` on the device running the helper, or the address the helper printed (for example `http://10.253.85.134:8787`) on other devices. There it finds the helper by itself. Settings has an **Open KarokNow from the helper** button for this.

**"Couldn't find the helper"**
Make sure the helper's window (or Termux) is open and says it's running. On a computer, the address is `http://localhost:8787`. If the browser asked to reach devices on your network, allow it.

**The helper window says it's already running**
It's fine: close that window, one copy is enough.

**"This site can't be reached" or ERR_ADDRESS_UNREACHABLE on the screen or phones**
The address isn't one the device can reach. When a phone shares its hotspot, it also has a mobile-data address that other devices can't use. Look at the lines the helper prints when it starts: use the one marked **On your hotspot** (or **On your Wi-Fi** if everyone is on the same Wi-Fi). On the main screen, press **Room** and pick that network in the list, so the QR code uses it. The address can change each time the hotspot is turned on.

**Phones can't open the room's address**
Check they're on the same Wi-Fi or hotspot. Hotel, office and café Wi-Fi often stops devices from seeing each other; use a phone or tablet hotspot instead. On a computer, allow Node through the firewall on private networks.

**An extra screen (TV, car) says it can't reach the video page, or shows "The web page at https://erictzh.github.io/… might be temporarily down"**

The video itself plays inside a small page kept on erictzh.github.io, so the screen needs internet and must be able to open that address. On the screen's own browser, open `https://erictzh.github.io/KarokNow/` by hand. If that doesn't open either, the problem is the screen's network, not KarokNow: check that it really has internet (not only Wi-Fi), that its date and time are right (a wrong clock breaks secure pages), and that a router or DNS filter isn't blocking github.io. Switching the screen's DNS to 8.8.8.8 or 1.1.1.1, or trying another network such as a phone hotspot with data, often fixes it. Then press **Try again**.

**A song is skipped and marked ⚠**
Its uploader doesn't allow it to play on other sites, or it was removed. Find another karaoke version.

**Ads appear**
They come from YouTube inside the player; KarokNow can't skip or block them. YouTube Premium on the playing browser removes them.

**No sound on the TV until someone presses a button**
TVs and browsers block sound until someone presses something on that screen. Press Play once with the TV remote.

**Scanning the QR code shows text, or the room doesn't open**
The QR code opens a short web link that forwards the phone to the room, so the phone needs internet for a moment. If you're on a hotspot without data, switch on **Settings → Phones have no internet**; the QR code then holds the room's address directly (some camera apps show it as text: type the address shown under the code into the browser instead).

**Termux says "CANNOT LINK EXECUTABLE node: library … not found"**
Termux's other packages are older than its new Node.js. Type `pkg upgrade`, answer **y** (press Enter at any question about a configuration file), then run `bash KarokNow/karoknow-helper/setup-termux.sh` again.

**Search works on one device but not another (for example, on mobile data)**
On the device running the helper, stop it and type `node ~/KarokNow/karoknow-helper/check-search.mjs` (on a computer: `node check-search.mjs` in the karoknow-helper folder). It does one test search and says in plain words what went wrong. YouTube often refuses this kind of search on mobile data, where many people share one internet address; home Wi-Fi usually works. Meanwhile, singers can use **Manual search**.

**Some songs play on the main screen but not on the extra screen**
The extra screen now says which song and shows YouTube's error number, and the line at the bottom left explains it:
- **Error 150 or 101:** YouTube refuses to play that video in this page. Three causes:
  1. **The page's address.** YouTube refuses many videos in a page opened from a plain number address like `http://10.253.85.134:8787` (the same video plays from `localhost` or from erictzh.github.io). KarokNow works around this by showing the player from erictzh.github.io inside the page (see "Video player" below), so this should no longer happen on number addresses. If it still does, the extra screen's status line doesn't say "player via erictzh.github.io": reload it.
  2. **The uploader only allows the video on YouTube itself.** It fails everywhere, including on the main screen, where it's marked ⚠ and skipped. Choose another karaoke upload of the song.
  3. **It needs a viewer who is signed in and age-verified** (some age-restricted videos). Open youtube.com in that screen's browser and sign in.
- **Error 5:** that screen's browser can't play the video's format. Old car and TV browsers are the usual cause. Try another browser app, or another karaoke version of the song.
- **Error 100:** the video was removed or made private.

The extra screen keeps following, and plays the next song as soon as the main screen moves on.

**Ads on the extra screen**
Every screen plays its own copy of the video, so YouTube can show an ad on one screen and not on another (and an ad on the main screen doesn't hold up the others). On the extra screen, tap the **Skip ad** button in the video as usual. Only a strip along the top edge of the extra screen is used to bring back its Unmute / Full screen buttons; the rest of the video takes your taps. After an ad, the screen jumps forward by itself to catch up with the main screen. YouTube Premium on that screen's browser removes the ads.

**The extra screen pauses or stutters every few seconds**
Pressing **Mute** or **Unmute** on a slow screen can make its video load for a moment and fall behind; the screen waits a few seconds before catching up. To avoid it, choose **Start with sound** or **Start without sound** when the screen opens, and leave the sound alone after that.
The line at the bottom left shows how it's doing, for example "Following the main screen · muted · behind 0.3 s · jumps 1 · stalls 0". **Jumps** are how often this screen skipped to catch up with the main screen. **Stalls** are how often its own video stopped to load. Many stalls means the device or its connection can't keep up with the video: try a smaller window or another device, and check the main screen isn't pausing too. Many jumps is rare now: the screen learns how long it takes to restart and allows about a second of difference before jumping.

**Video player: "through erictzh.github.io"**
Settings (at the bottom) says how this page plays video. On a number address (`http://192.168.x.x:8787`, the helper's address) it plays through a small player page on erictzh.github.io, because YouTube refuses many videos there. That needs the device to reach erictzh.github.io (it needs the internet for YouTube anyway). The same page then runs the room, search and everything else as usual. If it causes trouble, press **Play directly instead** in Settings, or add `&direct=1` to the extra screen's address. On `localhost` and on the erictzh.github.io site, video plays directly.

**The extra screen (car, TV) is black**
The line at the bottom left says what it's doing: connecting, waiting for the main screen, waiting for a song, or loading YouTube's player. If it says YouTube's player didn't load, or the page itself looks broken, the browser on that screen is probably too old (car screens and older TVs often have a very old Chrome). Update the browser from the device's app store if you can, or try another browser app. The extra screen needs the same internet that YouTube needs: the screen must be on a network with internet (for example, your phone's hotspot).

**"Search resting"**
YouTube complained, so the helper pauses searching (15 minutes, then longer if it happens again). Use **Search on YouTube** or paste links meanwhile.

**The second window doesn't open**
Allow pop-ups for the site in your browser and try again.

## What KarokNow can't do

- Remove the singing from normal songs: use karaoke versions.
- Skip or block YouTube's ads.
- Download videos or sound.
- See which video is open in another tab: that's why you copy, paste, share or use the bookmark button.
