/* search.js: optional search inside KarokNow. Off by default; the app works fully without it.
   Two ways, chosen in Settings:
     "api"    the person's own YouTube Data API key, straight from the browser
     "helper" the optional karoknow-helper program on their computer (no key)
   Searches run only on Enter or the Search button, and results are kept for the
   session so a repeat search costs nothing. */
(function () {
    "use strict";
    const KN = (window.KN = window.KN || {});

    /* All the numbers in one place. The helper enforces its own limits too
       (karoknow-helper/server.mjs, LIMITS); these keep the page in step with it. */
    const CONFIG = {
        maxResults: 15,
        apiMinGapMs: 2000,               // API key: at least this long between two searches
        helperCooldownMs: 10000,         // helper: one search every 10 seconds
        backoffStartMs: 15 * 60 * 1000,  // helper: after an error, rest 15 minutes, doubling each time
        backoffMaxMs: 8 * 60 * 60 * 1000,
        helperTimeoutMs: 20000,
        defaultHelper: "http://localhost:8787",
    };

    const cache = new Map();
    let lastApiAt = 0;
    let readyAt = 0;                     // no new helper search before this time
    let nextBackoff = CONFIG.backoffStartMs;
    let pausedReason = "";

    function fullQuery(text, settings) {
        const q = String(text || "").trim();
        if (!q) return "";
        return settings.addKaraokeToSearch && !/karaoke/i.test(q) ? q + " karaoke" : q;
    }

    function youtubeResultsUrl(text, settings) {
        return "https://www.youtube.com/results?search_query=" + encodeURIComponent(fullQuery(text, settings));
    }

    /* Seconds until the next search is allowed (0 = now), and why it is waiting. */
    function waitInfo(settings) {
        if (settings.searchMode !== "helper") return { seconds: 0, paused: false, reason: "" };
        const ms = readyAt - Date.now();
        return { seconds: ms > 0 ? Math.ceil(ms / 1000) : 0, paused: ms > CONFIG.helperCooldownMs, reason: ms > 0 ? pausedReason : "" };
    }

    function helperAddress(settings) {
        const a = String(settings.helperUrl || "").trim().replace(/\/+$/, "");
        if (a) return a;
        // Opened from the helper itself (for example on a tablet on the same Wi-Fi): use that address.
        if (location.protocol === "http:" && location.port === "8787") return location.origin;
        return CONFIG.defaultHelper;
    }

    /* ---- API key ---- */
    /* "PT4M13S" -> "4:13" */
    function duration(iso) {
        const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || "");
        if (!m) return "";
        const h = +(m[1] || 0), min = +(m[2] || 0), s = +(m[3] || 0);
        const pad = (n) => String(n).padStart(2, "0");
        return h ? h + ":" + pad(min) + ":" + pad(s) : min + ":" + pad(s);
    }

    function decode(html) {
        const t = document.createElement("textarea");
        t.innerHTML = html;
        return t.value;
    }

    async function apiGet(path, params, key) {
        const url = "https://www.googleapis.com/youtube/v3/" + path + "?" + new URLSearchParams({ ...params, key });
        let r;
        try { r = await fetch(url); } catch (e) { throw new Error("Couldn't reach YouTube. Check the internet connection."); }
        const data = await r.json().catch(() => ({}));
        if (!r.ok) {
            const reason = data.error && data.error.errors && data.error.errors[0] && data.error.errors[0].reason;
            if (reason === "quotaExceeded" || reason === "dailyLimitExceeded") throw new Error("Today's searches for this key are used up. Use Search on YouTube until tomorrow.");
            if (reason === "keyInvalid" || r.status === 400) throw new Error("YouTube didn't accept the API key. Check it in Settings.");
            if (r.status === 403) throw new Error("YouTube refused the search. Check that the key allows the YouTube Data API and this site's address.");
            throw new Error("The search didn't work (YouTube said " + r.status + ").");
        }
        return data;
    }

    async function apiSearch(q, settings) {
        if (!settings.apiKey) throw new Error("Paste your API key in Settings first.");
        const wait = lastApiAt + CONFIG.apiMinGapMs - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        lastApiAt = Date.now();
        const found = await apiGet("search", {
            part: "snippet", type: "video", videoEmbeddable: "true", maxResults: String(CONFIG.maxResults), q,
        }, settings.apiKey);
        const items = (found.items || []).filter((it) => it.id && it.id.videoId);
        const ids = items.map((it) => it.id.videoId);
        let lengths = {};
        if (ids.length) {
            try {
                const det = await apiGet("videos", { part: "contentDetails", id: ids.join(",") }, settings.apiKey);
                for (const v of det.items || []) lengths[v.id] = duration(v.contentDetails && v.contentDetails.duration);
            } catch (e) { lengths = {}; }
        }
        return items.map((it) => ({
            id: it.id.videoId,
            title: decode(it.snippet.title || ""),
            channel: decode(it.snippet.channelTitle || ""),
            length: lengths[it.id.videoId] || "",
        }));
    }

    /* ---- Helper program ---- */
    function pause(ms, reason) {
        readyAt = Math.max(readyAt, Date.now() + ms);
        pausedReason = reason || "";
    }

    async function helperSearch(q, settings) {
        const w = waitInfo(settings);
        if (w.seconds) throw new Error(w.paused ? w.reason || "Search is resting. Use Search on YouTube for now." : "Wait " + w.seconds + " seconds before searching again.");
        pause(CONFIG.helperCooldownMs, "");
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), CONFIG.helperTimeoutMs);
        let r, data;
        try {
            r = await fetch(helperAddress(settings) + "/search?q=" + encodeURIComponent(q), { signal: ctrl.signal });
            data = await r.json().catch(() => ({}));
        } catch (e) {
            readyAt = Date.now() + 2000; // the helper isn't there: no point in a long wait
            throw new Error("Couldn't reach the KarokNow helper at " + helperAddress(settings) + ". Is it running on your computer?");
        } finally {
            clearTimeout(timer);
        }
        if (r.ok) {
            nextBackoff = CONFIG.backoffStartMs;
            return (data.results || []).filter((x) => x && /^[\w-]{11}$/.test(x.id)).slice(0, CONFIG.maxResults);
        }
        const msg = data.error || "The helper couldn't search (" + r.status + ").";
        if (r.status === 429 && data.retryAfter) {
            pause(data.retryAfter * 1000, data.kind === "cooldown" ? "" : msg);
        } else if (r.status >= 500) {
            pause(nextBackoff, msg);
            nextBackoff = Math.min(nextBackoff * 2, CONFIG.backoffMaxMs);
        } else {
            readyAt = Date.now();
        }
        throw new Error(msg);
    }

    /* Resolves to [{ id, title, channel, length }]. */
    async function search(text, settings) {
        const q = fullQuery(text, settings);
        if (!q) return [];
        const key = settings.searchMode + ":" + q.toLowerCase();
        if (cache.has(key)) return cache.get(key);
        const results = settings.searchMode === "helper" ? await helperSearch(q, settings) : await apiSearch(q, settings);
        cache.set(key, results);
        return results;
    }

    /* Is the helper there? Resolves to true or false. When false, KN.search.helperProblem says why:
       "silent" (nothing answered within 4 seconds: stopped or frozen) or "refused" (nothing is listening). */
    let helperProblem = "";
    async function checkHelper(settings) {
        const ctrl = new AbortController();
        let timedOut = false;
        const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, 4000);
        try {
            const r = await fetch(helperAddress(settings) + "/health", { signal: ctrl.signal, cache: "no-store" });
            const d = await r.json();
            const ok = !!(d && d.ok && d.app === "karoknow-helper");
            helperProblem = ok ? "" : "refused";
            return ok;
        } catch (e) {
            helperProblem = timedOut ? "silent" : "refused";
            return false;
        } finally {
            clearTimeout(timer);
        }
    }

    KN.search = { search, youtubeResultsUrl, fullQuery, waitInfo, checkHelper, helperAddress, CONFIG, get helperProblem() { return helperProblem; } };
})();
