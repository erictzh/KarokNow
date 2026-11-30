/* The gear at the bottom left (ZineNow's shared/js/displaySettings.js, unchanged) with
   KarokNow's settings:
     - Interface size: --zn-ui-zoom, a CSS zoom on the top bar, the playlist, the buttons
       under the video and the dialogs (style.css, "Display settings"). Not the video itself.
   Remembered in this browser. The guest page uses guest-display.js. */
import { desktopDefault, installDisplaySettings } from "../../../shared/js/displaySettings.js";

installDisplaySettings({
    storageKey: "karoknow.displayPrefs",
    about: {
        text: "KarokNow",
        links: [
            { label: "User manual", href: "manual.html" },
            { label: "Source code", href: "https://github.com/erictzh/KarokNow" },
        ],
    },
    sliders: [
        { key: "uiScale", label: "Interface size", min: 75, max: 175, step: 5, initial: desktopDefault(100, 100), unit: "%", cssVar: "--zn-ui-zoom", cssValue: (v) => String(v / 100) },
    ],
});
