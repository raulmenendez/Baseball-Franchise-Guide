/** Results of the other teams in your save, read from «MLB Games». */
import type { DayGames } from './gamesScreen';
import type { Fixture } from './realLeague';
import { OPENING_DAY, SEASON, addDays, gameKey, type Schedule } from './schedule';
import type { Franchise } from './types';

/** Key of a game of the league: its day, the visitor, the home team and which of the two it is in a doubleheader. */
export const leagueKey = (g: Fixture) => `${g.date}-${g.away}-${g.home}-${g.n}`;

/** The visitor's runs first. */
export const leagueResult = (f: Franchise, g: Fixture): [number, number] | undefined => f.leagueResults?.[leagueKey(g)];

/** Results of the league noted for a season, by day. */
export function leagueGames(f: Franchise): Fixture[] {
  return Object.keys(f.leagueResults ?? {}).map((k) => {
    const [away, home, n] = k.slice(11).split('-');
    return { date: k.slice(0, 10), away, home, n: Number(n) || 1 };
  });
}

/** A result to review: teams '' and runs '' when they were not read. */
export interface LeagueRow extends Fixture { id: string; runs: [string, string]; include: boolean; /** Not read clearly, or not a game of that day in the calendar */ check: boolean }

/** The day of a photo: the one of its title or, without it, the day near yours with those games. */
function dayOf(read: DayGames, s: Schedule, f: Franchise): { date: string; sure: boolean } {
  const year = f.season || SEASON;
  if (read.month && read.day) return { date: `${year}-${String(read.month).padStart(2, '0')}-${String(read.day).padStart(2, '0')}`, sure: true };
  const today = f.currentDate ?? OPENING_DAY;
  const fits = (d: string) => read.games.filter((g) => g.home && s[g.home]?.some((x) => x.date === d && !x.away && x.rival === g.away)).length;
  const near = [0, -1, 1, -2, 2, -3, 3].map((n) => addDays(today, n)).map((d) => ({ d, n: fits(d) })).sort((a, b) => b.n - a.n)[0];
  return near.n > read.games.length / 2 ? { date: near.d, sure: true } : { date: today, sure: false };
}

/** What a photo of the games of a day says, ready to review: yours is known by its team. */
export function leagueRows(read: DayGames, s: Schedule, f: Franchise): LeagueRow[] {
  const { date, sure } = dayOf(read, s, f);
  const seen = new Map<string, number>();
  return read.games.map((g, i) => {
    const pair = `${g.away}-${g.home}`;
    const n = (seen.get(pair) ?? 0) + 1;
    seen.set(pair, n);
    // From the second season on the calendar only has your games.
    const known = !(s[g.away ?? ''] || s[g.home ?? '']) || !!s[g.home ?? '']?.some((x) => x.date === date && !x.away && x.rival === g.away && x.n === n);
    const check = !g.sure || !sure || !known;
    return { id: g.away && g.home ? `${pair}-${n}` : `${date}-${i}-${g.away ?? ''}-${g.home ?? ''}`, date, away: g.away ?? '', home: g.home ?? '', n, runs: [String(g.runs[0] ?? ''), String(g.runs[1] ?? '')], include: !!g.away && !!g.home && !check, check };
  });
}

/** Two photos of the same day share games when you scroll: each one from the reading that was clearer. */
export function mergeRows(prev: LeagueRow[], next: LeagueRow[]): LeagueRow[] {
  const same = (a: LeagueRow, b: LeagueRow) => a.date === b.date && (a.id === b.id || (a.check !== b.check && [a.away, a.home].filter(Boolean).some((x) => x === b.away || x === b.home) && (!a.away || !a.home || !b.away || !b.home)));
  const out = prev.map((x) => {
    const again = next.find((r) => same(r, x));
    if (!again || !x.check) return x;
    // The same doubtful runs twice are no longer in doubt.
    return again.check && runsOf(x)?.join() === runsOf(again)?.join() && runsOf(x) ? { ...x, check: false, include: true } : again.check ? x : again;
  });
  return [...out, ...next.filter((r) => !prev.some((x) => same(r, x)))];
}

/** The runs of a row, unless it is not a result: a number missing, or a draw. */
export function runsOf(r: LeagueRow): [number, number] | undefined {
  if (!r.away || !r.home || r.away === r.home || !r.runs.every((x) => /^\d{1,2}$/.test(x))) return undefined;
  const [a, b] = r.runs.map(Number);
  return a === b ? undefined : [a, b];
}

/** Notes the results: your game goes with your results, the others with the ones of the league. */
export function noteLeague(f: Franchise, rows: LeagueRow[], me: string | undefined): Franchise {
  const mine: Record<string, [number, number]> = {};
  const others: Record<string, [number, number]> = {};
  for (const r of rows) {
    const runs = runsOf(r);
    if (!runs || !r.include) continue;
    if (me && (r.away === me || r.home === me)) {
      const away = r.away === me;
      mine[gameKey({ date: r.date, rival: away ? r.home : r.away, away, n: r.n, runs: null, rivalRuns: null })] = away ? runs : [runs[1], runs[0]];
    } else others[leagueKey(r)] = runs;
  }
  return {
    ...f,
    ...(Object.keys(mine).length ? { results: { ...f.results, ...mine } } : {}),
    ...(Object.keys(others).length ? { leagueResults: { ...f.leagueResults, ...others } } : {}),
  };
}
