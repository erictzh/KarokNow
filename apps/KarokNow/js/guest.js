/* guest.js: the guest page. Opened from the KarokNow helper on the host's computer
   (http://<computer>:8787/join), so every request goes to the same address. */
(function () {
    "use strict";
    const KN = window.KN;
    const $ = (id) => document.getElementById(id);
    const KEY = "karoknow:guest";
    const SEARCH_COOLDOWN_MS = 10000; // the helper allows one search every 10 seconds per phone

    function loadMe() {
        try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
    }
    function saveMe() {
        try { localStorage.setItem(KEY, JSON.stringify({ name: me.name, code: me.code })); } catch (e) { /* private mode */ }
    }
    const me = loadMe();
    // Each tab is its own guest (two tabs on one phone mustn't push each other out);
    // the name and room code are shared by the phone's tabs.
    me.id = (() => {
        try {
            let id = sessionStorage.getItem(KEY + ":id");
            if (!id) { id = "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); sessionStorage.setItem(KEY + ":id", id); }
            return id;
        } catch (e) {
            return "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        }
    })();

    let es = null;
    let room = null;          // last state from the host
    let searchReadyAt = 0;
    let searchTimer = null;

    function msg(el, text, kind) {
        el.textContent = text || "";
        el.classList.toggle("is-warn", kind === "warn");
        el.classList.toggle("is-ok", kind === "ok");
    }

    /* ---- Joining ---- */
    function showJoin(error) {
        if (es) { es.close(); es = null; }
        $("g-room").hidden = true;
        $("g-join").hidden = false;
        $("g-leave").hidden = true;
        $("g-name").value = me.name || "";
        $("g-code").value = me.code || "";
        msg($("g-join-msg"), error || "", error ? "warn" : "");
    }

    function join() {
        const name = $("g-name").value.trim();
        const code = $("g-code").value.replace(/\D/g, "");
        if (!name) return msg($("g-join-msg"), "Type your name first.", "warn");
        if (code.length < 4) return msg($("g-join-msg"), "Type the 4-digit room code shown on the TV.", "warn");
        me.name = name;
        me.code = code;
        saveMe();
        connect();
    }

    function connect() {
        if (es) es.close();
        $("g-join").hidden = true;
        $("g-room").hidden = false;
        $("g-leave").hidden = false;
        banner("Connecting…");
        es = new EventSource("/room/events?role=guest&code=" + encodeURIComponent(me.code) + "&guest=" + encodeURIComponent(me.id) + "&name=" + encodeURIComponent(me.name));
        es.addEventListener("state", (e) => { room = JSON.parse(e.data); render(); });
        es.addEventListener("reply", (e) => {
            const d = JSON.parse(e.data);
            msg($("g-msg"), d.text, d.ok ? "ok" : "warn");
        });
        es.addEventListener("denied", (e) => {
            const d = JSON.parse(e.data);
            me.code = "";
            saveMe();
            showJoin(d.error);
        });
        es.onerror = () => { if (es && es.readyState !== 2) banner("Lost the connection to the room. Trying again… (Are you still on the same Wi-Fi?)"); };
    }

    function banner(text) {
        $("g-banner").textContent = text || "";
        $("g-banner").hidden = !text;
    }

    /* ---- Showing the room ---- */
    function render() {
        if (!room) return;
        banner(room.hostOnline ? "" : "The video screen isn't connected right now. You can still look; adding songs will work again when it's back.");
        const now = room.now;
        const title = now ? now.title || "A song" : room.upNextSoon ? "Up next: " + room.upNextSoon : room.idle || "Nothing yet";
        $("g-now-title").textContent = title;
        $("g-now-by").textContent = now && now.by ? "Sung by " + now.by : "";
        $("g-now-thumb").hidden = !now;
        if (now) $("g-now-thumb").src = KN.sources.thumbUrl(now.id);
        $("g-controls").hidden = !room.guestControls;
        $("g-toggle").textContent = room.playing ? "Pause" : "Play";

        const list = $("g-queue");
        list.textContent = "";
        const q = room.queue || [];
        if (!q.length) {
            const li = document.createElement("li");
            li.className = "g-empty";
            li.textContent = "Nothing in the queue yet. Add a song!";
            list.appendChild(li);
        }
        q.forEach((s, i) => {
            const li = document.createElement("li");
            if (s.by && me.name && s.by.toLowerCase() === me.name.toLowerCase()) li.classList.add("is-mine");
            const n = document.createElement("span");
            n.className = "g-num";
            n.textContent = String(i + 1);
            const img = document.createElement("img");
            img.alt = "";
            img.loading = "lazy";
            img.onerror = () => { img.style.visibility = "hidden"; };
            img.src = KN.sources.thumbUrl(s.id);
            const t = document.createElement("div");
            t.className = "g-q-text";
            const a = document.createElement("div");
            a.className = "g-q-title";
            a.textContent = s.title || "A song";
            const b = document.createElement("div");
            b.className = "g-by";
            b.textContent = s.by || "";
            t.append(a, b);
            li.append(n, img, t);
            list.appendChild(li);
        });
        const extra = [];
        if (room.queueMore) extra.push("+" + room.queueMore + " more");
        if (room.shuffle) extra.push("shuffle is on, so the order may change");
        $("g-queue-info").textContent = extra.length ? "(" + extra.join(", ") + ")" : "";
    }

    /* ---- Asking the host ---- */
    async function request(body) {
        try {
            const r = await fetch("/room/request", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code: me.code, guest: me.id, name: me.name, ...body }),
            });
            if (r.ok) return true;
            const d = await r.json().catch(() => ({}));
            msg($("g-msg"), d.error || "That didn't work. Try again.", "warn");
        } catch (e) {
            msg($("g-msg"), "Couldn't reach the room. Are you still on the same Wi-Fi?", "warn");
        }
        return false;
    }

    async function addSong(id, info, button) {
        if (button) button.disabled = true;
        msg($("g-msg"), "Sending…");
        let title = info && info.title, channel = info && info.channel;
        if (!title) {
            // Look the name up (gives up after a few seconds; the host finds it too).
            const res = await Promise.race([KN.sources.lookup(id), new Promise((r) => setTimeout(() => r({}), 3000))]);
            title = res.title || "";
            channel = res.channel || "";
        }
        const ok = await request({ action: "add", id, title, channel });
        if (!ok && button) button.disabled = false;
        return ok;
    }

    function addLink() {
        const text = $("g-link").value;
        const id = KN.sources.videoIdFrom(text.trim().split(/\s+/).find((p) => KN.sources.videoIdFrom(p)) || "");
        if (!id) return msg($("g-msg"), text.trim() ? "That doesn't look like a YouTube video link." : "Paste a YouTube link first.", "warn");
        addSong(id, null, $("g-link-btn")).then((ok) => { if (ok) $("g-link").value = ""; $("g-link-btn").disabled = false; });
    }

    /* ---- Searching (through the helper) ---- */
    function searchCountdown() {
        clearInterval(searchTimer);
        const b = $("g-search-btn");
        const tick = () => {
            const left = Math.ceil((searchReadyAt - Date.now()) / 1000);
            if (left > 0) { b.disabled = true; b.textContent = left > 90 ? "Wait " + Math.ceil(left / 60) + "m" : "Wait " + left + "s"; }
            else { b.disabled = false; b.textContent = "Search"; clearInterval(searchTimer); suggestManual(false); }
        };
        tick();
        searchTimer = setInterval(tick, 1000);
    }

    /* Manual search: open YouTube itself (always works, even while the helper's search rests). */
    function manualSearch() {
        const text = $("g-search").value.trim();
        if (!text) {
            msg($("g-msg"), "Type a song or singer in the search box first.", "warn");
            $("g-search").focus();
            return;
        }
        const q = /karaoke/i.test(text) ? text : text + " karaoke";
        window.open("https://www.youtube.com/results?search_query=" + encodeURIComponent(q), "_blank", "noopener");
        msg($("g-msg"), "Copy the link of the video you want, then paste it below and press Add.");
    }

    /* While search waits a long time (the helper is resting), point to Manual search. */
    function suggestManual(on) {
        $("g-manual").classList.toggle("is-suggested", on);
    }

    async function search() {
        const text = $("g-search").value.trim();
        if (!text) return msg($("g-msg"), "Type a song or singer first.", "warn");
        if (Date.now() < searchReadyAt) return;
        const q = /karaoke/i.test(text) ? text : text + " karaoke";
        $("g-search-btn").disabled = true;
        $("g-search-btn").textContent = "Searching…";
        msg($("g-msg"), "");
        let data = {}, r = null;
        try {
            r = await fetch("/search?q=" + encodeURIComponent(q));
            data = await r.json().catch(() => ({}));
        } catch (e) {
            data = { error: "Couldn't reach the room. Are you still on the same Wi-Fi?" };
        }
        if (r && r.ok) {
            suggestManual(false);
            if (!data.cached) searchReadyAt = Date.now() + SEARCH_COOLDOWN_MS;
            showResults(data.results || []);
            if (!(data.results || []).length) msg($("g-msg"), "Nothing found. Try other words, or paste a link.", "warn");
        } else {
            if (data.retryAfter) searchReadyAt = Date.now() + data.retryAfter * 1000;
            const resting = !data.retryAfter || data.retryAfter > 60;
            const err = (data.error || "Search didn't work.").replace(/ Use Search on YouTube (for now|until tomorrow)\./, "");
            msg($("g-msg"), err + (resting ? " Use Manual search meanwhile." : ""), "warn");
            if (resting) suggestManual(true);
        }
        searchCountdown();
    }

    function showResults(results) {
        const box = $("g-results");
        box.textContent = "";
        for (const r of results) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "g-result";
            const img = document.createElement("img");
            img.alt = "";
            img.loading = "lazy";
            img.onerror = () => { img.style.visibility = "hidden"; };
            img.src = KN.sources.thumbUrl(r.id);
            const t = document.createElement("div");
            t.className = "g-result-text";
            const a = document.createElement("div");
            a.className = "g-result-title";
            a.textContent = r.title;
            const c = document.createElement("div");
            c.className = "g-result-sub";
            c.textContent = [r.channel, r.length].filter(Boolean).join(" · ");
            t.append(a, c);
            const add = document.createElement("span");
            add.className = "g-result-add";
            add.textContent = "Add";
            b.append(img, t, add);
            b.addEventListener("click", () => addSong(r.id, r, b).then((ok) => { if (ok) add.textContent = "Sent"; }));
            box.appendChild(b);
        }
    }

    /* ---- Start ---- */
    $("g-build").textContent = KN.BUILD || "?";
    $("g-join-btn").addEventListener("click", join);
    $("g-code").addEventListener("keydown", (e) => { if (e.key === "Enter") join(); });
    $("g-name").addEventListener("keydown", (e) => { if (e.key === "Enter") $("g-code").focus(); });
    $("g-leave").addEventListener("click", () => { me.code = ""; saveMe(); showJoin(""); });
    $("g-search-btn").addEventListener("click", search);
    $("g-search").addEventListener("keydown", (e) => { if (e.key === "Enter") search(); });
    $("g-link-btn").addEventListener("click", addLink);
    $("g-yt").addEventListener("click", manualSearch);
    $("g-link").addEventListener("keydown", (e) => { if (e.key === "Enter") addLink(); });
    $("g-toggle").addEventListener("click", () => request({ action: "toggle" }));
    $("g-next").addEventListener("click", () => request({ action: "next" }));

    const fromLink = new URLSearchParams(location.search).get("code");
    if (fromLink) {
        me.code = fromLink.replace(/\D/g, "");
        history.replaceState(null, "", location.pathname);
    }
    if (me.name && me.code) connect();
    else showJoin("");
    if (fromLink && !me.name) $("g-name").focus();
})();
