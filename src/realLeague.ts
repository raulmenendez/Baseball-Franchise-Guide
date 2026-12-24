import type { Franchise } from './types';
import { teamsOf, type LeagueTeam } from './league';
import { realResult, type Schedule } from './schedule';

/** One team's line in the real league up to a day: like the basketball app's real standings. */
export interface RealLine {
  abbr: string;
  w: number;
  l: number;
  pct: number;
  rs: number; // runs scored
  ra: number; // runs allowed
  last10: { w: number; l: number };
  streak: string; // "W3" / "L2"
  home: { w: number; l: number };
  away: { w: number; l: number };
}

/** Real lines of every team with the games played before `before` (the day your save is on). */
export function realLines(s: Schedule, before: string): RealLine[] {
  return Object.entries(s).map(([abbr, games]) => {
    const played = games.filter((g) => g.date < before && realResult(g));
    let w = 0, l = 0, rs = 0, ra = 0;
    const home = { w: 0, l: 0 }, away = { w: 0, l: 0 };
    for (const g of played) {
      const [a, b] = realResult(g)!;
      rs += a; ra += b;
      const side = g.away ? away : home;
      if (a > b) { w++; side.w++; } else { l++; side.l++; }
    }
    const last = played.slice(-10).map((g) => realResult(g)!);
    const last10 = { w: last.filter(([a, b]) => a > b).length, l: last.filter(([a, b]) => a < b).length };
    let n = 0, first: boolean | null = null;
    for (let i = played.length - 1; i >= 0; i--) {
      const [a, b] = realResult(played[i])!;
      if (first === null) first = a > b;
      if (a > b !== first) break;
      n++;
    }
    return { abbr, w, l, pct: w + l ? w / (w + l) : 0, rs, ra, last10, streak: first === null ? '' : `${first ? 'W' : 'L'}${n}`, home, away };
  });
}

export const byPct = <T extends { w: number; l: number }>(a: T, b: T) =>
  (b.w + b.l ? b.w / (b.w + b.l) : 0) - (a.w + a.l ? a.w / (a.w + a.l) : 0) || b.w - a.w;

export const gamesBehind = (leader: { w: number; l: number }, r: { w: number; l: number }) => (leader.w - r.w + (r.l - leader.l)) / 2;

/**
 * Playoff places of a league (MLB format since 2022): the three division winners and the three
 * best other teams (wild cards). Returns abbr → 'div' | 'wc'.
 */
export function playoffPlaces(lines: { abbr: string; w: number; l: number }[], teams: LeagueTeam[], league: string) {
  const inLeague = teams.filter((x) => x.league === league);
  const rows = lines.filter((r) => inLeague.some((x) => x.abbr === r.abbr)).sort(byPct);
  if (!rows.some((r) => r.w + r.l > 0)) return {} as Record<string, 'div' | 'wc'>;
  const out: Record<string, 'div' | 'wc'> = {};
  for (const d of new Set(inLeague.map((x) => x.division))) {
    const leader = rows.find((r) => inLeague.find((x) => x.abbr === r.abbr)?.division === d);
    if (leader) out[leader.abbr] = 'div';
  }
  for (const r of rows.filter((r) => !out[r.abbr]).slice(0, 3)) out[r.abbr] = 'wc';
  return out;
}

/** The app's own power ranking: run difference per game plus the form of the last 10 games. */
export function realPower(lines: RealLine[]) {
  return lines
    .map((r) => {
      const g = r.w + r.l;
      const diff = g ? (r.rs - r.ra) / g : 0;
      const l10 = r.last10.w + r.last10.l ? r.last10.w / (r.last10.w + r.last10.l) - 0.5 : 0;
      return { ...r, diff, score: diff + l10 };
    })
    .sort((a, b) => b.score - a.score);
}

/** A team in the power ranking of your save: its W-L, when read or typed, and the average overall of its regulars. */
export interface PowerLine { abbr: string; wl?: [number, number]; ovr?: number }

/** How many games its roster counts for next to a team's W-L: about what a baseball record takes to say more than luck. */
const ROSTER_GAMES = 60;
/** Win percentage that each point of average overall above the league is worth: what the shipped rosters and the real 2026 records give. */
const PCT_PER_OVR = 0.02;

/**
 * Power ranking of your save. Its standings have no runs, so it starts from how each roster compares
 * with the league's average and moves to the W-L as games are played. Best first; teams with neither are left out.
 */
export function savePower(abbrs: string[], rows: Record<string, [number, number]> | undefined, ovrs: Record<string, number>): PowerLine[] {
  const list = abbrs.map((abbr): PowerLine => ({ abbr, wl: rows?.[abbr], ovr: ovrs[abbr] })).filter((x) => x.wl || x.ovr);
  const rated = list.filter((x) => x.ovr);
  const mean = rated.reduce((n, x) => n + x.ovr!, 0) / (rated.length || 1);
  const score = ({ wl: [w, l] = [0, 0], ovr }: PowerLine) => ((w - l) / 2 + ROSTER_GAMES * PCT_PER_OVR * (ovr ? ovr - mean : 0)) / (w + l + ROSTER_GAMES);
  return list.sort((a, b) => score(b) - score(a) || a.abbr.localeCompare(b.abbr));
}

/** Place of each team in a ranking (1 = best). */
export const placesOf = (ranked: { abbr: string }[]): Record<string, number> => Object.fromEntries(ranked.map((r, i) => [r.abbr, i + 1]));

/** Real games of one day, each once (home team's view). */
export interface RealGame { date: string; away: string; home: string; awayRuns: number; homeRuns: number; n: number }
export function gamesOn(s: Schedule, day: string): RealGame[] {
  const out: RealGame[] = [];
  for (const [abbr, games] of Object.entries(s))
    for (const g of games)
      if (g.date === day && !g.away && realResult(g)) out.push({ date: day, away: g.rival, home: abbr, awayRuns: g.rivalRuns!, homeRuns: g.runs!, n: g.n });
  return out;
}
export interface Fixture { date: string; away: string; home: string; n: number }
/** Every game of a day, each once; `played`: it has a real result. */
export function fixturesOn(s: Schedule, day: string): (Fixture & { played: boolean })[] {
  return Object.entries(s)
    .flatMap(([abbr, games]) => games.filter((g) => g.date === day && !g.away).map((g) => ({ date: day, away: g.rival, home: abbr, n: g.n, played: !!realResult(g) })))
    .sort((a, b) => a.home.localeCompare(b.home) || a.n - b.n);
}
/** Days with games, played or not, in order. */
export const gameDays = (s: Schedule) => [...new Set(Object.values(s).flatMap((games) => games.map((g) => g.date)))].sort();
/** Days with real results, in order. */
export function resultDays(s: Schedule) {
  const days = new Set<string>();
  for (const games of Object.values(s)) for (const g of games) if (realResult(g)) days.add(g.date);
  return [...days].sort();
}

export const leaguesOf = (f: Franchise) => [...new Set(teamsOf(f).map((x) => x.league))];
