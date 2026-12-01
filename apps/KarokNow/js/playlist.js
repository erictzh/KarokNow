/* playlist.js: the song lists. Adding (with title lookups), removing, reordering,
   importing a YouTube playlist, choosing the next song (shuffle, repeat) and
   drawing the list. */
(function () {
    "use strict";
    const KN = (window.KN = window.KN || {});

    let state = null;     // { playlists, settings } from storage
    let onChange = () => {};

    function init(s, changed) {
        state = s;
        onChange = changed;
        if (!find(state.settings.currentPlaylistId)) state.settings.currentPlaylistId = state.playlists[0].id;
    }

    function find(id) { return state.playlists.find((p) => p.id === id) || null; }
    function current() { return find(state.settings.currentPlaylistId); }
    function byId(pl, songId) { return pl ? pl.songs.find((s) => s.id === songId) || null : null; }
    function changed() { KN.storage.save(state); onChange(); }

    function create(name, source) {
        const p = { id: KN.storage.newId(), name: name || "New playlist", source: source || "local", youtubePlaylistId: null, songs: [] };
        state.playlists.push(p);
        state.settings.currentPlaylistId = p.id;
        changed();
        return p;
    }

    function rename(pl, name) {
        if (!pl || !name || !name.trim()) return;
        pl.name = name.trim();
        changed();
    }

    function remove(pl) {
        const i = state.playlists.indexOf(pl);
        if (i < 0) return;
        state.playlists.splice(i, 1);
        if (!state.playlists.length) state.playlists.push({ id: "my-songs", name: "My songs", source: "local", youtubePlaylistId: null, songs: [] });
        const sameSource = state.playlists.find((p) => p.source === pl.source);
        state.settings.currentPlaylistId = (sameSource || state.playlists[0]).id;
        changed();
    }

    /* The local playlist songs from ?add= or the clipboard go to: the open one if it is
       local, else the first local one, else a new "My songs". */
    function localTarget() {
        const cur = current();
        if (cur && cur.source === "local") return cur;
        const first = state.playlists.find((p) => p.source === "local");
        return first || create("My songs", "local");
    }

    /* Add video IDs to a playlist. Returns { added: [ids], dupes: [ids] }. */
    function addSongs(pl, ids, known) {
        const res = { added: [], dupes: [] };
        for (const id of ids) {
            if (pl.songs.some((s) => s.id === id)) { res.dupes.push(id); continue; }
            const info = (known && known[id]) || {};
            const song = { id, title: info.title || "", channel: info.channel || "", status: info.title ? "ok" : "unknown" };
            if (info.by) song.by = info.by;
            if (info.ownerPid) song.ownerPid = info.ownerPid;
            pl.songs.push(song);
            res.added.push(id);
        }
        if (res.added.length) {
            changed();
            fillTitles(pl, res.added);
        }
        return res;
    }

    /* Look up titles one after another (gentle on YouTube) and save them. */
    async function fillTitles(pl, ids) {
        for (const id of ids) {
            const song = byId(pl, id);
            if (!song || (song.title && song.status !== "unknown")) continue;
            const info = await KN.sources.lookup(id);
            const s = byId(pl, id);
            if (!s) continue;
            if (info.status === "ok") {
                s.title = info.title;
                s.channel = info.channel;
                s.status = "ok";
            } else if (info.status === "unplayable") {
                s.status = "unplayable";
            }
            changed();
        }
    }

    /* Retry titles still missing (for example after the page was offline). */
    function fillMissing() {
        for (const pl of state.playlists) {
            const ids = pl.songs.filter((s) => !s.title && s.status === "unknown").map((s) => s.id);
            if (ids.length) fillTitles(pl, ids);
        }
    }

    function removeSong(pl, id) {
        const i = pl.songs.findIndex((s) => s.id === id);
        if (i < 0) return;
        pl.songs.splice(i, 1);
        changed();
    }

    /* Words saved with a song (null removes them). */
    function setLyrics(pl, id, ly) {
        const s = byId(pl, id);
        if (!s) return false;
        const clean = ly && KN.storage.cleanLyrics(ly);
        if (clean) s.lyrics = clean; else delete s.lyrics;
        changed();
        return true;
    }
    /* The saved words for a song, from this playlist first, else from the same video in any other playlist. */
    function findLyrics(id, pl) {
        const own = pl && byId(pl, id);
        if (own && own.lyrics) return own.lyrics;
        for (const p of state.playlists) { const s = byId(p, id); if (s && s.lyrics) return s.lyrics; }
        return null;
    }
    /* Copy a song (with its words) into another playlist. Returns "added" or "dupe". */
    function copySong(to, song) {
        if (to.songs.some((s) => s.id === song.id)) return "dupe";
        const c = { id: song.id, title: song.title || "", channel: song.channel || "", status: song.status || "unknown" };
        if (song.by) c.by = song.by;
        const ly = song.lyrics || findLyrics(song.id);
        if (ly) c.lyrics = { ...ly };
        to.songs.push(c);
        changed();
        if (!c.title) fillTitles(to, [c.id]);
        return "added";
    }

    function moveSong(pl, from, to) {
        if (from === to || from < 0 || to < 0 || from >= pl.songs.length || to >= pl.songs.length) return;
        const [s] = pl.songs.splice(from, 1);
        pl.songs.splice(to, 0, s);
        changed();
    }

    /* Update a song's title from the player (fallback when oEmbed was blocked). */
    function learnTitle(pl, id, data) {
        const s = byId(pl, id);
        if (!s || !data) return;
        let dirty = false;
        if (data.title && !s.title) { s.title = data.title; dirty = true; }
        if (data.author && !s.channel) { s.channel = data.author; dirty = true; }
        if (s.status !== "ok") { s.status = "ok"; dirty = true; }
        if (dirty) changed();
    }

    function markUnplayable(pl, id) {
        const s = byId(pl, id);
        if (s && s.status !== "unplayable") { s.status = "unplayable"; changed(); }
    }

    /* ---- YouTube playlist source ---- */
    async function loadYouTube(listId, existing) {
        const ids = await KN.player.readPlaylist(listId);
        let pl = existing || state.playlists.find((p) => p.source === "youtube" && p.youtubePlaylistId === listId);
        if (!pl) {
            pl = { id: KN.storage.newId(), name: "YouTube playlist", source: "youtube", youtubePlaylistId: listId, songs: [] };
            state.playlists.push(pl);
            KN.sources.playlistTitle(listId).then((t) => { if (t && pl.name === "YouTube playlist") { pl.name = t; changed(); } });
        }
        const old = new Map(pl.songs.map((s) => [s.id, s]));
        pl.songs = ids.map((id) => old.get(id) || { id, title: "", channel: "", status: "unknown" });
        state.settings.currentPlaylistId = pl.id;
        changed();
        fillTitles(pl, ids);
        return pl;
    }

    function importToLocal(pl) {
        const copy = {
            id: KN.storage.newId(),
            name: pl.name + " (copy)",
            source: "local",
            youtubePlaylistId: null,
            songs: pl.songs.map((s) => ({ ...s })),
        };
        state.playlists.push(copy);
        state.settings.currentPlaylistId = copy.id;
        state.settings.source = "local";
        changed();
        return copy;
    }

    /* ---- Which song comes next ----
       history: songs played in this session (for Previous and for shuffle). */
    const history = [];
    function pushHistory(id) { if (history[history.length - 1] !== id) history.push(id); if (history.length > 500) history.shift(); }

    function playable(pl) { return pl.songs.filter((s) => s.status !== "unplayable"); }

    /* auto: true when the song ended by itself (repeat one applies only then). */
    function nextSong(pl, currentId, auto) {
        const list = playable(pl);
        if (!list.length) return null;
        const { shuffle, repeat } = state.settings;
        const cur = byId(pl, currentId);
        if (auto && repeat === "one" && cur && cur.status !== "unplayable") return cur;
        if (shuffle) {
            const played = new Set(history);
            let pool = list.filter((s) => !played.has(s.id) && s.id !== currentId);
            if (!pool.length) {
                if (repeat !== "all" && auto) return null;
                history.length = 0;
                pool = list.filter((s) => s.id !== currentId);
                if (!pool.length) pool = list;
            }
            return pool[Math.floor(Math.random() * pool.length)];
        }
        // In list order. Past the last song, start again only with "repeat all".
        const n = pl.songs.length;
        const i = pl.songs.findIndex((s) => s.id === currentId);
        for (let k = 1; k <= n; k++) {
            const j = i + k;
            if (j >= n && repeat !== "all") return null;
            const s = pl.songs[j % n];
            if (s.status !== "unplayable") return s;
        }
        return null;
    }

    function prevSong(pl, currentId) {
        // Back through this session's history first, then the song above in the list.
        while (history.length && history[history.length - 1] === currentId) history.pop();
        while (history.length) {
            const s = byId(pl, history.pop());
            if (s && s.status !== "unplayable") return s;
        }
        const i = pl.songs.findIndex((s) => s.id === currentId);
        for (let j = i - 1; j >= 0; j--) if (pl.songs[j].status !== "unplayable") return pl.songs[j];
        return null;
    }

    /* ---- Drawing the list ---- */
    function songLabel(s) { return s.title || s.id; }

    function render(listEl, opts) {
        const pl = current();
        listEl.textContent = "";
        if (!pl) {
            const li = document.createElement("li");
            li.className = "kn-empty-list";
            li.textContent = "Paste a YouTube playlist link in the Load a YouTube playlist box and press Load.";
            listEl.appendChild(li);
            return;
        }
        if (!pl.songs.length) {
            const li = document.createElement("li");
            li.className = "kn-empty-list";
            li.textContent = pl.source === "youtube" ? "Paste a YouTube playlist link in the Load a YouTube playlist box and press Load." : "No songs yet. Paste a YouTube karaoke link in the Add songs box and press Add.";
            listEl.appendChild(li);
            return;
        }
        const editable = pl.source === "local";
        pl.songs.forEach((s) => {
            const li = document.createElement("li");
            li.className = "kn-song";
            li.dataset.id = s.id;
            if (s.id === opts.currentId) li.classList.add("is-current");
            if (s.status === "unplayable") li.classList.add("is-unplayable");

            if (editable) {
                const h = document.createElement("span");
                h.className = "kn-song-handle";
                h.textContent = "⋮⋮";
                h.title = "Drag to move";
                h.setAttribute("aria-hidden", "true");
                h.addEventListener("pointerdown", (e) => startDrag(e, li, listEl, pl, opts));
                li.appendChild(h);
            }

            const img = document.createElement("img");
            img.className = "kn-song-thumb";
            img.loading = "lazy";
            img.alt = "";
            img.onerror = () => { img.style.visibility = "hidden"; };
            img.src = KN.sources.thumbUrl(s.id);
            li.appendChild(img);

            const text = document.createElement("div");
            text.className = "kn-song-text";
            const t = document.createElement("div");
            t.className = "kn-song-title";
            t.textContent = songLabel(s);
            t.title = songLabel(s);
            const c = document.createElement("div");
            c.className = "kn-song-channel";
            c.textContent = s.status === "unplayable" ? "Can't be played here" : s.channel || (s.title ? "" : "The name shows once it plays");
            if (s.by) {
                const by = document.createElement("span");
                by.className = "kn-song-by";
                by.textContent = s.by;
                c.prepend(by, s.channel || s.title ? " · " : "");
            }
            text.append(t, c);
            li.appendChild(text);

            if (opts.queued && opts.queued.indexOf(s.id) >= 0) {
                const q = document.createElement("span");
                q.className = "kn-song-pill is-next";
                q.textContent = "Next";
                q.title = "Plays next";
                li.appendChild(q);
            }
            if (s.lyrics) {
                const l = document.createElement("span");
                l.className = "kn-song-pill";
                l.textContent = "Lyrics";
                l.title = "Has saved words";
                li.appendChild(l);
            }

            if (s.status === "unplayable") {
                const w = document.createElement("span");
                w.className = "kn-song-warn";
                w.textContent = "⚠";
                w.title = "This video can't be played inside other sites (or was removed). It is skipped.";
                li.appendChild(w);
            }

            if (opts.onMenu) {
                const m = document.createElement("button");
                m.type = "button";
                m.className = "kn-song-more";
                m.textContent = "\u22EE";
                m.title = "More: play next, add to a playlist, lyrics";
                m.setAttribute("aria-haspopup", "menu");
                m.setAttribute("aria-label", "More for " + songLabel(s));
                m.addEventListener("pointerdown", (e) => e.stopPropagation());
                m.addEventListener("click", (e) => { e.stopPropagation(); opts.onMenu(s, m); });
                li.appendChild(m);
            }

            if (editable) {
                const x = document.createElement("button");
                x.type = "button";
                x.className = "kn-song-x";
                x.textContent = "✕";
                x.title = "Remove from playlist";
                x.setAttribute("aria-label", "Remove " + songLabel(s));
                x.addEventListener("click", (e) => { e.stopPropagation(); opts.onRemove(s.id); });
                li.appendChild(x);
            }

            li.tabIndex = 0;
            li.setAttribute("aria-label", "Play " + songLabel(s));
            li.addEventListener("click", () => opts.onPlay(s.id));
            li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); opts.onPlay(s.id); } });
            listEl.appendChild(li);
        });
    }

    /* Drag to reorder with pointer events (works with mouse, finger and pen). */
    function startDrag(e, li, listEl, pl, opts) {
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const pointerId = e.pointerId;
        const from = [...listEl.children].indexOf(li);
        const startY = e.clientY;
        let moved = false;
        li.classList.add("is-dragging");
        const scroller = listEl.closest(".kn-list-col");

        // The dragged row itself stays in the page (moving it would end the drag);
        // its neighbours are moved around it instead.
        const onMove = (ev) => {
            if (ev.pointerId !== pointerId) return;
            if (Math.abs(ev.clientY - startY) > 3) moved = true;
            let prev = li.previousElementSibling;
            while (prev && ev.clientY < prev.getBoundingClientRect().top + prev.offsetHeight / 2) {
                listEl.insertBefore(prev, li.nextSibling);
                prev = li.previousElementSibling;
            }
            let next = li.nextElementSibling;
            while (next && ev.clientY > next.getBoundingClientRect().top + next.offsetHeight / 2) {
                listEl.insertBefore(next, li);
                next = li.nextElementSibling;
            }
            if (scroller) {
                const r = scroller.getBoundingClientRect();
                if (ev.clientY < r.top + 40) scroller.scrollTop -= 12;
                else if (ev.clientY > r.bottom - 40) scroller.scrollTop += 12;
            }
        };
        const onUp = (ev) => {
            if (ev.pointerId !== pointerId) return;
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            li.classList.remove("is-dragging");
            const to = [...listEl.children].indexOf(li);
            if (moved && to !== from) opts.onReorder(from, to);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    }

    KN.playlist = {
        init, find, current, byId, create, rename, remove, localTarget, addSongs, fillMissing,
        removeSong, moveSong, setLyrics, findLyrics, copySong, learnTitle, markUnplayable, loadYouTube, importToLocal,
        nextSong, prevSong, pushHistory, render, songLabel,
    };
})();
