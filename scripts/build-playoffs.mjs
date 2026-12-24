#!/usr/bin/env node
/**
 * Builds the real postseason bracket (Liga → Playoffs → Liga real), with every game, and the awards of the season.
 *
 * Source: the public MLB Stats API. Run it again when the playoffs of the season move on.
 *
 *   node scripts/build-playoffs.mjs [season] [out]      (behind a proxy: NODE_USE_ENV_PROXY=1)
 *
 * Output: { season, source, built, seeds: { A, N } (1 to 6), series: { [key]: [[date, a runs, b runs, 1 if a is the home team], ...] },
 *   awards: { mvpA, mvpN, cyA, cyN, ws: [day announced, name, team] } }
 * Keys and which team is `a`: as in src/playoffs.ts.
 */
import { writeFileSync } from 'node:fs';

const season = Number(process.argv[2] ?? 2026);
const out = process.argv[3] ?? 'src/data/playoffs-2026.json';

/** Stats API team id → abbreviation used in the app (src/league.ts). */
const ABBR = {
  108: 'LAA', 109: 'ARI', 110: 'BAL', 111: 'BOS', 112: 'CHC', 113: 'CIN', 114: 'CLE', 115: 'COL', 116: 'DET',
  117: 'HOU', 118: 'KC', 119: 'LAD', 120: 'WSH', 121: 'NYM', 133: 'ATH', 134: 'PIT', 135: 'SD', 136: 'SEA',
  137: 'SF', 138: 'STL', 139: 'TB', 140: 'TEX', 141: 'TOR', 142: 'MIN', 143: 'PHI', 144: 'ATL', 145: 'CWS',
  146: 'MIA', 147: 'NYY', 158: 'MIL',
};

const json = async (path) => {
  const res = await fetch(`https://statsapi.mlb.com/api/v1/${path}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
};
const { series: raw } = await json(`schedule/postseason/series?season=${season}&sportId=1`);
const { records } = await json(`standings?leagueId=103,104&season=${season}&standingsTypes=regularSeason`);
const row = {};
for (const r of records) for (const x of r.teamRecords) row[ABBR[x.team.id]] = { lg: r.league.id === 103 ? 'A' : 'N', div: Boolean(x.divisionChamp), leagueRank: Number(x.leagueRank), wc: Number(x.wildCardRank) };

/** One entry per series: round letter (F, D, L, W), its two teams and its finished games in order. */
const list = raw.map(({ series, games }) => {
  const done = games
    .filter((g) => g.status.abstractGameState === 'Final' && g.teams.home.score != null && g.teams.away.score != null)
    .map((g) => ({ date: g.officialDate, away: ABBR[g.teams.away.team.id], home: ABBR[g.teams.home.team.id], ar: g.teams.away.score, hr: g.teams.home.score }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { round: series.gameType, teams: done.length ? [done[0].home, done[0].away] : [], done };
}).filter((s) => s.done.length);

// The first game of every series before the World Series is at the better seed's. In the first round
// they are the 3rd and 4th; who they would meet next (the 2nd and the 1st) tells which is which.
const seeds = { A: [], N: [] };
for (const lg of ['A', 'N']) {
  const wild = list.filter((s) => s.round === 'F' && row[s.teams[0]].lg === lg);
  const third = wild.find((s) => row[s.teams[0]].div);
  const fourth = wild.find((s) => s !== third);
  if (wild.length !== 2 || !third || row[fourth.teams[0]].div) throw new Error(`League ${lg}: unexpected first round`);
  const byes = list.filter((s) => s.round === 'D' && row[s.teams[0]].lg === lg);
  const host = (s) => byes.find((d) => s.teams.includes(d.teams[1]))?.teams[0];
  seeds[lg] = [host(fourth), host(third), third.teams[0], fourth.teams[0], fourth.teams[1], third.teams[1]];
  if (seeds[lg].some((x) => !x) || new Set(seeds[lg]).size !== 6) throw new Error(`League ${lg}: seeds ${seeds[lg]}`);
}

const series = {};
const winner = {};
const add = (key, round, a, b) => {
  const s = a && b && list.find((x) => x.round === round && x.teams.includes(a) && x.teams.includes(b));
  if (!s) return;
  series[key] = s.done.map((g) => (g.home === a ? [g.date, g.hr, g.ar, 1] : [g.date, g.ar, g.hr, 0]));
  const need = { F: 2, D: 3, L: 4, W: 4 }[round];
  const x = series[key].filter((g) => g[1] > g[2]).length;
  const y = series[key].length - x;
  if (Math.max(x, y) > need || Math.min(x, y) >= need) throw new Error(`${key}: ${x}-${y}`);
  if (x === need) winner[key] = a;
  if (y === need) winner[key] = b;
};
for (const lg of ['A', 'N']) {
  const s = seeds[lg];
  add(`${lg}10`, 'F', s[3], s[4]);
  add(`${lg}11`, 'F', s[2], s[5]);
  add(`${lg}20`, 'D', s[0], winner[`${lg}10`]);
  add(`${lg}21`, 'D', s[1], winner[`${lg}11`]);
  add(`${lg}30`, 'L', winner[`${lg}20`], winner[`${lg}21`]);
}
add('F', 'W', winner.A30, winner.N30);
if (Object.keys(series).length !== list.length) throw new Error(`${list.length} series, ${Object.keys(series).length} placed in the bracket`);

/** MVP and Cy Young of each league, and World Series MVP; those not announced yet are left out. */
const awards = {};
for (const [key, id] of Object.entries({ mvpA: 'ALMVP', mvpN: 'NLMVP', cyA: 'ALCY', cyN: 'NLCY', ws: 'WSMVP' })) {
  const [x] = (await json(`awards/${id}/recipients?season=${season}`)).awards;
  if (x) awards[key] = [x.date, x.player.nameFirstLast, ABBR[x.team.id]];
}

writeFileSync(out, JSON.stringify({ season, source: 'MLB Stats API', built: new Date().toISOString().slice(0, 10), seeds, series, awards }) + '\n');
console.log(seeds, Object.fromEntries(Object.entries(series).map(([k, g]) => [k, `${g.filter((x) => x[1] > x[2]).length}-${g.filter((x) => x[1] < x[2]).length}`])), 'champion:', winner.F ?? '—');
