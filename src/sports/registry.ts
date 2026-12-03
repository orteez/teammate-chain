/*
 * Turns a SportDef (compact player strings) into a Sport (parsed players + helpers).
 *
 * Player line format:  "Full Name|POS|TIER|TEAM:from-to,TEAM:from-to|alias1;alias2"
 *   TIER  1 = icon, 2 = star, 3 = rotation player, 4 = deep cut
 *   A single season can be written "TEAM:2019".
 */
import type { Player, Sport, SportDef, Stint } from '../types';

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

export function defineSport(def: SportDef): Sport {
  const { rawPlayers, ...rest } = def;
  return {
    seasonSpan: (from, to) => (from === to ? `${from}` : `${from}–${to}`),
    teamName: (code, year) => {
      const t = def.teams[code];
      if (!t) return code;
      return (year != null && t.names?.find(([a, b]) => year >= a && year <= b)?.[2]) || t.name;
    },
    teamColors: (code) => def.teams[code]?.colors ?? ['#333', '#fff'],
    ...rest,
    players: rawPlayers.map(parsePlayer),
  } as Sport;
}
