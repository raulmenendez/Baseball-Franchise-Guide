import { useEffect, useState } from 'react';
import type { Award, Franchise, LeagueKey, PlayoffGame, SavePlayoffs } from './types';
import type { LeagueTeam } from './league';
import { byPct, playoffPlaces } from './realLeague';
import { SEASON, SEASON_END, addDays, keyDates } from './schedule';

/**
 * Playoff bracket (Liga → Playoffs), as in the basketball app with the MLB format since 2022:
 * six teams per league, the best two rest in the first round and nobody is reseeded. Your save's comes
 * from its standings and the results you note; the real one is built by scripts/build-playoffs.mjs.
 *
 * Series keys: league (A|N) + round (1-3) + place (0-1), and F for the World Series. `a` is always the
 * better seed in the first two rounds; then the winner of place 0, and the American League in the last one.
 */

export const LEAGUE_KEYS: LeagueKey[] = ['A', 'N'];
export const leagueName = (k: LeagueKey) => (k === 'A' ? 'Liga Americana' : 'Liga Nacional');
/** Teams of each league in the playoffs. */
export const SEEDS = 6;

/** Wins needed: best of 3, 5, 7 and 7. */
export const winsNeeded = (round: number) => [2, 3, 4, 4][round - 1];
/** Who hosts each game: true = the team with home-field advantage. */
export const homePattern = (round: number): boolean[] =>
  round === 1 ? [true, true, true] : round === 2 ? [true, true, false, false, true] : [true, true, false, false, false, true, true];

/* Dates ---------------------------------------------------------------------- */

export const playoffsStart = (season: number) => keyDates(season).find((k) => k.label === 'Playoffs')!.date;
/** Last day a World Series game can be on. */
export const playoffsEnd = (season: number) => addDays(playoffsStart(season), 38);
/** Days from the start of the playoffs to the first game of each round (2026). */
const ROUND_START = [0, 4, 12, 24];

/* Your save ------------------------------------------------------------------ */

const NOTHING: SavePlayoffs = {};
export const playoffsOf = (f: Franchise): SavePlayoffs => f.playoffs ?? NOTHING;

type Line = { abbr: string; w: number; l: number };

/**
 * The six seeds of a league: division winners first, then the wild cards. Empty until every team of the
 * league has its W-L. Teams level on wins keep the order of the standings (the app does not know the
 * tiebreakers, so that order is the photo's or the one you set).
 */
export function seedOrder(lines: Line[], teams: LeagueTeam[], k: LeagueKey): string[] {
  const league = teams.filter((x) => x.league === leagueName(k));
  const rows = lines.filter((r) => r.w + r.l > 0 && league.some((x) => x.abbr === r.abbr)).sort(byPct);
  if (rows.length < league.length) return [];
  const places = playoffPlaces(rows, teams, leagueName(k));
  return [...rows.filter((r) => places[r.abbr] === 'div'), ...rows.filter((r) => places[r.abbr] === 'wc')].map((r) => r.abbr);
}

export const linesOf = (rows: Record<string, [number, number]> | undefined): Line[] =>
  Object.entries(rows ?? {}).map(([abbr, [w, l]]) => ({ abbr, w, l }));

