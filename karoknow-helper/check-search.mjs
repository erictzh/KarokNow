// One test search, to find out why searching fails on this device. Run:   node check-search.mjs
// It uses one real search, so don't run it over and over.
import os from "node:os";
import { readFileSync } from "node:fs";

let libVersion = "not installed";
try { libVersion = JSON.parse(readFileSync(new URL("./node_modules/youtubei.js/package.json", import.meta.url))).version; } catch (e) { /* not installed */ }
console.log("Node.js " + process.versions.node + " on " + os.platform() + " " + os.arch() + "; search library " + libVersion);
if (libVersion === "not installed") {
    console.log("The search library isn't installed. Run: npm install");
    process.exit(1);
}

const started = Date.now();
try {
    const { Innertube } = await import("youtubei.js");
    const yt = await Innertube.create({ retrieve_player: false, generate_session_locally: true });
    const res = await yt.search("hello adele karaoke", { type: "video" });
    const n = (res.videos || []).length;
    console.log("\nSearch works: YouTube sent " + n + " videos in " + ((Date.now() - started) / 1000).toFixed(1) + " s.");
    if (!n) console.log("(But no videos came back. YouTube may be sending a page this version of the library doesn't read.)");
} catch (e) {
    const text = String((e && (e.message || e)) || "");
    console.log("\nSearch failed after " + ((Date.now() - started) / 1000).toFixed(1) + " s:");
    console.log("  " + text.split("\n")[0].slice(0, 300));
    if (e && e.info) console.log("  details: " + String(typeof e.info === "string" ? e.info : JSON.stringify(e.info)).slice(0, 300));
    let hint;
    if (/bot|sign in|confirm|captcha|unusual traffic|429|403|forbidden|too many/i.test(text + JSON.stringify(e && e.info || ""))) {
        hint = "YouTube is refusing searches from this internet connection. This often happens on mobile data, where many people share one address. Try the same device on home Wi-Fi; if it works there, it's the connection. Meanwhile, guests can use Manual search.";
    } else if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|network|fetch failed|socket/i.test(text)) {
        hint = "This device couldn't reach YouTube at all. Check its internet connection.";
    } else {
        hint = "This looks like a problem between the search library and this Node.js version. Send this message to whoever maintains KarokNow.";
    }
    console.log("\nWhat it probably means: " + hint);
    process.exitCode = 1;
}
