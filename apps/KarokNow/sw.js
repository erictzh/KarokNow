/* KarokNow's service worker: lets the app be installed and open without a connection.
   Always tries the network first, so an update shows up on the next load; the saved
   copy is only used when there's no connection. YouTube itself still needs the internet. */
const CACHE = "karoknow-v6";
const SHELL = [
    "./", "index.html", "style.css", "manifest.webmanifest", "app-logo.png",
    "js/build.js", "js/storage.js", "js/sources.js", "js/player.js", "js/playlist.js", "js/layout.js", "js/search.js", "js/room.js", "js/lyrics.js", "lyrics.css", "js/app.js", "vendor/qrcode.js",
    "guest.html", "guest.css", "js/guest.js", "js/lyrics.js", "lyrics.css", "vendor/jsQR.js", "manual.html", "manual.css", "manual.md", "vendor/marked.umd.js",
    "../../shared/styles/tokens.css", "../../shared/styles/buttons.css", "../../shared/styles/topbar.css",
    "../../shared/styles/scrollbars.css", "../../shared/styles/toggle.css",
    "../../shared/styles/displaySettings.css", "../../shared/js/displaySettings.js", "js/display.js", "js/guest-display.js",
];

self.addEventListener("install", (e) => {
    e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
    self.skipWaiting();
});

self.addEventListener("activate", (e) => {
    e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
    self.clients.claim();
});

self.addEventListener("fetch", (e) => {
    const req = e.request;
    const url = new URL(req.url);
    if (req.method !== "GET" || url.origin !== self.location.origin) return;
    // Pages opened with ?add= or a share use the same saved page.
    const key = req.mode === "navigate" ? new Request(url.origin + url.pathname) : req;
    // Always ask the server whether a file changed (cheap when it hasn't), instead of
    // trusting the browser's saved copy, which GitHub Pages allows for 10 minutes.
    const fresh = req.mode === "navigate"
        ? fetch(url.href, { cache: "no-cache", credentials: "same-origin" })
        : fetch(new Request(req, { cache: "no-cache" }));
    e.respondWith(
        fresh
            .then((res) => {
                if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
                return res;
            })
            .catch(() => caches.match(key, { ignoreSearch: true }).then((r) => r || Response.error()))
    );
});
