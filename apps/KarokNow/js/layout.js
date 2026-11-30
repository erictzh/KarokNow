/* layout.js: the two columns, the drag handle between them, the saved split,
   and stacking video over playlist on narrow screens. */
(function () {
    "use strict";
    const KN = (window.KN = window.KN || {});

    const DEFAULT_SPLIT = 0.65;
    const DEFAULT_STACKED = 0.5;
    const LIST_MIN = 280;      // px, playlist column (side by side)
    const VIDEO_MIN = 320;     // px, video column (side by side)
    const VIDEO_MIN_H = 200;   // px, video row (stacked)
    const LIST_MIN_H = 160;    // px, playlist row (stacked)
    const STACK_QUERY = "(max-width: 800px), (orientation: portrait) and (max-width: 1100px)";

    let settings, save, split, divider;
    let mq;

    function stacked() { return mq.matches; }

    function clamp(frac) {
        const r = split.getBoundingClientRect();
        if (stacked()) {
            const h = r.height || 1;
            const min = VIDEO_MIN_H / h, max = 1 - LIST_MIN_H / h;
            return max < min ? 0.5 : Math.min(max, Math.max(min, frac));
        }
        const w = r.width || 1;
        const min = VIDEO_MIN / w, max = 1 - LIST_MIN / w;
        return max < min ? 0.5 : Math.min(max, Math.max(min, frac));
    }

    function apply() {
        document.body.classList.toggle("kn-stacked", stacked());
        divider.setAttribute("aria-orientation", stacked() ? "horizontal" : "vertical");
        const frac = stacked() ? settings.splitStacked : settings.split;
        document.documentElement.style.setProperty("--kn-split", (clamp(frac) * 100).toFixed(2) + "%");
    }

    function setFrac(frac) {
        if (stacked()) settings.splitStacked = frac; else settings.split = frac;
        apply();
    }

    function init(s, saveFn) {
        settings = s;
        save = saveFn;
        split = document.getElementById("kn-split");
        divider = document.getElementById("kn-divider");
        mq = window.matchMedia(STACK_QUERY);
        mq.addEventListener("change", apply);
        window.addEventListener("resize", apply);

        divider.addEventListener("pointerdown", (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            divider.setPointerCapture(e.pointerId);
            divider.classList.add("is-dragging");
            document.body.classList.add("kn-resizing");
            const move = (ev) => {
                const r = split.getBoundingClientRect();
                const frac = stacked() ? (ev.clientY - r.top) / r.height : (ev.clientX - r.left) / r.width;
                setFrac(clamp(frac));
            };
            const up = () => {
                divider.removeEventListener("pointermove", move);
                divider.removeEventListener("pointerup", up);
                divider.removeEventListener("pointercancel", up);
                divider.classList.remove("is-dragging");
                document.body.classList.remove("kn-resizing");
                save();
            };
            divider.addEventListener("pointermove", move);
            divider.addEventListener("pointerup", up);
            divider.addEventListener("pointercancel", up);
        });

        divider.addEventListener("dblclick", () => {
            setFrac(stacked() ? DEFAULT_STACKED : DEFAULT_SPLIT);
            save();
        });

        // Arrow keys move the divider too.
        divider.addEventListener("keydown", (e) => {
            const back = stacked() ? "ArrowUp" : "ArrowLeft";
            const fwd = stacked() ? "ArrowDown" : "ArrowRight";
            if (e.key !== back && e.key !== fwd) return;
            e.preventDefault();
            const cur = stacked() ? settings.splitStacked : settings.split;
            setFrac(clamp(cur + (e.key === fwd ? 0.02 : -0.02)));
            save();
        });

        apply();
    }

    KN.layout = { init, apply };
})();
