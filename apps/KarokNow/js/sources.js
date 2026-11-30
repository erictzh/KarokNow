/* sources.js: reading YouTube links (video and playlist IDs), thumbnails,
   title lookups through YouTube oEmbed, the clipboard check and ?add= links. */
(function () {
    "use strict";
    const KN = (window.KN = window.KN || {});
    const ID_RE = /^[\w-]{11}$/;

    /* One link (or a bare 11-character ID) -> video ID, or null. */
    function videoIdFrom(text) {
        if (!text) return null;
        const s = String(text).trim();
        if (ID_RE.test(s)) return s;
        let url;
        try { url = new URL(/^[a-z]+:\/\//i.test(s) ? s : "https://" + s); } catch (e) { return null; }
        const host = url.hostname.replace(/^(www|m|music)\./, "");
        let id = null;
        if (host === "youtu.be") {
            id = url.pathname.split("/")[1];
        } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
            const parts = url.pathname.split("/").filter(Boolean);
            if (parts[0] === "watch") id = url.searchParams.get("v");
            else if (["shorts", "embed", "live", "v"].includes(parts[0])) id = parts[1];
        }
        return id && ID_RE.test(id) ? id : null;
    }

    /* Every video ID in a block of pasted text (links separated by spaces, commas or new lines). */
    /* A bare 11-character code only counts when it's the whole text, since an ordinary
       11-letter word ("Celebration") looks the same. linksOnly: never accept a bare code. */
    function videoIdsFrom(text, linksOnly) {
        const ids = [];
        const pieces = String(text || "").split(/[\s,]+/).filter(Boolean);
        const bareOk = !linksOnly && pieces.length === 1;
        for (const piece of pieces) {
            if (!bareOk && ID_RE.test(piece)) continue;
            const id = videoIdFrom(piece);
            if (id && !ids.includes(id)) ids.push(id);
        }
        return ids;
    }

    /* A playlist link (or a bare list ID) -> playlist ID, or null. */
    function playlistIdFrom(text) {
        const s = String(text || "").trim();
        if (/^(PL|UU|LL|FL|OL|RD)[\w-]{10,}$/.test(s)) return s;
        try {
            const url = new URL(/^[a-z]+:\/\//i.test(s) ? s : "https://" + s);
            const list = url.searchParams.get("list");
            return list && /^[\w-]{10,}$/.test(list) ? list : null;
        } catch (e) {
            return null;
        }
    }

    function thumbUrl(id) {
        return "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
    }

    function watchUrl(id) {
        return "https://www.youtube.com/watch?v=" + id;
    }

    /* Title lookup. Resolves to:
       { title, channel, status: "ok" }       found
       { status: "unplayable" }               YouTube says it's gone or private
       { status: "unknown" }                  the browser blocked the lookup, try later
       Results are cached for the session. */
    const oembedCache = new Map();
    function lookup(id) {
        if (oembedCache.has(id)) return oembedCache.get(id);
        const url = "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(watchUrl(id));
        const p = fetch(url)
            .then((r) => {
                if (r.ok) return r.json().then((d) => ({ title: d.title || "", channel: d.author_name || "", status: "ok" }));
                if (r.status === 401 || r.status === 403 || r.status === 404) return { status: "unplayable" };
                return { status: "unknown" };
            })
            .catch(() => ({ status: "unknown" }));
        oembedCache.set(id, p);
        p.then((res) => { if (res.status === "unknown") oembedCache.delete(id); });
        return p;
    }

    /* A YouTube playlist's name, or "" if the lookup is blocked. */
    function playlistTitle(listId) {
        const url = "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/playlist?list=" + listId);
        return fetch(url).then((r) => (r.ok ? r.json() : {})).then((d) => d.title || "").catch(() => "");
    }

    /* ---- Clipboard ----
       readText() needs permission. Chrome asks once; Firefox and Safari only allow it
       straight after a click, so there the check quietly does nothing. */
    async function readClipboard() {
        if (!navigator.clipboard || !navigator.clipboard.readText) return null;
        try { return await navigator.clipboard.readText(); } catch (e) { return null; }
    }

    async function clipboardPermission() {
        try {
            const st = await navigator.permissions.query({ name: "clipboard-read" });
            return st.state; // "granted" | "prompt" | "denied"
        } catch (e) {
            return "unsupported";
        }
    }

    /* ---- Links that open KarokNow with songs in the address ----
       ?add=VIDEO_ID         from the bookmark button
       ?text=...&url=...     from the Android Share menu (the YouTube app puts the link in "text")
       Returns { ids: [video IDs], playlistId } and removes these from the address. */
    function takeIncoming() {
        const params = new URLSearchParams(location.search);
        const keys = ["add", "text", "url", "title"];
        if (!keys.some((k) => params.has(k))) return { ids: [], playlistId: null };
        const all = keys.map((k) => params.get(k) || "").join(" ");
        const add = params.get("add") || "";
        const shared = ["text", "url", "title"].map((k) => params.get(k) || "").join(" ");
        for (const k of keys) params.delete(k);
        const q = params.toString();
        history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
        const ids = videoIdsFrom(add);
        for (const id of videoIdsFrom(shared, true)) if (!ids.includes(id)) ids.push(id);
        let playlistId = null;
        if (!ids.length) for (const piece of all.split(/\s+/)) { playlistId = playlistIdFrom(piece); if (playlistId) break; }
        return { ids, playlistId, shared: true };
    }

    function bookmarkletHref(appUrl) {
        const code =
            "(function(){var h=location.href,m=h.match(/[?&]v=([\\w-]{11})/)||h.match(/\\/(?:shorts|embed|live)\\/([\\w-]{11})/)||h.match(/youtu\\.be\\/([\\w-]{11})/);" +
            "if(!m){alert('Open a YouTube video first, then click this bookmark.');return;}" +
            "window.open(" + JSON.stringify(appUrl + "?add=") + "+m[1],'karoknow');})()";
        return "javascript:" + encodeURIComponent(code);
    }

    KN.sources = { videoIdFrom, videoIdsFrom, playlistIdFrom, thumbUrl, watchUrl, lookup, playlistTitle, readClipboard, clipboardPermission, takeIncoming, bookmarkletHref };
})();
