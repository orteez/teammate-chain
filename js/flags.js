/*
 * Feature flags.
 *
 * Defaults ship here. A sport only appears in the game when its flag is explicitly true,
 * so newly added sports stay hidden until switched on.
 *
 * Per-browser overrides (for testing), remembered in localStorage:
 *   ?flags=sport.nhl            turn a flag on
 *   ?flags=-sport.mlb           turn a flag off
 *   ?flags=sport.nhl,-sport.mlb several at once
 *   ?flags=reset                drop all overrides
 *
 *   PG.flags.enabled('sport.nfl')   -> boolean
 *   PG.flags.sportEnabled('nfl')    -> boolean
 *   PG.flags.overrides              -> { key: bool } currently overridden in this browser
 */
(function (root) {
  const PG = (root.PG = root.PG || {});

  const DEFAULTS = {
    'sport.nba': true,
    'sport.nfl': true,
    'sport.mlb': true,
    'sport.nhl': false, // no data yet
  };

  const KEY = 'pg:flags';
  const read = () => { try { return JSON.parse(root.localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const write = (v) => { try { root.localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };

  /** Parse "a,-b,+c" into { a: true, b: false, c: true }. Unknown keys are ignored. */
  function parse(str, known) {
    const out = {};
    for (const raw of String(str).split(',')) {
      const t = raw.trim();
      if (!t) continue;
      const on = !t.startsWith('-');
      const k = t.replace(/^[-+]/, '');
      if (k in known) out[k] = on;
    }
    return out;
  }

  function load() {
    let overrides = root.localStorage ? read() : {};
    const q = root.location ? new URLSearchParams(root.location.search).get('flags') : null;
    if (q !== null) {
      overrides = q === 'reset' ? {} : Object.assign(overrides, parse(q, DEFAULTS));
      write(overrides);
    }
    // drop overrides that match the default (keeps the "overridden" notice honest)
    for (const k of Object.keys(overrides)) if (!(k in DEFAULTS) || overrides[k] === DEFAULTS[k]) delete overrides[k];
    return { values: Object.assign({}, DEFAULTS, overrides), overrides };
  }

  const { values, overrides } = load();

  PG.flags = {
    defaults: DEFAULTS,
    values,
    overrides,
    enabled: (key) => values[key] === true,
    sportEnabled: (id) => values['sport.' + id] === true,
    parse,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PG;
})(typeof window !== 'undefined' ? window : globalThis);
