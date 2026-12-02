/*
 * Feature flags (see ADR 13).
 *
 * Defaults ship here. A sport only appears when its flag is explicitly true,
 * so newly added sports stay hidden until switched on.
 *
 * Per-browser overrides (for testing), remembered in localStorage:
 *   ?flags=sport.nhl            turn a flag on
 *   ?flags=-sport.mlb           turn a flag off
 *   ?flags=sport.nhl,-sport.mlb several at once
 *   ?flags=reset                drop all overrides
 */
export const DEFAULT_FLAGS: Record<string, boolean> = {
  'sport.nba': true,
  'sport.nfl': true,
  'sport.mlb': true,
  'sport.nhl': false, // no data yet
};

const KEY = 'pg:flags';

/** Parse "a,-b,+c" into { a: true, b: false, c: true }. Unknown keys are ignored. */
export function parseFlags(str: string, known: Record<string, boolean> = DEFAULT_FLAGS): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const raw of String(str).split(',')) {
    const t = raw.trim();
    if (!t) continue;
    const k = t.replace(/^[-+]/, '');
    if (k in known) out[k] = !t.startsWith('-');
  }
  return out;
}

export interface Flags {
  values: Record<string, boolean>;
  overrides: Record<string, boolean>;
  enabled(key: string): boolean;
  sportEnabled(id: string): boolean;
}

export function loadFlags(search = typeof location !== 'undefined' ? location.search : '', storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null): Flags {
  let overrides: Record<string, boolean> = {};
  try { overrides = JSON.parse(storage?.getItem(KEY) || '{}') || {}; } catch { /* corrupt or blocked storage */ }
  const q = new URLSearchParams(search).get('flags');
  if (q !== null) {
    overrides = q === 'reset' ? {} : { ...overrides, ...parseFlags(q) };
    try { storage?.setItem(KEY, JSON.stringify(overrides)); } catch { /* storage blocked */ }
  }
  // drop overrides that match the default (keeps the "overridden" notice honest)
  for (const k of Object.keys(overrides)) if (!(k in DEFAULT_FLAGS) || overrides[k] === DEFAULT_FLAGS[k]) delete overrides[k];
  const values = { ...DEFAULT_FLAGS, ...overrides };
  return {
    values,
    overrides,
    enabled: (key) => values[key] === true,
    sportEnabled: (id) => values['sport.' + id] === true,
  };
}
