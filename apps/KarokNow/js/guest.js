/* guest.js: the guest page. Opened from the KarokNow helper on the host's computer
   (http://<computer>:8787/join), so every request goes to the same address. */
(function () {
    "use strict";
    const KN = window.KN;
    const $ = (id) => document.getElementById(id);
    // Plain icons for the player buttons (so they look the same on every phone).
    const ICON = {
        prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2.4v14H6zM20 5v14L9.5 12z"/></svg>',
        next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.6 5H18v14h-2.4zM4 5l10.5 7L4 19z"/></svg>',
        play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
        pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z"/></svg>',
        restart: '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round"><path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4.5h4.5"/></svg>',
    };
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

    // The phone's own token (kept in this browser): it keeps its role (admin or not) when the page is reloaded or reopened.
    const dev = (() => {
        try {
            let d = localStorage.getItem(KEY + ":dev");
            if (!d) { d = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); localStorage.setItem(KEY + ":dev", d); }
            return d;
        } catch (e) { return me.id; }
    })();
    /* A plain description of this device for the host's list ("iPhone", "Samsung phone"...). */
    function deviceLabel() {
        const ua = navigator.userAgent || "";
        if (/iPad/.test(ua)) return "iPad";
        if (/iPhone/.test(ua)) return "iPhone";
        if (/Android/.test(ua)) return /SM-|Samsung/i.test(ua) ? "Samsung phone" : /Pixel/.test(ua) ? "Pixel phone" : /Mobile/.test(ua) ? "Android phone" : "Android tablet";
        if (/Windows/.test(ua)) return "Windows PC";
        if (/Macintosh/.test(ua)) return "Mac";
        if (/CrOS/.test(ua)) return "Chromebook";
        return "Phone";
    }

    let es = null;
    let room = null;          // last state from the host
    let people = [];          // who is in the room (admins only get this)
    let openQueueId = null;   // an admin tapped this song in the queue
    let searchReadyAt = 0;
    let searchTimer = null;
    let screenMode = new URLSearchParams(location.search).get("screen") === "1"; // an extra screen showing the video

    let toastTimer = 0;
    function flash(text, warn) {
        const el = $("g-toast");
        if (!el) return;
        el.textContent = text;
        el.classList.toggle("is-warn", !!warn);
        el.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
    }
    function msg(el, text, kind) {
        el.textContent = text || "";
        el.classList.toggle("is-warn", kind === "warn");
        el.classList.toggle("is-ok", kind === "ok");
    }

    /* ---- Joining ---- */
    function showJoin(error) {
        if (es) { es.close(); es = null; }
        if (screenMode) leaveScreenView();
        // An extra screen only needs the room code.
        $("g-name").hidden = screenMode;
        document.querySelector(".g-name-label").hidden = screenMode;
        document.querySelector(".g-h1").textContent = screenMode ? "Show the karaoke video here" : "Join the karaoke room";
        $("g-room").hidden = true;
        $("g-join").hidden = false;
        $("g-leave").hidden = true;
        $("g-settings-btn").hidden = true;
        document.body.classList.remove("g-in-room");
        $("g-name").value = me.name || "";
        $("g-code").value = me.code || "";
        msg($("g-join-msg"), error || "", error ? "warn" : "");
    }

    function join() {
        const name = $("g-name").value.trim();
        const code = $("g-code").value.replace(/\D/g, "");
        if (!name && !screenMode) return msg($("g-join-msg"), "Type your name first.", "warn");
        if (code.length < 4) return msg($("g-join-msg"), "Type the 4-digit room code shown on the TV.", "warn");
        if (name) me.name = name;
        me.code = code;
        saveMe();
        connect();
    }

    function connect() {
        if (es) es.close();
        $("g-join").hidden = true;
        $("g-room").hidden = false;
        $("g-leave").hidden = false;
        document.body.classList.add("g-in-room");
        banner("Connecting…");
        es = new EventSource("/room/events?role=guest&code=" + encodeURIComponent(me.code) + "&guest=" + encodeURIComponent(me.id)
            + "&name=" + encodeURIComponent(screenMode ? "" : me.name || "") + (screenMode ? "&screen=1" : "&dev=" + encodeURIComponent(dev) + "&device=" + encodeURIComponent(deviceLabel())));
        es.addEventListener("state", (e) => { room = JSON.parse(e.data); render(); renderRole(); if (!$("g-set").hidden) renderSettings(); if (screenMode) renderScreen(); });
        es.addEventListener("people", (e) => { people = JSON.parse(e.data).people || []; renderPeople(); });
        es.addEventListener("sync", (e) => onSync(JSON.parse(e.data)));
        es.addEventListener("lyrics", (e) => onLyrics(JSON.parse(e.data)));
        lyPhone.clear(); lyTv.clear(); lyTvHidden = false; lyEditing = false;
        $("g-lyrics").hidden = true; $("g-ly-toggle").hidden = true;
        renderLyrics();
        if (screenMode) showScreenView();
        es.addEventListener("reply", (e) => {
            const d = JSON.parse(e.data);
            msg($("g-msg"), d.text, d.ok ? "ok" : "warn");
            if (!$("g-pane-lyrics").hidden) msg($("g-ly-msg"), d.text, d.ok ? "ok" : "warn"); // answers to what was pressed on the Lyrics tab
            if ($("g-pane-add").hidden) flash(d.text, !d.ok); // the Add tab shows it in its own place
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

    /* ---- What this phone may do ---- */
    const you = () => (room && room.you) || null;
    const isAdmin = () => !!(you() && you().admin);                       // admin powers (a real admin, or "everyone is an admin")
    const isRealAdmin = () => !!(you() && you().role === "admin");         // may also make others admin
    const canControl = () => (you() ? !!(you().admin || you().owner) : !!(room && room.guestControls));
    const canLyrics = () => (you() ? !!(you().admin || you().owner) : true);

    function renderRole() {
        $("g-admin-tag").hidden = !isRealAdmin();
        $("g-tab-people").hidden = !isRealAdmin();
        $("g-settings-btn").hidden = !isRealAdmin();
        if (!isRealAdmin()) closeSettings();
        $("g-tab-add").textContent = isRealAdmin() ? "Add" : "Add a song"; // keeps four tabs on one line
        if (!isRealAdmin() && !$("g-pane-people").hidden) showTab("add");
        renderLyrics();
        renderPeople();
        handlePendingPromote();
    }

    /* ---- One-time code: show mine, or scan someone's (admins) ---- */
    let codeTimer = 0;
    let pendingPromote = (new URLSearchParams(location.search).get("promote") || "").toUpperCase(); // from a code link opened by an ordinary camera app
    if (pendingPromote) { const q = new URLSearchParams(location.search); q.delete("promote"); history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q.toString() : "")); }

    function closeMyCode() { clearInterval(codeTimer); $("g-mycode").hidden = true; $("g-code-back").hidden = true; $("g-code-qr").textContent = ""; }
    async function showMyCode() {
        $("g-mycode").hidden = false;
        $("g-code-back").hidden = false;
        $("g-code-qr").textContent = "";
        $("g-code-text").textContent = "";
        $("g-code-left").textContent = "Making a code…";
        clearInterval(codeTimer);
        let d;
        try {
            const r = await fetch("/room/mycode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: me.code, guest: me.id }) });
            d = await r.json();
            if (!r.ok) throw new Error(d.error || "That didn't work.");
        } catch (e) { $("g-code-left").textContent = e.message || "Couldn't reach the room."; return; }
        // The link in the code: a normal camera app can open it too.
        const link = location.origin + "/promote?t=" + d.token;
        try { const q = qrcode(0, "M"); q.addData(link); q.make(); $("g-code-qr").innerHTML = q.createSvgTag({ cellSize: 6, margin: 1, scalable: true }); } catch (e) { $("g-code-qr").textContent = ""; }
        $("g-code-text").textContent = d.token;
        const until = Date.now() + d.ttl * 1000;
        const tick = () => {
            const left = Math.max(0, Math.round((until - Date.now()) / 1000));
            if (left <= 0) { clearInterval(codeTimer); $("g-code-qr").textContent = ""; $("g-code-text").textContent = ""; $("g-code-left").textContent = "This code has run out. Make a new one."; return; }
            $("g-code-left").textContent = "Works for " + Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + ", then it runs out.";
        };
        tick();
        codeTimer = setInterval(tick, 1000);
    }
    document.addEventListener("kn-show-code", () => { if (me.code) showMyCode(); });
    $("g-code-close").addEventListener("click", closeMyCode);
    $("g-code-back").addEventListener("click", closeMyCode);
    $("g-code-new").addEventListener("click", showMyCode);

    /* Read a QR code from a photo (the live camera isn't allowed on a plain http address). */
    function decodeQrFromFile(file) {
        return new Promise((resolve) => {
            const img = new Image();
            const url = URL.createObjectURL(file);
            img.onload = () => {
                let found = null;
                for (const maxSide of [1000, 1600, 600]) {
                    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
                    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
                    const cv = document.createElement("canvas");
                    cv.width = w; cv.height = h;
                    const cx = cv.getContext("2d");
                    cx.drawImage(img, 0, 0, w, h);
                    try { found = jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "attemptBoth" }); } catch (e) { found = null; }
                    if (found) break;
                }
                URL.revokeObjectURL(url);
                resolve(found ? found.data : null);
            };
            img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
            img.src = url;
        });
    }
    const tokenFromText = (t) => { const m = /[?&]t=([A-Za-z0-9]{6,24})/.exec(t || "") || /^([A-Za-z0-9]{6,24})$/.exec((t || "").trim()); return m ? m[1].toUpperCase() : ""; };

    let promoteToken = "";
    function closePromote() { $("g-promote").hidden = true; $("g-promote-back").hidden = true; promoteToken = ""; }
    async function scanPost(token, confirm) {
        const r = await fetch("/room/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: me.code, guest: me.id, token, confirm: !!confirm }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "That didn't work.");
        return d;
    }
    /* Look the code up, then ask "Make <name> an admin?". */
    async function askPromote(token) {
        try {
            const d = await scanPost(token, false);
            if (d.role === "admin") return flash(d.name + " is already an admin.");
            promoteToken = token;
            $("g-promote-text").textContent = "Make " + d.name + " an admin?";
            $("g-promote").hidden = false;
            $("g-promote-back").hidden = false;
        } catch (e) { flash(e.message || "Couldn't reach the room.", true); }
    }
    $("g-promote-no").addEventListener("click", closePromote);
    $("g-promote-back").addEventListener("click", closePromote);
    $("g-promote-yes").addEventListener("click", async () => {
        const t = promoteToken;
        closePromote();
        try { const d = await scanPost(t, true); flash(d.name + " is an admin now."); } catch (e) { flash(e.message || "Couldn't reach the room.", true); }
    });
    $("g-scan-btn").addEventListener("click", () => { $("g-scan-file").value = ""; $("g-scan-file").click(); });
    $("g-scan-file").addEventListener("change", async () => {
        const f = $("g-scan-file").files && $("g-scan-file").files[0];
        if (!f) return;
        $("g-scan-file").value = ""; // so taking the same photo again still counts
        flash("Reading the code…");
        const text = await decodeQrFromFile(f);
        const token = tokenFromText(text);
        if (!token) return flash("Couldn't find a code in that photo. Try again, closer and in focus.", true);
        askPromote(token);
    });
    // A code link opened from an ordinary camera app: once in the room as an admin, ask to confirm.
    function handlePendingPromote() {
        if (!pendingPromote || !you()) return;
        const t = pendingPromote;
        pendingPromote = "";
        if (!isRealAdmin()) return flash("Only an admin can use someone's code.", true);
        askPromote(t);
    }

    /* Room settings (real admins): the main screen's own switches, from the phone. */
    function renderSettings() {
        if (!room) return;
        const st = room.settings || {};
        const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.checked = !!v; };
        set("g-set-everyone", room.guestControls);
        set("g-set-sound", !st.muted);
        set("g-set-pace", st.pace);
        set("g-set-shuffle", room.shuffle);
        if (document.activeElement !== $("g-set-repeat")) $("g-set-repeat").value = st.repeat || "off";
        if (document.activeElement !== $("g-set-limit")) $("g-set-limit").value = String(st.songLimit || 0);
        $("g-set-code").textContent = room.code || me.code || "";
    }
    function openSettings() { renderSettings(); $("g-set-back").hidden = false; $("g-set").hidden = false; }
    function closeSettings() { $("g-set-back").hidden = true; $("g-set").hidden = true; }
    /* The room code in the settings is a link: it shows the QR code for joining (the same one the main screen shows). */
    const PUBLIC_JOIN = "https://erictzh.github.io/KarokNow/join.html";
    function showJoinQr() {
        const code = (room && room.code) || me.code || "";
        // Like the main screen: a normal https link that sends the phone on to the room, or (no internet) the room's own address.
        const direct = !!(room && room.settings && room.settings.directQr);
        const link = direct ? location.origin + "/join?code=" + code : PUBLIC_JOIN + "#h=" + location.host + "&c=" + code;
        try { const q = qrcode(0, "M"); q.addData(link); q.make(); $("g-joinqr-qr").innerHTML = q.createSvgTag({ cellSize: 6, margin: 1, scalable: true }); } catch (e) { $("g-joinqr-qr").textContent = ""; }
        $("g-joinqr-code").textContent = code;
        $("g-joinqr-url").textContent = location.origin + "/join?code=" + code;
        $("g-joinqr").hidden = false;
        $("g-join-back").hidden = false;
    }
    function closeJoinQr() { $("g-joinqr").hidden = true; $("g-join-back").hidden = true; }
    $("g-set-code").addEventListener("click", (e) => { e.preventDefault(); showJoinQr(); });
    $("g-joinqr-close").addEventListener("click", closeJoinQr);
    $("g-join-back").addEventListener("click", closeJoinQr);
    $("g-settings-btn").addEventListener("click", openSettings);
    $("g-set-close").addEventListener("click", closeSettings);
    $("g-set-back").addEventListener("click", closeSettings);
    const setting = (id, key, valueOf) => $(id).addEventListener("change", async () => {
        const ok = await request({ action: "setting", key, value: valueOf() });
        if (!ok) { renderSettings(); flash(lastRequestError || "That didn't work.", true); } // the switch goes back to what the main screen really has
        else flash("Done.");
    });
    setting("g-set-everyone", "everyoneAdmin", () => $("g-set-everyone").checked);
    setting("g-set-sound", "muted", () => !$("g-set-sound").checked);
    setting("g-set-pace", "pace", () => $("g-set-pace").checked);
    setting("g-set-shuffle", "shuffle", () => $("g-set-shuffle").checked);
    setting("g-set-repeat", "repeat", () => $("g-set-repeat").value);
    setting("g-set-limit", "songLimit", () => { const n = Math.max(0, Math.min(50, Math.floor(Number($("g-set-limit").value) || 0))); $("g-set-limit").value = String(n); return n; });

    /* The People tab (real admins): make others admin or a normal guest. */
    function renderPeople() {
        const ul = $("g-people");
        if (!ul) return;
        ul.textContent = "";
        const myPid = you() && you().pid;
        for (const p of people) {
            const li = document.createElement("li");
            if (!p.online) li.classList.add("is-offline");
            const dot = document.createElement("span");
            dot.className = "g-person-dot";
            const name = document.createElement("span");
            name.className = "g-person-name";
            name.textContent = p.name + (p.pid === myPid ? " (you)" : "");
            li.append(dot, name);
            if (p.role === "admin") { const r = document.createElement("span"); r.className = "g-person-role"; r.textContent = "Admin"; li.appendChild(r); }
            if (p.pid !== myPid) {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.textContent = p.role === "admin" ? "Remove admin" : "Make admin";
                btn.addEventListener("click", async () => {
                    btn.disabled = true;
                    try {
                        const r = await fetch("/room/role", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: me.code, guest: me.id, pid: p.pid, role: p.role === "admin" ? "user" : "admin" }) });
                        if (!r.ok) { const d = await r.json().catch(() => ({})); flash(d.error || "That didn't work.", true); }
                    } catch (e) { msg($("g-msg"), "Couldn't reach the room.", "warn"); }
                });
                li.appendChild(btn);
                if (p.role !== "admin") {
                    const rm = document.createElement("button");
                    rm.type = "button";
                    rm.textContent = "Remove";
                    rm.title = "Remove from the room until the host makes a new code";
                    rm.addEventListener("click", async () => {
                        if (!confirm("Remove " + p.name + " from the room? They can't come back until the host makes a new code.")) return;
                        try {
                            const r = await fetch("/room/kick", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: me.code, guest: me.id, pid: p.pid }) });
                            if (!r.ok) { const d = await r.json().catch(() => ({})); flash(d.error || "That didn't work.", true); }
                        } catch (e) { flash("Couldn't reach the room.", true); }
                    });
                    li.appendChild(rm);
                }
            }
            ul.appendChild(li);
        }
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
        $("g-controls").hidden = !canControl();
        const limit = (room.settings && room.settings.songLimit) || 0;
        const mine = (room.queue || []).filter((s) => s.by && me.name && s.by.toLowerCase() === me.name.toLowerCase()).length;
        $("g-limit-note").hidden = !(limit > 0 && !isRealAdmin());
        $("g-limit-note").textContent = limit > 0 ? "Each guest can have " + limit + (limit === 1 ? " song" : " songs") + " waiting at a time. You have " + mine + " waiting." : "";
        $("g-toggle").innerHTML = room.playing ? ICON.pause : ICON.play;
        $("g-toggle").title = room.playing ? "Pause" : "Play";
        $("g-prev").innerHTML = ICON.prev;
        $("g-next").innerHTML = ICON.next;
        $("g-restart").innerHTML = ICON.restart;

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
            if (isAdmin()) {
                li.classList.add("is-actionable");
                li.addEventListener("click", (e) => { if (e.target.closest(".g-q-actions")) return; openQueueId = openQueueId === s.id ? null : s.id; render(); });
                if (openQueueId === s.id) {
                    const bar = document.createElement("div");
                    bar.className = "g-q-actions";
                    [["Play now", "play"], ["Play next", "playnext"], ["Remove", "remove"]].forEach((x) => {
                        const btn = document.createElement("button");
                        btn.type = "button";
                        btn.textContent = x[0];
                        btn.addEventListener("click", async () => { if (await request({ action: x[1], id: s.id })) openQueueId = null; });
                        bar.appendChild(btn);
                    });
                    li.appendChild(bar);
                }
            }
            list.appendChild(li);
        });
        const total = q.length + (room.queueMore || 0);
        const countEl = $("g-queue-count");
        const had = countEl.textContent;
        countEl.textContent = total ? String(total) : "";
        if (had !== countEl.textContent && had !== "") { countEl.classList.remove("is-bump"); void countEl.offsetWidth; countEl.classList.add("is-bump"); }
        const extra = [];
        if (room.queueMore) extra.push("+" + room.queueMore + " more");
        if (room.shuffle) extra.push("shuffle is on, so the order may change");
        $("g-queue-info").textContent = extra.length ? "(" + extra.join(", ") + ")" : "";
    }

    /* ---- Asking the host ---- */
    let lastRequestError = "";
    async function request(body) {
        lastRequestError = "";
        try {
            const r = await fetch("/room/request", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(Object.assign({ code: me.code, guest: me.id, name: me.name }, body)),
            });
            if (r.ok) return true;
            const d = await r.json().catch(() => ({}));
            lastRequestError = d.error || "That didn't work. Try again.";
            msg($("g-msg"), d.error || "That didn't work. Try again.", "warn");
            if (!$("g-pane-lyrics").hidden) msg($("g-ly-msg"), d.error || "That didn't work. Try again.", "warn");
            if ($("g-pane-add").hidden) flash(d.error || "That didn't work. Try again.", true);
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

    /* ---- Extra screen: show the video and follow the main screen ----
       The main screen sends { id, t, playing } on every change and every 2 seconds; "age" is how
       many ms ago that was. This screen plays the same video muted and seeks when it drifts more
       than DRIFT_MAX seconds away. */
    const DRIFT_SOFT = 1.0;      // seconds apart before a gentle jump...
    const DRIFT_HARD = 3.0;      // ...and before an immediate one (after a long stall, an ad, a new song)
    const NUDGE_START = 0.6;     // seconds apart before this screen speeds up or slows down a little...
    const NUDGE_STOP = 0.2;      // ...until it is this close again
    const SOFT_REST_MS = 6000;   // after a jump, wait this long before another gentle one
    const PAUSE_WAIT_MS = 700;   // the main screen must stay paused this long before this one pauses
    let lead = 0.5;              // aim this many seconds ahead when jumping: restarting takes a moment. Learned per screen.
    let sync = null;             // { id, t, playing, at (performance.now() when t was true), changedAt }
    let playerReady = false;
    let loadedId = null;
    let quietUntil = 0;          // no checks right after loading or a jump
    let softAllowedAt = 0;
    let awaitingStart = false;   // a jump or load was just made: measure how late the video really restarts
    let jumps = 0, stalls = 0, offset = 0;
    let lastState = -1;
    let barTimer = null;
    let started = false;         // the person pressed Start (needed before the browser allows sound)
    let errorFor = null;         // video ID this screen could not play, and why
    let errorCode = 0;
    const ERROR_TEXT = {
        2: "The video link isn't valid.",
        5: "This browser can't play this video (the video format isn't supported here).",
        100: "The video was removed or made private.",
        101: "The uploader doesn't allow this video to play outside YouTube, or it needs a signed-in, age-verified viewer.",
        150: "The uploader doesn't allow this video to play outside YouTube, or it needs a signed-in, age-verified viewer.",
    };

    function expected() {
        if (!sync) return 0;
        return sync.t + (sync.playing ? (performance.now() - sync.at) / 1000 : 0);
    }

    function onSync(d) {
        const playing = !!d.playing;
        const now = performance.now();
        const flipped = !sync || sync.playing !== playing || sync.id !== (d.id || "");
        const seqChanged = !!sync && (Number(d.seq) || 0) !== sync.seq;
        sync = { id: d.id || "", t: Number(d.t) || 0, playing, at: now - (Number(d.age) || 0), changedAt: flipped ? now : sync.changedAt, pace: !!d.pace, hold: !!d.hold, seq: Number(d.seq) || 0 };
        // The main screen restarted the song: even when this screen sets the pace, go back to its position.
        if (seqChanged && sync.pace && playerReady && loadedId === sync.id) { KN.player.seek(sync.t); quietUntil = now + 2000; }
        if (screenMode) follow();
        // A pause is acted on once it has lasted PAUSE_WAIT_MS, without waiting for the next once-a-second check.
        if (flipped && !playing) setTimeout(() => { if (screenMode) follow(); }, PAUSE_WAIT_MS + 30);
    }

    let playerError = "";   // set when the video player page can't be loaded on this screen
    async function startPlayer(muted) {
        if (playerReady) return;
        KN.player.on("state", (st) => {
            const P = KN.player.STATE;
            if (st === P.BUFFERING && lastState === P.PLAYING) stalls++;
            if (st === P.PLAYING && awaitingStart && sync && sync.playing) {
                // How far behind did the video really restart? Next time, aim that much further ahead.
                const lag = expected() - KN.player.time();
                if (lag > -5 && lag < 6) lead = Math.max(0.1, Math.min(3, lead + lag * 0.7));
                awaitingStart = false;
            }
            if (st === P.PLAYING) quietUntil = Math.min(quietUntil, performance.now() + 800);
            lastState = st;
            renderScreen();
        });
        KN.player.on("error", (code) => {
            errorFor = loadedId;
            errorCode = code;
            renderScreen();
        });
        await KN.player.init("g-player", { muted: !!muted });
        playerReady = true;
        follow();
    }

    function jumpTo(seconds) {
        KN.player.seek(seconds);
        jumps++;
        awaitingStart = true;
        quietUntil = performance.now() + 2500;
        softAllowedAt = performance.now() + SOFT_REST_MS;
    }

    let wasHeld = false;         // waiting at the start of a song until the main screen has really started it
    let lastReport = 0;
    function reportPosition(buffering) {
        const now = performance.now();
        if (now - lastReport < 900 || !loadedId || now < quietUntil) return;
        lastReport = now;
        fetch("/room/screenpos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: me.code, guest: me.id, id: loadedId, t: KN.player.time(), dur: KN.player.duration(), buffering: !!buffering, age: 0 }),
        }).catch(() => {});
    }

    function follow() {
        if (!screenMode || !playerReady || !sync) return renderScreen();
        const P = KN.player.STATE;
        const now = performance.now();
        if (!sync.id) {
            if (loadedId) { KN.player.stop(); loadedId = null; }
            return renderScreen();
        }
        if (loadedId !== sync.id) {
            loadedId = sync.id;
            errorFor = null;
            quietUntil = now + 3000;
            softAllowedAt = now + SOFT_REST_MS;
            awaitingStart = true;
            KN.player.rate(1);
            if (sync.hold) { KN.player.cue(sync.id); wasHeld = true; return renderScreen(); }   // wait at the start
            KN.player.play(sync.id, Math.max(0, expected() + (sync.playing ? lead : 0)));
            if (!sync.playing) setTimeout(() => KN.player.pause(), 600);
            return renderScreen();
        }
        const st = KN.player.state();
        if (sync.hold) {
            // The main screen is still getting its song started (ads...): wait at the start, and say how long the video is.
            wasHeld = true;
            if (st === P.PLAYING || st === P.BUFFERING) KN.player.pause();
            reportPosition(false);
            return renderScreen();
        }
        if (wasHeld) {
            // Let go together with the main screen.
            wasHeld = false;
            KN.player.seek(expected() + lead);
            KN.player.resume();
            quietUntil = now + 2500;
            awaitingStart = true;
            return renderScreen();
        }
        if (sync.playing && st !== P.PLAYING && st !== P.BUFFERING) KN.player.resume();
        // Pause only once the main screen has stayed paused for a moment (a flicker mustn't stop this one).
        if (!sync.playing && (st === P.PLAYING || st === P.BUFFERING) && now - sync.changedAt > PAUSE_WAIT_MS) KN.player.pause();
        if (!sync.playing) KN.player.rate(1);
        if (sync.pace) {
            // This screen sets the pace: tell the main screen where it is, and don't chase its position.
            reportPosition(st === P.BUFFERING);
        } else if (now >= quietUntil && st !== P.BUFFERING) {
            const drift = KN.player.time() - expected();   // + this screen is ahead, - behind
            offset = drift;
            if (sync.playing) {
                // Small differences are fixed by playing a little faster or slower (no jump, so no buffering
                // wheel); only a big difference (after a stall, an ad, a new song) makes a jump.
                const hard = Math.abs(drift) > DRIFT_HARD;
                if (hard) { KN.player.rate(1); jumpTo(expected() + lead); }
                else if (Math.abs(drift) > NUDGE_START) KN.player.rate(drift < 0 ? 1.25 : 0.75);
                else if (Math.abs(drift) < NUDGE_STOP) KN.player.rate(1);
            } else if (Math.abs(drift) > 1) {
                KN.player.seek(sync.t);   // paused on the same second as the main screen
                quietUntil = now + 2000;
            }
        }
        renderScreen();
    }
    setInterval(() => { if (screenMode) follow(); }, 1000);

    function renderScreen() {
        if (!screenMode) return;
        const over = $("g-screen-overlay");
        let small = "", big = "";
        if (playerError) { small = "Can't show the video here"; big = playerError; }
        else if (room && !room.hostOnline) big = "Waiting for the main screen…";
        else if (room && room.upNextSoon) { small = "Up next"; big = room.upNextSoon; }
        else if (errorFor && sync && sync.id === errorFor) {
            small = "Can't show this song on this screen · error " + errorCode;
            big = (room && room.now && room.now.title) || "This song";
        }
        else if (!sync || !sync.id) big = (room && room.idle) || "Waiting for a song…";
        $("g-screen-small").textContent = small;
        if (big) $("g-screen-big").textContent = big;
        over.hidden = !big;
        $("g-screen-retry").hidden = !playerError;
        const muted = !playerReady || KN.player.isMuted();
        $("g-unmute").textContent = muted ? "Unmute" : "Mute";
        $("g-unmute").classList.toggle("is-on", !muted);
        $("g-screen-status").textContent = room && room.hostOnline ? "Extra screen · following the main screen" : "Extra screen";
        if (playerError) note("The video player page didn't load on this screen");
        else if (errorFor && sync && sync.id === errorFor && room && room.hostOnline) note("YouTube error " + errorCode + ": " + (ERROR_TEXT[errorCode] || "YouTube couldn't play this video here.") + " The main screen can still play it.");
        else if (!room) note("Extra screen · connecting to the room…");
        else if (!room.hostOnline) note("Connected to the room · waiting for the main screen");
        else if (!started) note("Connected · press Start to show the video");
        else if (!playerReady) note("Connected · loading YouTube's player…");
        else if (!sync || !sync.id) note("Connected · waiting for a song");
        else {
            const off = Math.abs(offset) < 0.05 ? "in step" : (offset < 0 ? "behind " : "ahead ") + Math.abs(offset).toFixed(1) + " s";
            note((sync && sync.pace ? "This screen sets the pace" : "Following the main screen") + " · " + (KN.player.isMuted() ? "muted" : "sound on") + " · " + off + " · jumps " + jumps + " · stalls " + stalls + (KN.player.bridged ? " · player via erictzh.github.io" : ""));
        }
    }

    /* The video box is the largest 16:9 box that fits the window, worked out here (not in CSS) so
       it also works in old browsers. */
    function fitVideo() {
        const box = document.querySelector(".g-video");
        if (!box) return;
        const w = window.innerWidth || document.documentElement.clientWidth || 640;
        const h = window.innerHeight || document.documentElement.clientHeight || 360;
        let bw = w, bh = Math.round(w * 9 / 16);
        if (bh > h) { bh = h; bw = Math.round(h * 16 / 9); }
        box.style.width = bw + "px";
        box.style.height = bh + "px";
        const big = Math.max(18, Math.round(bw * 0.045)), small = Math.max(12, Math.round(bw * 0.02));
        $("g-screen-big").style.fontSize = big + "px";
        $("g-screen-small").style.fontSize = small + "px";
    }
    window.addEventListener("resize", fitVideo);
    window.addEventListener("orientationchange", () => setTimeout(fitVideo, 200));

    /* One plain line in the corner: what this screen is doing. */
    function note(text) {
        const el = $("g-screen-note");
        if (el) el.textContent = text + " · build " + (KN.BUILD || "?");
    }

    function showScreenView() {
        document.body.classList.add("g-screen-on");
        $("g-screen").hidden = false;
        fitVideo();
        $("g-screen-start").hidden = started;
        note(started ? "Extra screen · connecting to the room…" : "Extra screen · press Start");
        renderScreen();
        wakeBar();
        if (navigator.wakeLock) navigator.wakeLock.request("screen").catch(() => {});
    }

    /* The person pressed Start: now the player can be made, with or without sound. */
    function startScreen(muted) {
        started = true;
        $("g-screen-start").hidden = true;
        note("Extra screen · loading YouTube's player…");
        playerError = "";
        startPlayer(muted).catch((e) => {
            // Say it big, so nobody has to read the browser's own error page (or a tiny note in the corner).
            playerError = KN.player.bridged
                ? "This screen can't reach the video page on erictzh.github.io. Check that it has internet, that its date and time are right, and that nothing blocks github.io."
                : "Couldn't load YouTube's player. Check this screen's internet connection.";
            renderScreen();
            note("The video player didn't load: " + ((e && e.message) || "check the internet connection"));
        });
        renderScreen();
        wakeBar();
    }

    function leaveScreenView() {
        document.body.classList.remove("g-screen-on");
        $("g-screen").hidden = true;
        if (playerReady) { KN.player.stop(); loadedId = null; }
    }

    function setScreenMode(on) {
        screenMode = on;
        const params = new URLSearchParams(location.search);
        if (on) { params.set("screen", "1"); if (me.code) params.set("code", me.code); } else { params.delete("screen"); params.delete("code"); }
        const q = params.toString();
        history.replaceState(null, "", location.pathname + (q ? "?" + q : ""));
        if (!on) leaveScreenView();
        if (!on && !me.name) return showJoin("");
        connect(); // join again as a screen, or as a singer
    }

    /* The buttons on the video hide after a few seconds; any tap, mouse move or key shows them. */
    function wakeBar() {
        $("g-screen-bar").classList.remove("is-idle");
        clearTimeout(barTimer);
        barTimer = setTimeout(() => $("g-screen-bar").classList.add("is-idle"), 4000);
    }
    ["pointermove", "pointerdown", "keydown"].forEach((ev) => document.addEventListener(ev, () => { if (screenMode) wakeBar(); }));

    window.addEventListener("error", (e) => { if (screenMode) note("Something went wrong on this screen: " + (e.message || "unknown error")); });

    /* ---- Words (lyrics): paste them here; scrolling here scrolls them on the TV and the tablet ---- */
    const lyPhone = KN.lyrics.mount($("g-ly-view"), { controller: true, scale: 0.065, min: 16, onUser: (p) => sendLyrics("move", { pos: p }) });
    const lyTv = KN.lyrics.mount($("g-ly-tvbox"), { scale: 0.04, panel: $("g-lyrics") });
    let lyEditing = false;     // the paste box is open (also while there are words, to change them)
    let lyTvHidden = false;    // this screen's own "Words: off"
    let speedTimer = 0, lhTimer = 0, bgTimer = 0;

    function sendLyrics(action, extra) {
        const body = Object.assign({ code: me.code, guest: me.id, action: action, rev: lyPhone.rev() }, extra || {});
        if (action === "move") { body.auto = lyPhone.auto(); body.secs = lyPhone.secs(); body.lh = lyPhone.lh(); body.bg = lyPhone.bg(); }
        return fetch("/room/lyrics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
            .then((r) => r.json().catch(() => ({})).then((d) => ({ ok: r.ok, error: d.error })))
            .catch(() => ({ ok: false, error: "Couldn't reach the room." }));
    }

    function onLyrics(d) {
        if (screenMode) {
            if (!d.clear && typeof d.text === "string") lyTvHidden = false;
            $("g-lyrics").hidden = d.clear ? true : lyTvHidden; // shown first, so the text can be measured
            lyTv.apply(d);
            const has = lyTv.hasText() && !d.clear;
            $("g-lyrics").hidden = !has || lyTvHidden;
            $("g-ly-toggle").hidden = !has;
            $("g-ly-toggle").textContent = lyTvHidden ? "Words: off" : "Words: on";
            if (has) lyTv.refit();
            return;
        }
        if (!d.clear && d.from === me.id && typeof d.text !== "string") return; // my own scrolling coming back
        lyPhone.apply(d);
        if (!d.clear && lyPhone.hasText()) {
            if (typeof d.text === "string") lyEditing = false;
            if (document.activeElement !== $("g-ly-speed")) $("g-ly-speed").value = String(KN.lyrics.sliderFromSecs(lyPhone.secs()));
            if (document.activeElement !== $("g-ly-lh")) $("g-ly-lh").value = String(lyPhone.lh());
            if (document.activeElement !== $("g-ly-bg")) $("g-ly-bg").value = String(lyPhone.bg());
            $("g-ly-by").textContent = d.by ? "Words from " + d.by : "";
        }
        if (d.clear) { lyEditing = false; setLyFull(false); }
        renderLyrics();
    }

    function renderLyrics() {
        const has = lyPhone.hasText();
        const can = canLyrics();
        $("g-pane-lyrics").classList.toggle("is-readonly", !can);
        $("g-ly-locked").hidden = can;
        $("g-ly-edit").hidden = !can || (has && !lyEditing);
        $("g-ly-live").hidden = !has || (can && lyEditing);
        $("g-ly-cancel").hidden = !(has && lyEditing);
        $("g-ly-dot").hidden = !has;
        $("g-ly-auto").textContent = lyPhone.auto() ? "Pause scrolling" : "Start scrolling";
        if (has && !lyEditing) lyPhone.refit();
    }

    $("g-ly-send").addEventListener("click", async () => {
        const text = $("g-ly-text").value.trim();
        if (!text) return msg($("g-ly-msg"), "Paste the words first.", "warn");
        msg($("g-ly-msg"), "Sending…", "");
        const r = await sendLyrics("set", { text: text, pos: 0, auto: false, secs: KN.lyrics.secsFromSlider($("g-ly-speed").value), lh: Number($("g-ly-lh").value) || 1.5, bg: Number($("g-ly-bg").value) });
        if (!r.ok) return msg($("g-ly-msg"), r.error || "That didn't work. Try again.", "warn");
        lyEditing = false;
        $("g-ly-text").value = "";
        msg($("g-ly-msg"), "Showing on the TV and the tablet. Press Start scrolling when the singing begins.", "ok");
        renderLyrics();
    });
    $("g-ly-cancel").addEventListener("click", () => { lyEditing = false; msg($("g-ly-msg"), ""); renderLyrics(); });
    $("g-ly-change").addEventListener("click", () => { lyEditing = true; $("g-ly-text").value = lyPhone.text(); renderLyrics(); $("g-ly-text").focus(); });
    $("g-ly-clear").addEventListener("click", async () => { await sendLyrics("clear"); msg($("g-ly-msg"), "The words are removed.", "ok"); });
    $("g-ly-auto").addEventListener("click", () => {
        lyPhone.setLocal({ auto: !lyPhone.auto() });
        sendLyrics("move", { pos: lyPhone.current() });
        renderLyrics();
    });
    $("g-ly-save").addEventListener("click", () => request({ action: "savelyrics" }));
    $("g-ly-top").addEventListener("click", () => { lyPhone.top(); sendLyrics("move", { pos: 0 }); });
    $("g-ly-speed").addEventListener("input", () => {
        lyPhone.setLocal({ secs: KN.lyrics.secsFromSlider($("g-ly-speed").value) });
        clearTimeout(speedTimer);
        speedTimer = setTimeout(() => sendLyrics("move", { pos: lyPhone.current() }), 120);
    });
    $("g-ly-lh").addEventListener("input", () => {
        lyPhone.setLocal({ lh: Number($("g-ly-lh").value) });
        clearTimeout(lhTimer);
        lhTimer = setTimeout(() => sendLyrics("move", { pos: lyPhone.current() }), 120);
    });
    $("g-ly-bg").addEventListener("input", () => {
        lyPhone.setLocal({ bg: Number($("g-ly-bg").value) });
        clearTimeout(bgTimer);
        bgTimer = setTimeout(() => sendLyrics("move", { pos: lyPhone.current() }), 120);
    });
    function setLyFull(on) {
        $("g-ly-live").classList.toggle("is-full", on);
        document.body.classList.toggle("g-ly-lock", on);
        $("g-ly-full").hidden = on;
        $("g-ly-close").hidden = !on;
        lyPhone.refit();
    }
    $("g-ly-full").addEventListener("click", () => setLyFull(true));
    $("g-ly-close").addEventListener("click", () => setLyFull(false));
    $("g-ly-toggle").addEventListener("click", () => {
        lyTvHidden = !lyTvHidden;
        $("g-lyrics").hidden = lyTvHidden || !lyTv.hasText();
        $("g-ly-toggle").textContent = lyTvHidden ? "Words: off" : "Words: on";
        if (!lyTvHidden) lyTv.refit();
    });

    /* ---- Tabs: Add a song | Queue | Lyrics ---- */
    function showTab(name) {
        ["add", "queue", "lyrics", "people"].forEach((n) => {
            $("g-pane-" + n).hidden = n !== name;
            $("g-tab-" + n).setAttribute("aria-selected", String(n === name));
        });
        if (name === "lyrics") renderLyrics();
        try { sessionStorage.setItem(KEY + ":tab", name); } catch (e) { /* not remembered */ }
    }
    $("g-tab-add").addEventListener("click", () => showTab("add"));
    $("g-tab-queue").addEventListener("click", () => showTab("queue"));
    $("g-tab-lyrics").addEventListener("click", () => showTab("lyrics"));
    $("g-tab-people").addEventListener("click", () => showTab("people"));
    try { const t = sessionStorage.getItem(KEY + ":tab"); if (t === "queue" || t === "lyrics") showTab(t); } catch (e) { /* default tab */ }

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
    $("g-prev").addEventListener("click", () => request({ action: "prev" }));
    $("g-restart").addEventListener("click", () => request({ action: "restart" }));
    /* Changing the name (from the gear pop-up, see guest-display.js): the phone joins the room again under the new name. */
    KN.guestName = {
        get: () => me.name || "",
        set: (name) => {
            name = String(name || "").replace(/\s+/g, " ").trim().slice(0, 30);
            if (!name) return false;
            me.name = name;
            saveMe();
            if (es && !screenMode) connect();
            return true;
        },
    };
    // The small link in the gear pop-up (see guest-display.js).
    document.addEventListener("kn-show-video", () => { if (me.code) setScreenMode(true); });
    $("g-screen-back").addEventListener("click", () => setScreenMode(false));
    $("g-screen-retry").addEventListener("click", () => location.reload());
    $("g-start-sound").addEventListener("click", () => startScreen(false));
    $("g-start-muted").addEventListener("click", () => startScreen(true));
    $("g-unmute").addEventListener("click", () => {
        if (!playerReady) return;
        if (KN.player.isMuted()) KN.player.unmute(); else KN.player.mute();
        // Changing the sound can make a slow screen load for a moment: don't treat that as being out of step.
        const now = performance.now();
        quietUntil = Math.max(quietUntil, now + 5000);
        softAllowedAt = Math.max(softAllowedAt, now + 5000);
        awaitingStart = false;
        setTimeout(renderScreen, 100);
    });
    $("g-fullscreen").addEventListener("click", () => {
        const el = $("g-screen");
        if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
    });

    const fromLink = new URLSearchParams(location.search).get("code");
    if (fromLink) {
        me.code = fromLink.replace(/\D/g, "");
        // A screen keeps ?code=…&screen=1 in the address, so it can be bookmarked (on a TV).
        if (!screenMode) history.replaceState(null, "", location.pathname);
    }
    if (me.code && (me.name || screenMode)) connect();
    else showJoin("");
    if (fromLink && !me.name) $("g-name").focus();
})();
