/*
 * Sport-agnostic game engine. No DOM access — the UI drives it.
 *
 * Flow: start() reveals one anchor player for the whole game. Each level,
 * nextLevel() hides a different teammate of that anchor (shared at least one
 * season on the same team) and exposes a clue (teams only, plus extra info at
 * easier difficulties). The player types a name; guess() scores it based on
 * time left. The game ends when lives run out or every notable teammate is found.
 */
import type { MissOutcome, MissReason, Player, SpeedTier, Sport, Stint } from '../types';

export interface Stage {
  minLevel: number;
  name: string;
  maxTier: number;
  time: number;
  /** Default clues outline the team(s) shared with the anchor. */
  outline?: boolean;
  obscure?: boolean;
}

export interface Mode {
  id: string;
  name: string;
  label: string;
  difficulty: string;
  mult: number;
  test: (mid: number) => boolean;
}

// In-game ramp by level. `minLevel` is the first level the stage applies to.
// Tier: 1 icon, 2 star, 3 rotation player, 4 deep cut (never a mystery player).
export const STAGES: Stage[] = [
  { minLevel: 1, name: 'Rookie', maxTier: 1, time: 30, outline: true },
  { minLevel: 4, name: 'Starter', maxTier: 2, time: 25 },
  { minLevel: 7, name: 'All-Star', maxTier: 3, time: 22 },
  { minLevel: 10, name: 'MVP', maxTier: 3, time: 18, obscure: true },
  { minLevel: 13, name: 'Hall of Fame', maxTier: 3, time: 15, obscure: true },
];

// Era modes: pick who the anchor can be. Older eras are harder, so they pay more.
// `mid` = midpoint season of the anchor's career.
export const MODES: Mode[] = [
  { id: 'modern', name: 'Modern', label: '2003–today', difficulty: 'Easy', mult: 1, test: (mid) => mid >= 2003 },
  { id: 'throwback', name: 'Throwback', label: '1983–2002', difficulty: 'Medium', mult: 1.25, test: (mid) => mid >= 1983 && mid < 2003 },
  { id: 'oldschool', name: 'Old School', label: '1962–1982', difficulty: 'Hard', mult: 1.5, test: (mid) => mid >= 1962 && mid < 1983 },
  { id: 'vintage', name: 'Vintage', label: '1947–1961', difficulty: 'Expert', mult: 2, test: (mid) => mid < 1962 },
  { id: 'alltime', name: 'All-Time', label: 'Any era', difficulty: 'Random', mult: 1.25, test: () => true },
];

// What the mystery player's card shows. Team order (career order) is always kept.
//   default:  teams + years + position
//   hardcore: team names only (no codes, years or position) — pays more
export type Difficulty = 'default' | 'hardcore';
export const DIFFICULTIES: Record<Difficulty, { id: Difficulty; name: string; note: string; mult: number }> = {
  default: { id: 'default', name: 'Default', note: 'Years + position shown', mult: 1 },
  hardcore: { id: 'hardcore', name: 'Hardcore', note: 'Team names only · x1.5 pts', mult: 1.5 },
};
export const isDifficulty = (d: unknown): d is Difficulty => d === 'default' || d === 'hardcore';

// How long a game is: name GAME_LENGTH teammates, or unlimited (until you're out of lives; when the anchor's
// teammates run out, a new anchor takes over).
export const GAME_LENGTH = 6;
export type Length = 'classic' | 'unlimited';
export const LENGTHS: Record<Length, { id: Length; name: string; note: string }> = {
  classic: { id: 'classic', name: `${GAME_LENGTH} players`, note: `Name ${GAME_LENGTH} teammates` },
  unlimited: { id: 'unlimited', name: 'Unlimited', note: 'Keep going until you lose' },
};
export const isLength = (l: unknown): l is Length => l === 'classic' || l === 'unlimited';

// Not in the era picker. Daily: one game per day, the same for everyone (seeded by date), anchors from 1983 on
// so most people know them. Custom: a player-made game (anchor and teammates chosen by its creator).
export const DAILY_MODE: Mode = { id: 'daily', name: 'Daily', label: 'Same game for everyone', difficulty: 'Daily', mult: 1, test: (mid) => mid >= 1983 };
export const CUSTOM_MODE: Mode = { id: 'custom', name: 'Custom', label: 'Made by a player', difficulty: 'Custom', mult: 1, test: () => true };
export const findMode = (id: string | undefined): Mode | undefined => [...MODES, DAILY_MODE, CUSTOM_MODE].find((m) => m.id === id);

