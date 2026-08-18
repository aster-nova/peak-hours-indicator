// ==UserScript==
// @name         OpenClaw Peak Hours Indicator
// @namespace    aster.openclaw
// @version      0.3.0
// @description  Floating status pill on the OpenClaw Control UI: green off-peak, amber approaching, red during DeepSeek API peak hours (UTC). Visual reminder only — no limiting.
// @author       Aster Nova
// @match        *://localhost:18789/*
// @match        *://127.0.0.1:18789/*
// @match        *://localhost/*
// @match        *://127.0.0.1/*
// @match        *://*.ts.net/*
// @include      /^https?:\/\/[^\/]+:18789\//
// @run-at       document-idle
// @grant        none
// @license      MIT
// ==/UserScript==

/*
 * OpenClaw Peak Hours Indicator
 * ------------------------------------------------------------------
 * A tiny, self-contained badge for the OpenClaw Control UI that reminds
 * you (visually, never blocking) when you're inside the DeepSeek API's
 * expensive "peak" windows. It reads your browser's local clock as UTC.
 *
 * Peak windows (UTC, DeepSeek defaults):  01:00–04:00  and  06:00–10:00
 * Display timezone is configurable (CONFIG.timeZone) — default is your
 * browser's own zone; the peak windows stay UTC regardless.
 *
 * Click the pill to toggle the clock between local / UTC / both.
 * Tweak CONFIG below to change hours, colors, position, the amber
 * "about to enter peak" lead time, or the default clock mode.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------
  // Configuration
  // ------------------------------------------------------------------
  const CONFIG = {
    // Peak windows as [startMinutes, endMinutes) since midnight UTC.
    // Defaults below are DeepSeek's published peak periods.
    windows: [
      [1 * 60 + 0, 4 * 60 + 0],   // DeepSeek peak: 01:00–04:00 UTC
      [6 * 60 + 0, 10 * 60 + 0],  // DeepSeek peak: 06:00–10:00 UTC
    ],

    // Show an amber "Peak soon" state this many minutes before a
    // peak window begins. Set to 0 to disable the warning state.
    warnLeadMinutes: 15,

    colors: {
      offPeak: '#22c55e', // green
      warn:    '#f59e0b', // amber
      peak:    '#ef4444', // red
    },

    // One of: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'
    position: 'bottom-left',

    // Which clock to show in the pill by default:
    //   'local' | 'utc' | 'both'
    // (Clicking the pill still cycles through all three.)
    clockMode: 'local',

    // Display timezone for "local" time. 'local' = your browser's own
    // timezone; or an IANA name like 'UTC', 'America/Los_Angeles',
    // 'Europe/London' to pin the display to that zone. Peak windows are
    // always evaluated in UTC regardless of this setting.
    timeZone: 'local',

    // Pill opacity (0..1). Lower = subtler.
    opacity: 0.92,
  };

  const CLOCK_MODES = ['local', 'utc', 'both'];
  const STORAGE_KEY = 'oc-peak-indicator.clockMode';

  // ------------------------------------------------------------------
  // Time helpers (UTC + local)
  // ------------------------------------------------------------------
  function nowUtcMinutes() {
    const d = new Date();
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  // Format minutes-since-midnight (UTC) as "HH:MM" (wraps past 24h).
  function fmtUtc(mins) {
    const m = ((mins % 1440) + 1440) % 1440;
    return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  }

  // Format a Date as { time: 'HH:MM', abbr } in the configured timezone.
  // timeZone 'local' = browser's own zone; otherwise an IANA name.
  function zoneTime(d) {
    const tz = CONFIG.timeZone;
    const tzOpt = tz && tz !== 'local' ? { timeZone: tz } : {};
    try {
      const t = new Intl.DateTimeFormat('en-US', {
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...tzOpt,
      }).formatToParts(d);
      const hh = (t.find((p) => p.type === 'hour') || {}).value || '00';
      const mm = (t.find((p) => p.type === 'minute') || {}).value || '00';
      const a = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short', ...tzOpt }).formatToParts(d);
      const abbr = (a.find((p) => p.type === 'timeZoneName') || {}).value || '';
      return { time: hh + ':' + mm, abbr };
    } catch (_e) {
      return { time: pad(d.getHours()) + ':' + pad(d.getMinutes()), abbr: '' };
    }
  }

  // Current wall-clock time in the configured timezone.
  function localNow() {
    return zoneTime(new Date());
  }

  // Convert a UTC minute-of-day into the configured timezone's wall-clock time.
  function localFromUtcMinutes(mins) {
    const now = new Date();
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, mins));
    return zoneTime(d);
  }

  // "18:00" -> "6 PM"; "23:30" -> "11:30 PM" (used for the window summary).
  function fmt12Short(t) {
    let h = parseInt(t.time, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    const mm = t.time.slice(3);
    return h + (mm === '00' ? '' : ':' + mm) + ' ' + ampm;
  }

  // Classify a UTC minute-of-day into one of the states and the next boundary.
  function classify(mins) {
    // Inside a peak window?
    for (const [start, end] of CONFIG.windows) {
      if (mins >= start && mins < end) {
        return { state: 'peak', until: end, untilLabel: 'ends' };
      }
    }

    // Next window start (wrap to tomorrow if needed).
    let next = null;
    for (const [start] of CONFIG.windows) {
      if (start > mins) {
        next = start;
        break;
      }
    }
    if (next === null) {
      next = CONFIG.windows[0][0] + 1440;
    }

    if (next - mins <= CONFIG.warnLeadMinutes) {
      return { state: 'warn', until: next, untilLabel: 'starts' };
    }
    return { state: 'offPeak', until: next, untilLabel: 'starts' };
  }

  // ------------------------------------------------------------------
  // Presentation
  // ------------------------------------------------------------------
  const POSITIONS = {
    'bottom-left':  { bottom: '16px', left: '16px' },
    'bottom-right': { bottom: '16px', right: '16px' },
    'top-left':     { top: '68px', left: '16px' },
    'top-right':    { top: '68px', right: '16px' },
  };

  const STATE_LABEL = { offPeak: 'Off-peak', warn: 'Peak soon', peak: 'Peak' };
  const PILL_ID = 'oc-peak-indicator';

  function currentMode() {
    const saved = (function () {
      try {
        return localStorage.getItem(STORAGE_KEY);
      } catch (_e) {
        return null;
      }
    })();
    return CLOCK_MODES.includes(saved) ? saved : CONFIG.clockMode;
  }

  function buildPill() {
    const pill = document.createElement('div');
    pill.id = PILL_ID;
    pill.setAttribute('role', 'button');

    const dot = document.createElement('span');
    dot.style.cssText = 'width:8px;height:8px;border-radius:50%;flex:0 0 auto;';

    const label = document.createElement('span');

    const clock = document.createElement('span');
    clock.style.cssText =
      'opacity:0.8;font-variant-numeric:tabular-nums;font-weight:500;';

    pill.appendChild(dot);
    pill.appendChild(label);
    pill.appendChild(clock);

    const pos = POSITIONS[CONFIG.position] || POSITIONS['bottom-left'];
    pill.style.cssText =
      'position:fixed;z-index:2147483647;display:flex;align-items:center;' +
      'gap:6px;padding:4px 10px;border-radius:999px;cursor:pointer;' +
      'user-select:none;pointer-events:auto;box-sizing:border-box;' +
      'font:600 11px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
      'letter-spacing:0.01em;color:#f4f4f5;background:rgba(17,24,39,0.88);' +
      'border:1px solid rgba(255,255,255,0.12);' +
      'box-shadow:0 2px 10px rgba(0,0,0,0.35);' +
      'opacity:' + CONFIG.opacity + ';transition:opacity .15s ease;' +
      Object.entries(pos).map(([k, v]) => k + ':' + v + ';').join('');

    pill.addEventListener('mouseenter', () => (pill.style.opacity = '1'));
    pill.addEventListener('mouseleave', () => (pill.style.opacity = String(CONFIG.opacity)));
    pill.addEventListener('click', () => {
      const next = CLOCK_MODES[(CLOCK_MODES.indexOf(currentMode()) + 1) % CLOCK_MODES.length];
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch (_e) {
        /* ignore */
      }
      refresh(pill._els);
    });

    document.body.appendChild(pill);
    pill._els = { pill, dot, label, clock };
    return pill._els;
  }

  function clockText(mode, utcMin, local) {
    const utc = fmtUtc(utcMin) + ' UTC';
    const loc = local.time + ' ' + local.abbr;
    if (mode === 'utc') return utc;
    if (mode === 'both') return loc + ' · ' + utc;
    return loc;
  }

  function windowsLocalSummary() {
    return CONFIG.windows
      .map(([s, e]) => fmt12Short(localFromUtcMinutes(s)) + '\u2013' + fmt12Short(localFromUtcMinutes(e)))
      .join(', ');
  }

  function refresh(els) {
    const mins = nowUtcMinutes();
    const c = classify(mins);
    const local = localNow();
    const mode = currentMode();
    const now = fmtUtc(mins);
    const untilUtc = fmtUtc(c.until);
    const untilLocal = localFromUtcMinutes(c.until);
    const tomorrow = c.until >= 1440 ? ' (next day)' : '';

    els.dot.style.background = CONFIG.colors[c.state];
    els.dot.style.boxShadow = '0 0 6px 0 ' + CONFIG.colors[c.state] + '88';
    els.label.textContent = STATE_LABEL[c.state];
    els.clock.textContent = clockText(mode, mins, local);

    els.pill.title =
      STATE_LABEL[c.state] + ' · ' + local.time + ' ' + local.abbr +
      ' (' + now + ' UTC)' +
      ' \u2014 peak ' + c.untilLabel + ' ' + untilLocal.time + ' ' + untilLocal.abbr +
      ' (' + untilUtc + ' UTC)' + tomorrow +
      ' \u2014 peak hours: ' + windowsLocalSummary();
  }

  // ------------------------------------------------------------------
  // Bootstrap (gated on the Control UI app element)
  // ------------------------------------------------------------------
  function start() {
    if (document.getElementById(PILL_ID)) return; // already injected
    if (!document.body) return; // wait for body
    const els = buildPill();
    refresh(els);
    window.setInterval(() => refresh(els), 15000);
  }

  function waitForApp(attempts) {
    if (document.querySelector('openclaw-app')) {
      start();
      return;
    }
    if (attempts <= 0) return; // not the Control UI
    window.setTimeout(() => waitForApp(attempts - 1), 500);
  }

  waitForApp(20); // up to ~10s for the SPA root to mount
})();
