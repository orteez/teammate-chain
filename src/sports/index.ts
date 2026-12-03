/*
 * Sport catalog. Metadata is always available. Picking a sport loads its config (a small chunk) and its
 * data (teams + players) from the server: GET api/sports/<id>, which serves it from the database.
 */
import type { Sport, SportConfig, SportData } from '../types';
import { buildSport } from './registry';

export interface SportMeta {
  id: string;
  name: string;
  emoji: string;
  /** Short note shown in the sport picker. */
  blurb: string;
  comingSoon?: boolean;
  config: () => Promise<SportConfig>;
}

export const CATALOG: SportMeta[] = [
  { id: 'nba', name: 'NBA', emoji: '🏀', blurb: 'Every player since 1947', config: () => import('./nba').then((m) => m.default) },
  { id: 'nfl', name: 'NFL', emoji: '🏈', blurb: 'Every player since 1920', config: () => import('./nfl').then((m) => m.default) },
  { id: 'mlb', name: 'MLB', emoji: '⚾', blurb: 'Every player since 1901', config: () => import('./mlb').then((m) => m.default) },
  { id: 'nhl', name: 'NHL', emoji: '🏒', blurb: 'Coming soon', comingSoon: true, config: () => import('./nhl').then((m) => m.default) },
];

/** Where sport data comes from. The browser asks the API; Node tools read data/sports/*.json instead. */
export type SportDataSource = (id: string) => Promise<SportData>;

const fromApi: SportDataSource = async (id) => {
  const res = await fetch(`api/sports/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`Couldn't load ${id} data (${res.status})`);
  return res.json();
};
let source: SportDataSource = fromApi;
const cache = new Map<string, Promise<Sport>>();

export function setSportDataSource(fn: SportDataSource) {
  source = fn;
  cache.clear();
}

export function loadSport(id: string): Promise<Sport> {
  if (!cache.has(id)) {
    const meta = CATALOG.find((m) => m.id === id);
    if (!meta) return Promise.reject(new Error(`Unknown sport: ${id}`));
    const empty: SportData = { id, version: '', teams: {}, players: [] };
    const p = Promise.all([meta.config(), meta.comingSoon ? empty : source(id)]).then(([config, data]) => buildSport(config, data));
    // Forget a failed download so the next attempt retries instead of reusing the rejection.
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return cache.get(id)!;
}

export const metaFor = (id: string) => CATALOG.find((m) => m.id === id);