/** Deterministic RNG from a string seed (FNV-1a hash -> mulberry32). */
export function seededRng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Today's daily-game key, by UTC date: "2026-12-02". */
export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

// Speed tiers: where on the clock the answer landed (speed = time left / time limit).
// Sports override with `speedTiers` (e.g. NFL: TOUCHDOWN / FIELD GOAL…).
export const DEFAULT_SPEED_TIERS: SpeedTier[] = [
  { id: 'swish', name: 'SWISH', min: 0.8, lines: ['Nothing but net.', "Didn't even touch the rim.", 'Cash money.', "Ball don't lie."] },
  { id: 'fastbreak', name: 'FAST BREAK', min: 0.55, lines: ['Out in transition.', 'Ran the floor on that one.', 'Easy two.'] },
  { id: 'jumper', name: 'JUMPER', min: 0.25, lines: ['Pull-up from the elbow.', 'Got it to drop.', 'Count it.'] },
  { id: 'buzzer', name: 'BUZZER BEATER', min: 0, lines: ['Just got it off!', 'Heart rate: elevated.', 'Beat the horn.'] },
];
export const MISS_OUTCOMES: Record<MissReason, MissOutcome> = {
  timeout: { name: 'SHOT CLOCK VIOLATION', lines: ['The horn sounded.', 'Clock ran out on you.'] },
  skip: { name: 'TURNOVER', lines: ['Gave the ball away.', 'Possession over.'] },
};

export const LIVES = 3;
export const MAX_LIVES = 5;
export const MAX_COMBO = 2;
const WRONG_PENALTY = 3; // seconds removed per wrong guess
export const LEVEL_MAX_BASE = 1000; // level 1 max points
export const LEVEL_MAX_STEP = 250; // each level's max grows by this
const POINTS_FLOOR = 0.1; // a buzzer-beater still earns 10% of the max
export const MAX_MYSTERY_TIER = 3; // deep cuts (tier 4) are never the mystery player
export const MIN_TEAMMATES = 15; // anchors need this many notable (tier <= 3) teammates
const MIN_MODE_ANCHORS = 3; // fewer than this and an era mode is shown as unavailable
export const COMPLETE_BONUS_PER_LIFE = 1000; // bonus for finishing a game with lives left

export function normalize(s: string): string {
  return String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[łŁ]/g, 'l')
    .replace(/ø/g, 'o')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, '')
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stageFor(level: number): Stage {
  let s = STAGES[0];
  for (const st of STAGES) if (level >= st.minLevel) s = st;
  return s;
}

/**
 * The most a game reaching `level` can score (every answer instant, full combo, completion bonus).
 * The server rejects leaderboard entries above it.
 */
export function maxPossibleScore(level: number, mult: number, lives = MAX_LIVES): number {
  let total = 0;
  for (let l = 1; l <= level; l++) total += Math.round((LEVEL_MAX_BASE + LEVEL_MAX_STEP * (l - 1)) * mult) * MAX_COMBO;
  return total + Math.round(lives * COMPLETE_BONUS_PER_LIFE * mult);
}

export const careerMid = (p: Player) => Math.round((p.stints[0].from + p.stints[p.stints.length - 1].to) / 2);
const careerSpan = (p: Player): [number, number] => [p.stints[0].from, p.stints[p.stints.length - 1].to];

interface Link { team: string; year: number }
interface SearchEntry { player: Player; alias: string | null; norm: string; words: string[]; label: string }
export interface SportIndex {
  rosters: Map<string, number[]>;
  /** Teammates of a player with the seasons they shared (computed on first use, then cached). */
  teammates: (id: number) => Map<number, Link[]>;
  byName: Map<string, Player[]>;
  search: SearchEntry[];
}

const indexCache = new WeakMap<Sport, SportIndex>();

