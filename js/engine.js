/*
 * Sport-agnostic game engine. No DOM access — the UI drives it.
 *
 * Flow: start() reveals one anchor player for the whole game. Each level,
 * nextLevel() hides a different teammate of that anchor (shared at least one
 * season on the same team) and exposes a clue (teams only, plus extra info at
 * easier difficulties). The player types a name; guess() scores it based on
 * time left. The game ends when lives run out or every notable teammate is found.
 */
(function (root) {
  const PG = (root.PG = root.PG || {});

  // In-game ramp by level. `minLevel` is the first level the stage applies to.
  // Tier: 1 icon, 2 star, 3 rotation player, 4 deep cut (never a mystery player).
  const STAGES = [
    { minLevel: 1, name: 'Rookie', maxTier: 1, time: 30, years: true, pos: true, ordered: true },
    { minLevel: 4, name: 'Starter', maxTier: 2, time: 25, years: true, pos: true, ordered: true },
    { minLevel: 7, name: 'All-Star', maxTier: 3, time: 22, years: false, pos: true, ordered: true },
    { minLevel: 10, name: 'MVP', maxTier: 3, time: 18, years: false, pos: false, ordered: true, obscure: true },
    { minLevel: 13, name: 'Hall of Fame', maxTier: 3, time: 15, years: false, pos: false, ordered: false, obscure: true },
  ];

  // Era modes: pick who the anchor can be. Older eras are harder, so they pay more.
  // `mid` = midpoint season of the anchor's career (season keys, i.e. year the season ends).
  const MODES = [
    { id: 'modern', name: 'Modern', label: '2003–today', difficulty: 'Easy', mult: 1, test: (mid) => mid >= 2003 },
    { id: 'throwback', name: 'Throwback', label: '1983–2002', difficulty: 'Medium', mult: 1.25, test: (mid) => mid >= 1983 && mid < 2003 },
    { id: 'oldschool', name: 'Old School', label: '1962–1982', difficulty: 'Hard', mult: 1.5, test: (mid) => mid >= 1962 && mid < 1983 },
    { id: 'vintage', name: 'Vintage', label: '1947–1961', difficulty: 'Expert', mult: 2, test: (mid) => mid < 1962 },
    { id: 'alltime', name: 'All-Time', label: 'Any era', difficulty: 'Random', mult: 1.25, test: () => true },
  ];

  // Speed tiers: where on the shot clock the answer landed (speed = time left / time limit).
  // Sports can override with `speedTiers` in registerSport (e.g. NFL: TOUCHDOWN / FIELD GOAL...).
  const DEFAULT_SPEED_TIERS = [
    { id: 'swish', name: 'SWISH', min: 0.8, lines: ['Nothing but net.', "Didn't even touch the rim.", 'Cash money.', "Ball don't lie."] },
    { id: 'fastbreak', name: 'FAST BREAK', min: 0.55, lines: ['Out in transition.', 'Ran the floor on that one.', 'Easy two.'] },
    { id: 'jumper', name: 'JUMPER', min: 0.25, lines: ['Pull-up from the elbow.', 'Got it to drop.', 'Count it.'] },
    { id: 'buzzer', name: 'BUZZER BEATER', min: 0, lines: ['Just got it off!', 'Heart rate: elevated.', 'Beat the horn.'] },
  ];
  const MISS_OUTCOMES = {
    timeout: { name: 'SHOT CLOCK VIOLATION', lines: ['The horn sounded.', 'Clock ran out on you.'] },
    skip: { name: 'TURNOVER', lines: ['Gave the ball away.', 'Possession over.'] },
  };

  const LIVES = 3;
  const WRONG_PENALTY = 3; // seconds removed per wrong guess
  const HINT_COST = 0.25; // fraction of the level's points lost per hint
  const LEVEL_MAX_BASE = 1000; // level 1 max points
  const LEVEL_MAX_STEP = 250; // each level's max grows by this
  const POINTS_FLOOR = 0.1; // a buzzer-beater still earns 10% of the max
  const MAX_MYSTERY_TIER = 3; // deep cuts (tier 4) are never the mystery player
  const MIN_TEAMMATES = 15; // anchors need this many notable (tier <= 3) teammates
  const MIN_MODE_ANCHORS = 3; // fewer than this and an era mode is shown as unavailable
  const COMPLETE_BONUS_PER_LIFE = 1000; // bonus for naming every notable teammate

  function normalize(s) {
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

  function stageFor(level) {
    let s = STAGES[0];
    for (const st of STAGES) if (level >= st.minLevel) s = st;
    return s;
  }

  const careerMid = (p) => Math.round((p.stints[0].from + p.stints[p.stints.length - 1].to) / 2);
  const careerSpan = (p) => [p.stints[0].from, p.stints[p.stints.length - 1].to];

  /** Precompute team-season rosters, the teammate graph and the name search index. Cached per sport. */
  function buildIndex(sport) {
    if (sport._index) return sport._index;
    const rosters = new Map(); // "TEAM:year" -> id[]
    for (const p of sport.players) {
      for (const st of p.stints) {
        for (let y = st.from; y <= st.to; y++) {
          const key = `${st.team}:${y}`;
          if (!rosters.has(key)) rosters.set(key, []);
          const list = rosters.get(key);
          if (!list.includes(p.id)) list.push(p.id);
        }
      }
    }
    const teammates = sport.players.map(() => new Map()); // id -> Map<id, [{team, year}]>
    for (const [key, ids] of rosters) {
      const sep = key.lastIndexOf(':');
      const team = key.slice(0, sep);
      const year = Number(key.slice(sep + 1));
      for (const a of ids)
        for (const b of ids) {
          if (a === b) continue;
          const m = teammates[a];
          if (!m.has(b)) m.set(b, []);
          m.get(b).push({ team, year });
        }
    }
    const byName = new Map(); // normalized name -> Player[]
    const search = []; // [{player, label, norm, words}]
    for (const p of sport.players) {
      for (const n of [p.name, ...p.aliases]) {
        const norm = normalize(n);
        if (!norm) continue;
        if (!byName.has(norm)) byName.set(norm, []);
        const arr = byName.get(norm);
        if (!arr.includes(p)) arr.push(p);
        search.push({ player: p, alias: n === p.name ? null : n, norm, words: norm.split(' ') });
      }
    }
    // Players sharing a name get their career years in suggestions.
    const dupes = new Set();
    for (const arr of byName.values()) if (arr.length > 1) arr.forEach((p) => dupes.add(p.id));
    for (const s of search) {
      const [a, b] = careerSpan(s.player);
      s.label = s.player.name + (s.alias ? ` (${s.alias})` : '') + (dupes.has(s.player.id) ? ` · ${sport.seasonSpan(a, b)}` : '');
    }
    sport._index = { rosters, teammates, byName, search };
    return sport._index;
  }

  /** Collapse shared seasons into readable spans: [{team, from, to}] */
  function sharedSpans(links) {
    const byTeam = {};
    for (const { team, year } of links) (byTeam[team] = byTeam[team] || []).push(year);
    const spans = [];
    for (const team in byTeam) {
      const ys = byTeam[team].sort((a, b) => a - b);
      let from = ys[0], prev = ys[0];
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

  function weightedPick(items, weightFn, rng) {
    const ws = items.map(weightFn);
    const total = ws.reduce((a, b) => a + b, 0);
    let r = rng() * total;
    for (let i = 0; i < items.length; i++) {
      r -= ws[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  class Game {
    constructor(sport, opts = {}) {
      this.sport = sport;
      this.rng = opts.rng || Math.random;
      this.mode = MODES.find((m) => m.id === opts.mode) || MODES[0];
      this.index = buildIndex(sport);
      this.reset();
    }

    reset() {
      this.level = 0;
      this.score = 0;
      this.lives = LIVES;
      this.streak = 0;
      this.bestStreak = 0;
      this.anchor = null;
      this.totalLevels = 0; // number of notable teammates the anchor has
      this.completed = false;
      this.chain = []; // [{player, result: 'anchor'|'correct'|'missed', points, link}]
      this.used = new Set();
      this.current = null;
      this.over = false;
    }

    teammatesOf(id) {
      return this.index.teammates[id];
    }

    /** Teammates eligible to be a mystery player. */
    notableTeammates(id) {
      return [...this.teammatesOf(id).keys()].map((i) => this.sport.players[i]).filter((p) => p.tier <= MAX_MYSTERY_TIER);
    }

    /** Minimum notable teammates for an anchor (small hand-made datasets can lower it). */
    minTeammates() {
      return this.sport.minTeammates || MIN_TEAMMATES;
    }

    /** An era mode is playable for this sport only with a few anchors to rotate through. */
    modeAvailable(mode = this.mode) {
      return this.anchorsFor(mode).length >= MIN_MODE_ANCHORS;
    }

    /** Anchors available in a mode. */
    anchorsFor(mode = this.mode) {
      const min = this.minTeammates();
      const ok = (p, tier) => p.tier <= tier && mode.test(careerMid(p)) && this.notableTeammates(p.id).length >= min;
      let list = this.sport.players.filter((p) => ok(p, 1));
      if (list.length < 10) list = this.sport.players.filter((p) => ok(p, 2));
      return list;
    }

    start(anchorOverride) {
      this.reset();
      let anchor = anchorOverride;
      if (!anchor) {
        let anchors = this.anchorsFor();
        if (!anchors.length) anchors = this.sport.players.filter((p) => this.teammatesOf(p.id).size > 0);
        anchor = anchors[Math.floor(this.rng() * anchors.length)];
      }
      this.anchor = anchor;
      this.totalLevels = this.notableTeammates(anchor.id).length;
      this.used.add(anchor.id);
      this.chain.push({ player: anchor, result: 'anchor', points: 0 });
      return anchor;
    }

    /** Hide the next teammate of the anchor. Returns the level state, or null when the roster is exhausted. */
    nextLevel() {
      const from = this.anchor;
      const pool = this.notableTeammates(from.id).filter((p) => !this.used.has(p.id));
      if (!pool.length) {
        this.completed = true;
        this.over = true;
        this.current = null;
        this.score += Math.round(this.lives * COMPLETE_BONUS_PER_LIFE * this.mode.mult);
        return null;
      }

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

      const stints = stage.ordered ? target.stints.slice() : shuffle(target.stints, this.rng);
      this.current = {
        level: this.level,
        stage,
        target,
        link: from,
        shared: sharedSpans(this.teammatesOf(from.id).get(target.id)),
        stints,
        timeLimit: stage.time,
        timeLeft: stage.time,
        showYears: stage.years,
        showPos: stage.pos,
        showInitials: false,
        hintsUsed: 0,
        wrong: [],
        resolved: false,
      };
      return this.current;
    }

    /** Hints the UI may offer for the current level. */
    availableHints() {
      const c = this.current;
      if (!c || c.resolved) return [];
      const h = [];
      if (!c.showPos) h.push('pos');
      if (!c.showYears) h.push('years');
      if (!c.showInitials) h.push('initials');
      return h;
    }

    useHint(kind) {
      const c = this.current;
      if (!this.availableHints().includes(kind)) return false;
      if (kind === 'pos') c.showPos = true;
      if (kind === 'years') c.showYears = true;
      if (kind === 'initials') c.showInitials = true;
      c.hintsUsed += 1;
      return true;
    }

    initials(p) {
      return p.name
        .split(/[\s-]+/)
        .filter((w) => /^\p{L}/u.test(w) && !/^(Jr|Sr|II|III|IV)\.?$/.test(w))
        .map((w) => w[0].toUpperCase() + '.')
        .join(' ');
    }

    /** What the player can currently see — used to accept look-alike answers. */
    clueSignature(p) {
      const c = this.current;
      const parts = p.stints.map((s) => (c.showYears ? `${s.team}:${s.from}-${s.to}` : s.team));
      if (!c.stage.ordered) parts.sort();
      if (c.showPos) parts.push('pos=' + p.pos);
      if (c.showInitials) parts.push('ini=' + this.initials(p));
      return parts.join('|');
    }

    /** All players matching a typed name (several players can share one). */
    findPlayers(text) {
      return this.index.byName.get(normalize(text)) || [];
    }

    /** Autocomplete: every query word must prefix some word of the name/alias. */
    suggest(text, limit = 6) {
      const q = normalize(text);
      if (!q) return [];
      const qWords = q.split(' ');
      // An exact match on what was typed — keeping suffixes like "II"/"Jr." that normalize() drops —
      // ranks first, so typing "Gary Payton II" + Enter never submits Gary Payton.
      const exactText = (n) => String(n).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.,']/g, '').replace(/\s+/g, ' ').trim();
      const typed = exactText(text);
      const out = [];
      const seen = new Set();
      for (const s of this.index.search) {
        if (seen.has(s.player.id)) continue;
        const prefix = s.norm.startsWith(q);
        if (prefix || qWords.every((qw) => s.words.some((w) => w.startsWith(qw)))) {
          seen.add(s.player.id);
          const exact = exactText(s.alias || s.player.name) === typed;
          out.push({ player: s.player, label: s.label, rank: exact ? -1 : (prefix ? 0 : 10) + s.player.tier });
        }
      }
      out.sort((a, b) => a.rank - b.rank || a.player.name.localeCompare(b.player.name));
      return out.slice(0, limit);
    }

    levelMax(level) {
      return LEVEL_MAX_BASE + LEVEL_MAX_STEP * (level - 1);
    }

    /**
     * Points drain linearly from the level max down to a floor as the clock runs.
     * Era mode and combo multiply; hints cut it.
     */
    pointsFor(c) {
      const max = Math.round(this.levelMax(c.level) * this.mode.mult);
      const speed = Math.max(0, c.timeLeft) / c.timeLimit; // 1 = instant, 0 = buzzer
      const raw = max * (POINTS_FLOOR + (1 - POINTS_FLOOR) * speed);
      const comboMult = 1 + Math.min(this.streak, 10) * 0.1;
      const hintMult = Math.max(0.25, 1 - HINT_COST * c.hintsUsed);
      return { points: Math.round(raw * comboMult * hintMult), max, speed, comboMult, hintMult, tier: this.speedTierFor(speed) };
    }

    speedTiers() {
      return this.sport.speedTiers || DEFAULT_SPEED_TIERS;
    }

    speedTierFor(speed) {
      return this.speedTiers().find((t) => speed >= t.min) || this.speedTiers()[this.speedTiers().length - 1];
    }

    /**
     * Submit a guess by typed text, or by exact player id (from an autocomplete pick).
     * Returns {result: 'correct'|'wrong'|'unknown'|'used', player?, points?, speed?, alt?}
     */
    guess(text, playerId) {
      const c = this.current;
      if (!c || c.resolved) return { result: 'ignored' };
      const candidates = playerId != null ? [this.sport.players[playerId]].filter(Boolean) : this.findPlayers(text);
      if (!candidates.length) return { result: 'unknown' };

      const isAlt = (p) =>
        p.id !== c.target.id &&
        !this.used.has(p.id) &&
        this.teammatesOf(c.link.id).has(p.id) &&
        this.clueSignature(p) === this.clueSignature(c.target);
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

    /** Called when the clock hits zero (reason 'timeout') or the player skips ('skip'). Costs a life. */
    miss(reason = 'timeout') {
      const c = this.current;
      if (!c || c.resolved) return null;
      c.resolved = true;
      this.streak = 0;
      this.lives -= 1;
      this.chain.push({ player: c.target, result: 'missed', points: 0, link: c.link });
      if (this.lives <= 0) this.over = true;
      const outcomes = Object.assign({}, MISS_OUTCOMES, this.sport.missOutcomes || {});
      return { player: c.target, lives: this.lives, over: this.over, outcome: outcomes[reason] || outcomes.timeout };
    }

    tick(dt) {
      const c = this.current;
      if (!c || c.resolved) return false;
      c.timeLeft = Math.max(0, c.timeLeft - dt);
      return c.timeLeft <= 0;
    }
  }

  Object.assign(PG, {
    Game, STAGES, MODES, DEFAULT_SPEED_TIERS, MISS_OUTCOMES, LIVES, MIN_TEAMMATES, MAX_MYSTERY_TIER, COMPLETE_BONUS_PER_LIFE,
    normalize, buildIndex, stageFor, careerMid,
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = PG;
})(typeof window !== 'undefined' ? window : globalThis);
