# OpenClaw Peak Hours Indicator

A tiny status pill that floats on the OpenClaw **Control UI** (the browser
dashboard at `http://localhost:18789/`) to remind you when you're inside the
expensive peak API hours. **It is a visual reminder only — it never blocks,
limits, or slows anything.**

| State | Color | Meaning |
|-------|-------|---------|
| **Off-peak** | 🟢 green | Cheaper hours — good time for heavy usage |
| **Peak soon** | 🟠 amber | Within 15 min of a peak window (configurable) |
| **Peak** | 🔴 red | Inside a peak window (01:00–04:00 or 06:00–10:00 UTC) |

Hover the pill for the current time (UTC + local), the next transition, and
your peak windows in local time. **Click the pill** to toggle the clock
between **local / UTC / both**. It flips colors automatically as the clock
crosses a boundary.

## Install (Tampermonkey)

This is a userscript — a single JS file a browser extension runs for you.

1. Install **Tampermonkey** (or Violentmonkey) for your browser:
   - Chrome / Edge / Brave: [Chrome Web Store](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo)
   - Firefox: [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/tampermonkey/)
2. Click the Tampermonkey icon → **Create a new script**.
3. Delete the template, paste the entire contents of
   [`peak-hours-indicator.user.js`](./peak-hours-indicator.user.js), and hit
   **Ctrl+S** to save.
4. Open (or reload) your OpenClaw dashboard. The pill appears in the
   bottom-left corner.

### Alternative: load as a Chrome extension

If you'd rather not use a userscript manager, ask Aster to wrap this as an
unpacked Manifest V3 extension — it's the same script with a `manifest.json`,
loaded once via `chrome://extensions` → **Load unpacked**.

## Configuration

Everything lives in the `CONFIG` block at the top of the script:

```js
const CONFIG = {
  windows: [
    [1 * 60 + 0, 4 * 60 + 0],   // 01:00–04:00 UTC
    [6 * 60 + 0, 10 * 60 + 0],  // 06:00–10:00 UTC
  ],
  warnLeadMinutes: 15,          // amber "Peak soon" lead time (0 = off)
  colors: { offPeak: '#22c55e', warn: '#f59e0b', peak: '#ef4444' },
  position: 'bottom-left',      // bottom-left | bottom-right | top-left | top-right
  clockMode: 'local',           // default clock: 'local' | 'utc' | 'both'
  timeZone: 'local',            // 'local' = browser zone, or e.g. 'UTC', 'America/Los_Angeles'
  opacity: 0.92,                // 0..1
};
```

- **Hours** are in **minutes since midnight UTC** (`hours * 60 + minutes`).
  To change the peak windows, edit the two `[start, end)` pairs.
- **Position** moves the pill to any corner.
- **clockMode** sets the default clock shown in the pill. The pill also
  cycles `local → utc → both` on click and remembers your choice for that
  browser.
- **timeZone** controls what "local" means. `'local'` uses your browser's
  own timezone; set it to an [IANA timezone name](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones)
  like `'UTC'` or `'America/Los_Angeles'` to pin the display to a specific
  zone (handy if your OpenClaw host lives in a different timezone than you
  do). The peak windows are **always evaluated in UTC** regardless of this
  setting.
- Set `warnLeadMinutes: 0` to drop the amber state and go straight
  green/red.

## How it works

- Runs only on the OpenClaw Control UI (detected by the `<openclaw-app>`
  element), so it ignores every other site.
- Reads your browser's local clock and converts to **UTC** for the window
  check, and to **local time** for display — no network calls, no gateway
  changes, no config edits.
- A 15-second interval re-checks the time so the color flips on its own.
- Self-contained: no dependencies, no images, no stylesheets.

## Why not an OpenClaw plugin?

The OpenClaw plugin SDK (channels, providers, tools, hooks, RPC) has no
surface for injecting a persistent widget into the Control UI — that UI is a
static app served by the gateway. So the cleanest way to get a persistent
badge on it is a browser-side script, which is exactly what this is.

## License

MIT — see [LICENSE](./LICENSE). © 2026 Aster Nova.
