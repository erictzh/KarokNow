/* app.js: connects the parts. Playback control, the source switcher, adding songs,
   settings, export/import, clipboard check and ?add= links. */
(function () {
    "use strict";
    const KN = window.KN;
    const $ = (id) => document.getElementById(id);

    const UP_NEXT_MS = 3000;
    const SKIP_ERRORS = new Set([2, 5, 100, 101, 150]); // bad ID, HTML5 error, removed/private, embedding not allowed

    const state = KN.storage.load();
    const S = state.settings;
    const save = () => KN.storage.save(state);

    /* Two windows (for two screens): the normal window plays the video; a second
       window opened with ?view=playlist shows only the playlist and sends it commands.
       They talk over a BroadcastChannel; playlists stay in step through localStorage. */
    const IS_REMOTE = new URLSearchParams(location.search).get("view") === "playlist";
    const channel = "BroadcastChannel" in window ? new BroadcastChannel("karoknow") : null;
    const send = (m) => { if (channel) channel.postMessage(m); };
    let remoteStatus = { state: -1, upNext: null, at: 0 };  // in the playlist window: what the video window last said

    /* What is playing: the playlist it came from and the song's video ID. */
    let playing = { plId: null, songId: null };
    let upNextTimer = null;
    let upNext = null;      // { plId, id } while "Up next" shows

    /* ---- Small helpers ---- */
    let toastTimer = null;
    function toast(msg) {
        const t = $("kn-toast");
        t.textContent = msg;
        t.classList.add("is-on");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => t.classList.remove("is-on"), 3200);
    }
    function msg(el, text, warn) {
        el.textContent = text || "";
        el.classList.toggle("is-warn", !!warn);
    }
    function playingList() { return KN.playlist.find(playing.plId); }
    function playingSong() { return KN.playlist.byId(playingList(), playing.songId); }

    /* ---- Drawing ---- */
    function renderAll() {
        renderSource();
        renderPlaylistSelect();
        renderSongs();
        renderNow();
        renderModes();
    }

    /* The add area follows the open playlist: a local playlist gets the paste / search box (and a link to load a
       YouTube playlist); a YouTube playlist gets the loader with Load again / Copy into a local playlist. */
    let ytLoaderOpen = false;   // the "Load a YouTube playlist" box was opened on a local playlist
    function renderSource() {
        const cur = KN.playlist.current();
        const yt = !!cur && cur.source === "youtube";
        $("kn-add-local").hidden = yt;
        $("kn-add-youtube").hidden = !(yt || ytLoaderOpen);
        $("kn-yt-open").hidden = yt || ytLoaderOpen;
        $("kn-ytpl-reload").hidden = !yt;
        $("kn-ytpl-import").hidden = !yt;
        $("kn-ytpl-reload").disabled = !yt;
        $("kn-ytpl-import").disabled = !(yt && cur.songs.length);
        if (yt && !$("kn-ytpl-link").value) $("kn-ytpl-link").value = "https://www.youtube.com/playlist?list=" + cur.youtubePlaylistId;
    }

    /* The open playlist's name, on the Playlist tab (which is also the picker). */
    function renderPlaylistSelect() {
        const cur = KN.playlist.current();
        $("kn-tab-name").textContent = cur ? cur.name : "No playlist";
        $("kn-tab-list").title = "Playlist: " + (cur ? cur.name : "none") + ". Tap again to choose another one";
    }

    function renderSongs() {
        const view = KN.playlist.current();
        if (!view) {
            $("kn-songs").textContent = "";
            const li = document.createElement("li");
            li.className = "kn-empty-list";
            li.textContent = "No playlist yet. Choose + New playlist… in the playlist menu.";
            $("kn-songs").appendChild(li);
            $("kn-count").textContent = "";
            setTabCount(0);
            return;
        }
        closeRowMenu();
        KN.playlist.render($("kn-songs"), {
            currentId: playing.plId === view.id ? playing.songId : null,
            onPlay: (id) => playSong(view.id, id),
            onRemove: (id) => KN.playlist.removeSong(view, id),
            onReorder: (from, to) => KN.playlist.moveSong(view, from, to),
            onMenu: (song, btn) => openRowMenu({ song, plId: view.id }, btn),
            queued: nextQueue.filter((q) => q.plId === view.id).map((q) => q.id),
        });
        const bad = view.songs.filter((s) => s.status === "unplayable").length;
        setTabCount(view.songs.length);
        $("kn-count").textContent = view.songs.length
            ? view.songs.length + (view.songs.length === 1 ? " song" : " songs") + (bad ? ", " + bad + " can't be played" : "")
            : "";
    }

    /* ---- Phone layout: Add songs | Playlist tabs (the CSS shows them only on narrow screens) ---- */
    function setTabCount(n) {
        const el = $("kn-tab-count");
        const had = el.textContent;
        el.textContent = n ? String(n) : "";
        if (had !== el.textContent && had !== "") { el.classList.remove("is-bump"); void el.offsetWidth; el.classList.add("is-bump"); }
    }

    function showPanelTab(name, remember) {
        if (typeof closePop === "function") closePop();
        const list = name === "list";
        document.body.classList.toggle("kn-tab-list", list);
        document.body.classList.toggle("kn-tab-add", !list);
        $("kn-tab-add").setAttribute("aria-selected", String(!list));
        $("kn-tab-list").setAttribute("aria-selected", String(list));
        if (remember) { S.panelTab = name; save(); }
    }

    /* Two tabs on every screen (Settings can switch to "together"). Narrow screens always use tabs (CSS). */
    function applyPanelLayout() {
        document.body.classList.toggle("kn-tabs-on", S.panelLayout !== "side");
    }

    function initPanelTabs() {
        applyPanelLayout();
        $("kn-layout-select").value = S.panelLayout === "side" ? "side" : "tabs";
        $("kn-layout-select").addEventListener("change", (e) => { S.panelLayout = e.target.value; save(); applyPanelLayout(); });
        $("kn-tab-add").addEventListener("click", () => showPanelTab("add", true));
        $("kn-tab-list").addEventListener("click", onPlaylistTab);
        // Until the person chooses: Add songs when the playlist is empty, else the playlist.
        const cur = KN.playlist.current();
        showPanelTab(S.panelTab || (cur && cur.songs.length ? "list" : "add"), false);
    }

    function renderNow() {
        const s = playingSong();
        let label = s ? KN.playlist.songLabel(s) : "Nothing yet";
        if (IS_REMOTE && remoteStatus.upNext) label = "Up next: " + remoteStatus.upNext;
        else if (IS_REMOTE && !s && remoteStatus.idle) label = remoteStatus.idle;
        $("kn-now-title").textContent = label;
        const st = IS_REMOTE ? remoteStatus.state : KN.player.state();
        const isPlaying = st === KN.player.STATE.PLAYING || st === KN.player.STATE.BUFFERING;
        $("kn-play").innerHTML = isPlaying ? "&#10074;&#10074;" : "&#9654;";
        $("kn-play").title = isPlaying ? "Pause" : "Play";
        $("kn-play").setAttribute("aria-label", isPlaying ? "Pause" : "Play");
        if (!IS_REMOTE) sendStatus();
    }

    /* Video window -> playlist window: what is playing now. */
    function sendStatus() {
        const n = upNext && KN.playlist.byId(KN.playlist.find(upNext.plId), upNext.id);
        const idle = $("kn-empty").hidden ? null : $("kn-empty").querySelector(".kn-overlay-big").textContent;
        send({ t: "status", playing, state: KN.player.state(), upNext: n ? KN.playlist.songLabel(n) : null, idle });
        publishRoom();
    }

    function renderModes() {
        $("kn-shuffle").setAttribute("aria-pressed", String(!!S.shuffle));
        $("kn-repeat").textContent = "Repeat: " + { off: "off", one: "this song", all: "all" }[S.repeat];
        $("kn-repeat").classList.toggle("is-choice", S.repeat !== "off");
    }

    /* ---- Playback ---- */
    function showEmpty(big, small) {
        $("kn-empty").hidden = false;
        $("kn-empty").querySelector(".kn-overlay-big").textContent = big;
        $("kn-empty").querySelector(".kn-overlay-small").textContent = small || "";
    }

    function cancelUpNext() {
        clearTimeout(upNextTimer);
        upNextTimer = null;
        upNext = null;
        $("kn-upnext").hidden = true;
        if (!IS_REMOTE) sendStatus();
    }

    function playSong(plId, songId) {
        if (IS_REMOTE) return send({ t: "cmd", cmd: "play", plId, songId });
        cancelUpNext();
        const pl = KN.playlist.find(plId);
        const s = KN.playlist.byId(pl, songId);
        if (!s) return;
        playing = { plId, songId };
        nextQueue = nextQueue.filter((q) => q.id !== songId);
        KN.playlist.pushHistory(songId);
        $("kn-empty").hidden = true;
        KN.player.play(songId);
        showSavedLyrics(songId, plId);
        renderSongs();
        renderNow();
    }

    /* ---- Play next: songs lined up to come before the usual order (kept while this page stays open) ---- */
    let nextQueue = [];   // [{ plId, id }]
    function takeQueued() {
        while (nextQueue.length) {
            const q = nextQueue.shift();
            const pl = KN.playlist.find(q.plId);
            const s = pl && KN.playlist.byId(pl, q.id);
            if (s && s.status !== "unplayable") return { pl, s };
        }
        return null;
    }
    function queuedSongs() {
        return nextQueue.map((q) => KN.playlist.byId(KN.playlist.find(q.plId), q.id)).filter(Boolean);
    }
    function queueNext(plId, songId) {
        if (IS_REMOTE) return send({ t: "cmd", cmd: "playnext", plId, songId });
        const pl = KN.playlist.find(plId);
        const s = pl && KN.playlist.byId(pl, songId);
        if (!s) return;
        if (!playing.songId) { playSong(plId, songId); return; } // nothing is playing: just start it
        if (s.id === playing.songId) { toast("That song is playing now."); return; }
        nextQueue = nextQueue.filter((q) => q.id !== songId);
        nextQueue.push({ plId, id: songId });
        toast("\"" + KN.playlist.songLabel(s) + "\" plays next" + (nextQueue.length > 1 ? " (number " + nextQueue.length + " in line)." : "."));
        renderSongs();
        publishRoom();
    }

    function stopAtEnd() {
        cancelUpNext();
        KN.player.stop();
        playing = { plId: playing.plId, songId: null };
        sendSync();
        renderSongs();
        showEmpty("That's the end of the playlist", "Press play to start again, or pick a song.");
        renderNow();
    }

    /* auto: the song ended (or failed) by itself. */
    function goNext(auto) {
        let pl = playingList() || KN.playlist.current();
        const queued = takeQueued();
        if (!pl && !queued) return;
        let next;
        if (queued) { pl = queued.pl; next = queued.s; }
        else next = KN.playlist.nextSong(pl, playing.songId, auto);
        if (!next) return stopAtEnd();
        if (auto && !queued && next.id === playing.songId) { KN.player.restart(); return; }
        if (!auto) return playSong(pl.id, next.id);
        // Between songs: show "Up next" for a moment.
        $("kn-upnext-title").textContent = KN.playlist.songLabel(next);
        $("kn-upnext").hidden = false;
        clearTimeout(upNextTimer);
        upNext = { plId: pl.id, id: next.id };
        upNextTimer = setTimeout(() => playSong(pl.id, next.id), UP_NEXT_MS);
        sendStatus();
    }

    function goPrev() {
        const pl = playingList();
        if (!pl) return;
        const prev = KN.playlist.prevSong(pl, playing.songId);
        if (prev) playSong(pl.id, prev.id); else KN.player.restart();
    }

    function playFirst() {
        const view = KN.playlist.current();
        const first = view && view.songs.find((s) => s.status !== "unplayable");
        if (first) playSong(view.id, first.id); // (in the playlist window this sends a command)
        else toast("Add a song first.");
    }

    /* ---- Sound on this screen: off when another screen (the car) plays the sound ---- */
    function applySound() {
        if (S.mainMuted) KN.player.mute(); else KN.player.unmute();
    }
    function renderSound() {
        const b = $("kn-sound");
        b.textContent = S.mainMuted ? "Sound: off" : "Sound: on";
        b.setAttribute("aria-pressed", String(!!S.mainMuted));
        b.classList.toggle("is-choice", !!S.mainMuted);
    }
    KN.player.on("ready", () => { if (S.mainMuted) applySound(); });

    KN.player.on("state", (st) => {
        const P = KN.player.STATE;
        if (st === P.PLAYING) {
            const d = KN.player.videoData();
            const pl = playingList();
            if (pl && d && d.video_id === playing.songId) KN.playlist.learnTitle(pl, playing.songId, d);
        }
        if (st === P.ENDED) goNext(true);
        renderNow();
        sendSync();
    });

    KN.player.on("error", (code) => {
        const pl = playingList();
        const s = playingSong();
        if (!pl || !s) return;
        if (SKIP_ERRORS.has(code)) {
            KN.playlist.markUnplayable(pl, s.id);
            toast("Skipped \"" + KN.playlist.songLabel(s) + "\": it can't be played here.");
            setTimeout(() => goNext(true), 1200);
        } else {
            toast("YouTube couldn't play this song (error " + code + ").");
        }
    });

    function togglePlay() {
        const st = KN.player.state();
        const P = KN.player.STATE;
        if (upNext) { const n = upNext; cancelUpNext(); playSong(n.plId, n.id); }
        else if (st === P.PLAYING || st === P.BUFFERING) KN.player.pause();
        else if (playingSong() && (st === P.PAUSED || st === P.CUED)) KN.player.resume();
        else if (playingSong()) playSong(playing.plId, playing.songId);
        else playFirst();
    }
    function nextPressed() {
        if (upNext) { const n = upNext; cancelUpNext(); return playSong(n.plId, n.id); }
        if (playing.songId) goNext(false); else playFirst();
    }
    function restartPressed() { if (playing.songId) KN.player.restart(); }

    function wirePlayer() {
        renderSound();
        $("kn-sound").addEventListener("click", () => {
            S.mainMuted = !S.mainMuted;
            save();
            applySound();
            renderSound();
            toast(S.mainMuted ? "This screen is silent now. Press Start with sound on the screen that should be heard." : "Sound is on for this screen.");
        });
        // In the playlist window the buttons send commands to the video window.
        const act = (cmd, here) => () => (IS_REMOTE ? send({ t: "cmd", cmd }) : here());
        $("kn-play").addEventListener("click", act("toggle", togglePlay));
        $("kn-next").addEventListener("click", act("next", nextPressed));
        $("kn-prev").addEventListener("click", act("prev", goPrev));
        $("kn-restart").addEventListener("click", act("restart", restartPressed));
        $("kn-shuffle").addEventListener("click", () => { S.shuffle = !S.shuffle; save(); renderModes(); });
        $("kn-repeat").addEventListener("click", () => {
            S.repeat = { off: "all", all: "one", one: "off" }[S.repeat] || "off";
            save();
            renderModes();
        });
        $("kn-fullscreen").addEventListener("click", () => {
            const el = $("kn-stage");
            if (document.fullscreenElement || document.webkitFullscreenElement) {
                (document.exitFullscreen || document.webkitExitFullscreen).call(document);
            } else {
                const req = el.requestFullscreen || el.webkitRequestFullscreen;
                if (req) req.call(el); else toast("This browser can't go full screen here.");
            }
        });
    }

    /* ---- Playlists: the picker (the Playlist tab), the ... menu and the YouTube loader ---- */
    let popKind = null;        // "picker" | "more" | null
    let deleteArmed = null;

    function isTabbed() { return document.body.classList.contains("kn-stacked") || document.body.classList.contains("kn-tabs-on"); }

    function closePop() {
        popKind = null;
        deleteArmed = null;
        const pop = $("kn-pop");
        pop.hidden = true;
        pop.textContent = "";
        $("kn-tab-list").setAttribute("aria-expanded", "false");
        $("kn-pl-more").setAttribute("aria-expanded", "false");
    }
    function popTitle(pop, text) { const d = document.createElement("div"); d.className = "kn-pop-title"; d.textContent = text; pop.appendChild(d); }
    function popLine(pop) { const d = document.createElement("div"); d.className = "kn-pop-line"; pop.appendChild(d); }
    function popItem(pop, label, onClick, opts) {
        opts = opts || {};
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "menuitem");
        b.className = "kn-pop-item" + (opts.current ? " is-current" : "") + (opts.danger ? " is-danger" : "");
        const t = document.createElement("span");
        t.className = "kn-pop-label";
        t.textContent = label;
        b.appendChild(t);
        if (opts.note) { const n = document.createElement("span"); n.className = "kn-pop-note"; n.textContent = opts.note; b.appendChild(n); }
        b.addEventListener("click", (e) => { e.stopPropagation(); onClick(b); });
        pop.appendChild(b);
        return b;
    }

    function choosePlaylist(id) {
        closePop();
        S.currentPlaylistId = id;
        ytLoaderOpen = false;
        save();
        $("kn-ytpl-link").value = "";
        renderAll();
    }
    function newPlaylist() {
        const name = prompt("Name of the new playlist:", "New playlist");
        if (name === null) return;
        ytLoaderOpen = false;
        KN.playlist.create(name.trim() || "New playlist", "local");
    }
    function renamePlaylist() {
        const pl = KN.playlist.current();
        if (!pl) return;
        const name = prompt("New name:", pl.name);
        if (name !== null) KN.playlist.rename(pl, name);
    }
    function deletePlaylist(pl) {
        if (playing.plId === pl.id) { KN.player.stop(); playing = { plId: null, songId: null }; showEmpty("", ""); }
        KN.playlist.remove(pl);
        toast("Deleted \"" + pl.name + "\".");
    }
    /* Opens the "Load a YouTube playlist" box (on the Add songs tab), optionally with a link already in it. */
    function openYtLoader(link) {
        ytLoaderOpen = true;
        renderSource();
        showPanelTab("add", false);
        const el = $("kn-ytpl-link");
        if (link) el.value = link;
        setTimeout(() => el.focus(), 50);
    }

    function openPicker(pop) {
        const cur = KN.playlist.current();
        const groups = [["local", "My playlists"], ["youtube", "YouTube playlists"]];
        for (const g of groups) {
            const lists = state.playlists.filter((p) => p.source === g[0]);
            if (!lists.length) continue;
            popTitle(pop, g[1]);
            for (const p of lists) popItem(pop, p.name, () => choosePlaylist(p.id), { current: !!cur && cur.id === p.id, note: String(p.songs.length) });
        }
        popLine(pop);
        popItem(pop, "+ New playlist…", () => { closePop(); newPlaylist(); });
        popItem(pop, "+ Load a YouTube playlist…", () => { closePop(); openYtLoader(); });
    }
    function openMore(pop) {
        const cur = KN.playlist.current();
        if (!cur) return;
        if (cur.source === "youtube") {
            popItem(pop, "Load again from YouTube", () => { closePop(); $("kn-ytpl-reload").click(); });
            popItem(pop, "Copy into a local playlist", () => { closePop(); $("kn-ytpl-import").click(); });
        }
        popItem(pop, "Rename…", () => { closePop(); renamePlaylist(); });
        // Deleting asks for a second tap on the same item.
        popItem(pop, "Delete this playlist", (b) => {
            if (deleteArmed !== cur.id) {
                deleteArmed = cur.id;
                b.firstChild.textContent = "Tap again to delete \"" + cur.name + "\"";
                b.classList.add("is-armed");
                return;
            }
            closePop();
            deletePlaylist(cur);
        }, { danger: true });
    }
    function togglePop(kind) {
        if (popKind === kind) return closePop();
        closePop();
        popKind = kind;
        const pop = $("kn-pop");
        pop.textContent = "";
        if (kind === "picker") openPicker(pop); else openMore(pop);
        pop.hidden = false;
        $(kind === "picker" ? "kn-tab-list" : "kn-pl-more").setAttribute("aria-expanded", "true");
        const first = pop.querySelector(".kn-pop-item");
        if (first) first.focus();
    }
    /* The Playlist tab: the first tap opens the tab, a tap while it is open chooses another playlist. */
    function onPlaylistTab() {
        if (isTabbed() && !document.body.classList.contains("kn-tab-list")) { closePop(); showPanelTab("list", true); return; }
        togglePop("picker");
    }

    function wirePlaylists() {
        $("kn-pl-more").addEventListener("click", () => togglePop("more"));
        $("kn-yt-open").addEventListener("click", () => openYtLoader());
        document.addEventListener("pointerdown", (e) => { if (popKind && !$("kn-tabs-wrap").contains(e.target)) closePop(); });
        document.addEventListener("keydown", (e) => {
            if (e.key !== "Escape" || !popKind) return;
            const k = popKind;
            closePop();
            $(k === "picker" ? "kn-tab-list" : "kn-pl-more").focus();
        });

        // YouTube playlist source
        const ytMsg = $("kn-ytpl-msg");
        const ytDefault = ytMsg.textContent;
        async function loadYt(listId, existing) {
            msg(ytMsg, "Loading the playlist from YouTube…");
            $("kn-ytpl-load").disabled = true;
            try {
                const pl = await KN.playlist.loadYouTube(listId, existing);
                ytLoaderOpen = false;
                renderAll();
                showPanelTab("list", false);
                msg(ytMsg, "Loaded " + pl.songs.length + " songs. " + ytDefault);
            } catch (e) {
                msg(ytMsg, e.message, true);
            } finally {
                $("kn-ytpl-load").disabled = false;
            }
        }
        const doLoad = () => {
            const id = KN.sources.playlistIdFrom($("kn-ytpl-link").value);
            if (!id) return msg(ytMsg, "That doesn't look like a YouTube playlist link. It should contain \"list=\".", true);
            loadYt(id, null);
        };
        $("kn-ytpl-load").addEventListener("click", doLoad);
        $("kn-ytpl-link").addEventListener("keydown", (e) => { if (e.key === "Enter") doLoad(); });
        $("kn-ytpl-reload").addEventListener("click", () => {
            const pl = KN.playlist.current();
            if (pl && pl.source === "youtube") loadYt(pl.youtubePlaylistId, pl);
        });
        $("kn-ytpl-import").addEventListener("click", () => {
            const pl = KN.playlist.current();
            if (!pl || pl.source !== "youtube") return;
            const copy = KN.playlist.importToLocal(pl);
            showPanelTab("list", false);
            toast("Copied into \"" + copy.name + "\". You can now reorder and remove songs.");
        });
    }

    /* ---- Adding songs ---- */
    function addIds(ids, where) {
        const pl = where || KN.playlist.localTarget();
        const res = KN.playlist.addSongs(pl, ids);
        if (KN.playlist.current() !== pl) {
            S.currentPlaylistId = pl.id;
            save();
            renderAll();
        }
        return { pl, ...res };
    }

    function describeAdd(res) {
        const parts = [];
        if (res.added.length) parts.push("Added " + res.added.length + (res.added.length === 1 ? " song" : " songs") + " to \"" + res.pl.name + "\".");
        if (res.dupes.length) parts.push(res.dupes.length === 1 ? "1 was already in the list." : res.dupes.length + " were already in the list.");
        return parts.join(" ");
    }

    function wireAdding() {
        const addMsg = $("kn-add-msg");
        const doPaste = () => {
            const text = $("kn-paste").value;
            const ids = KN.sources.videoIdsFrom(text);
            if (!ids.length) {
                if (KN.sources.playlistIdFrom(text)) return msg(addMsg, "That's a playlist link. Use the YouTube playlist tab above to load it.", true);
                return msg(addMsg, text.trim() ? "That doesn't look like a YouTube video link." : "Paste a YouTube link first.", true);
            }
            const res = addIds(ids, KN.playlist.current() && KN.playlist.current().source === "local" ? KN.playlist.current() : null);
            msg(addMsg, describeAdd(res), !res.added.length);
            if (res.added.length) $("kn-paste").value = "";
        };
        $("kn-paste-add").addEventListener("click", doPaste);
        $("kn-paste").addEventListener("keydown", (e) => { if (e.key === "Enter") doPaste(); });

        // Search: on YouTube in a new tab, or inside the app with an API key.
        $("kn-search-yt").addEventListener("click", () => {
            const q = $("kn-search").value.trim();
            if (!q) return msg($("kn-search-msg"), "Type a song or singer first.", true);
            msg($("kn-search-msg"), "Copy the link of the video you want, then come back and paste it above.");
            window.open(KN.search.youtubeResultsUrl(q, S), "_blank", "noopener");
        });
        $("kn-search-in-app").addEventListener("click", runSearch);
        $("kn-search").addEventListener("keydown", (e) => {
            if (e.key !== "Enter") return;
            if (S.searchMode !== "off") runSearch(); else $("kn-search-yt").click();
        });
        setInterval(renderSearchButton, 1000);
    }

    /* The Search button counts down while the helper asks us to wait. */
    function renderSearchButton() {
        const b = $("kn-search-in-app");
        if (S.searchMode === "off") return;
        const w = KN.search.waitInfo(S);
        if (searching) { b.textContent = "Searching…"; b.disabled = true; return; }
        if (!w.seconds) { b.textContent = "Search"; b.disabled = false; return; }
        b.disabled = true;
        b.textContent = w.paused ? "Search resting (" + clock(w.seconds) + ")" : "Search (" + w.seconds + ")";
    }
    function clock(sec) {
        if (sec < 60) return sec + "s";
        const m = Math.floor(sec / 60), h = Math.floor(m / 60);
        return h ? h + "h " + (m % 60) + "m" : m + "m";
    }

    let searching = false;
    async function runSearch() {
        const q = $("kn-search").value.trim();
        const m = $("kn-search-msg");
        if (!q) return msg(m, "Type a song or singer first.", true);
        if (searching) return;
        searching = true;
        renderSearchButton();
        msg(m, "Searching…");
        try {
            const results = await KN.search.search(q, S);
            showResults(results);
            msg(m, results.length ? "Tap a song to add it." : "Nothing found. Try other words, or Search on YouTube.");
        } catch (e) {
            showResults([]);
            msg(m, e.message, true);
        } finally {
            searching = false;
            renderSearchButton();
        }
    }

    function showResults(results) {
        const box = $("kn-results");
        box.textContent = "";
        for (const r of results) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "kn-result";
            const img = document.createElement("img");
            img.src = KN.sources.thumbUrl(r.id);
            img.alt = "";
            img.loading = "lazy";
            img.onerror = () => { img.style.visibility = "hidden"; };
            const text = document.createElement("div");
            text.className = "kn-song-text";
            const t = document.createElement("div");
            t.className = "kn-song-title";
            t.textContent = r.title;
            const c = document.createElement("div");
            c.className = "kn-song-channel";
            c.textContent = [r.channel, r.length].filter(Boolean).join(" · ");
            text.append(t, c);
            b.append(img, text);
            b.addEventListener("click", () => {
                const pl = KN.playlist.current() && KN.playlist.current().source === "local" ? KN.playlist.current() : null;
                const target = pl || KN.playlist.localTarget();
                const res = KN.playlist.addSongs(target, [r.id], { [r.id]: r });
                msg($("kn-add-msg"), describeAdd({ pl: target, ...res }), !res.added.length);
                if (res.added.length) b.disabled = true;
            });
            const row = document.createElement("div");
            row.className = "kn-result-row";
            const m = document.createElement("button");
            m.type = "button";
            m.className = "kn-song-more";
            m.textContent = "\u22EE";
            m.title = "More: play next, add to a playlist";
            m.setAttribute("aria-haspopup", "menu");
            m.setAttribute("aria-label", "More for " + r.title);
            m.addEventListener("click", () => openRowMenu({ song: { id: r.id, title: r.title, channel: r.channel }, fromSearch: true }, m));
            row.append(b, m);
            box.appendChild(row);
        }
    }

    /* ---- Clipboard check ---- */
    let lastOffered = null;
    let clipOfferId = null;

    async function checkClipboard() {
        if (!S.clipboardCheck || document.visibilityState !== "visible") return;
        const text = await KN.sources.readClipboard();
        const id = KN.sources.videoIdFrom(text);
        if (!id || id === lastOffered) return;
        const target = KN.playlist.localTarget();
        if (target.songs.some((s) => s.id === id)) return;
        lastOffered = id;
        clipOfferId = id;
        $("kn-clip-text").textContent = "Add the song you copied?";
        $("kn-clip").hidden = false;
        const open = KN.playlist.current();
        if (open && open.source !== "local") { S.currentPlaylistId = KN.playlist.localTarget().id; save(); renderAll(); }
        showPanelTab("add", false); // so the offer can be seen
        const info = await KN.sources.lookup(id);
        if (clipOfferId === id && info.title) $("kn-clip-text").textContent = "Add \"" + info.title + "\"?";
    }

    function wireClipboard() {
        window.addEventListener("focus", () => setTimeout(checkClipboard, 150));
        document.addEventListener("visibilitychange", () => setTimeout(checkClipboard, 150));
        $("kn-clip-add").addEventListener("click", () => {
            if (!clipOfferId) return;
            const res = addIds([clipOfferId]);
            msg($("kn-add-msg"), describeAdd(res));
            clipOfferId = null;
            $("kn-clip").hidden = true;
        });
        $("kn-clip-no").addEventListener("click", () => { clipOfferId = null; $("kn-clip").hidden = true; });
    }

    async function renderClipStatus() {
        const st = await KN.sources.clipboardPermission();
        const el = $("kn-clip-status");
        if (!S.clipboardCheck) return msg(el, "");
        if (st === "denied") msg(el, "The browser blocked reading the clipboard. Allow it in the site settings, or paste links by hand.", true);
        else if (st === "unsupported") msg(el, "This browser may only let KarokNow read the clipboard right after a tap, so the offer may not appear. Pasting always works.");
        else msg(el, "");
    }

    /* ---- Settings ---- */
    function openSettings() {
        $("kn-overlay").hidden = false;
        $("kn-settings").hidden = false;
        document.querySelectorAll('input[name="kn-search-mode"]').forEach((r) => { r.checked = r.value === S.searchMode; });
        $("kn-api-key").value = S.apiKey || "";
        $("kn-api-key").disabled = S.searchMode !== "api";
        $("kn-helper-url").value = S.helperUrl || "";
        $("kn-helper-url").placeholder = KN.search.helperAddress({ helperUrl: "" });
        $("kn-helper-url").disabled = S.searchMode !== "helper";
        $("kn-helper-check").disabled = S.searchMode !== "helper";
        msg($("kn-helper-status"), "");
        if (S.searchMode === "helper") checkHelperNow();
        $("kn-add-karaoke").checked = !!S.addKaraokeToSearch;
        $("kn-clip-toggle").checked = !!S.clipboardCheck;
        $("kn-import-choice").hidden = true;
        msg($("kn-import-msg"), "");
        renderClipStatus();
        $("kn-settings-close").focus();
    }
    function closeSettings() {
        $("kn-overlay").hidden = true;
        $("kn-settings").hidden = true;
        $("kn-settings-btn").focus();
    }
    function applySearchMode() {
        $("kn-search-in-app").hidden = S.searchMode === "off";
        if (S.searchMode === "off") $("kn-results").textContent = "";
        renderSearchButton();
    }

    /* "Start the helper": a web page can't start programs, so each device has its own way.
       Windows: a karoknow-helper:// link (after setup-windows.cmd once). Others: say what to tap.
       Then watch for the helper for a minute. */
    let helperWatch = null;
    function startHelper(el) {
        const ua = navigator.userAgent;
        let text;
        if (/Windows/i.test(ua)) {
            const a = document.createElement("a");
            a.href = "karoknow-helper://start";
            a.click();
            text = "Starting the helper… If no window opens, run setup-windows.cmd once (in the karoknow-helper folder), or double-click start-helper.cmd there.";
        } else if (/Android/i.test(ua)) {
            text = "Android can't start it from here. Tap the KarokNow-helper button on your home screen (set up once with setup-termux.sh), then come back. Waiting for it…";
        } else if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(ua) && navigator.maxTouchPoints > 1)) {
            return msg(el, "The helper can't run on an iPhone or iPad. Run it on a computer or an Android device on the same Wi-Fi, and put its address in the box above.", true);
        } else if (/Mac/i.test(ua)) {
            text = "Double-click start-helper.command in the karoknow-helper folder. Waiting for it…";
        } else {
            text = "Run start-helper.command in the karoknow-helper folder. Waiting for it…";
        }
        msg(el, text);
        clearInterval(helperWatch);
        const until = Date.now() + 60000;
        helperWatch = setInterval(async () => {
            if (await KN.search.checkHelper(S)) {
                clearInterval(helperWatch);
                msg(el, "The helper is running.");
                if (S.searchMode === "helper") checkHelperNow();
                if (KN.room.status.open && !KN.room.status.connected) openRoom(false);
            } else if (Date.now() > until) {
                clearInterval(helperWatch);
                msg(el, "Still can't find the helper. See karoknow-helper/README.md for how to start it.", true);
            }
        }, 2000);
    }

    async function checkHelperNow() {
        const el = $("kn-helper-status");
        msg(el, "Looking for the helper… (up to 4 seconds)");
        const ok = await KN.search.checkHelper(S);
        const link = $("kn-helper-open");
        link.hidden = true;
        if (ok) return msg(el, "Found the helper at " + KN.search.helperAddress(S) + ".");
        if (KN.search.helperProblem === "silent") {
            msg(el, "The helper didn't answer. It may have been stopped or frozen by Android. Open Termux: if it doesn't say \"KarokNow helper is running\", type karok. Keep Termux's wakelock on and its battery use unrestricted (see the manual).", true);
        } else if (location.protocol === "https:") {
            // On the published site, browsers often block (or ask permission for) a page reaching a program on this device,
            // so the reliable way is to open KarokNow from the helper itself.
            const addr = KN.search.helperAddress(S);
            msg(el, "Couldn't reach the helper from this web page. Browsers often block that, even when the helper is running. Open KarokNow from the helper instead: it finds the helper by itself there. (If the helper isn't running yet, start it first.)", true);
            link.href = addr + "/apps/KarokNow/";
            link.textContent = "Open KarokNow from the helper";
            link.hidden = false;
        } else {
            msg(el, "Couldn't find the helper at " + KN.search.helperAddress(S) + ". Start it on your computer (see the readme), then press Check.", true);
        }
    }

    let pendingImport = null;
    function wireSettings() {
        $("kn-settings-btn").addEventListener("click", () => { openSettings(); checkForUpdate(); });
        $("kn-deep-refresh").addEventListener("click", deepRefresh);
        $("kn-settings-close").addEventListener("click", closeSettings);
        $("kn-overlay").addEventListener("click", closeSettings);
        document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("kn-settings").hidden) closeSettings(); });

        document.querySelectorAll('input[name="kn-search-mode"]').forEach((r) =>
            r.addEventListener("change", () => {
                S.searchMode = r.value;
                $("kn-api-key").disabled = S.searchMode !== "api";
                $("kn-helper-url").disabled = S.searchMode !== "helper";
                $("kn-helper-check").disabled = S.searchMode !== "helper";
                msg($("kn-helper-status"), "");
                if (S.searchMode === "helper") checkHelperNow();
                save();
                applySearchMode();
            })
        );
        $("kn-api-key").addEventListener("input", (e) => { S.apiKey = e.target.value.trim(); save(); });
        $("kn-helper-url").addEventListener("change", (e) => { S.helperUrl = e.target.value.trim(); save(); checkHelperNow(); });
        $("kn-helper-check").addEventListener("click", checkHelperNow);
        $("kn-helper-start").addEventListener("click", () => startHelper($("kn-helper-status")));
        $("kn-room-start").addEventListener("click", () => startHelper($("kn-room-status")));
        $("kn-add-karaoke").addEventListener("change", (e) => { S.addKaraokeToSearch = e.target.checked; save(); });
        $("kn-clip-toggle").addEventListener("change", async (e) => {
            S.clipboardCheck = e.target.checked;
            save();
            if (S.clipboardCheck) await KN.sources.readClipboard(); // asks for permission now, while there is a click
            renderClipStatus();
        });

        // Bookmarklet: points at this page's address.
        const appUrl = location.origin + location.pathname;
        $("kn-bookmarklet").href = KN.sources.bookmarkletHref(appUrl);
        $("kn-bookmarklet").addEventListener("click", (e) => { e.preventDefault(); toast("Drag this button to your bookmarks bar instead of clicking it."); });

        // Export / import
        $("kn-export").addEventListener("click", () => KN.storage.exportFile(state));
        $("kn-import").addEventListener("click", () => $("kn-import-file").click());
        $("kn-import-file").addEventListener("change", async (e) => {
            const file = e.target.files[0];
            e.target.value = "";
            if (!file) return;
            try {
                pendingImport = KN.storage.parseImport(await file.text());
                const n = pendingImport.length;
                const songs = pendingImport.reduce((a, p) => a + p.songs.length, 0);
                $("kn-import-text").textContent = "This file has " + n + (n === 1 ? " playlist" : " playlists") + " with " + songs + " songs.";
                $("kn-import-choice").hidden = false;
                $("kn-import-replace").textContent = "Replace all my playlists";
                msg($("kn-import-msg"), "");
            } catch (err) {
                pendingImport = null;
                $("kn-import-choice").hidden = true;
                msg($("kn-import-msg"), err.message, true);
            }
        });
        $("kn-import-merge").addEventListener("click", () => {
            if (!pendingImport) return;
            const r = KN.storage.mergePlaylists(state.playlists, pendingImport);
            state.playlists = r.playlists;
            finishImport("Added " + r.added + " new playlists and " + r.songsAdded + " songs to existing ones.");
        });
        $("kn-import-replace").addEventListener("click", () => {
            if (!pendingImport) return;
            const b = $("kn-import-replace");
            if (b.textContent !== "Click again to replace") { b.textContent = "Click again to replace"; return; }
            state.playlists = pendingImport;
            finishImport("Your playlists were replaced with the ones in the file.");
        });
    }

    function finishImport(text) {
        pendingImport = null;
        $("kn-import-choice").hidden = true;
        KN.playlist.init(state, onStateChange);
        if (!KN.playlist.find(playing.plId)) playing = { plId: null, songId: null };
        save();
        renderAll();
        msg($("kn-import-msg"), text);
    }

    function onStateChange() {
        renderPlaylistSelect();
        renderSongs();
        renderSource();
        renderNow();
        publishRoom();
    }

    /* ---- Install as an app (adds it to the Android Share menu too) ---- */
    function wireInstall() {
        if (location.protocol.startsWith("http") && "serviceWorker" in navigator) {
            navigator.serviceWorker.register("sw.js").catch(() => {});
        }
        let promptEvent = null;
        window.addEventListener("beforeinstallprompt", (e) => {
            e.preventDefault();
            promptEvent = e;
            $("kn-install").hidden = false;
        });
        window.addEventListener("appinstalled", () => { $("kn-install").hidden = true; toast("KarokNow is installed. It now shows in the Share menu."); });
        $("kn-install").addEventListener("click", async () => {
            if (!promptEvent) return;
            promptEvent.prompt();
            await promptEvent.userChoice.catch(() => {});
            promptEvent = null;
            $("kn-install").hidden = true;
        });
    }

    /* ---- Two windows ---- */
    let lastRemoteAt = 0;
    let popped = false;

    function setPopped(on) {
        popped = on;
        document.body.classList.toggle("kn-popped", on);
        $("kn-popout").textContent = on ? "Bring the playlist back" : "Playlist in its own window";
        KN.layout.apply();
    }

    /* Reload playlists and settings after the other window saved them. */
    function reloadFromStorage() {
        const fresh = KN.storage.load();
        state.playlists = fresh.playlists;
        Object.assign(S, fresh.settings);
        KN.playlist.init(state, onStateChange);
        if (!IS_REMOTE) KN.layout.apply();
        renderAll();
        applySearchMode();
    }

    function wireWindows() {
        window.addEventListener("storage", (e) => { if (e.key === "karoknow:v1") reloadFromStorage(); });
        if (!channel) { $("kn-popout").hidden = true; return; }

        if (IS_REMOTE) {
            document.body.classList.add("kn-remote");
            document.title = "KarokNow playlist";
            channel.onmessage = (e) => {
                const m = e.data || {};
                if (m.t === "status") {
                    const changed = !remoteStatus.at || m.playing.songId !== playing.songId || m.playing.plId !== playing.plId;
                    playing = m.playing;
                    remoteStatus = { state: m.state, upNext: m.upNext, idle: m.idle, at: Date.now() };
                    if (changed) renderSongs();
                    renderNow();
                    $("kn-file-warning").hidden = true;
                } else if (m.t === "main-up") {
                    send({ t: "hello" });
                } else if (m.t === "close-remote") {
                    detached = true;
                    window.close();
                    // A window KarokNow didn't open can't close itself: stop controlling and say so.
                    $("kn-file-warning").textContent = "The playlist is back in the video window. You can close this window.";
                    $("kn-file-warning").hidden = false;
                }
            };
            let detached = false;
            send({ t: "hello" });
            setInterval(() => {
                if (detached) return;
                send({ t: "ping" });
                // No word from the video window for a while: offer to open it.
                const gone = Date.now() - remoteStatus.at > 6000;
                if (gone && $("kn-file-warning").hidden) {
                    $("kn-file-warning").innerHTML = "The video window isn't open. <button type=\"button\" id=\"kn-open-main\">Open the video window</button>";
                    $("kn-file-warning").hidden = false;
                    $("kn-open-main").addEventListener("click", () => window.open(location.pathname, "karoknow"));
                }
            }, 2000);
            window.addEventListener("pagehide", () => send({ t: "bye" }));
            return;
        }

        // The video window
        channel.onmessage = (e) => {
            const m = e.data || {};
            if (m.t === "hello" || m.t === "ping") {
                lastRemoteAt = Date.now();
                if (!popped) setPopped(true);
                if (m.t === "hello") sendStatus();
            } else if (m.t === "bye") {
                setPopped(false);
            } else if (m.t === "cmd") {
                if (m.cmd === "play") playSong(m.plId, m.songId);
                else if (m.cmd === "playnext") queueNext(m.plId, m.songId);
                else if (m.cmd === "toggle") togglePlay();
                else if (m.cmd === "next") nextPressed();
                else if (m.cmd === "prev") goPrev();
                else if (m.cmd === "restart") restartPressed();
            }
        };
        send({ t: "main-up" });
        setInterval(() => {
            if (!popped) return;
            if (Date.now() - lastRemoteAt > 6000) setPopped(false); // the playlist window was closed
            else sendStatus();
        }, 2000);
        $("kn-popout").addEventListener("click", () => {
            if (popped) { send({ t: "close-remote" }); setPopped(false); return; }
            const w = window.open(location.pathname + "?view=playlist", "karoknow-playlist", "popup=yes,width=520,height=860");
            if (!w) toast("The browser blocked the new window. Allow pop-ups for this site and try again.");
        });
    }

    /* ---- Room: guests add songs from their phones ---- */
    /* The playlist guests' songs go into: the one playing if it is a local one,
       otherwise the open local playlist. */
    function roomList() {
        const pl = playingList();
        return pl && pl.source === "local" ? pl : KN.playlist.localTarget();
    }

    /* How many songs of this guest are waiting to play in the list guests add to (by who added them, or the name on the song). */
    function pendingOf(pid, name) {
        const pl = roomList();
        const now = playingSong();
        const i = now ? pl.songs.indexOf(now) : -1;
        const n = String(name || "").toLowerCase();
        return pl.songs.slice(i + 1).filter((s) => s.status !== "unplayable" && ((pid && s.ownerPid === pid) || (n && s.by && s.by.toLowerCase() === n))).length;
    }

    function roomSnapshot() {
        const pl = playingList() || KN.playlist.current() || state.playlists[0];
        const now = playingSong();
        const st = KN.player.state();
        const i = now ? pl.songs.indexOf(now) : -1;
        const lined = queuedSongs();
        const upcoming = lined.concat(pl.songs.slice(i + 1).filter((x) => x.status !== "unplayable" && lined.indexOf(x) < 0));
        const n = upNext && KN.playlist.byId(KN.playlist.find(upNext.plId), upNext.id);
        return {
            now: now ? { id: now.id, title: now.title || "", channel: now.channel || "", by: now.by || "", ownerPid: now.ownerPid || "" } : null,
            playing: st === KN.player.STATE.PLAYING || st === KN.player.STATE.BUFFERING,
            upNextSoon: n ? KN.playlist.songLabel(n) : null,
            idle: $("kn-empty").hidden ? null : $("kn-empty").querySelector(".kn-overlay-big").textContent,
            queue: upcoming.slice(0, 25).map((x) => ({ id: x.id, title: x.title || "", by: x.by || "" })),
            queueMore: Math.max(0, upcoming.length - 25),
            playlist: pl.name,
            shuffle: !!S.shuffle,
            guestControls: !!S.roomGuestControls,
            settings: { pace: !!S.roomScreenPace, muted: !!S.mainMuted, repeat: S.repeat || "off", directQr: !!S.roomDirectQr, songLimit: S.roomSongLimit || 0 },
        };
    }

    function publishRoom() {
        if (IS_REMOTE || !KN.room.status.open) return;
        KN.room.publish(roomSnapshot());
    }

    /* Extra screens follow this one: tell them the song, the second and whether it plays. */
    function sendSync() {
        if (IS_REMOTE || !KN.room.status.open || !KN.room.status.connected) return;
        const st = KN.player.state();
        const P = KN.player.STATE;
        KN.room.sync({ id: playing.songId || "", t: KN.player.time(), playing: !holdId && !!playing.songId && (st === P.PLAYING || st === P.BUFFERING), pace: !!S.roomScreenPace, hold: !!holdId, seq: restartSeq });
    }
    /* A restart pressed on this screen must reach the extra screen even when it sets the pace. */
    let restartSeq = 0;
    const realRestart = KN.player.restart;
    KN.player.restart = function () { restartSeq++; realRestart.apply(KN.player, arguments); setTimeout(sendSync, 300); };

    /* "The extra screen sets the pace": this screen follows the position the extra screen reports. */
    let screenPos = null;   // { id, t, buffering, at }
    let paceJumpAt = 0;
    KN.room.onScreenPos = function (d) {
        screenPos = { id: d.id, dur: Number(d.dur) || 0, t: Number(d.t) || 0, buffering: !!d.buffering, at: performance.now() - (Number(d.age) || 0) };
    };
    /* Start together: when a new song begins on this screen, the extra screen waits at the start. It is
       let go when this screen has really started the song (not an ad: an ad has a different length),
       or after 30 seconds at the most. */
    let holdId = null, holdAt = 0, lastSongSeen = null;
    setInterval(function () {
        if (IS_REMOTE) return;
        const nowMs = performance.now();
        if (!S.roomScreenPace || !KN.room.status.screens || !KN.room.status.connected) {
            if (holdId) { holdId = null; sendSync(); }
            lastSongSeen = playing.songId;
            return;
        }
        if (playing.songId !== lastSongSeen) {
            lastSongSeen = playing.songId;
            holdId = playing.songId || null;
            holdAt = nowMs;
            if (holdId) sendSync();
        }
        if (!holdId) return;
        const PS = KN.player.STATE;
        const tvDur = screenPos && screenPos.id === holdId ? screenPos.dur : 0;
        const mine = KN.player.duration();
        const started = KN.player.state() === PS.PLAYING && KN.player.time() >= 0.8;
        const isSong = tvDur > 0 && mine > 0 ? Math.abs(mine - tvDur) < 2 : nowMs - holdAt > 3000;   // length unknown: no way to tell an ad, go after 3 s
        if ((started && isSong) || nowMs - holdAt > 30000) { holdId = null; sendSync(); }
    }, 400);

    setInterval(function () {
        if (IS_REMOTE || holdId) return;
        const P = KN.player.STATE;
        // No TV linked, switched off, the TV went quiet (over 6 s), or it is waiting: play at normal speed on our own clock.
        if (!S.roomScreenPace || !screenPos || !KN.room.status.screens || performance.now() - screenPos.at > 6000 || screenPos.buffering) { KN.player.rate(1); return; }
        if (!playing.songId || screenPos.id !== playing.songId || KN.player.state() !== P.PLAYING) return;
        const want = screenPos.t + (performance.now() - screenPos.at) / 1000;
        const drift = KN.player.time() - want;
        if (Math.abs(drift) > 3 && performance.now() - paceJumpAt > 6000) { KN.player.rate(1); KN.player.seek(want + 0.4); paceJumpAt = performance.now(); }
        else if (Math.abs(drift) > 0.6) KN.player.rate(drift < 0 ? 1.25 : 0.75);
        else if (Math.abs(drift) < 0.2) KN.player.rate(1);
    }, 1000);
    setInterval(() => {
        const st = KN.player.state();
        if (KN.room.status.screens && (st === KN.player.STATE.PLAYING)) sendSync();
    }, 2000);

    function onRoomRequest(r) {
        const who = r.name || "A guest";
        if (r.action === "add") {
            const pl = roomList();
            if (pl.songs.some((x) => x.id === r.id)) return KN.room.reply(r.guest, "That song is already in the list.", false);
            const limit = S.roomSongLimit || 0;
            const realAdmin = r.role !== undefined ? r.role === "admin" : !!r.admin; // "everyone is an admin" phones are still limited
            if (limit > 0 && !realAdmin) {
                const waiting = pendingOf(r.pid, r.name);
                if (waiting >= limit) return KN.room.reply(r.guest, "You can have " + limit + (limit === 1 ? " song" : " songs") + " waiting at a time, and you have " + waiting + ". Add another once one of yours has played.", false);
            }
            KN.playlist.addSongs(pl, [r.id], { [r.id]: { title: r.title, channel: r.channel, by: r.name, ownerPid: r.pid } });
            const now = playingSong();
            const from = now && playingList() === pl ? pl.songs.indexOf(now) + 1 : 0;
            const ahead = pl.songs.slice(from, -1).filter((x) => x.status !== "unplayable").length;
            const name = r.title ? "\"" + r.title + "\"" : "your song";
            KN.room.reply(r.guest, "Added " + name + ". " + (ahead === 0 ? "It's next!" : ahead === 1 ? "1 song before it." : ahead + " songs before it."), true, { added: true });
            toast(who + " added " + (r.title ? "\"" + r.title + "\"" : "a song") + ".");
            return;
        }
        // Who may do what (the helper has already checked; an old helper doesn't say, so the "everyone" switch decides).
        const known = r.admin !== undefined;
        const mayAdmin = known ? !!r.admin : !!S.roomGuestControls;
        const mayControl = known ? !!(r.admin || r.owner) : !!S.roomGuestControls;
        const deny = (t) => KN.room.reply(r.guest, t, false);
        if (["savelyrics", "play", "playnext", "remove", "setting"].includes(r.action) && !mayAdmin) return deny("Only the host or an admin can do that.");
        if (r.action === "setting") {
            const v = r.value;
            if (r.key === "everyoneAdmin") S.roomGuestControls = !!v;
            else if (r.key === "pace") { S.roomScreenPace = !!v; if (!v) KN.player.rate(1); sendSync(); }
            else if (r.key === "muted") { S.mainMuted = !!v; applySound(); renderSound(); }
            else if (r.key === "shuffle") { S.shuffle = !!v; renderModes(); }
            else if (r.key === "repeat" && ["off", "one", "all"].includes(v)) { S.repeat = v; renderModes(); }
            else if (r.key === "songLimit" && Number.isInteger(v) && v >= 0 && v <= 50) { S.roomSongLimit = v; }
            else return deny("Unknown setting.");
            save();
            renderRoom();
            publishRoom();
            toast(who + " changed a room setting.");
            return KN.room.reply(r.guest, "Done.");
        }
        if (["toggle", "next", "prev", "restart"].includes(r.action) && !mayControl) return deny("You can use these buttons while one of your own songs is playing.");
        if (r.action === "savelyrics") {
            const s = saveShownLyrics();
            if (s) toast(who + " saved the words with \"" + KN.playlist.songLabel(s) + "\".");
            return KN.room.reply(r.guest, s ? "Saved the words with \"" + KN.playlist.songLabel(s) + "\". They will come up by themselves next time." : "Nothing to save right now. Start the song first.", !!s);
        }
        if (r.action === "play" || r.action === "playnext" || r.action === "remove") {
            const lpl = playingList() || roomList();
            const song = lpl && KN.playlist.byId(lpl, r.id);
            if (!song) return deny("That song isn't in the list any more.");
            if (r.action === "play") { playSong(lpl.id, song.id); toast(who + " started \"" + KN.playlist.songLabel(song) + "\"."); return KN.room.reply(r.guest, "Playing it now."); }
            if (r.action === "playnext") { queueNext(lpl.id, song.id); return KN.room.reply(r.guest, "It plays next."); }
            if (song.id === playing.songId) return deny("That song is playing now. Skip it instead.");
            KN.playlist.removeSong(lpl, song.id);
            nextQueue = nextQueue.filter((q) => q.id !== song.id);
            toast(who + " removed \"" + KN.playlist.songLabel(song) + "\".");
            return KN.room.reply(r.guest, "Removed it from the list.");
        }
        if (r.action === "toggle") { togglePlay(); KN.room.reply(r.guest, "Done."); }
        else if (r.action === "next") { nextPressed(); KN.room.reply(r.guest, "Skipped to the next song."); toast(who + " skipped to the next song."); }
        else if (r.action === "prev") { goPrev(); KN.room.reply(r.guest, "Went back."); }
        else if (r.action === "restart") { restartPressed(); KN.room.reply(r.guest, "Started the song again."); }
    }

    function renderRoom() {
        const st = KN.room.status;
        $("kn-room-toggle").checked = st.open;
        $("kn-room-controls").checked = !!S.roomGuestControls;
        if (document.activeElement !== $("kn-room-limit")) $("kn-room-limit").value = String(S.roomSongLimit || 0);
        $("kn-room-pace").checked = !!S.roomScreenPace;
        $("kn-room-pace-warn").hidden = !(S.roomScreenPace && st.connected && st.helperHasPace === false);
        $("kn-room-directqr").checked = !!S.roomDirectQr;
        $("kn-room-show").disabled = !st.connected;
        $("kn-room-start").hidden = !st.open || st.connected;
        $("kn-room-newcode").disabled = !st.open;
        $("kn-people-btn").hidden = !st.open;
        if (!st.open) closePeople();
        const btn = $("kn-room-btn");
        btn.hidden = !st.open;
        const extra = st.screens ? " · " + st.screens + (st.screens === 1 ? " screen" : " screens") : "";
        btn.textContent = "Room " + (S.roomCode || "") + (st.connected ? (st.guests ? " · " + st.guests + (st.guests === 1 ? " guest" : " guests") : "") + extra : " · not connected");
        const el = $("kn-room-status");
        if (!st.open) msg(el, "");
        else if (st.error) msg(el, st.error, true);
        else if (!st.connected) msg(el, "Connecting to the helper…");
        else msg(el, "The room is open. Code " + S.roomCode + ". " + (st.guests ? st.guests + " joined: " + st.names.join(", ") + "." : "Nobody has joined yet.") + (st.screens ? " " + st.screens + (st.screens === 1 ? " extra screen." : " extra screens.") : ""));

        renderPeople(st);

        // On the video screen between songs: how to join.
        const join = $("kn-empty-join");
        const url = st.connected ? KN.room.joinUrl(S.roomAddress) : "";
        if (url) {
            join.innerHTML = KN.room.qrSvg(KN.room.qrUrl(S.roomAddress)) + "<div>Add songs from your phone<br>Scan, or open <span class=\"kn-mono\"></span><br>Room code <b></b></div>";
            join.querySelector(".kn-mono").textContent = url.replace(/\?code=.*/, "");
            join.querySelector("b").textContent = S.roomCode;
            join.hidden = false;
        } else {
            join.hidden = true;
        }
        if (!$("kn-join").hidden) renderJoinDialog();
    }

    /* The People window: opens from the top bar, drag it by its title; it remembers where you left it. */
    function placePeople() {
        const w = $("kn-people-win");
        const pos = S.peoplePos;
        const width = w.offsetWidth || 340;
        let x, y;
        if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) { x = pos.x; y = pos.y; }
        else { const r = $("kn-people-btn").getBoundingClientRect(); x = r.right - width; y = r.bottom + 8; }
        x = Math.max(8, Math.min(x, window.innerWidth - width - 8));
        y = Math.max(8, Math.min(y, window.innerHeight - 80));
        w.style.left = x + "px";
        w.style.top = y + "px";
        w.style.right = "auto";
    }
    function openPeople() {
        $("kn-people-win").hidden = false;
        $("kn-people-btn").classList.add("is-open");
        $("kn-people-btn").setAttribute("aria-expanded", "true");
        placePeople();
    }
    function closePeople() {
        $("kn-people-win").hidden = true;
        $("kn-people-btn").classList.remove("is-open");
        $("kn-people-btn").setAttribute("aria-expanded", "false");
    }
    function wirePeople() {
        $("kn-people-btn").addEventListener("click", () => ($("kn-people-win").hidden ? openPeople() : closePeople()));
        $("kn-people-close").addEventListener("click", closePeople);
        $("kn-people-find").addEventListener("input", () => renderPeople(KN.room.status));
        window.addEventListener("resize", () => { if (!$("kn-people-win").hidden) placePeople(); });
        $("kn-people-head").addEventListener("pointerdown", (e) => {
            if (e.target.closest("button") || (e.button !== undefined && e.button !== 0)) return;
            e.preventDefault();
            const w = $("kn-people-win");
            const r = w.getBoundingClientRect();
            const dx = e.clientX - r.left, dy = e.clientY - r.top;
            const move = (ev) => {
                const x = Math.max(8, Math.min(ev.clientX - dx, window.innerWidth - w.offsetWidth - 8));
                const y = Math.max(8, Math.min(ev.clientY - dy, window.innerHeight - 60));
                w.style.left = x + "px";
                w.style.top = y + "px";
                w.style.right = "auto";
            };
            const up = () => {
                window.removeEventListener("pointermove", move);
                window.removeEventListener("pointerup", up);
                window.removeEventListener("pointercancel", up);
                const b = w.getBoundingClientRect();
                S.peoplePos = { x: Math.round(b.left), y: Math.round(b.top) };
                save();
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
            window.addEventListener("pointercancel", up);
        });
    }

    /* Who is in the room: name, device, when they joined, songs added; a switch to make them an admin, and Remove. */
    function renderPeople(st) {
        const box = $("kn-people-list");
        if (!box) return;
        const people = st.connected ? (st.people || []) : [];
        const online = people.filter((x) => x.online).length;
        $("kn-people-btn").textContent = people.length ? "People · " + online : "People";
        $("kn-people-title").textContent = "People" + (people.length ? " · " + online + " here" + (people.length > online ? ", " + (people.length - online) + " away" : "") : "");
        $("kn-people-empty").hidden = people.length > 0;
        // With a long list, a box to find a name appears.
        const find = $("kn-people-find");
        find.hidden = people.length <= 8;
        const q = find.hidden ? "" : find.value.trim().toLowerCase();
        const shown = q ? people.filter((x) => x.name.toLowerCase().includes(q)) : people;
        $("kn-people-none").hidden = !(q && !shown.length);
        const sig = JSON.stringify([shown, q]);
        if (box.dataset.sig === sig) return;
        box.dataset.sig = sig;
        const keepScroll = box.closest(".kn-float-body").scrollTop; // a changing list doesn't jump back to the top
        box.textContent = "";
        for (const p of shown) {
            const row = document.createElement("div");
            row.className = "kn-person" + (p.online ? "" : " is-offline");
            const dot = document.createElement("span");
            dot.className = "kn-person-dot";
            dot.title = p.online ? "Connected" : "Not connected right now";
            const text = document.createElement("div");
            text.className = "kn-person-text";
            const name = document.createElement("div");
            name.className = "kn-person-name";
            name.textContent = p.name;
            const sub = document.createElement("div");
            sub.className = "kn-person-sub";
            const joined = new Date(p.joinedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
            sub.textContent = [p.device || "Phone", "joined " + joined, p.added + (p.added === 1 ? " song added" : " songs added")].join(" · ");
            text.append(name, sub);
            const admin = document.createElement("label");
            admin.className = "kn-person-admin";
            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.checked = p.role === "admin";
            cb.setAttribute("aria-label", "Admin: " + p.name);
            cb.addEventListener("change", () => KN.room.setRole(p.pid, cb.checked ? "admin" : "user"));
            admin.append(cb, document.createTextNode("Admin"));
            const x = document.createElement("button");
            x.type = "button";
            x.className = "kn-person-x";
            x.textContent = "Remove";
            x.title = "Remove from the room (they can't come back until you make a new code)";
            x.addEventListener("click", () => { if (confirm("Remove " + p.name + " from the room? They can't come back until you make a new code.")) KN.room.kick(p.pid); });
            row.append(dot, text, admin, x);
            box.appendChild(row);
        }
        box.closest(".kn-float-body").scrollTop = keepScroll;
    }

    function renderJoinDialog() {
        const st = KN.room.status;
        const sel = $("kn-join-addr");
        sel.textContent = "";
        const kinds = { hotspot: "Hotspot", wifi: "Wi-Fi", other: "Other network" };
        st.wifi.forEach((a, i) => {
            const n = (st.networks || [])[i];
            const o = document.createElement("option");
            o.value = String(i);
            o.textContent = (n && kinds[n.kind] ? kinds[n.kind] + ": " : "") + a;
            sel.appendChild(o);
        });
        sel.hidden = st.wifi.length < 2;
        $("kn-join-addr-help").hidden = st.wifi.length < 2;
        if (!st.wifi[S.roomAddress]) S.roomAddress = 0;
        sel.value = String(S.roomAddress);
        const url = KN.room.joinUrl(S.roomAddress);
        $("kn-join-qr").innerHTML = url ? KN.room.qrSvg(KN.room.qrUrl(S.roomAddress)) : "";
        $("kn-join-url").textContent = url ? url.replace(/\?code=.*/, "") : "This computer has no Wi-Fi address. Connect it to Wi-Fi or a hotspot.";
        $("kn-join-code").textContent = S.roomCode || "";
        $("kn-join-guests").textContent = (st.guests ? "In the room: " + st.names.join(", ") : "Nobody has joined yet.") + (st.screens ? " · " + st.screens + (st.screens === 1 ? " extra screen" : " extra screens") : "");
        $("kn-join-screen").textContent = url ? url.replace(/\/join\?code=.*/, "/tv/" + S.roomCode) : "";
    }

    function openRoom(newCode) {
        S.roomOpen = true;
        save();
        let screensBefore = 0;
        KN.room.start(S, { save, onRequest: onRoomRequest, onStatus: (st) => {
            renderRoom(st);
            if (st.connected && st.screens > screensBefore) sendSync();
            screensBefore = st.screens;
        } }, newCode);
        publishRoom();
    }

    /* ---- The three dots on a song: play next, add to a playlist, lyrics ---- */
    var rowCtx = null;   // { song, plId (a song in a playlist) or fromSearch, btn }
    function closeRowMenu() {
        rowCtx = null;
        const pop = $("kn-rowpop");
        if (pop) { pop.hidden = true; pop.textContent = ""; }
    }
    function placeRowMenu(btn) {
        const pop = $("kn-rowpop");
        pop.hidden = false;
        const r = btn.getBoundingClientRect();
        const w = pop.offsetWidth, h = pop.offsetHeight;
        const left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
        let top = r.bottom + 4;
        if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 4);
        pop.style.left = left + "px";
        pop.style.top = top + "px";
    }
    function openRowMenu(ctx, btn) {
        if (rowCtx && rowCtx.btn === btn) return closeRowMenu();
        closePop();
        rowCtx = { song: ctx.song, plId: ctx.plId || null, fromSearch: !!ctx.fromSearch, btn };
        fillRowMenu();
        placeRowMenu(btn);
        const first = $("kn-rowpop").querySelector(".kn-pop-item");
        if (first) first.focus();
    }
    /* A song from search results isn't in a playlist yet: it goes into the playlist being looked at (or the first local one). */
    function targetPlaylist() { return KN.playlist.localTarget(); }
    function addToPlaylist(pl, c) {
        const s = c.song;
        const label = s.title || KN.playlist.songLabel(s);
        let res;
        if (c.fromSearch) res = KN.playlist.addSongs(pl, [s.id], { [s.id]: s }).added.length ? "added" : "dupe";
        else res = KN.playlist.copySong(pl, s);
        toast(res === "added" ? "Added \"" + label + "\" to \"" + pl.name + "\"." : "\"" + label + "\" is already in \"" + pl.name + "\".");
        renderSongs();
    }
    function fillRowMenu() {
        const c = rowCtx, s = c.song, pop = $("kn-rowpop");
        pop.textContent = "";
        popTitle(pop, s.title || KN.playlist.songLabel(s));
        popItem(pop, "Play next", () => {
            closeRowMenu();
            if (c.fromSearch) { const pl = targetPlaylist(); KN.playlist.addSongs(pl, [s.id], { [s.id]: s }); queueNext(pl.id, s.id); } else queueNext(c.plId, s.id);
        });
        if (c.fromSearch) popItem(pop, "Add to current playlist", () => { closeRowMenu(); addToPlaylist(targetPlaylist(), c); });
        popItem(pop, "Add to playlist…", () => fillPlaylistChooser());
        if (!c.fromSearch) {
            popLine(pop);
            popItem(pop, s.lyrics ? "Edit lyrics" : "Add lyrics", () => openLyricsDialog(c.plId, s));
            if (s.lyrics) popItem(pop, "Remove lyrics", () => { const pl = KN.playlist.find(c.plId); KN.playlist.setLyrics(pl, s.id, null); closeRowMenu(); toast("Removed the words."); if (playing.songId === s.id) clearShownLyrics(); }, { danger: true });
        }
        placeRowMenu(c.btn);
    }
    function fillPlaylistChooser() {
        const c = rowCtx, pop = $("kn-rowpop");
        pop.textContent = "";
        popTitle(pop, "Add to which playlist?");
        for (const p of state.playlists.filter((x) => x.source === "local")) {
            const has = p.songs.some((x) => x.id === c.song.id);
            popItem(pop, p.name, () => { closeRowMenu(); addToPlaylist(p, c); }, { note: has ? "already there" : String(p.songs.length) });
        }
        popLine(pop);
        popItem(pop, "+ New playlist…", () => {
            const name = prompt("Name of the new playlist:", "New playlist");
            if (name === null) return;
            const keep = S.currentPlaylistId;
            const pl = KN.playlist.create(name.trim() || "New playlist", "local");
            S.currentPlaylistId = keep; // the list on screen stays as it was
            save();
            closeRowMenu();
            addToPlaylist(pl, c);
            renderAll();
        });
        placeRowMenu(c.btn);
    }
    document.addEventListener("pointerdown", (e) => { if (rowCtx && !$("kn-rowpop").contains(e.target)) closeRowMenu(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && rowCtx) { const b = rowCtx.btn; closeRowMenu(); b.focus(); } });
    window.addEventListener("resize", () => closeRowMenu());
    document.addEventListener("scroll", () => closeRowMenu(), true);

    /* Words for a song, typed or pasted here. */
    var lyDlg = null;   // { plId, id }
    function openLyricsDialog(plId, song) {
        closeRowMenu();
        lyDlg = { plId, id: song.id };
        $("kn-ly-dlg-song").textContent = KN.playlist.songLabel(song);
        $("kn-ly-dlg-text").value = song.lyrics ? song.lyrics.text : "";
        $("kn-ly-dlg-remove").hidden = !song.lyrics;
        $("kn-ly-dlg-back").hidden = false;
        $("kn-ly-dlg").hidden = false;
        setTimeout(() => $("kn-ly-dlg-text").focus(), 50);
    }
    function closeLyricsDialog() { lyDlg = null; $("kn-ly-dlg").hidden = true; $("kn-ly-dlg-back").hidden = true; }
    $("kn-ly-dlg-close").addEventListener("click", closeLyricsDialog);
    $("kn-ly-dlg-cancel").addEventListener("click", closeLyricsDialog);
    $("kn-ly-dlg-back").addEventListener("click", closeLyricsDialog);
    $("kn-ly-dlg-save").addEventListener("click", () => {
        const text = $("kn-ly-dlg-text").value.trim();
        if (!text) return toast("Paste or type the words first.");
        const pl = KN.playlist.find(lyDlg.plId), s = pl && KN.playlist.byId(pl, lyDlg.id);
        if (!s) return closeLyricsDialog();
        const old = s.lyrics || {};
        KN.playlist.setLyrics(pl, s.id, { text, secs: old.secs || 240, lh: old.lh || 1.5, bg: old.bg === undefined ? 0.72 : old.bg });
        closeLyricsDialog();
        toast("Saved the words with \"" + KN.playlist.songLabel(s) + "\".");
        if (playing.songId === s.id) showSavedLyrics(s.id, pl.id);
    });
    $("kn-ly-dlg-remove").addEventListener("click", () => {
        const pl = KN.playlist.find(lyDlg.plId), s = pl && KN.playlist.byId(pl, lyDlg.id);
        if (s) { KN.playlist.setLyrics(pl, s.id, null); toast("Removed the words."); if (playing.songId === s.id) clearShownLyrics(); }
        closeLyricsDialog();
    });

    /* Words (lyrics): pasted on a phone, or saved with a song. Shown over the whole video, scrolling as a phone (or the buttons here) scroll. */
    let localLyRev = 0;
    const lyricsView = KN.lyrics.mount($("kn-ly-box"), { scale: 0.04, panel: $("kn-lyrics"), controller: true, onUser: (p) => lyMove({ pos: p }) });
    let lyricsHidden = false;
    function renderLyricsButtons() { $("kn-ly-auto").textContent = lyricsView.auto() ? "Pause scrolling" : "Start scrolling"; }
    KN.room.onLyrics = function (d) {
        const panel = $("kn-lyrics");
        if (!d.clear && d.from === "host" && typeof d.text !== "string") return; // my own scrolling coming back
        if (!d.clear && typeof d.text === "string") lyricsHidden = false;
        if (!d.clear) panel.hidden = lyricsHidden; // shown first, so the text can be measured
        lyricsView.apply(d);
        if (d.clear || !lyricsView.hasText()) { panel.hidden = true; return; }
        if (typeof d.text === "string") $("kn-ly-by").textContent = d.by ? "Words from " + d.by : "";
        lyricsView.refit();
        renderLyricsButtons();
    };
    $("kn-ly-hide").addEventListener("click", () => { lyricsHidden = true; $("kn-lyrics").hidden = true; });

    /* Tell the room where the words are (the helper passes it to every screen and phone). */
    function lyMove(extra) {
        if (!KN.room.status.connected) return;
        KN.room.lyrics("move", Object.assign({ rev: lyricsView.rev(), auto: lyricsView.auto(), secs: lyricsView.secs(), lh: lyricsView.lh(), bg: lyricsView.bg() }, extra));
    }
    $("kn-ly-auto").addEventListener("click", () => { lyricsView.setLocal({ auto: !lyricsView.auto() }); lyMove({ pos: lyricsView.current() }); renderLyricsButtons(); });
    $("kn-ly-slower").addEventListener("click", () => { lyricsView.setLocal({ secs: Math.min(1800, lyricsView.secs() * 1.25) }); lyMove({ pos: lyricsView.current() }); });
    $("kn-ly-faster").addEventListener("click", () => { lyricsView.setLocal({ secs: Math.max(20, lyricsView.secs() / 1.25) }); lyMove({ pos: lyricsView.current() }); });
    $("kn-ly-top").addEventListener("click", () => { lyricsView.top(); lyMove({ pos: 0 }); });

    /* Keep the words on screen (with their speed, spacing and darkness) with the song that is playing. Returns that song, or null. */
    function saveShownLyrics() {
        const pl = playingList(), s = playingSong();
        if (!pl || !s || !lyricsView.hasText()) return null;
        KN.playlist.setLyrics(pl, s.id, { text: lyricsView.text(), secs: lyricsView.secs(), lh: lyricsView.lh(), bg: lyricsView.bg() });
        return s;
    }
    $("kn-ly-save").addEventListener("click", () => {
        const s = saveShownLyrics();
        toast(s ? "Saved the words with \"" + KN.playlist.songLabel(s) + "\"." : "Start a song first, and have some words on screen.");
    });

    /* Words saved with a song come up by themselves when it starts. */
    function showSavedLyrics(songId, plId) {
        const ly = KN.playlist.findLyrics(songId, KN.playlist.find(plId));
        if (!ly) { if (!KN.room.status.connected && lyricsView.hasText()) KN.room.onLyrics({ clear: true }); return; }
        setTimeout(() => {
            if (playing.songId !== songId) return;
            if (KN.room.status.connected) KN.room.lyrics("set", { text: ly.text, pos: 0, auto: false, secs: ly.secs, lh: ly.lh, bg: ly.bg, songId }); // the helper hands them to every screen, this one too
            else KN.room.onLyrics({ rev: ++localLyRev, text: ly.text, pos: 0, auto: false, secs: ly.secs, lh: ly.lh, bg: ly.bg, age: 0, by: "" });
        }, 400);
    }
    function clearShownLyrics() {
        if (KN.room.status.connected) KN.room.lyrics("clear"); else KN.room.onLyrics({ clear: true });
    }

    function wireRoom() {
        wirePeople();
        if (IS_REMOTE) {
            $("kn-room-toggle").closest(".kn-set").hidden = true;
            return;
        }
        $("kn-room-toggle").addEventListener("change", (e) => {
            if (e.target.checked) openRoom(false);
            else { S.roomOpen = false; save(); KN.room.stop(); }
        });
        $("kn-room-pace").addEventListener("change", (e) => { S.roomScreenPace = e.target.checked; save(); if (!e.target.checked) KN.player.rate(1); sendSync(); });
        $("kn-room-limit").addEventListener("change", (e) => {
            const n = Math.max(0, Math.min(50, Math.floor(Number(e.target.value) || 0)));
            S.roomSongLimit = n;
            e.target.value = String(n);
            save();
            publishRoom();
        });
        $("kn-room-controls").addEventListener("change", (e) => { S.roomGuestControls = e.target.checked; save(); publishRoom(); });
        $("kn-room-directqr").addEventListener("change", (e) => { S.roomDirectQr = e.target.checked; save(); renderRoom(); });
        $("kn-room-newcode").addEventListener("click", () => openRoom(true));
        const showJoin = () => { closeSettings(); $("kn-overlay").hidden = false; $("kn-join").hidden = false; KN.room.loadWifi(); renderJoinDialog(); };
        $("kn-room-show").addEventListener("click", showJoin);
        $("kn-room-btn").addEventListener("click", showJoin);
        $("kn-join-close").addEventListener("click", () => { $("kn-join").hidden = true; $("kn-overlay").hidden = true; });
        $("kn-overlay").addEventListener("click", () => { $("kn-join").hidden = true; });
        document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("kn-join").hidden) { $("kn-join").hidden = true; $("kn-overlay").hidden = true; } });
        $("kn-join-addr").addEventListener("change", (e) => { S.roomAddress = Number(e.target.value) || 0; save(); renderJoinDialog(); renderRoom(); });
        renderRoom();
        if (S.roomOpen) openRoom(false);
    }

    /* ---- Deep refresh: get the latest version ----
       Throws away KarokNow's offline copy (service worker and its saved files), fetches every
       file of this page fresh from the server, then reloads. localStorage (playlists and
       settings) is not touched. */
    async function deepRefresh() {
        const btn = $("kn-deep-refresh");
        btn.disabled = true;
        btn.textContent = "Getting the latest version…";
        try {
            if ("serviceWorker" in navigator) {
                const regs = await navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map((r) => r.unregister()));
            }
            if (window.caches) {
                const keys = await caches.keys();
                await Promise.all(keys.filter((k) => k.startsWith("karoknow")).map((k) => caches.delete(k)));
            }
            const urls = new Set([location.pathname]);
            document.querySelectorAll("script[src], link[rel=stylesheet], link[rel=manifest]").forEach((el) => {
                const u = new URL(el.src || el.href, location.href);
                if (u.origin === location.origin) urls.add(u.pathname);
            });
            ["guest.html", "guest.css", "js/guest.js", "js/guest-display.js", "../../shared/js/displaySettings.js", "manual.html", "manual.css", "manual.md", "sw.js"].forEach((f) => urls.add(new URL(f, location.href).pathname));
            await Promise.all([...urls].map((u) => fetch(u, { cache: "reload" }).catch(() => {})));
        } catch (e) { /* reload anyway */ }
        location.reload();
    }

    /* Is a newer build on the server? Shown next to the button when Settings opens. */
    async function checkForUpdate() {
        const note = $("kn-update-note");
        if (!location.protocol.startsWith("http")) return;
        try {
            const r = await fetch("js/build.js?check=" + Date.now(), { cache: "no-store" });
            const m = /BUILD = "(\w+)"/.exec(await r.text());
            if (m && KN.BUILD && m[1] !== KN.BUILD) {
                note.textContent = "A newer version is ready (build " + m[1] + ").";
                note.className = "is-new";
            } else {
                note.textContent = "";
                note.className = "";
            }
        } catch (e) { /* offline */ }
    }

    /* ---- Which way the video plays (see js/player.js) ----
       From a number address (http://192.168.x.x:8787) YouTube refuses many videos (error 150), so the
       player is shown from erictzh.github.io instead. Settings says which way this page plays, and can switch. */
    function renderPlayerMode() {
        const numberAddress = location.protocol === "file:" || (location.protocol === "http:" && !/^(localhost$|127\.|\[?::1\]?$)/.test(location.hostname));
        const el = $("kn-player-mode"), btn = $("kn-player-switch");
        if (KN.player.bridged) {
            el.textContent = "Video player: through erictzh.github.io (this page is opened from a number address, which YouTube refuses for many videos).";
            btn.textContent = "Play directly instead";
            btn.hidden = false;
            btn.onclick = () => { try { localStorage.setItem("karoknow:direct", "1"); } catch (e) { /* ignore */ } location.reload(); };
        } else if (numberAddress) {
            el.textContent = "Video player: directly (the website player is switched off).";
            btn.textContent = "Use the website player";
            btn.hidden = false;
            btn.onclick = () => { try { localStorage.removeItem("karoknow:direct"); } catch (e) { /* ignore */ } location.reload(); };
        } else {
            el.textContent = "Video player: directly.";
            btn.hidden = true;
        }
    }

    /* ---- Start ---- */
    function start() {
        window.name = "karoknow"; // so the bookmarklet reuses this tab
        $("kn-build").textContent = KN.BUILD || "?";
        $("kn-build-2").textContent = KN.BUILD || "?";
        renderPlayerMode();
        if (location.protocol === "file:") $("kn-file-warning").hidden = false;

        KN.playlist.init(state, onStateChange);
        if (!IS_REMOTE) KN.layout.init(S, save);
        else KN.layout.apply = () => {};
        initPanelTabs();
        wirePlayer();
        wirePlaylists();
        wireAdding();
        wireClipboard();
        wireSettings();
        applySearchMode();

        const incoming = KN.sources.takeIncoming();
        if (incoming.ids.length) {
            const res = addIds(incoming.ids);
            toast(describeAdd(res) || "That song is already in the list.");
        } else if (incoming.playlistId) {
            openYtLoader("https://www.youtube.com/playlist?list=" + incoming.playlistId);
            toast("That's a playlist. Press Load to open it.");
        } else if (incoming.shared) {
            toast("No YouTube video link in what was shared.");
        }

        renderAll();
        KN.playlist.fillMissing();

        wireInstall();
        wireWindows();
        wireRoom();
        if (IS_REMOTE) return; // the video window plays; this one only shows the list
        KN.player.init("kn-player").catch((e) => showEmpty("YouTube isn't reachable", e.message));
    }

    start();
})();
