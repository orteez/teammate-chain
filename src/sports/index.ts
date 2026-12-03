/*
 * Sport catalog. Metadata is always available; each sport's data is a separate chunk,
 * downloaded only when that sport is picked (NBA alone is ~270 KB).
 */
import type { Sport } from '../types';

export interface SportMeta {
  id: string;
  name: string;
  emoji: string;
  /** Short note shown in the sport picker. */
  blurb: string;
  comingSoon?: boolean;
  load: () => Promise<Sport>;
}

export const CATALOG: SportMeta[] = [
  { id: 'nba', name: 'NBA', emoji: '🏀', blurb: 'Every player since 1947', load: () => import('./nba').then((m) => m.default) },
  { id: 'nfl', name: 'NFL', emoji: '🏈', blurb: 'Every player since 1920', load: () => import('./nfl').then((m) => m.default) },
  { id: 'mlb', name: 'MLB', emoji: '⚾', blurb: 'Every player since 1901', load: () => import('./mlb').then((m) => m.default) },
  { id: 'nhl', name: 'NHL', emoji: '🏒', blurb: 'Coming soon', comingSoon: true, load: () => import('./nhl').then((m) => m.default) },
];

const cache = new Map<string, Promise<Sport>>();

export function loadSport(id: string): Promise<Sport> {
  if (!cache.has(id)) {
    const meta = CATALOG.find((m) => m.id === id);
    if (!meta) return Promise.reject(new Error(`Unknown sport: ${id}`));
    // Forget a failed download so the next attempt retries instead of reusing the rejection.
    const p = meta.load();
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return cache.get(id)!;
}

export const metaFor = (id: string) => CATALOG.find((m) => m.id === id);
