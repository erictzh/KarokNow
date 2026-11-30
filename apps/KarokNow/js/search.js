/* search.js: optional search inside KarokNow with the person's own YouTube Data API key.
   Off by default; the app works fully without it. Searches run only on Enter or the
   Search button, and results are kept for the session so a repeat search costs nothing.
   (The helper server mode from the brief is not built yet.) */
(function () {
    "use strict";
    const KN = (window.KN = window.KN || {});

    const CONFIG = {
        maxResults: 15,
        minGapMs: 2000,          // at least this long between two real searches
    };

    const cache = new Map();
    let lastAt = 0;

    function fullQuery(text, settings) {
        const q = String(text || "").trim();
        if (!q) return "";
        return settings.addKaraokeToSearch && !/karaoke/i.test(q) ? q + " karaoke" : q;
    }

    function youtubeResultsUrl(text, settings) {
        return "https://www.youtube.com/results?search_query=" + encodeURIComponent(fullQuery(text, settings));
    }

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

    /* Resolves to [{ id, title, channel, length }]. */
    async function search(text, settings) {
        const q = fullQuery(text, settings);
        if (!q) return [];
        if (cache.has(q)) return cache.get(q);
        if (!settings.apiKey) throw new Error("Paste your API key in Settings first.");
        const wait = lastAt + CONFIG.minGapMs - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        lastAt = Date.now();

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
        const results = items.map((it) => ({
            id: it.id.videoId,
            title: decode(it.snippet.title || ""),
            channel: decode(it.snippet.channelTitle || ""),
            length: lengths[it.id.videoId] || "",
        }));
        cache.set(q, results);
        return results;
    }

    KN.search = { search, youtubeResultsUrl, fullQuery, CONFIG };
})();
