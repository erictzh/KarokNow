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
const noPeople = (e) => { const { people, ...rest } = e.data; return rest; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (p, body) => fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// Guest before any room
let g0 = listen("/room/events?role=guest&code=1234&guest=g0&name=Early");
await g0.ready; await wait(100);
assert.equal(g0.events[0].event, "denied");

// Host opens room 1234
const host = listen("/room/events?role=host&code=1234&key=secretkey1");
await host.ready; await wait(100);
assert.deepEqual(noPeople(host.last("guests")), { count: 0, names: [], screens: 0 });

// Wrong code, then right code
const bad = listen("/room/events?role=guest&code=9999&guest=gx&name=X");
await bad.ready; await wait(100);
assert.equal(bad.events[0].event, "denied");
const amy = listen("/room/events?role=guest&code=1234&guest=amy1&name=Amy");
await amy.ready; await wait(100);
assert.equal(amy.last("state").data.hostOnline, true);
assert.deepEqual(noPeople(host.last("guests")), { count: 1, names: ["Amy"], screens: 0 });

// Host publishes, guest sees it
assert.equal((await post("/room/state", { code: "1234", key: "wrongkey99", state: {} })).status, 403, "only the host may publish");
await post("/room/state", { code: "1234", key: "secretkey1", state: { now: { id: "aaaaaaaaaaa", title: "Song A" }, upNext: [] } });
await wait(100);
assert.equal(amy.last("state").data.now.title, "Song A");

// Guest adds a song; host gets it; host replies
let r = await post("/room/request", { code: "1234", guest: "amy1", action: "add", id: "bbbbbbbbbbb", title: "Song B" });
assert.equal(r.status, 200);
await wait(100);
const rq = host.last("request").data;
assert.equal(rq.guest, "amy1"); assert.equal(rq.name, "Amy"); assert.equal(rq.action, "add"); assert.equal(rq.id, "bbbbbbbbbbb"); assert.equal(rq.title, "Song B");
assert.equal(rq.admin, false); assert.equal(rq.owner, false); assert.ok(rq.pid, "the request says who it is from");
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
// Plain users can't use the buttons; the "everyone is an admin" switch (published by the host) lets them
for (const action of ["prev", "restart", "savelyrics", "play", "remove"]) {
    assert.equal((await post("/room/request", { code: "1234", guest: "amy1", action, id: "bbbbbbbbbbb" })).status, 403, action + " is refused for a plain user");
}
await post("/room/state", { code: "1234", key: "secretkey1", state: { now: { id: "aaaaaaaaaaa", title: "Song A" }, guestControls: true } });
await wait(100);
assert.equal(amy.last("state").data.you.admin, true, "everyone-is-admin shows on the phone");
assert.equal(amy.last("state").data.you.role, "user", "...but the role itself is still user");
for (const action of ["prev", "restart", "savelyrics"]) {
    r = await post("/room/request", { code: "1234", guest: "amy1", action, id: "bbbbbbbbbbb" });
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
assert.deepEqual(noPeople(host2.last("guests")), { count: 1, names: ["Amy"], screens: 1 });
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

// Roles: user / admin, owner of the playing song, promoting, removing, same names
await post("/room/state", { code: "1234", key: "secretkey1", state: { now: { id: "aaaaaaaaaaa", title: "Song A", by: "Someone Else" }, guestControls: false } });
const ben = listen("/room/events?role=guest&code=1234&guest=ben1&dev=bendev&device=iPhone&name=Ben");
const amy2 = listen("/room/events?role=guest&code=1234&guest=amyB&dev=amydev2&name=amy");
await ben.ready; await amy2.ready; await wait(150);
assert.equal(ben.last("state").data.you.role, "user");
assert.equal(ben.last("state").data.you.admin, false);
assert.equal(amy2.last("state").data.you.name, "amy (2)", "a second Amy gets a different name");
const peopleNow = host2.last("guests").data.people;
const benRec = peopleNow.find((x) => x.name === "Ben");
assert.equal(benRec.device, "iPhone"); assert.equal(benRec.online, true); assert.equal(benRec.added, 0);
assert.equal((await post("/room/lyrics", { code: "1234", guest: "ben1", action: "set", text: "no" })).status, 403, "a user can't show words on someone else's song");
assert.equal((await post("/room/request", { code: "1234", guest: "ben1", action: "next" })).status, 403, "...or use the buttons");
// Ben's own song is playing
await post("/room/state", { code: "1234", key: "secretkey1", state: { now: { id: "aaaaaaaaaaa", title: "Song A", by: "ben", ownerPid: benRec.pid }, guestControls: false } });
await wait(100);
assert.equal(ben.last("state").data.you.owner, true, "Ben owns the playing song");
await wait(1100);
assert.equal((await post("/room/lyrics", { code: "1234", guest: "ben1", action: "set", text: "Ben's words" })).status, 200, "a user may show words on their own song");
assert.equal((await post("/room/request", { code: "1234", guest: "ben1", action: "next" })).status, 200, "...and use the buttons");
await wait(1600);
assert.equal((await post("/room/request", { code: "1234", guest: "ben1", action: "play", id: "bbbbbbbbbbb" })).status, 403, "but not play any song");
// The host makes Ben an admin
assert.equal((await post("/room/role", { code: "1234", guest: "ben1", pid: benRec.pid, role: "admin" })).status, 403, "a user can't promote");
assert.equal((await post("/room/role", { code: "1234", key: "secretkey1", pid: benRec.pid, role: "admin" })).status, 200);
await wait(150);
assert.equal(ben.last("state").data.you.role, "admin");
assert.equal(ben.last("people").data.people.length >= 2, true, "admins are told who is in the room");
assert.equal(amy2.events.filter((e) => e.event === "people").length, 0, "users are not");
await wait(1600);
assert.equal((await post("/room/request", { code: "1234", guest: "ben1", action: "play", id: "bbbbbbbbbbb" })).status, 200, "an admin may play any song");
// An admin makes another admin; can't demote self; everyone-is-admin does not allow promoting
const a2 = host2.last("guests").data.people.find((x) => x.name === "amy (2)");
assert.equal((await post("/room/role", { code: "1234", guest: "amyB", pid: a2.pid, role: "admin" })).status, 403);
assert.equal((await post("/room/role", { code: "1234", guest: "ben1", pid: a2.pid, role: "admin" })).status, 200);
assert.equal((await post("/room/role", { code: "1234", guest: "ben1", pid: benRec.pid, role: "user" })).status, 400, "no demoting yourself");
await post("/room/state", { code: "1234", key: "secretkey1", state: { now: { id: "aaaaaaaaaaa", title: "Song A" }, guestControls: true } });
assert.equal((await post("/room/role", { code: "1234", guest: "amy1", pid: benRec.pid, role: "user" })).status, 403, "everyone-is-admin doesn't include promoting");
// The role survives a reload (same device token), and "added" counts
ben.stop(); await wait(200);
assert.equal(host2.last("guests").data.people.find((x) => x.pid === benRec.pid).online, false);
const ben2 = listen("/room/events?role=guest&code=1234&guest=ben9&dev=bendev&name=Ben");
await ben2.ready; await wait(150);
assert.equal(ben2.last("state").data.you.role, "admin", "the role came back with the same phone");
await post("/room/reply", { code: "1234", key: "secretkey1", guest: "ben9", text: "Added", added: true });
await wait(100);
assert.equal(host2.last("guests").data.people.find((x) => x.pid === benRec.pid).added, 1);
// Settings from an admin phone
await wait(1600);
assert.equal((await post("/room/request", { code: "1234", guest: "ben9", action: "setting", key: "bogus", value: true })).status, 400, "unknown settings are refused");
assert.equal((await post("/room/request", { code: "1234", guest: "ben9", action: "setting", key: "songLimit", value: -1 })).status, 400, "a negative limit is refused");
await wait(1600);
assert.equal((await post("/room/request", { code: "1234", guest: "ben9", action: "setting", key: "songLimit", value: 1.5 })).status, 400, "a half song is refused");
await wait(1600);
assert.equal((await post("/room/request", { code: "1234", guest: "ben9", action: "setting", key: "songLimit", value: 3 })).status, 200, "an admin may set the limit");
await wait(1600);
assert.equal((await post("/room/request", { code: "1234", guest: "ben9", action: "setting", key: "repeat", value: "all" })).status, 200, "an admin may change a setting");
await wait(100);
const sq = host2.last("request").data;
assert.equal(sq.action, "setting"); assert.equal(sq.key, "repeat"); assert.equal(sq.value, "all");
await wait(1600);
assert.equal((await post("/room/request", { code: "1234", guest: "amy1", action: "setting", key: "everyoneAdmin", value: false })).status, 403, "everyone-is-admin phones may not change who is an admin");
await post("/room/state", { code: "1234", key: "secretkey1", state: { now: { id: "aaaaaaaaaaa", title: "Song A" }, guestControls: false } });
await wait(1700);
assert.equal((await post("/room/request", { code: "1234", guest: "amy1", action: "setting", key: "shuffle", value: true })).status, 403, "a plain user may not");
// An admin removes a normal guest, but not another admin
assert.equal((await post("/room/kick", { code: "1234", guest: "ben9", pid: benRec.pid })).status, 403, "not themselves / not admins");
// A phone shows a one-time code; an admin scans it and confirms
assert.equal((await post("/room/mycode", { code: "1234", guest: "nobody" })).status, 403);
const mc = await (await post("/room/mycode", { code: "1234", guest: "amy1" })).json();
assert.ok(mc.token && mc.ttl > 0, "a code is given");
assert.equal((await post("/room/scan", { code: "1234", guest: "amy1", token: mc.token })).status, 403, "a user can't scan");
let pv = await post("/room/scan", { code: "1234", guest: "ben9", token: mc.token });
assert.equal(pv.status, 200);
pv = await pv.json();
assert.equal(pv.name, "Amy"); assert.equal(pv.role, "user");
assert.equal((await post("/room/scan", { code: "1234", guest: "ben9", token: "WRONGCODE1" })).status, 404, "a wrong code is refused");
assert.equal(host2.last("guests").data.people.find((x) => x.name === "Amy").role, "user", "looking doesn't promote");
assert.equal((await post("/room/scan", { code: "1234", guest: "ben9", token: mc.token, confirm: true })).status, 200);
await wait(150);
assert.equal(amy.last("state").data.you.role, "admin", "the scanned phone became an admin");
assert.equal((await post("/room/scan", { code: "1234", guest: "ben9", token: mc.token, confirm: true })).status, 404, "a code works once");
const mc2 = await (await post("/room/mycode", { code: "1234", guest: "amy1" })).json();
assert.equal((await post("/room/scan", { code: "1234", guest: "amy1", token: mc2.token })).status, 400, "not your own code");
const promo = await fetch(base + "/promote?t=ABC123", { redirect: "manual" });
assert.equal(promo.status, 302); assert.equal(promo.headers.get("location"), "/apps/KarokNow/guest.html?promote=ABC123");
// Removing someone
assert.equal((await post("/room/kick", { code: "1234", guest: "ben9", pid: a2.pid })).status, 403, "only the host removes");
assert.equal((await post("/room/kick", { code: "1234", key: "secretkey1", pid: a2.pid })).status, 200);
await wait(150);
assert.equal(amy2.last("denied").data.error.includes("removed"), true);
const again = listen("/room/events?role=guest&code=1234&guest=amyC&dev=amydev2&name=amy");
await again.ready; await wait(100);
assert.equal(again.events[0].event, "denied", "a removed phone can't come back");
await post("/room/state", { code: "1234", key: "secretkey1", state: { now: null, guestControls: false } });
ben2.stop(); amy2.stop(); again.stop();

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
