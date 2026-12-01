// KarokNow helper: an optional small server for your own computer.
//
//  - GET /search?q=...  searches YouTube without an API key (youtubei.js) and returns
//    video IDs, titles, channels and lengths. Nothing else: it never downloads videos
//    or audio, never signs in, never sends cookies, and has nothing to do with ads.
//  - Serves the KarokNow files, so a tablet on the same Wi-Fi can open
//    http://<this computer's address>:8787/
//
// Searching this way is not allowed by YouTube's terms. Keep it personal and low-volume:
// the limits below are deliberately slow.
//
// Start:  npm install   then   npm start

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createRoom } from "./room.mjs";

/* All the numbers in one place, so they're easy to tune. */
export const LIMITS = {
    globalGapMs: 3000,                 // at least this long between two real requests to YouTube
    perClientCooldownMs: 10000,        // one search every 10 seconds for each device
    backoffStartMs: 15 * 60 * 1000,    // after an error from YouTube, pause searching 15 minutes...
    backoffMaxMs: 8 * 60 * 60 * 1000,  // ...doubling each time (30, 60...), at most 8 hours
    dailyCap: 300,                     // real searches per day (cached ones don't count)
    cacheMs: 6 * 60 * 60 * 1000,       // keep results of a search for 6 hours
    maxResults: 15,
    maxQueryLength: 120,
};

export const PORT = Number(process.env.PORT) || 8787;

/* Web pages allowed to ask this helper for searches. The helper's own pages always are.
   Add your own GitHub Pages address with KAROKNOW_ORIGINS=https://you.github.io (comma-separated). */
const DEFAULT_ORIGINS = ["https://erictzh.github.io"];
function allowedOrigins() {
    const extra = (process.env.KAROKNOW_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    return new Set([...DEFAULT_ORIGINS, ...extra]);
}
function originAllowed(origin, host) {
    if (!origin) return true; // same-page requests and curl
    try {
        const u = new URL(origin);
        if (u.host === host) return true;
        if (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]") return true;
    } catch (e) {
        return false;
    }
    return allowedOrigins().has(origin);
}

/* ---- The YouTube search itself (anonymous: no sign-in, no cookies) ---- */
let innertube = null;
async function youtubeSearch(query) {
    if (!innertube) {
        const { Innertube } = await import("youtubei.js");
        innertube = await Innertube.create({ retrieve_player: false, generate_session_locally: true });
    }
    const res = await innertube.search(query, { type: "video" });
    const out = [];
    for (const v of res.videos || []) {
        const item = toResult(v);
        if (item && !out.some((o) => o.id === item.id)) out.push(item);
        if (out.length >= LIMITS.maxResults) break;
    }
    return out;
}

function text(t) {
    if (!t) return "";
    if (typeof t === "string") return t;
    if (typeof t.text === "string") return t.text;
    return String(t.toString ? t.toString() : "");
}

/* YouTube sends several shapes of video item; take what each one has. */
export function toResult(v) {
    const id = v.video_id || v.content_id || v.id;
    if (typeof id !== "string" || !/^[\w-]{11}$/.test(id)) return null;
    const meta = v.metadata || {};
    const title = text(v.title) || text(meta.title);
    let channel = (v.author && v.author.name) || "";
    if (!channel && meta.metadata && Array.isArray(meta.metadata.metadata_rows)) {
        const row = meta.metadata.metadata_rows[0];
        channel = row && row.metadata_parts && row.metadata_parts[0] ? text(row.metadata_parts[0].text) : "";
    }
    let length = "";
    try { length = (v.duration && v.duration.text) || ""; } catch (e) { length = ""; }
    if (channel === "N/A") channel = "";
    if (length === "N/A") length = "";
    return { id, title, channel, length };
}

/* ---- Limits ---- */
export function createLimiter(limits = LIMITS, now = () => Date.now()) {
    const st = {
        lastRealAt: 0,
        chain: Promise.resolve(),
        perClient: new Map(),      // ip -> time of their last search
        pausedUntil: 0,
        nextBackoffMs: limits.backoffStartMs,
        day: new Date(now()).toDateString(),
        count: 0,
        cache: new Map(),          // query -> { at, results }
    };

    function rollDay() {
        const d = new Date(now()).toDateString();
        if (d !== st.day) { st.day = d; st.count = 0; }
    }

    /* Returns { results, cached } or throws an Error with .status and .retryAfter (seconds). */
    async function search(client, query, impl) {
        const key = query.toLowerCase();
        const hit = st.cache.get(key);
        if (hit && now() - hit.at < limits.cacheMs) return { results: hit.results, cached: true };

        const t = now();
        if (t < st.pausedUntil) throw limitError("Search is resting after a problem with YouTube. Use Search on YouTube for now.", st.pausedUntil - t, "paused");
        const last = st.perClient.get(client) || 0;
        if (t - last < limits.perClientCooldownMs) throw limitError("Wait a moment before searching again.", limits.perClientCooldownMs - (t - last), "cooldown");
        rollDay();
        if (st.count >= limits.dailyCap) {
            const midnight = new Date(t); midnight.setHours(24, 0, 0, 0);
            throw limitError("Today's searches are used up. Use Search on YouTube until tomorrow.", midnight - t, "daily");
        }
        st.perClient.set(client, t);
        st.count++;

        // One real request at a time, at least globalGapMs apart.
        const run = st.chain.then(async () => {
            const wait = st.lastRealAt + limits.globalGapMs - now();
            if (wait > 0) await new Promise((r) => setTimeout(r, wait));
            st.lastRealAt = now();
            if (now() < st.pausedUntil) throw limitError("Search is resting after a problem with YouTube. Use Search on YouTube for now.", st.pausedUntil - now(), "paused");
            try {
                const results = await impl(query);
                st.nextBackoffMs = limits.backoffStartMs; // success resets the back-off
                st.cache.set(key, { at: now(), results });
                return { results, cached: false };
            } catch (e) {
                if (e.kind) throw e;
                const pause = st.nextBackoffMs;
                st.pausedUntil = now() + pause;
                st.nextBackoffMs = Math.min(pause * 2, limits.backoffMaxMs);
                console.error(new Date().toISOString(), "YouTube search failed, pausing " + Math.round(pause / 60000) + " min:", e.message, e.info ? "| " + String(typeof e.info === "string" ? e.info : JSON.stringify(e.info)).slice(0, 300) : "");
                console.error("  To find out why, stop the helper and run: node check-search.mjs");
                throw limitError("YouTube didn't answer the search, so searching is paused for " + Math.round(pause / 60000) + " minutes. Use Search on YouTube for now.", pause, "paused");
            }
        });
        st.chain = run.catch(() => {});
        return run;
    }

    function status() {
        rollDay();
        return { searchesToday: st.count, dailyCap: limits.dailyCap, pausedForSeconds: Math.max(0, Math.ceil((st.pausedUntil - now()) / 1000)) };
    }

    return { search, status, _state: st };
}

function limitError(message, ms, kind) {
    const e = new Error(message);
    e.status = 429;
    e.kind = kind;
    e.retryAfter = Math.max(1, Math.ceil(ms / 1000));
    return e;
}

/* ---- Serving the app files ---- */
const TYPES = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
    ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
};

