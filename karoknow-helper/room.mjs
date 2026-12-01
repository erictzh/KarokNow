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
};

export function createRoom(limits = ROOM_LIMITS, now = () => Date.now()) {
    const room = {
        code: null,        // "1234"
        hostKey: null,     // secret the host chose; stops a guest from taking over the screen
        host: null,        // the host's live connection
        state: null,       // last thing the host published (now playing, up next...)
        guests: new Map(), // guest id -> { res, name, screen } (screen: an extra screen showing the video)
        lastSync: null,    // { data, at }: where the main screen was in the song, and when we heard
        lastRequest: new Map(),
    };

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

    function guestState() {
        return { ...(room.state || {}), hostOnline: !!room.host, code: room.code };
    }
    function tellGuests() {
        const st = guestState();
        for (const g of room.guests.values()) push(g.res, "state", st);
    }
    function tellHostGuests() {
        const all = [...room.guests.values()];
        const singers = all.filter((g) => !g.screen);
        push(room.host, "guests", { count: singers.length, names: singers.map((g) => g.name).filter(Boolean), screens: all.length - singers.length });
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
                    room.state = null;
                }
                room.code = code;
                room.hostKey = key;
                openStream(res);
                room.host = res;
                tellHostGuests();
                tellGuests();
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
            const old = room.guests.get(id);
            if (old) old.res.end();
            openStream(res);
            room.guests.set(id, { res, name, screen });
            push(res, "state", guestState());
            if (screen && syncFor()) push(res, "sync", syncFor());
            tellHostGuests();
            req.on("close", () => {
                const g = room.guests.get(id);
                if (g && g.res === res) { room.guests.delete(id); tellHostGuests(); }
            });
            return true;
        }

        if (req.method !== "POST") { json(res, 405, { error: "Not allowed." }); return true; }
        const body = await readJson(req);
        if (!body) { json(res, 400, { error: "Something went wrong with that message." }); return true; }

        if (p === "/room/sync") {
            if (!room.host || body.code !== room.code || body.key !== room.hostKey) { json(res, 403, { error: "This screen isn't running the room." }); return true; }
            const d = body.sync && typeof body.sync === "object" ? body.sync : null;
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
            }
            json(res, 200, { ok: true });
            return true;
        }

        if (p === "/room/request") {
            const id = clean(body.guest, 40);
            if (!room.code || body.code !== room.code || !room.guests.has(id)) { json(res, 403, { error: "You're not in this room any more. Reload the page." }); return true; }
            if (!room.host) { json(res, 409, { error: "The video screen isn't connected right now. Try again in a moment." }); return true; }
            const t = now();
            if (t - (room.lastRequest.get(id) || 0) < limits.guestRequestGapMs) { json(res, 429, { error: "Slow down a little and try again." }); return true; }
            const action = body.action;
            if (!["add", "toggle", "next"].includes(action)) { json(res, 400, { error: "Unknown request." }); return true; }
            if (action === "add" && !ID_RE.test(String(body.id || ""))) { json(res, 400, { error: "That isn't a YouTube video." }); return true; }
            room.lastRequest.set(id, t);
            push(room.host, "request", {
                guest: id,
                name: room.guests.get(id).name || clean(body.name, 30),
                action,
                id: action === "add" ? body.id : undefined,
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
