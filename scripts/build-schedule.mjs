#!/usr/bin/env node
/**
 * Builds the real 2026 regular-season schedule of the 30 teams, with final scores. The game's
 * franchise mode plays the real schedule in its first season, so the agenda follows it.
 *
 * Source: the public MLB Stats API schedule endpoint. It runs in GitHub Actions
 * (.github/workflows/build-schedule.yml); the result is committed as src/data/schedule-2026.json.
 *
 *   node scripts/build-schedule.mjs [season] [out]
 *
 * Output: { season, source, built, teams: { ABBR: [[YYYY-MM-DD, rivalAbbr, away 1|0, runs, rivalRuns, gameNumber], ...] } }
 * runs/rivalRuns are null for games without a final score.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const season = Number(process.argv[2] ?? 2026);
const out = process.argv[3] ?? 'src/data/schedule-2026.json';

/** Stats API team id → abbreviation used in the app (src/league.ts). */
const ABBR = {
  108: 'LAA', 109: 'ARI', 110: 'BAL', 111: 'BOS', 112: 'CHC', 113: 'CIN', 114: 'CLE', 115: 'COL', 116: 'DET',
  117: 'HOU', 118: 'KC', 119: 'LAD', 120: 'WSH', 121: 'NYM', 133: 'ATH', 134: 'PIT', 135: 'SD', 136: 'SEA',
  137: 'SF', 138: 'STL', 139: 'TB', 140: 'TEX', 141: 'TOR', 142: 'MIN', 143: 'PHI', 144: 'ATL', 145: 'CWS',
  146: 'MIA', 147: 'NYY', 158: 'MIL',
};

const url = `https://statsapi.mlb.com/api/v1/schedule?sportId=1&season=${season}&gameType=R&startDate=${season}-03-01&endDate=${season}-10-15`;
const res = await fetch(url);
if (!res.ok) throw new Error(`Schedule request failed: ${res.status}`);
const data = await res.json();

const teams = {};
let games = 0, finals = 0;
const seen = new Set();
for (const day of data.dates ?? []) {
  for (const g of day.games ?? []) {
    const state = g.status?.detailedState ?? '';
    // A postponed game shows up again on its make-up date; keep only that one. Cancelled games
    // (never made up) come back as "Final" without a score: drop them too.
    const hasScore = g.teams.away.score != null && g.teams.home.score != null;
    if (/postponed|cancelled|canceled|suspended/i.test(state) && !hasScore) continue;
    if (seen.has(g.gamePk)) continue;
    seen.add(g.gamePk);
    // The game's franchise plays the schedule as first published: a game moved by rain stays on
    // its original day there (Brewers @ Cardinals, 5 May, made up on 7 July). Keep that day.
    const moved = g.rescheduledFromDate ?? g.rescheduledFrom?.slice(0, 10);
    const date = moved ?? g.officialDate ?? day.date;
    const away = ABBR[g.teams.away.team.id], home = ABBR[g.teams.home.team.id];
    if (!away || !home) continue;
    const final = g.status?.abstractGameState === 'Final';
    const ar = final ? g.teams.away.score ?? null : null;
    const hr = final ? g.teams.home.score ?? null : null;
    const n = moved ? 1 : g.gameNumber ?? 1;
    (teams[away] ??= []).push([date, home, 1, ar, hr, n]);
    (teams[home] ??= []).push([date, away, 0, hr, ar, n]);
    games++;
    if (final) finals++;
  }
}
for (const list of Object.values(teams)) list.sort((a, b) => a[0].localeCompare(b[0]) || a[5] - b[5]);

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ season, source: 'MLB Stats API', built: new Date().toISOString().slice(0, 10), teams }) + '\n');
const counts = Object.entries(teams).map(([t, l]) => `${t}:${l.length}`).join(' ');
console.log(`${games} games (${finals} final), ${Object.keys(teams).length} teams\n${counts}`);
if (Object.keys(teams).length !== 30) throw new Error('Expected 30 teams');
