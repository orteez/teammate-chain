/*
 * Leaderboard (see ADR 9). The game only talks to a Leaderboard:
 *
 *   list(boardId, limit)       -> Promise<Entry[]>   (best first)
 *   qualifies(boardId, score)  -> Promise<boolean>
 *   submit(boardId, entry)     -> Promise<{ rank, entries }>
 *
 *   boardId = "<sport>:<era mode>", e.g. "nba:modern"
 *
 * LocalLeaderboard keeps the top 10 per board in localStorage. An online version
 * implements the same interface.
 */
export interface LeaderboardEntry {
  name: string;
  score: number;
  level: number;
  streak: number;
  anchor?: string;
  /** Self-identified AI agent / bot run (see ADR 15). */
  agent?: boolean;
  date: string;
}

export interface Leaderboard {
  list(boardId: string, limit?: number): Promise<LeaderboardEntry[]>;
  qualifies(boardId: string, score: number): Promise<boolean>;
  submit(boardId: string, entry: Partial<LeaderboardEntry> & { score: number }): Promise<{ rank: number | null; entries: LeaderboardEntry[] }>;
}

export const LEADERBOARD_SIZE = 10;

export class LocalLeaderboard implements Leaderboard {
  constructor(private storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null) {}

  private key(id: string) {
    return `pg:lb:${id}`;
  }
  private read(id: string): LeaderboardEntry[] {
    try { return JSON.parse(this.storage?.getItem(this.key(id)) || '[]') || []; } catch { return []; }
  }
  private write(id: string, entries: LeaderboardEntry[]) {
    try { this.storage?.setItem(this.key(id), JSON.stringify(entries)); } catch { /* storage blocked */ }
  }

  async list(id: string, limit = LEADERBOARD_SIZE) {
    return this.read(id).slice(0, limit);
  }

  async qualifies(id: string, score: number) {
    if (score <= 0) return false;
    const e = this.read(id);
    return e.length < LEADERBOARD_SIZE || score > e[e.length - 1].score;
  }

  async submit(id: string, entry: Partial<LeaderboardEntry> & { score: number }) {
    const clean: LeaderboardEntry = {
      name: String(entry.name || 'Anonymous').trim().slice(0, 16) || 'Anonymous',
      score: Math.max(0, Math.round(entry.score)),
      level: entry.level ?? 0,
      streak: entry.streak ?? 0,
      anchor: entry.anchor ? String(entry.anchor).slice(0, 40) : undefined,
      agent: entry.agent ? true : undefined,
      date: entry.date || new Date().toISOString(),
    };
    const entries = this.read(id);
    entries.push(clean);
    entries.sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
    const top = entries.slice(0, LEADERBOARD_SIZE);
    this.write(id, top);
    const idx = top.indexOf(clean);
    return { rank: idx >= 0 ? idx + 1 : null, entries: top };
  }
}