/** Playoff games noted between two teams, in order and seen from `team`. */
export function gamesBetween(p: SavePlayoffs, team: string, rival: string): PlayoffGame[] {
  return (p.games ?? [])
    .filter((g) => (g.team === team && g.rival === rival) || (g.team === rival && g.rival === team))
    .map((g) => (g.team === team ? g : { date: g.date, team, rival, away: !g.away, runs: g.rivalRuns, rivalRuns: g.runs }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Wins of each side, up to the game that decides the series. */
export function playedScore(games: { runs: number; rivalRuns: number }[], need: number): [number, number] {
  let w = 0, l = 0;
  for (const g of games) {
    if (w >= need || l >= need) break;
    if (g.runs > g.rivalRuns) w++; else l++;
  }
  return [w, l];
}

/** Day proposed for the next game of a series: the day after the last one, or two when they travel. */
export function nextGameDay(p: SavePlayoffs, season: number, team: string, rival: string, round: number, day?: string): string {
  const mine = (p.games ?? []).filter((g) => g.team === team || g.rival === team).map((g) => g.date).sort();
  const played = gamesBetween(p, team, rival);
  const pattern = homePattern(round);
  const travel = played.length > 0 && pattern[played.length] !== pattern[played.length - 1];
  let next = addDays(playoffsStart(season), ROUND_START[round - 1]);
  if (played.length) next = addDays(played[played.length - 1].date, travel ? 2 : 1);
  else if (mine.length && mine[mine.length - 1] >= next) next = addDays(mine[mine.length - 1], 2);
  const end = playoffsEnd(season);
  if (day && day > next && day <= end) next = day;
  while (mine.includes(next) && next < end) next = addDays(next, 1);
  return next;
}

/**
 * Days of the games left of a series, from the first of them on: one a day, with a day off when they travel.
 * `from`: its place in the series (0 = the first game). `taken`: days you already played on.
 */
export function daysToCome(first: string, season: number, round: number, from: number, taken: Set<string>): string[] {
  const pattern = homePattern(round);
  const end = playoffsEnd(season);
  const days: string[] = [];
  let day = first;
  for (let i = from; i < pattern.length; i++) {
    if (i > from) day = addDays(day, pattern[i] !== pattern[i - 1] ? 2 : 1);
    while (taken.has(day)) day = addDays(day, 1);
    if (day > end) break;
    days.push(day);
  }
  return days;
}

/* The bracket ---------------------------------------------------------------- */

export interface Series {
  key: string;
  league: LeagueKey | null;
  /** 1 to 4 (the World Series). */
  round: number;
  /** Teams by abbreviation; undefined while they are not known. */
  a?: string;
  b?: string;
  /** Games won by each. */
  x: number;
  y: number;
  need: number;
  winner?: string;
}

export interface Bracket {
  /** Rounds 1 to 3 of each league. */
  rounds: Record<LeagueKey, Series[][]>;
  final: Series;
  /** Seed of each team in its league. */
  seedOf: Record<string, number>;
}

/** Puts the bracket together round by round from the seeds and the score of each series. */
export function buildBracket(seeds: Record<LeagueKey, string[]>, scoreOf: (key: string, a: string, b: string, round: number) => [number, number] | undefined): Bracket {
  const seedOf: Record<string, number> = {};
  const make = (key: string, league: LeagueKey | null, round: number, a?: string, b?: string): Series => {
    const need = winsNeeded(round);
    const [x, y] = (a && b && scoreOf(key, a, b, round)) || [0, 0];
    return { key, league, round, a, b, x, y, need, winner: x >= need ? a : y >= need ? b : undefined };
  };
  const half = (k: LeagueKey) => {
    seeds[k].forEach((abbr, i) => { if (abbr) seedOf[abbr] = i + 1; });
    const s = (n: number) => seeds[k][n - 1] || undefined;
    const wild = [make(`${k}10`, k, 1, s(4), s(5)), make(`${k}11`, k, 1, s(3), s(6))];
    const div = [make(`${k}20`, k, 2, s(1), wild[0].winner), make(`${k}21`, k, 2, s(2), wild[1].winner)];
    return [wild, div, [make(`${k}30`, k, 3, div[0].winner, div[1].winner)]];
  };
  const rounds = { A: half('A'), N: half('N') };
  return { rounds, seedOf, final: make('F', null, 4, rounds.A[2][0].winner, rounds.N[2][0].winner) };
}

type Rows = Record<string, [number, number]> | undefined;
type Seeds = Record<LeagueKey, string[]>;

/** The seeds the standings give now; the noted ones where the standings do not have the whole league. */
export function standingsSeeds(p: SavePlayoffs, rows: Rows, teams: LeagueTeam[]): Seeds {
  const of = (k: LeagueKey) => {
    const now = seedOrder(linesOf(rows), teams, k);
    const noted = p.seeds?.[k];
    return noted && now.length < noted.filter(Boolean).length ? noted : now;
  };
  return { A: of('A'), N: of('N') };
}

/** The seeds of your save: the ones you corrected by hand, else those of its standings. */
export function saveSeeds(p: SavePlayoffs, rows: Rows, teams: LeagueTeam[]): Seeds {
  const now = standingsSeeds(p, rows, teams);
  return p.auto || !p.seeds ? now : { A: p.seeds.A ?? now.A, N: p.seeds.N ?? now.N };
}

export const sameSeeds = (a: string[], b: string[]) => Array.from({ length: SEEDS }, (_, i) => (a[i] ?? '') === (b[i] ?? '')).every(Boolean);

/** Leagues where the seeds you have are not the ones of the standings, and you have not said to keep them. */
export function seedsBehind(p: SavePlayoffs, rows: Rows, teams: LeagueTeam[]): LeagueKey[] {
  const mine = saveSeeds(p, rows, teams), now = standingsSeeds(p, rows, teams);
  return LEAGUE_KEYS.filter((k) => !sameSeeds(mine[k], now[k]) && !(p.seen?.[k] && sameSeeds(p.seen[k], now[k])));
}

/** Your save's bracket. A typed score counts while the same two teams meet there and your games do not go further. */
export function saveBracket(p: SavePlayoffs, seeds: Record<LeagueKey, string[]>): Bracket {
  return buildBracket(seeds, (key, a, b, round) => {
    const v = p.series?.[key];
    const typed: [number, number] | undefined = !v ? undefined : v.a === a && v.b === b ? [v.x, v.y] : v.a === b && v.b === a ? [v.y, v.x] : undefined;
    const played = playedScore(gamesBetween(p, a, b), winsNeeded(round));
    return typed && typed[0] + typed[1] > played[0] + played[1] ? typed : played;
  });
}

export const allSeries = (b: Bracket) => [...b.rounds.A.flat(), ...b.rounds.N.flat(), b.final];

const pairIs = (s: { a?: string; b?: string }, x: string, y: string) => (s.a === x && s.b === y) || (s.a === y && s.b === x);

/** Your playoff games between teams that meet in this bracket: the others are kept, but do not count. */
export const countedGames = (b: Bracket, p: SavePlayoffs): PlayoffGame[] => {
  const list = allSeries(b);
  return (p.games ?? []).filter((g) => list.some((s) => pairIs(s, g.team, g.rival)));
};

/** Scores you noted, typed or game by game, for two teams that do not meet in this bracket. */
export function strayScores(b: Bracket, p: SavePlayoffs): { a: string; b: string; x: number; y: number }[] {
  const list = allSeries(b);
  const out = Object.entries(p.series ?? {}).filter(([key, v]) => !list.some((s) => s.key === key && pairIs(s, v.a, v.b))).map(([, v]) => v);
  const counted = countedGames(b, p);
  for (const g of p.games ?? []) {
    if (counted.includes(g) || out.some((v) => pairIs(v, g.team, g.rival))) continue;
    const games = gamesBetween(p, g.team, g.rival);
    const x = games.filter((r) => r.runs > r.rivalRuns).length;
    out.push({ a: g.team, b: g.rival, x, y: games.length - x });
  }
  return out;
}

/** The latest series with that team in it. */
export function seriesOfTeam(b: Bracket, team?: string): Series | undefined {
  if (!team) return undefined;
  return allSeries(b).filter((s) => s.a === team || s.b === team).sort((s, r) => r.round - s.round)[0];
}

/** The team with home-field advantage: the better seed, and the better record in the World Series (undefined when not known). */
export function homeField(s: Series, b: Bracket, rows: Record<string, [number, number]> | undefined): string | undefined {
  if (!s.a || !s.b) return undefined;
  if (s.round < 4) return b.seedOf[s.a] < b.seedOf[s.b] ? s.a : s.b;
  const [ra, rb] = [rows?.[s.a], rows?.[s.b]];
  if (!ra || !rb) return undefined;
  const order = byPct({ w: ra[0], l: ra[1] }, { w: rb[0], l: rb[1] });
  return order === 0 ? undefined : order < 0 ? s.a : s.b;
}

/* The real bracket ----------------------------------------------------------- */

/** [day, runs of a, runs of b, 1 if a is the home team] */
export type RealPlayoffGame = [string, number, number, number];
interface RealFile { season: number; seeds: Record<LeagueKey, string[]>; series: Record<string, RealPlayoffGame[]>; awards: Record<'mvpA' | 'mvpN' | 'cyA' | 'cyN' | 'ws', [day: string, name: string, team: string]> }
type LeagueAwards = { mvp?: Award; cy?: Award };
export interface RealBracket { bracket: Bracket; games: Record<string, RealPlayoffGame[]>; /** Awards already announced */ awards: Record<LeagueKey, LeagueAwards> & { ws?: Award } }

let realFile: RealFile | null = null;

/** The real playoffs up to the day of your save, like the rest of the real league; null before they start and from the second season on. */
export function useRealPlayoffs(season: number, day: string): RealBracket | null {
  const [file, setFile] = useState(realFile);
  const wanted = season === SEASON && day > SEASON_END;
  useEffect(() => {
    if (file || !wanted) return;
    let on = true;
    void import('./data/playoffs-2026.json').then((m) => {
      realFile = (m.default ?? m) as unknown as RealFile;
      if (on) setFile(realFile);
    });
    return () => { on = false; };
  }, [file, wanted]);
  if (!file || !wanted) return null;
  const games = Object.fromEntries(Object.entries(file.series).map(([k, list]) => [k, list.filter((g) => g[0] < day)]));
  const bracket = buildBracket(file.seeds, (key, _a, _b, round) => playedScore((games[key] ?? []).map((g) => ({ runs: g[1], rivalRuns: g[2] })), winsNeeded(round)));
  const award = (k: keyof RealFile['awards']): Award | undefined => { const x = file.awards[k]; return x && x[0] < day ? { name: x[1], team: x[2] } : undefined; };
  return { bracket, games, awards: { A: { mvp: award('mvpA'), cy: award('cyA') }, N: { mvp: award('mvpN'), cy: award('cyN') }, ws: award('ws') } };
}
