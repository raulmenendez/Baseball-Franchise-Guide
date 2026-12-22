#!/usr/bin/env node
/**
 * Real batting orders of every 2026 regular-season game (the nine who started, in order) and the
 * starting pitchers, so game day can show what the real team played (or the expected lineup).
 *
 * Source: the public MLB Stats API schedule endpoint with the `lineups` and `probablePitcher`
 * hydrations. Run by hand or in GitHub Actions; the result is public/data/lineups-2026.json,
 * loaded only when game day opens.
 *
 *   node scripts/build-lineups.mjs [season] [out]
 *
 * Output: { season, source, built, players: { id: [name, pos] }, games: { "YYYY-MM-DD-AWAY-HOME-n": [awaySp, homeSp, [away ids], [home ids]] } }
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const season = Number(process.argv[2] ?? 2026);
const out = process.argv[3] ?? 'public/data/lineups-2026.json';

const ABBR = {
  108: 'LAA', 109: 'ARI', 110: 'BAL', 111: 'BOS', 112: 'CHC', 113: 'CIN', 114: 'CLE', 115: 'COL', 116: 'DET',
  117: 'HOU', 118: 'KC', 119: 'LAD', 120: 'WSH', 121: 'NYM', 133: 'ATH', 134: 'PIT', 135: 'SD', 136: 'SEA',
  137: 'SF', 138: 'STL', 139: 'TB', 140: 'TEX', 141: 'TOR', 142: 'MIN', 143: 'PHI', 144: 'ATL', 145: 'CWS',
  146: 'MIA', 147: 'NYY', 158: 'MIL',
};

const players = {};
const games = {};
const add = (p) => {
  if (!p?.id) return 0;
  players[p.id] ??= [p.fullName, p.primaryPosition?.abbreviation ?? ''];
  return p.id;
};

const months = [[3, 31], [4, 30], [5, 31], [6, 30], [7, 31], [8, 31], [9, 30], [10, 15]];
const seen = new Set();
for (const [m, last] of months) {
  const mm = String(m).padStart(2, '0');
  const url = `https://statsapi.mlb.com/api/v1/schedule?sportId=1&gameType=R&startDate=${season}-${mm}-01&endDate=${season}-${mm}-${last}&hydrate=lineups,probablePitcher`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Schedule request failed: ${res.status} (${mm})`);
  const data = await res.json();
  for (const day of data.dates ?? []) {
    for (const g of day.games ?? []) {
      if (seen.has(g.gamePk)) continue;
      const state = g.status?.detailedState ?? '';
      if (/postponed|cancelled|canceled|suspended/i.test(state) && g.teams.away.score == null) continue;
      seen.add(g.gamePk);
      const away = ABBR[g.teams.away.team.id], home = ABBR[g.teams.home.team.id];
      if (!away || !home) continue;
      const l = g.lineups ?? {};
      const a = (l.awayPlayers ?? []).slice(0, 9).map(add);
      const h = (l.homePlayers ?? []).slice(0, 9).map(add);
      const asp = add(g.teams.away.probablePitcher);
      const hsp = add(g.teams.home.probablePitcher);
      if (!a.length && !h.length && !asp && !hsp) continue;
      const moved = g.rescheduledFromDate ?? g.rescheduledFrom?.slice(0, 10);
      games[`${moved ?? g.officialDate ?? day.date}-${away}-${home}-${moved ? 1 : g.gameNumber ?? 1}`] = [asp, hsp, a, h];
    }
  }
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ season, source: 'MLB Stats API', built: new Date().toISOString().slice(0, 10), players, games }) + '\n');
const full = Object.values(games).filter((g) => g[2].length === 9 && g[3].length === 9).length;
console.log(`${Object.keys(games).length} games (${full} with both lineups), ${Object.keys(players).length} players`);
