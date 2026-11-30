// Checks the helper's limits and its web answers with a stand-in for YouTube (no network needed).
import assert from "node:assert/strict";
import { createHelper, createLimiter, toResult } from "./server.mjs";

let clock = 1_000_000;
const now = () => clock;
const limits = { globalGapMs: 0, perClientCooldownMs: 10_000, backoffStartMs: 15 * 60_000, backoffMaxMs: 8 * 3600_000, dailyCap: 4, cacheMs: 3600_000, maxResults: 15 };
let fail = false, calls = 0;
const impl = async (q) => { calls++; if (fail) throw new Error("boom"); return [{ id: "aaaaaaaaaaa", title: q, channel: "c", length: "3:00" }]; };
const lim = createLimiter(limits, now);

const r1 = await lim.search("A", "one", impl);
assert.equal(r1.cached, false);
assert.equal((await lim.search("A", "ONE", impl)).cached, true, "repeat search is cached and skips the cooldown");
await assert.rejects(lim.search("A", "two", impl), (e) => e.kind === "cooldown" && e.retryAfter === 10);
assert.equal((await lim.search("B", "two", impl)).cached, false, "cooldown is per device");
clock += 10_000;
fail = true;
await assert.rejects(lim.search("A", "three", impl), (e) => e.kind === "paused" && e.retryAfter === 900);
clock += 60_000;
await assert.rejects(lim.search("B", "four", impl), (e) => e.kind === "paused", "still paused");
clock += 15 * 60_000;
await assert.rejects(lim.search("B", "five", impl), (e) => e.kind === "paused" && e.retryAfter === 1800, "second error doubles to 30 min");
clock += 31 * 60_000;
fail = false;
await assert.rejects(lim.search("B", "six", impl), (e) => e.kind === "daily", "daily cap of 4 reached");
assert.equal(lim._state.nextBackoffMs, 60 * 60_000, "a third error would pause 60 min");
clock += 24 * 3600_000;
await lim.search("B", "seven", impl);
assert.equal(lim._state.nextBackoffMs, 15 * 60_000, "success resets the back-off");

// Global gap: two devices at once still go out apart.
const gapLim = createLimiter({ ...limits, globalGapMs: 300 });
const times = [];
const timed = async () => { times.push(Date.now()); return []; };
await Promise.all([gapLim.search("X", "g1", timed), gapLim.search("Y", "g2", timed)]);
assert.ok(times[1] - times[0] >= 290, "global gap between real searches: " + (times[1] - times[0]));

// Shapes of YouTube items
assert.deepEqual(toResult({ video_id: "bbbbbbbbbbb", title: { text: "T" }, author: { name: "Ch" }, duration: { text: "4:01" } }), { id: "bbbbbbbbbbb", title: "T", channel: "Ch", length: "4:01" });
assert.equal(toResult({ content_id: "ccccccccccc", metadata: { title: { text: "L" } } }).title, "L");
assert.equal(toResult({ video_id: "short" }), null);

// HTTP
const server = createHelper({ searchImpl: impl, limiter: createLimiter(limits) }).listen(0);
await new Promise((r) => server.once("listening", r));
const base = "http://127.0.0.1:" + server.address().port;
let res = await fetch(base + "/search?q=hello", { headers: { Origin: "https://erictzh.github.io" } });
assert.equal(res.status, 200);
assert.equal(res.headers.get("access-control-allow-origin"), "https://erictzh.github.io");
assert.equal((await res.json()).results[0].title, "hello");
res = await fetch(base + "/search?q=other", { headers: { Origin: "https://evil.example" } });
assert.equal(res.status, 403, "other sites refused");
res = await fetch(base + "/search?q=again", { headers: { Origin: "http://localhost:3000" } });
assert.equal(res.status, 429);
assert.equal(res.headers.get("retry-after"), "10");
res = await fetch(base + "/search", { method: "OPTIONS", headers: { Origin: "https://erictzh.github.io", "Access-Control-Request-Private-Network": "true" } });
assert.equal(res.status, 204);
assert.equal(res.headers.get("access-control-allow-private-network"), "true");
res = await fetch(base + "/", { redirect: "manual" });
assert.equal(res.headers.get("location"), "/apps/KarokNow/");
res = await fetch(base + "/apps/KarokNow/");
assert.ok((await res.text()).includes("KarokNow"));
assert.equal((await fetch(base + "/apps/KarokNow/../../karoknow-helper/server.mjs")).status, 404);
assert.equal((await fetch(base + "/karoknow-helper/server.mjs")).status, 404, "helper's own files not served");
assert.equal((await fetch(base + "/.git/config")).status, 404, "hidden files not served");
server.close();
console.log("All helper checks passed.");
