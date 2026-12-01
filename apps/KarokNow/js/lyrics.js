/* lyrics.js: words (lyrics) that a singer pasted on a phone, shown as a scrolling page.
   The same piece is used on the main screen, on extra screens (TV, car) and on the singers' phones.
   The phone that scrolls sends "where we are" (a number from 0 at the top to 1 at the end) and
   whether the words scroll by themselves; every other screen follows. */
(function () {
    "use strict";
    const KN = (window.KN = window.KN || {});
    const clock = () => (window.performance && performance.now ? performance.now() : Date.now());

    /* mount(box, options) shows the words inside `box`.
         options.controller  true on a phone that can scroll for everyone (finger scrolling is reported)
         options.onUser(pos) called (a few times a second at most) while a finger scrolls
         options.scale       text size as a share of the box width (default 0.07)
         options.min         smallest text size in pixels */
    function mount(box, options) {
        const opt = options || {};
        const el = document.createElement("div");
        el.className = "kn-ly-scroll";
        const txt = document.createElement("div");
        txt.className = "kn-ly-text";
        el.appendChild(txt);
        box.appendChild(el);

        let text = "", rev = -1, pos = 0, auto = false, secs = 240, lh = 1.5, bg = 0.72, base = clock(), cur = 0;
        let userUntil = 0, wasUser = false, lastEmit = 0, emitTimer = 0, lastW = 0, lastH = 0, raf = 0, alive = true;

        const range = () => Math.max(0, el.scrollHeight - el.clientHeight);
        const frac = () => { const r = range(); return r > 0 ? Math.min(1, Math.max(0, el.scrollTop / r)) : 0; };

        function fit() {
            const w = box.clientWidth || 300, h = el.clientHeight || box.clientHeight || 200;
            lastW = w; lastH = h;
            txt.style.lineHeight = String(lh);
            if (opt.panel) opt.panel.style.background = "rgba(0, 0, 0, " + bg + ")"; // how see-through the black box is
            txt.style.fontSize = Math.max(opt.min || 14, Math.round(w * (opt.scale || 0.07))) + "px";
            // Empty space above and below, so the first and last lines can reach the middle of the page.
            txt.style.paddingTop = Math.round(h * 0.4) + "px";
            txt.style.paddingBottom = Math.round(h * 0.5) + "px";
        }

        function emit() {
            lastEmit = clock();
            clearTimeout(emitTimer);
            emitTimer = 0;
            if (opt.onUser) opt.onUser(frac());
        }

        function frame() {
            raf = 0;
            if (!alive || !text) return;
            if (box.clientWidth !== lastW || el.clientHeight !== lastH) fit();
            const t = clock();
            const userOn = t < userUntil;
            if (userOn) {
                wasUser = true;
                cur = frac();
            } else {
                if (wasUser) {
                    wasUser = false;
                    if (opt.controller) { pos = frac(); base = t; cur = pos; emit(); } // carry on from where the finger left it
                }
                let target = pos;
                if (auto) target = Math.min(1, pos + (t - base) / 1000 / secs);
                const d = target - cur;
                cur = Math.abs(d) < 0.0004 ? target : cur + d * 0.3;
                const r = range();
                if (r > 0) el.scrollTop = cur * r;
            }
            raf = window.requestAnimationFrame ? requestAnimationFrame(frame) : setTimeout(frame, 33);
        }
        function kick() { if (!raf && alive && text) raf = window.requestAnimationFrame ? requestAnimationFrame(frame) : setTimeout(frame, 33); }

        // A finger or mouse wheel on the words means "I'm scrolling": the page stops following until it has been still for a moment.
        const touching = () => { userUntil = clock() + 1e9; };
        const released = () => { userUntil = clock() + 1200; };
        el.addEventListener("touchstart", touching, { passive: true });
        el.addEventListener("touchend", released, { passive: true });
        el.addEventListener("touchcancel", released, { passive: true });
        el.addEventListener("wheel", () => { userUntil = clock() + 900; }, { passive: true });
        el.addEventListener("mousedown", () => { userUntil = clock() + 1500; });
        el.addEventListener("scroll", () => {
            if (!opt.controller || clock() >= userUntil) return;
            const wait = 150 - (clock() - lastEmit);
            if (wait <= 0) emit();
            else if (!emitTimer) emitTimer = setTimeout(emit, wait);
        });

        const api = {
            /* A "lyrics" message from the room. Returns true when the words themselves changed. */
            apply(d) {
                if (!d) return false;
                if (d.clear) { api.clear(); rev = d.rev; return true; }
                let newText = false;
                if (typeof d.text === "string") {
                    newText = d.text !== text || d.rev !== rev;
                    text = d.text;
                    if (newText) txt.textContent = text;
                    rev = d.rev;
                } else if (d.rev !== rev || !text) {
                    return false; // a move for words this page doesn't have
                }
                pos = Math.min(1, Math.max(0, Number(d.pos) || 0));
                auto = !!d.auto;
                secs = Math.max(20, Number(d.secs) || 240);
                lh = Math.min(3, Math.max(1, Number(d.lh) || 1.5));
                bg = d.bg === undefined ? bg : Math.min(1, Math.max(0, Number(d.bg)));
                base = clock() - (Number(d.age) || 0);
                if (newText) { cur = 0; el.scrollTop = 0; }
                fit();
                kick();
                return newText;
            },
            clear() { text = ""; txt.textContent = ""; pos = 0; cur = 0; auto = false; rev = -1; el.scrollTop = 0; },
            /* This page's own change (the person pressed Start, moved the speed...), before the room echoes it. */
            setLocal(p) {
                if (p.auto !== undefined) { pos = frac(); base = clock(); cur = pos; auto = !!p.auto; }
                if (p.secs !== undefined) { if (auto) { pos = frac(); base = clock(); cur = pos; } secs = Math.max(20, Number(p.secs) || 240); }
                if (p.lh !== undefined) { lh = Math.min(3, Math.max(1, Number(p.lh) || 1.5)); fit(); }
                if (p.bg !== undefined) { bg = Math.min(1, Math.max(0, Number(p.bg))); fit(); }
                if (p.pos !== undefined) { pos = p.pos; base = clock(); }
                kick();
            },
            top() { pos = 0; base = clock(); cur = 0; kick(); },
            refit() { fit(); kick(); },
            hasText() { return !!text; },
            rev() { return rev; },
            text() { return text; },
            auto() { return auto; },
            secs() { return secs; },
            lh() { return lh; },
            bg() { return bg; },
            current() { return frac(); },
            destroy() { alive = false; clearTimeout(emitTimer); if (el.parentNode) el.parentNode.removeChild(el); },
        };
        return api;
    }

    /* The speed slider (0 slow ... 100 fast) and the seconds the whole page takes to scroll. */
    function secsFromSlider(v) { return Math.round(600 * Math.pow(0.1, Math.min(100, Math.max(0, Number(v) || 0)) / 100)); }
    function sliderFromSecs(s) { return Math.round(100 * Math.log(Math.max(60, Math.min(600, s)) / 600) / Math.log(0.1)); }

    KN.lyrics = { mount, secsFromSlider, sliderFromSecs };
})();
