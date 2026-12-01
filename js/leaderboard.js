/*
 * Leaderboard. The game only talks to PG.leaderboard through this async API:
 *
 *   list(boardId, limit)          -> Promise<Entry[]>   (sorted best first)
 *   qualifies(boardId, score)     -> Promise<boolean>
 *   submit(boardId, entry)        -> Promise<{ rank, entries }>
 *
 *   boardId = "<sport>:<era mode>", e.g. "nba:modern" — one board per sport per era.
 *   Entry   = { name, score, level, streak, anchor, date }
 *
 * Today it's backed by localStorage (per browser). To go online later, write a
 * RemoteLeaderboard with the same three methods (e.g. fetch() to your API) and
 * assign it to PG.leaderboard — nothing else in the game needs to change.
 */
(function (root) {
  const PG = (root.PG = root.PG || {});
  const SIZE = 10;

  class LocalLeaderboard {
    constructor(storage = root.localStorage) {
      this.storage = storage;
    }
    _key(sportId) {
      return `pg:lb:${sportId}`;
    }
    _read(sportId) {
      try {
        return JSON.parse(this.storage.getItem(this._key(sportId))) || [];
      } catch {
        return [];
      }
    }
    _write(sportId, entries) {
      try {
        this.storage.setItem(this._key(sportId), JSON.stringify(entries));
      } catch {}
    }
    async list(sportId, limit = SIZE) {
      return this._read(sportId).slice(0, limit);
    }
    async qualifies(sportId, score) {
      if (score <= 0) return false;
      const e = this._read(sportId);
      return e.length < SIZE || score > e[e.length - 1].score;
    }
    async submit(sportId, entry) {
      const clean = {
        name: String(entry.name || 'Anonymous').trim().slice(0, 16) || 'Anonymous',
        score: Math.max(0, Math.round(entry.score)),
        level: entry.level | 0,
        streak: entry.streak | 0,
        anchor: entry.anchor ? String(entry.anchor).slice(0, 40) : undefined,
        date: entry.date || new Date().toISOString(),
      };
      const entries = this._read(sportId);
      entries.push(clean);
      entries.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
      const top = entries.slice(0, SIZE);
      this._write(sportId, top);
      const idx = top.indexOf(clean);
      return { rank: idx >= 0 ? idx + 1 : null, entries: top };
    }
  }

  PG.LocalLeaderboard = LocalLeaderboard;
  PG.LEADERBOARD_SIZE = SIZE;
  if (typeof window !== 'undefined') PG.leaderboard = new LocalLeaderboard();
  if (typeof module !== 'undefined' && module.exports) module.exports = PG;
})(typeof window !== 'undefined' ? window : globalThis);
