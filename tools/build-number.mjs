// KarokNow's build number: a short fingerprint of everything that decides how the app looks
// and behaves (apps/KarokNow and shared/styles). Same files, same number; any change gives a
// new one. It is written to apps/KarokNow/js/build.js and shown in the top bar, so you can
// tell whether a device is running the version just published. Line endings are ignored.
//
//   node tools/build-number.mjs           write the current number
//   node tools/build-number.mjs --check   fail if build.js is out of date (run before publishing)

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(import.meta.url), "..", "..");
const OUT = "apps/KarokNow/js/build.js";

function filesUnder(dir) {
    if (statSync(dir).isFile()) return [relative(root, dir)];
    return readdirSync(dir, { withFileTypes: true }).flatMap((d) => filesUnder(join(dir, d.name)));
}

export function buildNumber() {
    const files = [join(root, "apps/KarokNow"), join(root, "shared")]
        .flatMap(filesUnder)
        .map((p) => p.replace(/\\/g, "/"))
        .filter((p) => p !== OUT)
        .sort();
    const hash = createHash("sha1");
    for (const file of files) {
        const data = readFileSync(join(root, file));
        const text = /\.(png|jpe?g|ico)$/i.test(file) ? data : Buffer.from(data.toString("utf8").replace(/\r\n/g, "\n"));
        hash.update(file + "\0");
        hash.update(text);
        hash.update("\0");
    }
    return hash.digest("hex").slice(0, 7);
}

const content = (n) =>
    "/* Written by tools/build-number.mjs; don't edit by hand. */\n" +
    "window.KN = window.KN || {};\n" +
    'window.KN.BUILD = "' + n + '";\n';

const n = buildNumber();
const path = join(root, OUT);
if (process.argv.includes("--check")) {
    let cur = "";
    try { cur = readFileSync(path, "utf8").replace(/\r\n/g, "\n"); } catch (e) { cur = ""; }
    if (cur !== content(n)) {
        console.error("Build number is out of date. Run: node tools/build-number.mjs");
        process.exit(1);
    }
    console.log("Build number is up to date: " + n);
} else {
    writeFileSync(path, content(n));
    console.log("Build " + n);
}