/** Precompute team-season rosters, the teammate graph and the name search index. Cached per sport. */
export function buildIndex(sport: Sport): SportIndex {
  const cached = indexCache.get(sport);
  if (cached) return cached;
  const rosters = new Map<string, number[]>(); // "TEAM:year" -> ids
  for (const p of sport.players) {
    for (const st of p.stints) {
      for (let y = st.from; y <= st.to; y++) {
        const key = `${st.team}:${y}`;
        let list = rosters.get(key);
        if (!list) rosters.set(key, (list = []));
        if (!list.includes(p.id)) list.push(p.id);
      }
    }
  }
  // Lazy: NFL rosters are big (50+ a season), so a full teammate graph would hold millions of links.
  const tmCache = new Map<number, Map<number, Link[]>>();
  const teammates = (id: number) => {
    let m = tmCache.get(id);
    if (m) return m;
    m = new Map<number, Link[]>();
    const p = sport.players[id];
    for (const st of p.stints)
      for (let year = st.from; year <= st.to; year++)
        for (const b of rosters.get(`${st.team}:${year}`) || []) {
          if (b === id) continue;
          let links = m.get(b);
          if (!links) m.set(b, (links = []));
          if (!links.some((l) => l.team === st.team && l.year === year)) links.push({ team: st.team, year });
        }
    tmCache.set(id, m);
    return m;
  };
  const byName = new Map<string, Player[]>();
  const search: SearchEntry[] = [];
  for (const p of sport.players) {
    for (const n of [p.name, ...p.aliases]) {
      const norm = normalize(n);
      if (!norm) continue;
      let arr = byName.get(norm);
      if (!arr) byName.set(norm, (arr = []));
      if (!arr.includes(p)) arr.push(p);
      search.push({ player: p, alias: n === p.name ? null : n, norm, words: norm.split(' '), label: '' });
    }
  }
  // Players sharing a name get their career years in suggestions.
  const dupes = new Set<number>();
  for (const arr of byName.values()) if (arr.length > 1) arr.forEach((p) => dupes.add(p.id));
  for (const s of search) {
    const [a, b] = careerSpan(s.player);
    s.label = s.player.name + (s.alias ? ` (${s.alias})` : '') + (dupes.has(s.player.id) ? ` · ${sport.seasonSpan(a, b)}` : '');
  }
  const index = { rosters, teammates, byName, search };
  indexCache.set(sport, index);
  return index;
}

/** Collapse shared seasons into readable spans. */
function sharedSpans(links: Link[]): Stint[] {
  const byTeam: Record<string, number[]> = {};
  for (const { team, year } of links) (byTeam[team] ||= []).push(year);
  const spans: Stint[] = [];
  for (const team in byTeam) {
    const ys = byTeam[team].sort((a, b) => a - b);
    let from = ys[0];
    let prev = ys[0];
    for (let i = 1; i <= ys.length; i++) {
      if (ys[i] !== prev + 1) {
        spans.push({ team, from, to: prev });
        from = ys[i];
      }
      prev = ys[i];
    }
  }
  return spans.sort((a, b) => a.from - b.from);
}

