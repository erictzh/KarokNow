// Gets the newest KarokNow files for this copy (the helper and the pages it serves).
// Used by start-helper (Windows, Mac), update-helper (Windows, Mac) and karok / karok-update (Android).
//
//   - If this folder came from "git clone": runs git pull.
//   - If it came from a downloaded ZIP: downloads the newest ZIP from GitHub and copies the new
//     files over this folder. (node_modules and your own files outside KarokNow are left alone.)
//   - No internet, or anything goes wrong: says so and carries on; the version already here still works.
//
// Run:  node update.mjs

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, cpSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));   // .../KarokNow/karoknow-helper
const root = path.resolve(here, "..");                        // .../KarokNow
const ZIP_URL = process.env.KAROKNOW_ZIP_URL || "https://github.com/erictzh/KarokNow/archive/refs/heads/main.zip";

function buildNumber() {
    try {
        const m = /BUILD = "(\w+)"/.exec(readFileSync(path.join(root, "apps/KarokNow/js/build.js"), "utf8"));
        return m ? m[1] : "?";
    } catch (e) {
        return "?";
    }
}

function run(cmd, args, opts) {
    return spawnSync(cmd, args, { encoding: "utf8", timeout: 60000, windowsHide: true, ...opts });
}

function finish(before, how) {
    const after = buildNumber();
    if (before === after) console.log("KarokNow is up to date (build " + after + ").");
    else console.log("KarokNow updated: build " + before + " -> " + after + " (" + how + ").");
}

function giveUp(why) {
    console.log("Couldn't update (" + why + "). Using the version already here (build " + buildNumber() + ").");
    process.exit(0);
}

/* ---- Way 1: a git clone ---- */
function updateWithGit(before) {
    const r = run("git", ["-C", root, "pull", "--ff-only"]);
    if (r.error || r.status !== 0) {
        const msg = (r.error && r.error.message) || (r.stderr || r.stdout || "").trim().split("\n").pop() || "git pull failed";
        return giveUp(msg);
    }
    finish(before, "git pull");
}

/* ---- Way 2: a downloaded ZIP ---- */
function extract(zipFile, dest) {
    // Windows 10+ and macOS have a tar that opens ZIP files; Linux usually has unzip; Windows PowerShell is the last resort.
    const tries = [
        ["tar", ["-xf", zipFile, "-C", dest]],
        ["unzip", ["-q", "-o", zipFile, "-d", dest]],
        ["powershell", ["-NoProfile", "-Command", "Expand-Archive -LiteralPath '" + zipFile.replace(/'/g, "''") + "' -DestinationPath '" + dest.replace(/'/g, "''") + "' -Force"]],
    ];
    for (const [cmd, args] of tries) {
        const r = run(cmd, args);
        if (!r.error && r.status === 0 && readdirSync(dest).length) return true;
    }
    return false;
}

async function updateWithZip(before) {
    let data;
    try {
        const res = await fetch(ZIP_URL, { signal: AbortSignal.timeout(90000), redirect: "follow" });
        if (!res.ok) return giveUp("the download answered " + res.status);
        data = Buffer.from(await res.arrayBuffer());
    } catch (e) {
        return giveUp("no internet?");
    }
    if (data.length < 1000) return giveUp("the download was empty");

    const work = mkdtempSync(path.join(tmpdir(), "karoknow-update-"));
    try {
        const zipFile = path.join(work, "karoknow.zip");
        const dest = path.join(work, "files");
        mkdirSync(dest);
        writeFileSync(zipFile, data);
        if (!extract(zipFile, dest)) return giveUp("couldn't open the downloaded ZIP");

        // GitHub ZIPs hold one folder (KarokNow-main). Copy what's inside it over this copy.
        const tops = readdirSync(dest);
        const src = tops.length === 1 ? path.join(dest, tops[0]) : dest;
        if (!existsSync(path.join(src, "apps", "KarokNow"))) return giveUp("the download doesn't look like KarokNow");
        cpSync(src, root, {
            recursive: true,
            force: true,
            filter: (file) => !file.split(path.sep).includes("node_modules") && !file.split(path.sep).includes(".git"),
        });
    } catch (e) {
        return giveUp(e && e.message ? e.message : "copying failed");
    } finally {
        try { rmSync(work, { recursive: true, force: true }); } catch (e) { /* temp files; the system clears them */ }
    }
    finish(before, "downloaded");
}

const before = buildNumber();
console.log("Getting the newest KarokNow... (now build " + before + ")");
const hasGit = existsSync(path.join(root, ".git")) && !run("git", ["--version"]).error;
if (hasGit) updateWithGit(before);
else await updateWithZip(before);
