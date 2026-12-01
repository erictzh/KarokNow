// The room: lets phones on the same Wi-Fi add songs to the KarokNow playing on this computer.
//
// The video window ("host") opens a live connection and chooses a 4-digit room code.
// Guests open the guest page, type the code, and get a live connection too. The helper
// only passes messages along: what is playing goes from the host to every guest, and a
// guest's "add this song" goes to the host, which decides and answers.
//
// Live connections use Server-Sent Events (plain HTTP); requests are small JSON POSTs.

const ID_RE = /^[\w-]{11}$/;

export const ROOM_LIMITS = {
    guestRequestGapMs: 1500,   // one request (add, pause, skip) every 1.5 seconds per guest
    maxGuests: 50,
    maxBodyBytes: 64 * 1024,
    keepAliveMs: 20000,
    lyricsSetGapMs: 1000,      // pasting words: once a second per phone
    lyricsMoveGapMs: 60,       // scrolling them: up to about 16 times a second per phone
    maxLyricsChars: 20000,
};

export function createRoom(limits = ROOM_LIMITS, now = () => Date.now()) {
    const room = {
        code: null,        // "1234"
        hostKey: null,     // secret the host chose; stops a guest from taking over the screen
        host: null,        // the host's live connection
        state: null,       // last thing the host published (now playing, up next...)
        guests: new Map(), // guest id -> { res, name, screen } (screen: an extra screen showing the video)
        lastSync: null,    // { data, at }: where the main screen was in the song, and when we heard
        lyrics: null,      // words a singer pasted: { text, songId, by, pos, auto, secs, at }; shown on the screens
        lyricsRev: 0,      // counts every new set of words, so a move is only applied to the words it belongs to
        lastLyricsMsg: new Map(),
        lastRequest: new Map(),
        people: new Map(), // device token -> { dev, pid, name, device, role ("user" | "admin"), joinedAt, leftAt, added }
        blocked: new Set(),// device tokens the host removed
        promo: new Map(),  // one-time codes: token -> { dev, expires } (a phone shows one so an admin can scan it and make it admin)
    };
    const PROMO_TTL_MS = 120000;

    const all = () => [room.host, ...[...room.guests.values()].map((g) => g.res)].filter(Boolean);
    const timer = setInterval(() => { for (const res of all()) res.write(": keep-alive\n\n"); }, limits.keepAliveMs);
    timer.unref && timer.unref();

    function openStream(res) {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no" });
        res.write("retry: 3000\n\n");
    }
    function push(res, event, data) {
        if (res && !res.writableEnded) res.write("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n");
    }
    function deny(res, error) {
        openStream(res);
        push(res, "denied", { error });
        res.end();
    }

    /* ---- People and roles ----
       Each phone has a device token (kept on the phone) so its role survives reloads and tabs. Roles:
         user  - searches and adds songs; may use the player buttons and show words only while one of their own songs plays
         admin - everything, can also play any song, and can make others admin
       The host (the main screen) is always above admin. "Everyone is an admin" (published by the host as guestControls)
       gives every phone the admin powers except making others admin. */
    const newPid = () => "p" + Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 4);
    const personOf = (g) => (g && g.dev ? room.people.get(g.dev) : null);
    function uniqueName(name, dev) {
        const base = name || "Guest";
        let n = base, k = 2;
        const taken = (x) => [...room.people.values()].some((p) => p.dev !== dev && p.name.toLowerCase() === x.toLowerCase());
        while (taken(n)) n = base + " (" + k++ + ")";
        return n;
    }
    const isRealAdmin = (g) => { const p = personOf(g); return !!p && p.role === "admin"; };
    const isAdmin = (g) => isRealAdmin(g) || !!(room.state && room.state.guestControls);
    function isOwner(g) {
        const p = personOf(g), now_ = room.state && room.state.now;
        if (!p || !now_) return false;
        return (!!now_.ownerPid && now_.ownerPid === p.pid) || (!!now_.by && String(now_.by).toLowerCase() === p.name.toLowerCase());
    }
    const online = (dev) => [...room.guests.values()].some((g) => g.dev === dev && !g.screen);
    function peopleList() {
        return [...room.people.values()].sort((a, b) => a.joinedAt - b.joinedAt)
            .map((p) => ({ pid: p.pid, name: p.name, device: p.device, role: p.role, online: online(p.dev), joinedAt: p.joinedAt, added: p.added }));
    }
    function youFor(g) {
        const p = personOf(g);
        if (!p) return null;
        return { pid: p.pid, name: p.name, role: p.role, admin: isAdmin(g), owner: isOwner(g) };
    }

    function guestState() {
        return { ...(room.state || {}), hostOnline: !!room.host, code: room.code };
    }
    function tellGuests() {
        const st = guestState();
        for (const g of room.guests.values()) push(g.res, "state", { ...st, you: youFor(g) });
    }
    function tellHostGuests() {
        const all = [...room.guests.values()];
        const singers = all.filter((g) => !g.screen);
        const people = peopleList();
        push(room.host, "guests", { count: singers.length, names: singers.map((g) => g.name).filter(Boolean), screens: all.length - singers.length, people });
        // Admins see who is in the room (without the details the host sees) so they can make others admin.
        const lite = people.map((p) => ({ pid: p.pid, name: p.name, role: p.role, online: p.online }));
        for (const g of room.guests.values()) if (isRealAdmin(g)) push(g.res, "people", { people: lite });
    }
    /* Extra screens get the main screen's position; "age" says how old it is (ms). */
    function syncFor() {
        return room.lastSync ? { ...room.lastSync.data, age: now() - room.lastSync.at } : null;
    }
    function tellScreens() {
        const d = syncFor();
        if (!d) return;
        for (const g of room.guests.values()) if (g.screen) push(g.res, "sync", d);
    }

    /* Lyrics go to everyone: the main screen, extra screens and singers' phones. A "set" carries the words;
       a "move" only says where to scroll (and whether it scrolls by itself), so it stays small. */
    function lyricsEvent(withText, from) {
        const l = room.lyrics;
        if (!l) return { rev: room.lyricsRev, clear: true };
        const d = { rev: room.lyricsRev, pos: l.pos, auto: l.auto, secs: l.secs, lh: l.lh, bg: l.bg, age: Math.max(0, now() - l.at), by: l.by, from: from || "" };
        if (withText) d.text = l.text;
        return d;
    }
    function tellLyrics(withText, from) {
        const d = lyricsEvent(withText, from);
        for (const res of all()) push(res, "lyrics", d);
    }
    function clearLyrics() {
        if (!room.lyrics) return;
        room.lyrics = null;
        room.lyricsRev++;
        tellLyrics(false);
    }

    function json(res, status, data) {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(data));
    }

    function readJson(req) {
        return new Promise((resolve) => {
            let size = 0;
            const chunks = [];
            req.on("data", (c) => {
                size += c.length;
                if (size > limits.maxBodyBytes) { req.destroy(); resolve(null); } else chunks.push(c);
            });
            req.on("end", () => {
                try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); } catch (e) { resolve(null); }
            });
            req.on("error", () => resolve(null));
        });
    }

    const clean = (s, max) => String(s || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);

    /* Returns true if it answered the request. */
    async function handle(req, res, url) {
        const p = url.pathname;

        if (p === "/join") {
            res.writeHead(302, { Location: "/apps/KarokNow/guest.html" + url.search });
            res.end();
            return true;
        }
        // Short address for typing on a TV or car screen: /tv/1234 (the room code) opens the extra-screen page.
        const tv = /^\/tv\/(\d{4,8})\/?$/.exec(p);
        if (tv) {
            res.writeHead(302, { Location: "/apps/KarokNow/guest.html?code=" + tv[1] + "&screen=1" });
            res.end();
            return true;
        }
        // The link inside a phone's "show my code" QR: opens the guest page, which asks the admin to confirm.
        if (p === "/promote") {
            res.writeHead(302, { Location: "/apps/KarokNow/guest.html?promote=" + encodeURIComponent(clean(url.searchParams.get("t"), 24)) });
            res.end();
            return true;
        }
        if (!p.startsWith("/room/")) return false;

        if (p === "/room/events" && req.method === "GET") {
            const q = url.searchParams;
            const code = clean(q.get("code"), 8);
            if (q.get("role") === "host") {
                const key = clean(q.get("key"), 64);
                if (!/^\d{4,8}$/.test(code) || key.length < 8) { deny(res, "The room code or key isn't right."); return true; }
                if (room.host && room.hostKey !== key) { deny(res, "Another screen is already running a room on this helper."); return true; }
                if (room.host) { push(room.host, "replaced", {}); room.host.end(); }
                if (room.code !== code) { // a new code: guests of the old one are sent away
                    for (const g of room.guests.values()) { push(g.res, "denied", { error: "The room code changed. Ask for the new one." }); g.res.end(); }
                    room.guests.clear();
                    room.people.clear();
                    room.blocked.clear();
                    room.promo.clear();
                    room.state = null;
                    room.lyrics = null;
                    room.lyricsRev++;
                }
                room.code = code;
                room.hostKey = key;
                openStream(res);
                room.host = res;
                tellHostGuests();
                tellGuests();
                if (room.lyrics) push(res, "lyrics", lyricsEvent(true));
                req.on("close", () => {
                    if (room.host === res) { room.host = null; room.lastSync = null; tellGuests(); }
                });
                return true;
            }
            // A guest
            const id = clean(q.get("guest"), 40);
            const name = clean(q.get("name"), 30);
            const screen = q.get("screen") === "1";
            if (!room.code || code !== room.code) { deny(res, "There's no room with that code. Check the code on the TV."); return true; }
            if (!id) { deny(res, "Something went wrong. Reload the page."); return true; }
            if (!room.guests.has(id) && room.guests.size >= limits.maxGuests) { deny(res, "The room is full."); return true; }
            const dev = screen ? "" : (clean(q.get("dev"), 40) || id);
            if (dev && room.blocked.has(dev)) { deny(res, "The host removed you from the room."); return true; }
            const old = room.guests.get(id);
            if (old) old.res.end();
            openStream(res);
            let shownName = name;
            if (dev) {
                let rec = room.people.get(dev);
                if (!rec) { rec = { dev, pid: newPid(), name: "", device: "", role: "user", joinedAt: now(), leftAt: 0, added: 0 }; room.people.set(dev, rec); }
                rec.name = uniqueName(name, dev);
                rec.device = clean(q.get("device"), 30);
                rec.leftAt = 0;
                shownName = rec.name;
            }
            room.guests.set(id, { res, name: shownName, screen, dev });
            push(res, "state", { ...guestState(), you: youFor(room.guests.get(id)) });
            if (screen && syncFor()) push(res, "sync", syncFor());
            if (room.lyrics) push(res, "lyrics", lyricsEvent(true));
            tellHostGuests();
            req.on("close", () => {
                const g = room.guests.get(id);
                if (g && g.res === res) {
                    room.guests.delete(id);
                    const rec = g.dev && room.people.get(g.dev);
                    if (rec && !online(g.dev)) rec.leftAt = now();
                    tellHostGuests();
                }
            });
            return true;
        }

        if (req.method !== "POST") { json(res, 405, { error: "Not allowed." }); return true; }
        const body = await readJson(req);
        if (!body) { json(res, 400, { error: "Something went wrong with that message." }); return true; }

        if (p === "/room/sync") {
            if (!room.host || body.code !== room.code || body.key !== room.hostKey) { json(res, 403, { error: "This screen isn't running the room." }); return true; }
            const d = body.sync && typeof body.sync === "object" ? body.sync : null;
            // Words belong to the song they were pasted for: a different song clears them.
            const sid = d ? clean(d.id, 11) : "";
            if (room.lyrics && sid) {
                if (!room.lyrics.songId) room.lyrics.songId = sid;
                else if (room.lyrics.songId !== sid) clearLyrics();
            }
            room.lastSync = d ? { data: { id: clean(d.id, 11), t: Number(d.t) || 0, playing: !!d.playing, pace: !!d.pace, hold: !!d.hold, seq: Number(d.seq) || 0 }, at: now() } : null;
            tellScreens();
            json(res, 200, { ok: true });
            return true;
        }

        // An extra screen tells the main screen where it is (used when "the extra screen sets the pace").
        if (p === "/room/screenpos") {
            const g = room.guests.get(clean(body.guest, 40));
            if (!room.code || body.code !== room.code || !g || !g.screen) { json(res, 403, { error: "Not an extra screen of this room." }); return true; }
            if (room.host) push(room.host, "screenpos", { id: clean(body.id, 11), t: Number(body.t) || 0, buffering: !!body.buffering, dur: Math.max(0, Number(body.dur) || 0), age: Math.max(0, Math.min(5000, Number(body.age) || 0)) });
            json(res, 200, { ok: true });
            return true;
        }

        if (p === "/room/state" || p === "/room/reply") {
            if (!room.host || body.code !== room.code || body.key !== room.hostKey) { json(res, 403, { error: "This screen isn't running the room." }); return true; }
            if (p === "/room/state") {
                room.state = body.state && typeof body.state === "object" ? body.state : null;
                tellGuests();
            } else {
                const g = room.guests.get(clean(body.guest, 40));
                if (g) push(g.res, "reply", { text: clean(body.text, 200), ok: body.ok !== false });
                const rec = personOf(g);
                if (rec && body.added) { rec.added++; tellHostGuests(); } // a song this person added really went into the list
            }
            json(res, 200, { ok: true });
            return true;
        }

        // A singer's phone pastes words and scrolls them; the host may clear them too.
        if (p === "/room/lyrics") {
            const gid = clean(body.guest, 40);
            const g = room.guests.get(gid);
            const isHost = room.host && body.code === room.code && body.key === room.hostKey;
            if (!isHost && (!room.code || body.code !== room.code || !g || g.screen)) { json(res, 403, { error: "You're not in this room any more. Reload the page." }); return true; }
            if (!isHost && !(isAdmin(g) || isOwner(g))) { json(res, 403, { error: "You can show words while one of your own songs is playing." }); return true; }
            const action = body.action;
            const who = isHost ? "host" : gid;
            const t = now();
            const gap = action === "set" ? (limits.lyricsSetGapMs ?? 1000) : (limits.lyricsMoveGapMs ?? 60);
            const lastKey = who + ":" + action;
            if (t - (room.lastLyricsMsg.get(lastKey) || 0) < gap) { json(res, 429, { error: "Slow down a little and try again." }); return true; }
            const num = (v, lo, hi, dflt) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt; };
            if (action === "set") {
                const text = String(body.text || "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/\n{4,}/g, "\n\n\n").trim().slice(0, limits.maxLyricsChars ?? 20000);
                if (!text) { json(res, 400, { error: "There are no words to show." }); return true; }
                room.lyricsRev++;
                room.lyrics = { text, songId: isHost && body.songId ? clean(body.songId, 11) : (room.lastSync ? room.lastSync.data.id : ""), by: (g && g.name) || "", pos: num(body.pos, 0, 1, 0), auto: !!body.auto, secs: num(body.secs, 20, 1800, 240), lh: num(body.lh, 1, 3, 1.5), bg: num(body.bg, 0, 1, 0.72), at: t };
                tellLyrics(true, who);
            } else if (action === "move") {
                if (!room.lyrics || Number(body.rev) !== room.lyricsRev) { json(res, 409, { error: "The words changed." }); return true; }
                const l = room.lyrics;
                l.pos = num(body.pos, 0, 1, l.pos);
                l.auto = !!body.auto;
                l.secs = num(body.secs, 20, 1800, l.secs);
                l.lh = num(body.lh, 1, 3, l.lh);
                l.bg = num(body.bg, 0, 1, l.bg);
                l.at = t;
                tellLyrics(false, who);
            } else if (action === "clear") {
                clearLyrics();
            } else {
                json(res, 400, { error: "Unknown request." });
                return true;
            }
            room.lastLyricsMsg.set(lastKey, t);
            json(res, 200, { ok: true, rev: room.lyricsRev });
            return true;
        }

        // Make someone an admin (or a user again). The host may; so may an admin phone (but not the "everyone is an admin" switch).
        if (p === "/room/role") {
            const isHost = room.host && body.code === room.code && body.key === room.hostKey;
            const me = room.guests.get(clean(body.guest, 40));
            if (!isHost && (!room.code || body.code !== room.code || !me || !isRealAdmin(me))) { json(res, 403, { error: "Only the host or an admin can do that." }); return true; }
            const target = [...room.people.values()].find((x) => x.pid === clean(body.pid, 20));
            if (!target) { json(res, 404, { error: "That person isn't in the room." }); return true; }
            const role = body.role === "admin" ? "admin" : "user";
            if (!isHost && personOf(me) === target && role === "user") { json(res, 400, { error: "You can't take away your own admin role." }); return true; }
            if (target.role !== role) {
                target.role = role;
                for (const g of room.guests.values()) if (g.dev === target.dev) push(g.res, "reply", { text: role === "admin" ? "You're an admin now." : "You're not an admin any more.", ok: true });
                tellGuests();
                tellHostGuests();
            }
            json(res, 200, { ok: true });
            return true;
        }

        // The host (or an admin, for a normal guest) removes someone: they are sent away and can't come back until the code changes.
        if (p === "/room/kick") {
            const isHost = room.host && body.code === room.code && body.key === room.hostKey;
            const me = room.guests.get(clean(body.guest, 40));
            if (!isHost && (!room.code || body.code !== room.code || !me || !isRealAdmin(me))) { json(res, 403, { error: "Only the host or an admin can do that." }); return true; }
            const target = [...room.people.values()].find((x) => x.pid === clean(body.pid, 20));
            if (!target) { json(res, 404, { error: "That person isn't in the room." }); return true; }
            if (!isHost && (target.role === "admin" || personOf(me) === target)) { json(res, 403, { error: "An admin can't be removed by another admin. Ask the host." }); return true; }
            room.blocked.add(target.dev);
            for (const [gid, g] of [...room.guests]) if (g.dev === target.dev) { push(g.res, "denied", { error: "The host removed you from the room." }); g.res.end(); room.guests.delete(gid); }
            room.people.delete(target.dev);
            tellGuests();
            tellHostGuests();
            json(res, 200, { ok: true });
            return true;
        }

        // A phone asks for a short-lived code to show (as a QR) to an admin.
        if (p === "/room/mycode") {
            const g = room.guests.get(clean(body.guest, 40));
            const rec = personOf(g);
            if (!room.code || body.code !== room.code || !g || !rec) { json(res, 403, { error: "You're not in this room any more. Reload the page." }); return true; }
            const t = now();
            for (const [tok, v] of room.promo) if (v.expires < t || v.dev === rec.dev) room.promo.delete(tok); // one live code per phone
            const token = (Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 8)).toUpperCase().slice(0, 10);
            room.promo.set(token, { dev: rec.dev, expires: t + PROMO_TTL_MS });
            json(res, 200, { ok: true, token, ttl: Math.round(PROMO_TTL_MS / 1000) });
            return true;
        }

        // An admin scanned a code: first to see whose it is, then (confirm: true) to make them admin.
        if (p === "/room/scan") {
            const me = room.guests.get(clean(body.guest, 40));
            if (!room.code || body.code !== room.code || !me || !isRealAdmin(me)) { json(res, 403, { error: "Only an admin can do that." }); return true; }
            const token = clean(body.token, 24).toUpperCase();
            const entry = room.promo.get(token);
            if (!entry || entry.expires < now()) { room.promo.delete(token); json(res, 404, { error: "That code has run out or isn't right. Ask them to show a new one." }); return true; }
            const target = room.people.get(entry.dev);
            if (!target || room.blocked.has(entry.dev)) { json(res, 404, { error: "That person isn't in the room." }); return true; }
            if (target === personOf(me)) { json(res, 400, { error: "That's your own code." }); return true; }
            if (!body.confirm) { json(res, 200, { ok: true, name: target.name, role: target.role }); return true; }
            room.promo.delete(token);
            if (target.role !== "admin") {
                target.role = "admin";
                for (const g of room.guests.values()) if (g.dev === target.dev) push(g.res, "reply", { text: "You're an admin now.", ok: true });
                tellGuests();
                tellHostGuests();
            }
            json(res, 200, { ok: true, name: target.name, role: "admin" });
            return true;
        }

        if (p === "/room/request") {
            const id = clean(body.guest, 40);
            if (!room.code || body.code !== room.code || !room.guests.has(id)) { json(res, 403, { error: "You're not in this room any more. Reload the page." }); return true; }
            if (!room.host) { json(res, 409, { error: "The video screen isn't connected right now. Try again in a moment." }); return true; }
            const t = now();
            if (t - (room.lastRequest.get(id) || 0) < limits.guestRequestGapMs) { json(res, 429, { error: "Slow down a little and try again." }); return true; }
            const action = body.action;
            if (!["add", "toggle", "next", "prev", "restart", "savelyrics", "play", "playnext", "remove", "setting"].includes(action)) { json(res, 400, { error: "Unknown request." }); return true; }
            if (["add", "play", "playnext", "remove"].includes(action) && !ID_RE.test(String(body.id || ""))) { json(res, 400, { error: "That isn't a YouTube video." }); return true; }
            const gst = room.guests.get(id);
            const admin = isAdmin(gst), owner = isOwner(gst);
            if (["toggle", "next", "prev", "restart"].includes(action) && !(admin || owner)) { json(res, 403, { error: "You can use these buttons while one of your own songs is playing." }); return true; }
            if (action === "setting") {
                // Only these settings, with sane values; "everyone is an admin" needs a real admin (it is a kind of promoting).
                const SETTINGS = { everyoneAdmin: "bool", pace: "bool", muted: "bool", shuffle: "bool", repeat: ["off", "one", "all"], songLimit: "count" };
                const rule = SETTINGS[body.key];
                const valid = rule === "bool" ? typeof body.value === "boolean"
                    : rule === "count" ? Number.isInteger(body.value) && body.value >= 0 && body.value <= 50
                    : Array.isArray(rule) && rule.includes(body.value);
                if (!valid) { json(res, 400, { error: "Unknown setting." }); return true; }
                if (body.key === "everyoneAdmin" ? !isRealAdmin(gst) : !admin) { json(res, 403, { error: "Only the host or an admin can do that." }); return true; }
            }
            if (["savelyrics", "play", "playnext", "remove"].includes(action) && !admin) { json(res, 403, { error: "Only the host or an admin can do that." }); return true; }
            room.lastRequest.set(id, t);
            push(room.host, "request", {
                guest: id,
                pid: (personOf(gst) || {}).pid || "",
                admin, owner,
                role: (personOf(gst) || {}).role || "user",
                name: room.guests.get(id).name || clean(body.name, 30),
                action,
                id: ["add", "play", "playnext", "remove"].includes(action) ? body.id : undefined,
                key: action === "setting" ? body.key : undefined,
                value: action === "setting" ? body.value : undefined,
                title: action === "add" ? clean(body.title, 200) : undefined,
                channel: action === "add" ? clean(body.channel, 100) : undefined,
            });
            json(res, 200, { ok: true });
            return true;
        }

        json(res, 404, { error: "Not found." });
        return true;
    }

    function close() {
        clearInterval(timer);
        for (const res of all()) res.end();
    }

    return { handle, close, _room: room };
}
