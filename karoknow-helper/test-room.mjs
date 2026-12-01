// Checks the room: host and guests connect, songs go from guests to the host, the host's news reaches guests.
import assert from "node:assert/strict";
import { createHelper } from "./server.mjs";

const server = createHelper({ searchImpl: async () => [] }).listen(0);
await new Promise((r) => server.once("listening", r));
const base = "http://127.0.0.1:" + server.address().port;

/* A tiny live-connection reader: collects { event, data } as they come. */
function listen(path) {
    const events = [];
    const ctrl = new AbortController();
    const ready = fetch(base + path, { signal: ctrl.signal }).then(async (r) => {
        const reader = r.body.getReader();
        let buf = "";
        (async () => {
            try {
                for (;;) {
                    const { value, done } = await reader.read();
                    if (done) { events.push({ event: "closed" }); break; }
                    buf += new TextDecoder().decode(value);
                    let i;
                    while ((i = buf.indexOf("\n\n")) >= 0) {
                        const block = buf.slice(0, i); buf = buf.slice(i + 2);
                        const ev = /event: (.*)/.exec(block), data = /data: (.*)/.exec(block);
                        if (ev) events.push({ event: ev[1], data: data ? JSON.parse(data[1]) : null });
                    }
                }
            } catch (e) { /* aborted */ }
        })();
    });
    return { events, ready, stop: () => ctrl.abort(), last: (name) => [...events].reverse().find((e) => e.event === name) };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (p, body) => fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// Guest before any room
let g0 = listen("/room/events?role=guest&code=1234&guest=g0&name=Early");
await g0.ready; await wait(100);
assert.equal(g0.events[0].event, "denied");

// Host opens room 1234
const host = listen("/room/events?role=host&code=1234&key=secretkey1");
await host.ready; await wait(100);
assert.deepEqual(host.last("guests").data, { count: 0, names: [], screens: 0 });

// Wrong code, then right code
const bad = listen("/room/events?role=guest&code=9999&guest=gx&name=X");
await bad.ready; await wait(100);
assert.equal(bad.events[0].event, "denied");
const amy = listen("/room/events?role=guest&code=1234&guest=amy1&name=Amy");
await amy.ready; await wait(100);
assert.equal(amy.last("state").data.hostOnline, true);
assert.deepEqual(host.last("guests").data, { count: 1, names: ["Amy"], screens: 0 });

// Host publishes, guest sees it
assert.equal((await post("/room/state", { code: "1234", key: "wrongkey99", state: {} })).status, 403, "only the host may publish");
await post("/room/state", { code: "1234", key: "secretkey1", state: { now: { id: "aaaaaaaaaaa", title: "Song A" }, upNext: [] } });
await wait(100);
assert.equal(amy.last("state").data.now.title, "Song A");

// Guest adds a song; host gets it; host replies
let r = await post("/room/request", { code: "1234", guest: "amy1", action: "add", id: "bbbbbbbbbbb", title: "Song B" });
assert.equal(r.status, 200);
await wait(100);
assert.deepEqual(host.last("request").data, { guest: "amy1", name: "Amy", action: "add", id: "bbbbbbbbbbb", title: "Song B", channel: "" });
r = await post("/room/request", { code: "1234", guest: "amy1", action: "add", id: "ccccccccccc" });
assert.equal(r.status, 429, "too fast");
await post("/room/reply", { code: "1234", key: "secretkey1", guest: "amy1", text: "Added!" });
await wait(100);
assert.equal(amy.last("reply").data.text, "Added!");
await wait(1500);
assert.equal((await post("/room/request", { code: "1234", guest: "amy1", action: "add", id: "not-an-id" })).status, 400);
assert.equal((await post("/room/request", { code: "1234", guest: "stranger", action: "add", id: "ccccccccccc" })).status, 403, "must be connected");

// Someone else can't take over the screen
const thief = listen("/room/events?role=host&code=1234&key=otherkey99");
await thief.ready; await wait(100);
assert.equal(thief.events[0].event, "denied");

// Host goes away: guests told; requests refused with a clear message
host.stop(); await wait(200);
assert.equal(amy.last("state").data.hostOnline, false);
await wait(1500);
r = await post("/room/request", { code: "1234", guest: "amy1", action: "next" });
assert.equal(r.status, 409);
// Host comes back with the same key; guest still in
const host2 = listen("/room/events?role=host&code=1234&key=secretkey1");
await host2.ready; await wait(150);
assert.equal(amy.last("state").data.hostOnline, true);
for (const action of ["prev", "restart", "savelyrics"]) {
    r = await post("/room/request", { code: "1234", guest: "amy1", action });
    assert.equal(r.status, 200, action + " is a known request");
    await wait(1600);
    assert.equal(host2.last("request").data.action, action);
}
assert.equal(host2.last("guests").data.count, 1);

// Extra screen: joins without a name, counted apart from singers, gets the position
await post("/room/sync", { code: "1234", key: "secretkey1", sync: { id: "bbbbbbbbbbb", t: 42.5, playing: true } });
await wait(300);
const tv = listen("/room/events?role=guest&code=1234&guest=tv1&name=&screen=1");
await tv.ready; await wait(150);
const first = tv.last("sync").data;
assert.equal(first.id, "bbbbbbbbbbb");
assert.equal(first.t, 42.5);
assert.ok(first.age >= 250 && first.age < 2000, "late joiner is told how old the position is: " + first.age);
assert.deepEqual(host2.last("guests").data, { count: 1, names: ["Amy"], screens: 1 });
await post("/room/sync", { code: "1234", key: "secretkey1", sync: { id: "bbbbbbbbbbb", t: 50, playing: false } });
await wait(100);
assert.equal(tv.last("sync").data.playing, false);
assert.ok(tv.last("sync").data.age < 100);
assert.equal(amy.events.filter((e) => e.event === "sync").length, 0, "singers don't get timing messages");
assert.equal((await post("/room/sync", { code: "1234", key: "wrongkey99", sync: {} })).status, 403, "only the host sends timing");
// The extra screen can tell the main screen where it is (only a screen of this room may)
await post("/room/screenpos", { code: "1234", guest: "tv1", id: "bbbbbbbbbbb", t: 61.25, buffering: false });
await wait(100);
assert.equal(host2.last("screenpos").data.t, 61.25, "the main screen hears the extra screen's position");
assert.equal((await post("/room/screenpos", { code: "1234", guest: "amy", id: "bbbbbbbbbbb", t: 1 })).status, 403, "singers can't send positions");
assert.equal((await post("/room/screenpos", { code: "9999", guest: "tv1", id: "bbbbbbbbbbb", t: 1 })).status, 403, "wrong code");
tv.stop(); await wait(150);
assert.equal(host2.last("guests").data.screens, 0);

// Lyrics: a singer pastes words, everyone gets them; scrolling is small; a new song clears them
const tv2 = listen("/room/events?role=guest&code=1234&guest=tv2&name=&screen=1");
await tv2.ready; await wait(100);
await post("/room/sync", { code: "1234", key: "secretkey1", sync: { id: "aaaaaaaaaaa", t: 5, playing: true } });
assert.equal((await post("/room/lyrics", { code: "1234", guest: "tv2", action: "set", text: "no" })).status, 403, "extra screens can't paste words");
assert.equal((await post("/room/lyrics", { code: "9999", guest: "amy1", action: "set", text: "no" })).status, 403, "wrong code");
assert.equal((await post("/room/lyrics", { code: "1234", guest: "amy1", action: "set", text: "   " })).status, 400, "empty words are refused");
const lset = await (await post("/room/lyrics", { code: "1234", guest: "amy1", action: "set", text: "Line one\r\nLine two\n\n\n\n\n\nLine three", pos: 0, auto: false, secs: 200, lh: 1.8, bg: 0.4 })).json();
await wait(100);
for (const who of [host2, tv2, amy]) {
    const e = who.last("lyrics").data;
    assert.equal(e.text, "Line one\nLine two\n\n\nLine three", "words are tidied and reach everyone");
    assert.equal(e.rev, lset.rev);
    assert.equal(e.from, "amy1");
}
await wait(1100);
await post("/room/lyrics", { code: "1234", guest: "amy1", action: "move", rev: lset.rev, pos: 0.4, auto: true, secs: 120 });
await wait(100);
const mv = tv2.last("lyrics").data;
assert.equal(mv.lh, 1.8, "line spacing is kept"); assert.equal(mv.bg, 0.4, "see-through is kept"); assert.equal(mv.pos, 0.4); assert.equal(mv.auto, true); assert.equal(mv.secs, 120); assert.equal(mv.text, undefined, "a move doesn't resend the words");
assert.equal((await post("/room/lyrics", { code: "1234", guest: "amy1", action: "move", rev: lset.rev + 5, pos: 0.9 })).status, 409, "a move for other words is refused");
// A screen joining late gets the words and where they are
const tv3 = listen("/room/events?role=guest&code=1234&guest=tv3&name=&screen=1");
await tv3.ready; await wait(100);
const late = tv3.last("lyrics").data;
assert.equal(late.text.startsWith("Line one"), true); assert.equal(late.pos, 0.4); assert.equal(late.auto, true);
// The same song still playing keeps the words; the next song clears them
await post("/room/sync", { code: "1234", key: "secretkey1", sync: { id: "aaaaaaaaaaa", t: 9, playing: true } });
await wait(100);
assert.equal(tv2.last("lyrics").data.clear, undefined);
await post("/room/sync", { code: "1234", key: "secretkey1", sync: { id: "ccccccccccc", t: 0, playing: true } });
await wait(100);
assert.equal(tv2.last("lyrics").data.clear, true, "a different song clears the words");
tv2.stop(); tv3.stop();

// Guest leaves
amy.stop(); await wait(200);
assert.equal(host2.last("guests").data.count, 0);

// /join goes to the guest page; /health lists Wi-Fi addresses
const tvShort = await fetch(base + "/tv/1234", { redirect: "manual" });
assert.equal(tvShort.status, 302);
assert.equal(tvShort.headers.get("location"), "/apps/KarokNow/guest.html?code=1234&screen=1", "short /tv/CODE address opens the extra screen");
assert.equal((await fetch(base + "/tv/12", { redirect: "manual" })).status, 404, "a bad code isn't forwarded");
const j = await fetch(base + "/join?code=1234", { redirect: "manual" });
assert.equal(j.headers.get("location"), "/apps/KarokNow/guest.html?code=1234");
const h = await (await fetch(base + "/health")).json();
assert.ok(Array.isArray(h.wifi));

host2.stop(); g0.stop(); bad.stop(); thief.stop();
server.close();
server.closeAllConnections && server.closeAllConnections();
console.log("All room checks passed.");
