/* player.js: loads the YouTube IFrame API and wraps the embedded player.
   KarokNow plays one video at a time with loadVideoById, so the app owns the order.
   readPlaylist() uses a second, hidden player to read the video IDs of a YouTube playlist. */
(function () {
    "use strict";
    const KN = (window.KN = window.KN || {});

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

    const handlers = { state: [], error: [], ready: [] };
    function on(name, fn) { handlers[name].push(fn); }
    function emit(name, arg) { for (const fn of handlers[name]) { try { fn(arg); } catch (e) { console.error(e); } } }

    let yt = null;       // the YT.Player
    let ready = false;
    let pendingId = null;

    function playerVars() {
        const v = { playsinline: 1, rel: 0, iv_load_policy: 3, fs: 1 };
        if (location.protocol.startsWith("http")) v.origin = location.origin;
        return v;
    }

    /* opts.muted: start muted (an extra screen), which also lets it start without a tap. */
    async function init(elementId, opts) {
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

    let pendingStart = 0;
    function play(id, start) {
        if (!ready) { pendingId = id; pendingStart = start || 0; return; }
        if (start) yt.loadVideoById({ videoId: id, startSeconds: start });
        else yt.loadVideoById(id);
    }
    function cue(id) {
        if (!ready) { pendingId = null; return; }
        yt.cueVideoById(id);
    }
    function stop() { if (ready) yt.stopVideo(); }
    function pause() { if (ready) yt.pauseVideo(); }
    function resume() { if (ready) yt.playVideo(); }
    function restart() { if (ready) { yt.seekTo(0, true); yt.playVideo(); } }
    function state() { return ready ? yt.getPlayerState() : -1; }
    function time() { try { return ready ? yt.getCurrentTime() || 0 : 0; } catch (e) { return 0; } }
    function seek(t) { if (ready) yt.seekTo(Math.max(0, t), true); }
    function mute() { if (ready) yt.mute(); }
    function unmute() { if (ready) { yt.unMute(); try { if (yt.getVolume() < 100) yt.setVolume(100); } catch (e) { /* keep the volume as it is */ } } }
    function isMuted() { try { return ready ? yt.isMuted() : true; } catch (e) { return true; } }
    function currentId() { const d = videoData(); return d ? d.video_id : null; }
    function videoData() {
        try { return ready ? yt.getVideoData() : null; } catch (e) { return null; }
    }

    /* Read every video ID of a YouTube playlist. getPlaylist() is often empty right
       after loading, so keep asking for a while. */
    async function readPlaylist(listId, timeoutMs) {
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

    const STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };

    KN.player = { init, play, cue, stop, pause, resume, restart, state, time, seek, mute, unmute, isMuted, currentId, videoData, readPlaylist, on, STATE, loadApi };
})();
