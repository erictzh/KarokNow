/* The gear on the guest page (phones): Interface size, and a small link to show the video on this device. See display.js. */
import { installDisplaySettings } from "../../../shared/js/displaySettings.js";

const display = installDisplaySettings({
    storageKey: "karoknow.guestDisplayPrefs",
    sliders: [
        { key: "uiScale", label: "Interface size", min: 75, max: 175, step: 5, initial: 100, unit: "%", cssVar: "--zn-ui-zoom", cssValue: (v) => String(v / 100) },
    ],
});

// "Show the video on this device": the page's own code (guest.js) listens for this and switches to the video view.
const panel = display.element.querySelector(".zn-display-panel");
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
