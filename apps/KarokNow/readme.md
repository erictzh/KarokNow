# KarokNow

Sing along to YouTube karaoke videos from a playlist you control.

KarokNow plays karaoke versions of songs (the singing already removed, the words on screen) through YouTube's own player. It doesn't change the sound, and it doesn't skip or block ads.

## Getting songs in

- **Paste links:** copy a YouTube video link and paste it into "Add songs". You can paste several at once.
- **Search on YouTube:** type a song and press the button. YouTube opens in a new tab with "karaoke" added to your search. Copy the link of the video you want and come back.
- **Copied links:** turn on "Offer to add copied links" in Settings. When you come back after copying a link, KarokNow offers to add it.
- **Bookmark button:** drag "+ KarokNow" from Settings to your bookmarks bar. On a YouTube video page, click it to add that song.
- **YouTube playlist:** on the YouTube playlist tab, paste a playlist link and press Load. Press "Copy into a local playlist" if you want to reorder or remove songs.
- **Share menu (Android):** install KarokNow (the "Install app" button at the top, or "Add to Home screen" in Chrome's menu). Then in the YouTube app, tap Share on a video and choose KarokNow.
- **Search inside KarokNow (optional):** in Settings, either paste a free YouTube API key, or run the KarokNow helper on your computer (no key needed; see `karoknow-helper/README.md`).

## Playing

Click a song to play it. Drag the ⋮⋮ handle to move a song, and press ✕ to remove one. Use Full screen for the TV.

**Two screens:** press **Playlist in its own window** at the top. The playlist opens in a second window you can drag to your other screen, and the first window shows only the video (put it on the TV and press Full screen). Everything you do in the playlist window controls the video, and both windows always show the same songs. Close the playlist window, or press **Bring the playlist back**, to go back to one window.

Videos whose owner doesn't allow playing on other sites are skipped and marked ⚠.

## Room: friends add songs from their phones

With the KarokNow helper running on your computer (see `karoknow-helper/README.md`):

1. In Settings, switch on **Open a room**. KarokNow makes a 4-digit room code.
2. Between songs, the video screen shows a QR code and the code. Press **Room** at the top to show them big at any time.
3. Friends connect to the same Wi-Fi (or your phone's hotspot), scan the QR code, type their name and the code, and add songs by searching or pasting a link.
4. Their songs go to the end of the playlist that's playing, with their name on them, so everyone can see whose turn is next.

Switch on **Let guests also pause and skip songs** if you want them to be able to. **Make a new code** sends everyone out (for example, when the party's over).

## Good to know

- KarokNow has to be opened from a web address (like GitHub Pages), not as a file on your computer, or YouTube won't play the videos.
- Your playlists are kept in this browser only. Use **Settings → Save playlists to a file** now and then as a backup.
