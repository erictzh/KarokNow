/* The gear on the guest page (phones): Interface size, and a small link to show the video on this device. See display.js. */
import { installDisplaySettings } from "../../../shared/js/displaySettings.js";

const display = installDisplaySettings({
    storageKey: "karoknow.guestDisplayPrefs",
    sliders: [
        { key: "uiScale", label: "Interface size", min: 75, max: 175, step: 5, initial: 100, unit: "%", cssVar: "--zn-ui-zoom", cssValue: (v) => String(v / 100) },
    ],
});

const panel = display.element.querySelector(".zn-display-panel");

// Your name: shown to the other singers and on the songs you add.
if (panel) {
    const row = document.createElement("div");
    row.className = "g-name-edit g-in-room-only";
    const label = document.createElement("label");
    label.className = "g-name-edit-label";
    label.textContent = "Your name";
    label.htmlFor = "g-name-edit";
    const line = document.createElement("div");
    line.className = "g-name-edit-row";
    const input = document.createElement("input");
    input.type = "text";
    input.id = "g-name-edit";
    input.maxLength = 30;
    input.autocomplete = "nickname";
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = "Save";
    const note = document.createElement("div");
    note.className = "g-name-edit-note";
    const doSave = () => {
        const ok = window.KN && KN.guestName && KN.guestName.set(input.value);
        note.textContent = ok ? "Saved." : "Type a name first.";
        note.style.color = ok ? "" : "#e0a040";
        if (ok) input.value = KN.guestName.get();
    };
    save.addEventListener("click", doSave);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doSave(); } });
    line.append(input, save);
    row.append(label, line, note);
    panel.insertBefore(row, panel.querySelector(".zn-display-foot"));
    // Fill in the current name each time the pop-up opens.
    display.element.querySelector(".zn-display-gear").addEventListener("click", () => {
        if (window.KN && KN.guestName) input.value = KN.guestName.get();
        note.textContent = "";
    });
}

// Show my code: a one-time QR an admin scans to make this phone an admin.
if (panel) {
    const box = document.createElement("div");
    box.className = "zn-display-about g-in-room-only";
    const a = document.createElement("a");
    a.href = "#";
    a.textContent = "Show my code to an admin";
    a.addEventListener("click", (e) => {
        e.preventDefault();
        document.dispatchEvent(new CustomEvent("kn-show-code"));
        const gear = display.element.querySelector(".zn-display-gear");
        if (gear && !panel.hidden) gear.click();
    });
    box.appendChild(a);
    panel.appendChild(box);
}

// "Show the video on this device": the page's own code (guest.js) listens for this and switches to the video view.
if (panel) {
    const box = document.createElement("div");
    box.className = "zn-display-about g-screen-link";
    const a = document.createElement("a");
    a.href = "#";
    a.textContent = "Show the video on this device";
    a.addEventListener("click", (e) => {
        e.preventDefault();
        document.dispatchEvent(new CustomEvent("kn-show-video"));
        const gear = display.element.querySelector(".zn-display-gear");
        if (gear && !panel.hidden) gear.click(); // close the pop-up
    });
    box.appendChild(a);
    panel.appendChild(box);
}
