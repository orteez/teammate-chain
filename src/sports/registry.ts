/*
 * Combines a sport's config (src/sports/<id>.ts) with its data (from the API) into a Sport.
 *
 * Player line format:  "Full Name|POS|TIER|TEAM:from-to,TEAM:from-to|alias1;alias2"
 *   TIER  1 = icon, 2 = star, 3 = rotation player, 4 = deep cut
 *   A single season can be written "TEAM:2019".
 */
import type { Player, Sport, SportConfig, SportData, Stint } from '../types';

function parseStints(str: string): Stint[] {
  return str.split(',').map((s) => {
    const [team, yrs] = s.trim().split(':');
    const [a, b] = yrs.split('-').map(Number);
    return { team: team.trim(), from: a, to: b || a };
  });
}

export function parsePlayer(line: string, id: number): Player {
  const [name, pos, tier, stints, aliases] = line.split('|');
  return {
    id,
    name: name.trim(),
    pos: (pos || '').trim(),
    tier: Number(tier) || 3,
    stints: parseStints(stints),
    aliases: aliases ? aliases.split(';').map((a) => a.trim()).filter(Boolean) : [],
  };
}

/** Typed identity for a sport file's config. */
export const defineSport = (config: SportConfig): SportConfig => config;

export function buildSport(config: SportConfig, data: SportData): Sport {
  const teams = data.teams;
  return {
    seasonSpan: (from, to) => (from === to ? `${from}` : `${from}–${to}`),
    teamName: (code, year) => {
      const t = teams[code];
      if (!t) return code;
      return (year != null && t.names?.find(([a, b]) => year >= a && year <= b)?.[2]) || t.name;
    },
    teamColors: (code) => teams[code]?.colors ?? ['#333', '#fff'],
    ...config,
    teams,
    version: data.version,
    players: data.players.map(parsePlayer),
  } as Sport;
}
