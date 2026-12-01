/* player.js: the video player. KarokNow plays one video at a time with loadVideoById, so the
   app owns the order. Two ways to play, chosen when the page opens:

   direct   the YouTube IFrame API in this page (the normal way; github.io and localhost)
   bridge   YouTube refuses to play many videos (error 150) in a page opened from a plain number
            address like http://10.253.85.134:8787. So there, the player lives in a small page on
            erictzh.github.io (player-frame.html), shown in a frame, and this file sends it
            commands with postMessage and mirrors its state. The rest of the app uses the same
            KN.player functions either way.

   Write plain, older-browser-friendly JavaScript here: car screens run this too. */
(function () {
    "use strict";
    const KN = (window.KN = window.KN || {});
    const STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };

    const handlers = { state: [], error: [], ready: [] };
    function on(name, fn) { handlers[name].push(fn); }
    function emit(name, arg) { for (const fn of handlers[name]) { try { fn(arg); } catch (e) { console.error(e); } } }

    /* ---- Which way to play ---- */
    const FRAME_URL = "https://erictzh.github.io/KarokNow/apps/KarokNow/player-frame.html";
    function frameUrl() {
        try { return localStorage.getItem("karoknow:playerframe") || FRAME_URL; } catch (e) { return FRAME_URL; } // the override is for testing
    }
    function isLocalHost(h) { return h === "localhost" || /^127\./.test(h) || h === "[::1]" || h === "::1"; }
    function wantsBridge() {
        if (window.KN_NO_BRIDGE) return false;                        // the player page itself
        if (/[?&]direct=1(&|$)/.test(location.search)) return false;   // switched off in the address
        try { if (localStorage.getItem("karoknow:direct") === "1") return false; } catch (e) { /* default */ }
        if (location.protocol === "file:") return true;
        return location.protocol === "http:" && !isLocalHost(location.hostname);
    }
    const BRIDGED = wantsBridge();

    let ready = false;
    let pendingId = null;
    let pendingStart = 0;

    /* ================= direct: the YouTube IFrame API in this page ================= */
    let apiPromise = null;
    function loadApi() {
        if (apiPromise) return apiPromise;
        apiPromise = new Promise((resolve, reject) => {
            if (window.YT && window.YT.Player) return resolve(window.YT);
            const prev = window.onYouTubeIframeAPIReady;
            window.onYouTubeIframeAPIReady = function () {
                if (typeof prev === "function") prev();
                resolve(window.YT);
            };
            const s = document.createElement("script");
            s.src = "https://www.youtube.com/iframe_api";
            s.onerror = () => reject(new Error("Couldn't reach YouTube. Check the internet connection."));
            document.head.appendChild(s);
        });
        return apiPromise;
    }

    let yt = null;       // the YT.Player

    function playerVars() {
        const v = { playsinline: 1, rel: 0, iv_load_policy: 3, fs: 1 };
        if (location.protocol.startsWith("http")) v.origin = location.origin;
        return v;
    }

    async function initDirect(elementId, opts) {
        const YT = await loadApi();
        return new Promise((resolve) => {
            yt = new YT.Player(elementId, {
                width: "100%",
                height: "100%",
                playerVars: Object.assign({}, playerVars(), opts && opts.muted ? { mute: 1 } : {}),
                events: {
                    onReady: () => {
                        ready = true;
                        emit("ready");
                        if (pendingId) { const id = pendingId; pendingId = null; play(id, pendingStart); }
                        resolve();
                    },
                    onStateChange: (e) => emit("state", e.data),
                    onError: (e) => emit("error", e.data),
                },
            });
        });
    }

    /* Read every video ID of a YouTube playlist. getPlaylist() is often empty right
       after loading, so keep asking for a while. */
    async function readPlaylistDirect(listId, timeoutMs) {
        const YT = await loadApi();
        const host = document.createElement("div");
        host.style.cssText = "position:fixed;left:-9999px;top:0;width:320px;height:180px;";
        const inner = document.createElement("div");
        host.appendChild(inner);
        document.body.appendChild(host);
        const deadline = Date.now() + (timeoutMs || 15000);
        let p;
        try {
            return await new Promise((resolve, reject) => {
                let failed = false;
                p = new YT.Player(inner, {
                    width: 320,
                    height: 180,
                    playerVars: Object.assign({}, playerVars(), { listType: "playlist", list: listId, autoplay: 0, mute: 1 }),
                    events: {
                        onReady: () => {
                            const tick = () => {
                                if (failed) return;
                                let ids = null;
                                try { ids = p.getPlaylist(); } catch (e) { ids = null; }
                                if (ids && ids.length) return resolve(ids.slice());
                                if (Date.now() > deadline) return reject(new Error("YouTube didn't send the playlist. Check the link, and that the playlist is public or unlisted."));
                                setTimeout(tick, 400);
                            };
                            tick();
                        },
                        onError: () => {
                            // A video in the list that can't play also fires this; only give up if no list came back.
                            setTimeout(() => {
                                let ids = null;
                                try { ids = p.getPlaylist(); } catch (e) { ids = null; }
                                if (!(ids && ids.length) && Date.now() > deadline) { failed = true; reject(new Error("YouTube couldn't open this playlist.")); }
                            }, 0);
                        },
                    },
                });
            });
        } finally {
            try { p && p.destroy(); } catch (e) { /* ignore */ }
            host.remove();
        }
    }

    /* ================= bridge: the player lives in a page on erictzh.github.io ================= */
    let frame = null, frameWin = null, frameOrigin = "";
    let initDone = null;                 // { resolve, reject, timer, muted }
    const mirror = { dur: 0, state: -1, t: 0, at: 0, muted: true, id: null, title: "", author: "" };
    const playlistWaiters = {};
    let playlistSeq = 0;

    function sendCmd(cmd) {
        if (!frameWin) return;
        try { frameWin.postMessage(Object.assign({ kn: "cmd" }, cmd), frameOrigin); } catch (e) { /* frame gone */ }
    }

    function takeSnapshot(m) {
        if (typeof m.t === "number") { mirror.t = m.t; mirror.at = performance.now(); }
        if (typeof m.dur === "number") mirror.dur = m.dur;
        if (typeof m.state === "number") mirror.state = m.state;
        if (typeof m.muted === "boolean") mirror.muted = m.muted;
        if (m.id !== undefined) mirror.id = m.id;
        if (typeof m.title === "string") mirror.title = m.title;
        if (typeof m.author === "string") mirror.author = m.author;
    }

    window.addEventListener("message", (e) => {
        if (!BRIDGED || !frame || e.source !== frameWin || e.origin !== frameOrigin) return;
        const m = e.data;
        if (!m || m.kn !== "player") return;
        if (m.ev === "hello") {
            if (initDone) sendCmd({ cmd: "init", muted: !!initDone.muted });
        } else if (m.ev === "ready") {
            ready = true;
            if (initDone) { clearTimeout(initDone.timer); initDone.resolve(); initDone = null; }
            emit("ready");
            if (pendingId) { const id = pendingId; pendingId = null; play(id, pendingStart); }
        } else if (m.ev === "fail") {
            if (initDone) { clearTimeout(initDone.timer); initDone.reject(new Error(m.message || "The video page couldn't start.")); initDone = null; }
        } else if (m.ev === "state") {
            takeSnapshot(m);
            emit("state", m.data);
        } else if (m.ev === "error") {
            emit("error", m.data);
        } else if (m.ev === "tick") {
            takeSnapshot(m);
        } else if (m.ev === "playlist") {
            const w = playlistWaiters[m.reqId];
            if (w) { delete playlistWaiters[m.reqId]; if (m.error) w.reject(new Error(m.error)); else w.resolve(m.ids || []); }
        }
    });

    function initBridge(elementId, opts) {
        return new Promise((resolve, reject) => {
            const old = document.getElementById(elementId);
            const iframe = document.createElement("iframe");
            iframe.id = elementId;
            iframe.title = "Karaoke video";
            iframe.src = frameUrl();
            iframe.setAttribute("allow", "autoplay; fullscreen; encrypted-media; picture-in-picture");
            iframe.setAttribute("allowfullscreen", "");
            iframe.style.cssText = "border:0;width:100%;height:100%;";
            frame = iframe;
            frameOrigin = new URL(iframe.src, location.href).origin;
            initDone = {
                resolve: resolve,
                reject: reject,
                muted: !!(opts && opts.muted),
                timer: setTimeout(() => {
                    initDone = null;
                    reject(new Error("Couldn't reach the KarokNow video page (erictzh.github.io). Check the internet connection."));
                }, 20000),
            };
            old.parentNode.replaceChild(iframe, old);
            frameWin = iframe.contentWindow;
        });
    }

    function readPlaylistBridge(listId, timeoutMs) {
        return new Promise((resolve, reject) => {
            if (!ready) return reject(new Error("The video player isn't ready yet. Try again in a moment."));
            const reqId = "pl" + (++playlistSeq);
            const timer = setTimeout(() => { delete playlistWaiters[reqId]; reject(new Error("YouTube didn't send the playlist. Check the link, and that the playlist is public or unlisted.")); }, (timeoutMs || 15000) + 5000);
            playlistWaiters[reqId] = {
                resolve: (ids) => { clearTimeout(timer); resolve(ids); },
                reject: (err) => { clearTimeout(timer); reject(err); },
            };
            sendCmd({ cmd: "readPlaylist", listId: listId, reqId: reqId, timeoutMs: timeoutMs || 15000 });
        });
    }

    /* ================= the functions the app uses ================= */
    function init(elementId, opts) { return BRIDGED ? initBridge(elementId, opts) : initDirect(elementId, opts); }

    function play(id, start) {
        if (!ready) { pendingId = id; pendingStart = start || 0; return; }
        if (BRIDGED) return sendCmd({ cmd: "play", id: id, start: start || 0 });
        if (start) yt.loadVideoById({ videoId: id, startSeconds: start });
        else yt.loadVideoById(id);
    }
    function cue(id) {
        if (!ready) { pendingId = null; return; }
        if (BRIDGED) return sendCmd({ cmd: "cue", id: id });
        yt.cueVideoById(id);
    }
    function stop() { if (!ready) return; if (BRIDGED) sendCmd({ cmd: "stop" }); else yt.stopVideo(); }
    function pause() { if (!ready) return; if (BRIDGED) sendCmd({ cmd: "pause" }); else yt.pauseVideo(); }
    function resume() { if (!ready) return; if (BRIDGED) sendCmd({ cmd: "resume" }); else yt.playVideo(); }
    function restart() { if (!ready) return; if (BRIDGED) { sendCmd({ cmd: "seek", t: 0 }); sendCmd({ cmd: "resume" }); } else { yt.seekTo(0, true); yt.playVideo(); } }
    function state() { return ready ? (BRIDGED ? mirror.state : yt.getPlayerState()) : -1; }
    function time() {
        if (!ready) return 0;
        if (BRIDGED) return mirror.state === STATE.PLAYING ? mirror.t + (performance.now() - mirror.at) / 1000 : mirror.t;
        try { return yt.getCurrentTime() || 0; } catch (e) { return 0; }
    }
    /* Length of the video in seconds (0 when not known yet). An ad has a different length from the song. */
    function duration() {
        if (!ready) return 0;
        if (BRIDGED) return mirror.dur || 0;
        try { return yt.getDuration() || 0; } catch (e) { return 0; }
    }
    /* Speed (1 = normal). Used by extra screens to catch up or wait gently, without jumping. */
    let curRate = 1;
    function rate(r) {
        if (!ready || r === curRate) return;
        curRate = r;
        if (BRIDGED) { sendCmd({ cmd: "rate", r: r }); return; }
        try { yt.setPlaybackRate(r); } catch (e) { /* not offered for this video */ }
    }
    function seek(t) {
        if (!ready) return;
        if (BRIDGED) { sendCmd({ cmd: "seek", t: Math.max(0, t) }); mirror.t = Math.max(0, t); mirror.at = performance.now(); return; }
        yt.seekTo(Math.max(0, t), true);
    }
    function mute() { if (!ready) return; if (BRIDGED) { mirror.muted = true; sendCmd({ cmd: "mute" }); } else yt.mute(); }
    function unmute() {
        if (!ready) return;
        if (BRIDGED) { mirror.muted = false; return sendCmd({ cmd: "unmute" }); }
        yt.unMute();
        try { if (yt.getVolume() < 100) yt.setVolume(100); } catch (e) { /* keep the volume as it is */ }
    }
    function isMuted() {
        if (!ready) return true;
        if (BRIDGED) return mirror.muted;
        try { return yt.isMuted(); } catch (e) { return true; }
    }
    function videoData() {
        if (!ready) return null;
        if (BRIDGED) return mirror.id ? { video_id: mirror.id, title: mirror.title, author: mirror.author } : null;
        try { return yt.getVideoData(); } catch (e) { return null; }
    }
    function currentId() { const d = videoData(); return d ? d.video_id : null; }
    function readPlaylist(listId, timeoutMs) { return BRIDGED ? readPlaylistBridge(listId, timeoutMs) : readPlaylistDirect(listId, timeoutMs); }

    KN.player = {
        init, play, cue, stop, pause, resume, restart, state, time, seek, rate, duration, mute, unmute, isMuted, currentId, videoData, readPlaylist, on, STATE, loadApi,
        get bridged() { return BRIDGED; },
    };
})();