function serveFile(root, req, res) {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch (e) { rel = "/"; }
    let file = path.normalize(path.join(root, rel));
    if (!file.startsWith(root) || rel.split("/").some((p) => p.startsWith(".") && p.length > 1) || /node_modules|karoknow-helper/.test(rel)) {
        res.writeHead(404); return res.end("Not found");
    }
    fs.stat(file, (err, st) => {
        if (!err && st.isDirectory()) {
            if (!rel.endsWith("/")) { res.writeHead(301, { Location: rel + "/" }); return res.end(); }
            file = path.join(file, "index.html");
        }
        fs.readFile(file, (err2, data) => {
            if (err2) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
            res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
            res.end(data);
        });
    });
}

/* ---- The server ---- */
export function createHelper({ searchImpl = youtubeSearch, limiter = createLimiter(), root, room = createRoom() } = {}) {
    const appRoot = root || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const server = http.createServer(async (req, res) => {
        const origin = req.headers.origin;
        const host = req.headers.host || "";
        const url = new URL(req.url, "http://" + (host || "localhost"));
        const api = url.pathname === "/search" || url.pathname === "/health" || url.pathname.startsWith("/room/");

        if (api) {
            if (!originAllowed(origin, host)) {
                res.writeHead(403, { "Content-Type": "application/json" });
                return res.end(JSON.stringify({ error: "This web page isn't allowed to use the KarokNow helper." }));
            }
            if (origin) {
                res.setHeader("Access-Control-Allow-Origin", origin);
                res.setHeader("Vary", "Origin");
                res.setHeader("Access-Control-Allow-Private-Network", "true");
            }
            if (req.method === "OPTIONS") {
                res.writeHead(204, { "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" });
                return res.end();
            }
            res.setHeader("Content-Type", "application/json");
            res.setHeader("Cache-Control", "no-store");
        }

        if (url.pathname === "/health") {
            const port = server.address() && server.address().port;
            const nets = lanNetworks();
            return res.end(JSON.stringify({ ok: true, app: "karoknow-helper", features: ["screenpos", "hold", "lyrics"], ...limiter.status(), limits: { perClientCooldownSeconds: LIMITS.perClientCooldownMs / 1000 }, port,
                wifi: nets.map((n) => "http://" + n.ip + ":" + port),
                networks: nets.map((n) => ({ url: "http://" + n.ip + ":" + port, name: n.name, kind: n.kind })) }));
        }

        if (await room.handle(req, res, url)) return;

        if (url.pathname === "/search") {
            const q = (url.searchParams.get("q") || "").trim().slice(0, LIMITS.maxQueryLength);
            if (!q) { res.writeHead(400); return res.end(JSON.stringify({ error: "Type something to search for." })); }
            const client = req.socket.remoteAddress || "?";
            try {
                const out = await limiter.search(client, q, searchImpl);
                return res.end(JSON.stringify({ results: out.results, cached: out.cached }));
            } catch (e) {
                res.writeHead(e.status || 500, e.retryAfter ? { "Retry-After": String(e.retryAfter) } : {});
                return res.end(JSON.stringify({ error: e.message, kind: e.kind || "error", retryAfter: e.retryAfter || 0 }));
            }
        }

        if (url.pathname === "/") { res.writeHead(302, { Location: "/apps/KarokNow/" }); return res.end(); }
        if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
        serveFile(appRoot, req, res);
    });
    server.on("close", () => room.close());
    return server;
}

