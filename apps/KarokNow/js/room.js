/* room.js: the video window's side of the room. With the KarokNow helper running on this
   computer, guests on the same Wi-Fi open the guest page on their phones, type the room
   code, and add songs. This keeps a live connection to the helper, publishes what is
   playing and what's next, and hands guests' requests to app.js. */
(function () {
    "use strict";
    const KN = (window.KN = window.KN || {});

    let es = null;
    let settings = null;
    let handlers = {};
    let lastState = null;
    let pubTimer = null;
    const status = { open: false, connected: false, guests: 0, names: [], people: [], screens: 0, error: "", wifi: [] };
    let lastSync = null;

    function base() { return KN.search.helperAddress(settings); }
    function changed() { if (handlers.onStatus) handlers.onStatus(status); }

    function randomDigits(n) {
        let s = "";
        const a = new Uint32Array(n);
        (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.random() * 1e9; });
        for (const x of a) s += String(x % 10);
        return s;
    }
    function randomKey() {
        return randomDigits(12) + Date.now().toString(36);
    }

    function ensureCode(newCode) {
        if (newCode || !/^\d{4}$/.test(settings.roomCode || "")) settings.roomCode = randomDigits(4);
        if (!settings.roomKey || settings.roomKey.length < 8) settings.roomKey = randomKey();
        handlers.save();
    }

    async function loadWifi() {
        try {
            const r = await fetch(base() + "/health");
            const d = await r.json();
            status.wifi = Array.isArray(d.wifi) ? d.wifi : [];
            status.networks = Array.isArray(d.networks) ? d.networks : [];
            status.helperHasPace = Array.isArray(d.features) && d.features.indexOf("hold") >= 0;
        } catch (e) {
            status.wifi = [];
            status.networks = [];
        }
        changed();
    }

    function start(s, h, newCode) {
        stop();
        settings = s;
        handlers = h;
        ensureCode(newCode);
        status.open = true;
        status.error = "";
        const url = base() + "/room/events?role=host&code=" + encodeURIComponent(settings.roomCode) + "&key=" + encodeURIComponent(settings.roomKey);
        try { es = new EventSource(url); } catch (e) { status.error = "Couldn't reach the KarokNow helper at " + base() + "."; changed(); return; }
        es.onopen = () => {
            status.connected = true;
            status.error = "";
            changed();
            loadWifi();
            if (lastState) send("/room/state", { state: lastState });
            if (lastSync) send("/room/sync", { sync: lastSync });
        };
        es.onerror = () => {
            if (!es) return;
            status.connected = false;
            if (!status.error) status.error = "Can't reach the KarokNow helper at " + base() + ". Is it running on this computer? Trying again…";
            changed();
        };
        es.addEventListener("guests", (e) => {
            const d = JSON.parse(e.data);
            status.guests = d.count;
            status.names = d.names || [];
            status.screens = d.screens || 0;
            status.people = d.people || [];
            changed();
        });
        es.addEventListener("screenpos", (e) => { if (KN.room.onScreenPos) KN.room.onScreenPos(JSON.parse(e.data)); });
        es.addEventListener("lyrics", (e) => { if (KN.room.onLyrics) KN.room.onLyrics(JSON.parse(e.data)); });
        es.addEventListener("request", (e) => { if (handlers.onRequest) handlers.onRequest(JSON.parse(e.data)); });
        es.addEventListener("denied", (e) => {
            status.error = JSON.parse(e.data).error;
            closeOnly();
            changed();
        });
        es.addEventListener("replaced", () => {
            status.error = "The room moved to another KarokNow window.";
            closeOnly();
            changed();
        });
        changed();
    }

    function closeOnly() {
        if (es) { es.close(); es = null; }
        status.connected = false;
    }

    function stop() {
        closeOnly();
        status.open = false;
        status.guests = 0;
        status.names = [];
        status.screens = 0;
        if (KN.room.onLyrics) KN.room.onLyrics({ clear: true });
        changed();
    }

    function send(path, body) {
        if (!status.connected) return Promise.resolve();
        return fetch(base() + path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: settings.roomCode, key: settings.roomKey, ...body }),
        }).catch(() => {});
    }

    /* Called often; sends at most every quarter second, and only when something changed. */
    function publish(state) {
        const same = lastState && JSON.stringify(lastState) === JSON.stringify(state);
        lastState = state;
        if (same || !status.connected) return;
        clearTimeout(pubTimer);
        pubTimer = setTimeout(() => send("/room/state", { state: lastState }), 250);
    }

    function reply(guest, text, ok, extra) { send("/room/reply", { guest, text, ok: ok !== false, ...(extra || {}) }); }
    /* Roles (the helper keeps them): make someone an admin or a user again, or remove them from the room. */
    function setRole(pid, role) { return send("/room/role", { pid, role }); }
    function kick(pid) { return send("/room/kick", { pid }); }

    /* Where the main screen is in the song, for extra screens: { id, t (seconds), playing }.
       Sent straight away (no waiting), since timing matters. */
    function sync(data) {
        lastSync = data;
        send("/room/sync", { sync: data });
    }

    /* The address guests open, for the first (or chosen) Wi-Fi address. */
    function joinUrl(i) {
        const a = status.wifi[i || 0];
        return a ? a + "/join?code=" + settings.roomCode : "";
    }

    /* What the QR code holds. Many phone cameras don't treat a numbers-only address like
       http://192.168.1.20:8787 as a link, so by default the code is a normal https link to
       join.html on the published site, which sends the phone on to the room. That needs the
       phone to have internet for a moment; settings.roomDirectQr puts the direct address in
       the code instead, for hotspots without internet. */
    const PUBLIC_JOIN = "https://erictzh.github.io/KarokNow/join.html";
    function qrUrl(i) {
        const a = status.wifi[i || 0];
        if (!a) return "";
        if (settings.roomDirectQr) return joinUrl(i);
        return PUBLIC_JOIN + "#h=" + a.replace(/^https?:\/\//, "") + "&c=" + settings.roomCode;
    }

    /* A QR code as an SVG string (the vendored qrcode-generator). */
    function qrSvg(text) {
        if (!text || typeof qrcode !== "function") return "";
        const q = qrcode(0, "M");
        q.addData(text);
        q.make();
        return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    }

    /* The main screen's own words (saved with a song) and its scrolling: goes to the helper, which tells every screen and phone. */
    function lyrics(action, body) { return send("/room/lyrics", { action, ...(body || {}) }); }

    KN.room = { start, stop, publish, reply, setRole, kick, sync, lyrics, joinUrl, qrUrl, qrSvg, status, loadWifi };
})();