function weightedPick<T>(items: T[], weightFn: (x: T) => number, rng: () => number): T {
  const ws = items.map(weightFn);
  const total = ws.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

export interface Level {
  level: number;
  stage: Stage;
  target: Player;
  link: Player;
  shared: Stint[];
  stints: Stint[];
  timeLimit: number;
  timeLeft: number;
  showYears: boolean;
  showPos: boolean;
  /** Hardcore: team names only (no codes, years, position). */
  namesOnly: boolean;
  /** Unlimited: this level starts with a new anchor (the previous one ran out of teammates). */
  newAnchor: boolean;
  wrong: Player[];
  resolved: boolean;
}

export interface ChainEntry {
  player: Player;
  result: 'anchor' | 'correct' | 'missed';
  points: number;
  link?: Player;
}


export interface Points {
  points: number;
  max: number;
  speed: number;
  comboMult: number;
  tier: SpeedTier;
}

export type GuessResult =
  | { result: 'correct'; player: Player; points: number; speed: number; comboMult: number; tier: SpeedTier; alt: boolean }
  | { result: 'wrong'; player: Player; penalty: number }
  | { result: 'used'; player: Player }
  | { result: 'unknown' }
  | { result: 'ignored' };

export interface MissResult {
  player: Player;
  lives: number;
  over: boolean;
  outcome: MissOutcome;
}

export interface Suggestion {
  player: Player;
  label: string;
  rank: number;
}

export interface GameOptions {
  rng?: () => number;
  mode?: string;
  /** Lives at the start (default 3). */
  lives?: number;
  /** Multiplies every stage's clock (custom games: 1.5 relaxed, 0.6 blitz). */
  timeScale?: number;
  /** Custom games: only these players (ids) can be mystery players. Any tier is allowed. */
  pool?: number[];
  /** Levels in a game (default GAME_LENGTH); null = no limit (unlimited, or a custom game's whole pool). */
  length?: number | null;
  difficulty?: Difficulty;
}

export class Game {
  readonly sport: Sport;
  readonly rng: () => number;
  readonly mode: Mode;
  readonly index: SportIndex;
  readonly startLives: number;
  readonly timeScale: number;
  readonly pool: Set<number> | null;
  readonly length: number | null;
  readonly difficulty: Difficulty;
  /** Points multiplier: era x difficulty. */
  readonly mult: number;

  level = 0;
  score = 0;
  lives = LIVES;
  streak = 0;
  bestStreak = 0;
  anchor!: Player;
  totalLevels = 0; // levels this game will have (unlimited: grows when a new anchor takes over)
  anchors: Player[] = []; // every anchor this game (unlimited can have several)
  completed = false;
  chain: ChainEntry[] = [];
  used = new Set<number>();
  current: Level | null = null;
  over = false;

  constructor(sport: Sport, opts: GameOptions = {}) {
    this.sport = sport;
    this.rng = opts.rng || Math.random;
    this.mode = findMode(opts.mode) || MODES[0];
    this.index = buildIndex(sport);
    this.startLives = Math.max(1, Math.min(MAX_LIVES, Math.round(opts.lives ?? LIVES)));
    this.lives = this.startLives;
    this.timeScale = Math.max(0.3, Math.min(3, opts.timeScale ?? 1));
    this.pool = opts.pool?.length ? new Set(opts.pool) : null;
    this.length = opts.length === undefined ? GAME_LENGTH : opts.length;
    this.difficulty = isDifficulty(opts.difficulty) ? opts.difficulty : 'default';
    this.mult = this.mode.mult * DIFFICULTIES[this.difficulty].mult;
  }

  /** Unlimited: no level cap and no custom pool, so it only ends when the lives run out. */
  get unlimited(): boolean {
    return this.length === null && !this.pool;
  }

  private reset() {
    this.level = 0;
    this.score = 0;
    this.lives = this.startLives;
    this.streak = 0;
    this.bestStreak = 0;
    this.totalLevels = 0;
    this.completed = false;
    this.chain = [];
    this.used = new Set();
    this.current = null;
    this.over = false;
  }

  teammatesOf(id: number): Map<number, Link[]> {
    return this.index.teammates(id);
  }

  /** Teammates eligible to be a mystery player. */
  notableTeammates(id: number): Player[] {
    return [...this.teammatesOf(id).keys()].map((i) => this.sport.players[i]).filter((p) => p.tier <= MAX_MYSTERY_TIER);
  }

  /** Who can be a mystery player this game: the custom pool, or the anchor's notable teammates. */
  mysteryPool(): Player[] {
    if (!this.pool) return this.notableTeammates(this.anchor.id);
    const tm = this.teammatesOf(this.anchor.id);
    return [...this.pool].filter((id) => tm.has(id)).map((i) => this.sport.players[i]);
  }

  /** Minimum notable teammates for an anchor (small hand-made datasets can lower it). */
  minTeammates(): number {
    return this.sport.minTeammates || MIN_TEAMMATES;
  }

  /** An era mode is playable for this sport only with a few anchors to rotate through. */
  modeAvailable(mode: Mode = this.mode): boolean {
    return this.anchorsFor(mode).length >= MIN_MODE_ANCHORS;
  }

  /** Anchors available in a mode. */
  anchorsFor(mode: Mode = this.mode): Player[] {
    const min = this.minTeammates();
    const ok = (p: Player, tier: number) => p.tier <= tier && mode.test(careerMid(p)) && this.notableTeammates(p.id).length >= min;
    let list = this.sport.players.filter((p) => ok(p, 1));
    if (list.length < 10) list = this.sport.players.filter((p) => ok(p, 2));
    return list;
  }

  start(anchorOverride?: Player): Player {
    this.reset();
    let anchor = anchorOverride;
    if (!anchor) {
      let anchors = this.anchorsFor();
      if (!anchors.length) anchors = this.sport.players.filter((p) => this.teammatesOf(p.id).size > 0);
      anchor = anchors[Math.floor(this.rng() * anchors.length)];
    }
    this.anchor = anchor;
    this.anchors = [anchor];
    const n = this.mysteryPool().length;
    this.totalLevels = this.length ? Math.min(this.length, n) : n;
    this.used.add(anchor.id);
    this.chain.push({ player: anchor, result: 'anchor', points: 0 });
    return anchor;
  }

  /** Unlimited: hand over to a new anchor from the same era who still has unseen teammates. */
  private switchAnchor(): boolean {
    const was = new Set(this.anchors.map((a) => a.id));
    let options = this.anchorsFor().filter((p) => !was.has(p.id) && !this.used.has(p.id));
    if (!options.length) options = this.sport.players.filter((p) => !was.has(p.id) && !this.used.has(p.id) && this.notableTeammates(p.id).length >= this.minTeammates());
    // Prefer someone with plenty of teammates still unseen.
    const fresh = options.filter((p) => this.notableTeammates(p.id).filter((t) => !this.used.has(t.id)).length >= this.minTeammates());
    const list = fresh.length ? fresh : options.filter((p) => this.notableTeammates(p.id).some((t) => !this.used.has(t.id)));
    if (!list.length) return false;
    const next = list[Math.floor(this.rng() * list.length)];
    this.anchor = next;
    this.anchors.push(next);
    this.used.add(next.id);
    this.chain.push({ player: next, result: 'anchor', points: 0 });
    this.totalLevels = this.level + this.mysteryPool().filter((p) => !this.used.has(p.id)).length;
    return true;
  }

  private finish() {
    this.completed = true;
    this.over = true;
    this.current = null;
    this.score += Math.round(this.lives * COMPLETE_BONUS_PER_LIFE * this.mult);
    return null;
  }

  /** Hide the next teammate of the anchor. Returns the level, or null when the game is complete. */
  nextLevel(): Level | null {
    if (this.length && this.level >= this.totalLevels) return this.finish();
    let pool = this.mysteryPool().filter((p) => !this.used.has(p.id));
    let newAnchor = false;
    if (!pool.length && this.unlimited && this.switchAnchor()) {
      pool = this.mysteryPool().filter((p) => !this.used.has(p.id));
      newAnchor = true;
    }
    if (!pool.length) return this.finish();
    const from = this.anchor;

    this.level += 1;
    const stage = stageFor(this.level);
    // Famous teammates come first; lesser-known ones show up as difficulty rises.
    let eligible = pool.filter((p) => p.tier <= stage.maxTier);
    if (!eligible.length) eligible = pool;
    const target = weightedPick(
      eligible,
      (p) => {
        if (stage.obscure) return p.tier === 3 ? 4 : p.tier === 2 ? 2 : 1;
        return p.tier === stage.maxTier ? 3 : 1;
      },
      this.rng
    );
    this.used.add(target.id);

    const hardcore = this.difficulty === 'hardcore';
    this.current = {
      level: this.level,
      stage,
      target,
      link: from,
      shared: sharedSpans(this.teammatesOf(from.id).get(target.id) || []),
      stints: target.stints.slice(),
      timeLimit: Math.round(stage.time * this.timeScale),
      timeLeft: Math.round(stage.time * this.timeScale),
      showYears: !hardcore,
      showPos: !hardcore,
      namesOnly: hardcore,
      newAnchor,
      wrong: [],
      resolved: false,
    };
    return this.current;
  }

  /** What the player can currently see — used to accept look-alike answers. */
  clueSignature(p: Player): string {
    const c = this.current!;
    // Hardcore shows names only, so two codes with the same name (e.g. two "Dallas Texans") look alike.
    const parts = p.stints.map((s) => (c.namesOnly ? this.sport.teamName(s.team) : c.showYears ? `${s.team}:${s.from}-${s.to}` : s.team));
    if (c.showPos) parts.push('pos=' + p.pos);
    return parts.join('|');
  }

  /** All players matching a typed name (several players can share one). */
  findPlayers(text: string): Player[] {
    return this.index.byName.get(normalize(text)) || [];
  }

  /** Autocomplete: every query word must prefix some word of the name/alias. */
  suggest(text: string, limit = 6): Suggestion[] {
    const q = normalize(text);
    if (!q) return [];
    const qWords = q.split(' ');
    // An exact match on what was typed — keeping suffixes like "II"/"Jr." that normalize() drops —
    // ranks first, so typing "Gary Payton II" + Enter never submits Gary Payton.
    const exactText = (n: string) => String(n).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.,']/g, '').replace(/\s+/g, ' ').trim();
    const typed = exactText(text);
    const out: Suggestion[] = [];
    const seen = new Set<number>();
    for (const s of this.index.search) {
      if (seen.has(s.player.id)) continue;
      const prefix = s.norm.startsWith(q);
      if (prefix || qWords.every((qw) => s.words.some((w) => w.startsWith(qw)))) {
        seen.add(s.player.id);
        const exact = exactText(s.alias || s.player.name) === typed;
        // Lower is better. Fame (tier 1–4) leads; typing a whole word ("White") beats a name that only
        // starts with it ("Whitey"); matching from the first name is just a tiebreak. So "White" surfaces
        // Jo Jo and Derrick White ahead of 1950s Whiteys, and "Whit" still prefers famous players.
        const whole = qWords.every((qw) => s.words.includes(qw));
        out.push({ player: s.player, label: s.label, rank: exact ? -1 : s.player.tier + (whole ? 0 : 3) + (prefix ? 0 : 0.5) });
      }
    }
    out.sort((a, b) => a.rank - b.rank || a.player.name.localeCompare(b.player.name));
    return out.slice(0, limit);
  }

  levelMax(level: number): number {
    return LEVEL_MAX_BASE + LEVEL_MAX_STEP * (level - 1);
  }

  /** Points drain linearly from the level max down to a floor. Era mode, difficulty and combo multiply. */
  pointsFor(c: Level): Points {
    const max = Math.round(this.levelMax(c.level) * this.mult);
    const speed = Math.max(0, c.timeLeft) / c.timeLimit; // 1 = instant, 0 = buzzer
    const raw = max * (POINTS_FLOOR + (1 - POINTS_FLOOR) * speed);
    const comboMult = 1 + Math.min(this.streak, 10) * 0.1;
    return { points: Math.round(raw * comboMult), max, speed, comboMult, tier: this.speedTierFor(speed) };
  }

  speedTiers(): SpeedTier[] {
    return this.sport.speedTiers || DEFAULT_SPEED_TIERS;
  }

  speedTierFor(speed: number): SpeedTier {
    const tiers = this.speedTiers();
    return tiers.find((t) => speed >= t.min) || tiers[tiers.length - 1];
  }

  /** Submit a guess by typed text, or by exact player id (from an autocomplete pick). */
  guess(text: string, playerId?: number): GuessResult {
    const c = this.current;
    if (!c || c.resolved) return { result: 'ignored' };
    const candidates = playerId != null ? [this.sport.players[playerId]].filter(Boolean) : this.findPlayers(text);
    if (!candidates.length) return { result: 'unknown' };

    const isAlt = (p: Player) =>
      p.id !== c.target.id && !this.used.has(p.id) && this.teammatesOf(c.link.id).has(p.id) && this.clueSignature(p) === this.clueSignature(c.target);
    // Accept the target, or a different teammate who is indistinguishable given what's on screen.
    const p = candidates.find((x) => x.id === c.target.id) || candidates.find(isAlt);

    if (p) {
      const alt = p.id !== c.target.id;
      if (alt) {
        this.used.delete(c.target.id);
        this.used.add(p.id);
      }
      // Score with the combo built so far (matches the live "worth now" display).
      const { points, speed, comboMult, tier } = this.pointsFor(c);
      this.streak += 1;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.score += points;
      c.resolved = true;
      this.chain.push({ player: p, result: 'correct', points, link: c.link });
      return { result: 'correct', player: p, points, speed, comboMult, tier, alt };
    }

    const already = candidates.find((x) => this.chain.some((e) => e.player.id === x.id));
    if (already) return { result: 'used', player: already };

    this.streak = 0;
    c.timeLeft = Math.max(0, c.timeLeft - WRONG_PENALTY);
    c.wrong.push(candidates[0]);
    return { result: 'wrong', player: candidates[0], penalty: WRONG_PENALTY };
  }

  /** Clock hit zero ('timeout') or the player skipped ('skip'). Costs a life. */
  miss(reason: MissReason = 'timeout'): MissResult | null {
    const c = this.current;
    if (!c || c.resolved) return null;
    c.resolved = true;
    this.streak = 0;
    this.lives -= 1;
    this.chain.push({ player: c.target, result: 'missed', points: 0, link: c.link });
    if (this.lives <= 0) this.over = true;
    const outcomes = { ...MISS_OUTCOMES, ...(this.sport.missOutcomes || {}) };
    return { player: c.target, lives: this.lives, over: this.over, outcome: outcomes[reason] || outcomes.timeout };
  }

  /** Advance the clock; returns true when it hits zero. */
  tick(dt: number): boolean {
    const c = this.current;
    if (!c || c.resolved) return false;
    c.timeLeft = Math.max(0, c.timeLeft - dt);
    return c.timeLeft <= 0;
  }
}
