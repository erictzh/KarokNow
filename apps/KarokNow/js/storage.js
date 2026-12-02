/* storage.js: reads and writes everything KarokNow keeps (playlists, settings,
   divider split) under one localStorage key, plus export/import as a .json file. */
(function () {
    "use strict";
    const KN = (window.KN = window.KN || {});
    const KEY = "karoknow:v1";

    const DEFAULT_SETTINGS = {
        split: 0.65,          // video share of the width (side by side)
        splitStacked: 0.5,    // video share of the height (stacked)
        addKaraokeToSearch: true,
        searchMode: "off",    // "off" | "api" | "helper"
        apiKey: "",
        helperUrl: "",        // empty: http://localhost:8787 (or the page's own address when opened from the helper)
        clipboardCheck: false,
        shuffle: false,
        repeat: "off",        // "off" | "one" | "all"
        source: "local",      // which tab is showing
        currentPlaylistId: null,
        panelTab: "",         // tabs: "add" | "list"; empty until the person chooses
        panelLayout: "tabs",  // "tabs" (Add songs | Playlist) | "side" (add box above the list); anything else counts as tabs
        mainMuted: false,     // this screen plays silently (another screen has the sound)
        roomOpen: false,
        roomCode: "",
        roomKey: "",
        roomGuestControls: false,
        roomSongLimit: 0,     // songs a normal guest may have waiting at once (0 = no limit)
        roomScreenPace: false, // an extra screen sets the pace; this screen follows it
        roomDirectQr: false,  // put the http://192.168… address straight in the QR code
        peoplePos: null,      // where the floating People window was left: { x, y }
        roomAddress: 0,       // which of the computer's Wi-Fi addresses the QR code uses
    };

    function defaultState() {
        return {
            playlists: [{ id: "my-songs", name: "My songs", source: "local", youtubePlaylistId: null, songs: [] }],
            settings: { ...DEFAULT_SETTINGS },
        };
    }

    /* Words saved with a song: the text, how long the whole page takes to scroll, the line spacing and how dark the box is. */
    function cleanLyrics(l) {
        if (!l || typeof l.text !== "string" || !l.text.trim()) return null;
        const num = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
        return { text: l.text.slice(0, 20000), secs: num(l.secs, 20, 1800, 240), lh: num(l.lh, 1, 3, 1.5), bg: num(l.bg, 0, 1, 0.72) };
    }

    function cleanSong(s) {
        if (!s || typeof s.id !== "string" || !/^[\w-]{11}$/.test(s.id)) return null;
        const lyrics = cleanLyrics(s.lyrics);
        return {
            id: s.id,
            title: typeof s.title === "string" ? s.title : "",
            channel: typeof s.channel === "string" ? s.channel : "",
            status: ["ok", "unknown", "unplayable"].includes(s.status) ? s.status : "unknown",
            ...(typeof s.by === "string" && s.by.trim() ? { by: s.by.trim().slice(0, 30) } : {}),
            ...(typeof s.ownerPid === "string" && s.ownerPid ? { ownerPid: s.ownerPid.slice(0, 20) } : {}),
            ...(lyrics ? { lyrics } : {}),
        };
    }

    function cleanPlaylist(p) {
        if (!p || typeof p !== "object") return null;
        const seen = new Set();
        const songs = (Array.isArray(p.songs) ? p.songs : [])
            .map(cleanSong)
            .filter((s) => s && !seen.has(s.id) && seen.add(s.id));
        return {
            id: typeof p.id === "string" && p.id ? p.id : KN.storage.newId(),
            name: typeof p.name === "string" && p.name.trim() ? p.name.trim() : "Playlist",
            source: p.source === "youtube" ? "youtube" : "local",
            youtubePlaylistId: typeof p.youtubePlaylistId === "string" ? p.youtubePlaylistId : null,
            songs,
        };
    }

    function load() {
        let raw = null;
        try { raw = localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
        if (!raw) return defaultState();
        try {
            const data = JSON.parse(raw);
            const playlists = (Array.isArray(data.playlists) ? data.playlists : []).map(cleanPlaylist).filter(Boolean);
            const state = {
                playlists: playlists.length ? playlists : defaultState().playlists,
                settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
            };
            return state;
        } catch (e) {
            return defaultState();
        }
    }

    let saveTimer = null;
    function save(state) {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* full or blocked */ }
        }, 150);
    }

    function newId() {
        return "pl-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    /* Export only the playlists (not the API key or other settings). */
    function exportFile(state) {
        const data = { app: "KarokNow", version: 1, playlists: state.playlists };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "karoknow-playlists.json";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }

    /* Returns the cleaned playlists from a file's text, or throws with a plain message. */
    function parseImport(text) {
        let data;
        try { data = JSON.parse(text); } catch (e) { throw new Error("This file isn't a KarokNow playlist file."); }
        const list = Array.isArray(data) ? data : data && data.playlists;
        if (!Array.isArray(list)) throw new Error("This file has no playlists in it.");
        const playlists = list.map(cleanPlaylist).filter(Boolean);
        if (!playlists.length) throw new Error("This file has no playlists in it.");
        return playlists;
    }

    /* Merge: same id (or same name) adds the missing songs; others are added as new playlists. */
    function mergePlaylists(current, incoming) {
        const out = current.map((p) => ({ ...p, songs: p.songs.slice() }));
        let added = 0, songsAdded = 0;
        for (const p of incoming) {
            const match = out.find((q) => q.id === p.id) || out.find((q) => q.name.toLowerCase() === p.name.toLowerCase() && q.source === p.source);
            if (match) {
                const have = new Set(match.songs.map((s) => s.id));
                for (const s of p.songs) if (!have.has(s.id)) { match.songs.push(s); songsAdded++; }
            } else {
                out.push(p);
                added++;
            }
        }
        return { playlists: out, added, songsAdded };
    }

    KN.storage = { cleanLyrics, load, save, newId, exportFile, parseImport, mergePlaylists, DEFAULT_SETTINGS };
})();
