/* The gear on the guest page (phones): Interface size only. See display.js. */
import { installDisplaySettings } from "../../../shared/js/displaySettings.js";

installDisplaySettings({
    storageKey: "karoknow.guestDisplayPrefs",
    sliders: [
        { key: "uiScale", label: "Interface size", min: 75, max: 175, step: 5, initial: 100, unit: "%", cssVar: "--zn-ui-zoom", cssValue: (v) => String(v / 100) },
    ],
});