/* This device's addresses on the local network, the most likely first. Each is
   { ip, name, kind }: kind "hotspot" (this device shares a hotspot), "wifi" (joined a Wi-Fi or
   cable network) or "other". Mobile-data addresses are left out: other devices can't reach them
   (Android names those connections rmnet…, ccmni…, and so on). */
export function lanNetworks() {
    const out = [];
    let ifs = {};
    try { ifs = os.networkInterfaces(); } catch (e) { ifs = {}; }
    for (const [name, list] of Object.entries(ifs)) {
        if (/^(rmnet|ccmni|pdp|ppp|v4-|clat|dummy|tun|lo|seth|ifb|veth|docker|br-docker)/i.test(name)) continue;
        for (const a of list || []) {
            if (a.family !== "IPv4" && a.family !== 4) continue;
            if (a.internal || a.address.startsWith("169.254.")) continue;
            const kind = /^(ap\d|swlan|softap|wlan1|wigig|rndis|bt-pan)/i.test(name) || /^192\.168\.(43|49)\.1$/.test(a.address) || /^172\.20\.10\.1$/.test(a.address)
                ? "hotspot"
                : /^(wlan|wl|wifi|en|eth|wlp|wlo)/i.test(name) ? "wifi" : "other";
            out.push({ ip: a.address, name, kind });
        }
    }
    const rank = { hotspot: 0, wifi: 1, other: 2 };
    return out.sort((x, y) => rank[x.kind] - rank[y.kind]);
}
export function lanAddresses() {
    return lanNetworks().map((n) => n.ip);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const server = createHelper();
    server.on("error", (e) => {
        if (e.code === "EADDRINUSE") console.log("The KarokNow helper is already running (or something else is using port " + PORT + "). You can close this window.");
        else console.log("The helper couldn't start: " + e.message);
        process.exitCode = 1;
    });
    server.listen(PORT, () => {
        console.log("KarokNow helper is running.");
        console.log("  On this computer:   http://localhost:" + PORT + "/");
        const nets = lanNetworks();
        const label = { hotspot: "On your hotspot:   ", wifi: "On your Wi-Fi:     ", other: "On another network:" };
        for (const n of nets) console.log("  " + label[n.kind] + " http://" + n.ip + ":" + PORT + "/   (" + n.name + ")");
        if (!nets.length) console.log("  No Wi-Fi or hotspot found: connect this device to Wi-Fi, or turn on its hotspot, then start the helper again.");
        else console.log("  Guests join at:     http://" + nets[0].ip + ":" + PORT + "/join");
        console.log("  (Mobile data addresses are left out: other devices can't reach them.)");
        console.log("Press Ctrl+C to stop it.");
    });
}
