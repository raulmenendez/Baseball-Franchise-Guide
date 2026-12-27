/** Your season as it was after any number of games: its results, its record and the standings you had read by then. */
import { ownCalendar, isWhole } from './mySchedule';
import { myTeam, teamsOf, type LeagueTeam } from './league';
import { linesOfRows, playedBy, type WL } from './newsWords';
import { snapshots } from './progress';
import { byPct, gamesBehind, playoffPlaces } from './realLeague';
import { MIN_GAMES } from './headline';
import { won, type Result } from './gameSeries';
import type { Snapshot } from './saveStandings';
import { OPENING_DAY, addDays, gameKey, type Game, type Schedule } from './schedule';
import type { Franchise } from './types';

export interface SeasonView {
  f: Franchise;
  me: LeagueTeam;
  teams: LeagueTeam[];
  /** Your games of the season, oldest first */
  games: Game[];
  resultOf: (g: Game) => Result | null;
  /** Games behind you: played, or before today with no result noted */
  done: number;
  /** The place of a game in the list is its number in the season */
  whole: boolean;
  /** Every standings you have read, oldest first; the last ones count the results you noted since */
  tables: Snapshot[];
}

export const recordOfRow = ([w, l]: [number, number]): WL => ({ w, l });

/** `rows`: your standings today (see saveRows). */
export function seasonView(f: Franchise, s: Schedule, rows: Record<string, [number, number]> | undefined): SeasonView | undefined {
  const me = myTeam(f);
  if (!me) return undefined;
  const games = s[me.abbr] ?? [];
  const resultOf = (g: Game) => { const r = f.results?.[gameKey(g)]; return r && r[0] !== r[1] ? r : null; };
  const day = f.currentDate ?? OPENING_DAY;
  let done = 0;
  games.forEach((g, i) => { if (g.date < day || resultOf(g)) done = i + 1; });
  const tables = snapshots(f, '9999').map((x) => ({ date: x.date, rows: x.rows }));
  if (rows && f.saveStandings) {
    const noted = games.filter(resultOf).pop()?.date ?? '';
    const last = tables[tables.length - 1];
    // Old standings with only your results on top would compare you with teams that have not played since.
    if (last && noted > addDays(last.date, FRESH)) tables.push({ date: noted, rows: { [me.abbr]: rows[me.abbr] } });
    else if (last && rows[me.abbr] && last.rows[me.abbr]?.join() !== rows[me.abbr].join()) tables.push({ date: noted > last.date ? noted : last.date, rows });
  }
  return { f, me, teams: teamsOf(f), games, resultOf, done, whole: !ownCalendar(f) || isWhole(games), tables: tables.filter((x) => x.rows[me.abbr]) };
}

/** Days after which standings no longer say how things are. */
const FRESH = 10;

/** The standings read when you had played at most `n` games. */
export const tablesAt = (v: SeasonView, n: number): Snapshot[] =>
  v.tables.filter((x) => (v.whole ? playedBy(recordOfRow(x.rows[v.me.abbr])) <= n : n >= v.done || x.date <= (v.games[n]?.date ?? '9999')));

export interface Standing {
  date: string;
  inside: boolean;
  /** Inside: games over the team that would take your place. Outside: games to the last place */
  gap: number;
  /** Place in the league, by winning percentage */
  rank: number;
  /** First of its division */
  leader: boolean;
}

/** Your place in some standings, once the whole league is there and has played enough. */
export function standingIn(v: SeasonView, { date, rows }: Snapshot): Standing | undefined {
  const own = v.teams.filter((x) => x.league === v.me.league);
  if (!own.every((x) => rows[x.abbr] && playedBy(recordOfRow(rows[x.abbr])) >= MIN_GAMES)) return undefined;
  const list = linesOfRows(rows).filter((r) => own.some((x) => x.abbr === r.abbr)).sort(byPct);
  const places = playoffPlaces(list, v.teams, v.me.league);
  const mine = list.find((r) => r.abbr === v.me.abbr)!;
  const inside = !!places[mine.abbr], leader = places[mine.abbr] === 'div';
  const firstOut = list.find((r) => !places[r.abbr]);
  const lastIn = list.filter((r) => places[r.abbr] === 'wc').pop();
  const second = leader ? list.find((r) => r !== mine && own.find((x) => x.abbr === r.abbr)?.division === v.me.division) : undefined;
  // A division winner is in whatever its record: it has to lose its division too.
  const gap = inside ? Math.max(firstOut ? gamesBehind(mine, firstOut) : 0, second ? gamesBehind(mine, second) : 0) : lastIn ? gamesBehind(lastIn, mine) : 0;
  return { date, inside, gap: Math.max(0, gap), rank: list.indexOf(mine) + 1, leader };
}

/** Your place after `n` games, if you read the standings around then. */
export function standingAt(v: SeasonView, n: number): Standing | undefined {
  const last = tablesAt(v, n).pop();
  const game = v.games[n - 1];
  return last && game && last.date >= addDays(game.date, -FRESH) ? standingIn(v, last) : undefined;
}

export const addResult = (r: WL, x: Result): WL => (won(x) ? { w: r.w + 1, l: r.l } : { w: r.w, l: r.l + 1 });

/** Your record after `n` games: from your results when they are all there, and if not from the last standings read by then. */
export function recordAt(v: SeasonView, n: number): WL {
  const list = v.games.slice(0, n).map(v.resultOf);
  const sum = (all: (Result | null)[], from: WL) => all.reduce<WL>((r, x) => (x ? addResult(r, x) : r), from);
  const zero: WL = { w: 0, l: 0 };
  if (list.every(Boolean) && v.whole) return sum(list, zero);
  const table = tablesAt(v, n).pop();
  if (!table) return sum(list, zero);
  const base = recordOfRow(table.rows[v.me.abbr]);
  return v.whole ? sum(list.slice(playedBy(base)), base) : base;
}

/** The results in a row up to the game number `n`, oldest first: they stop at a game with no result noted. */
export function lastResults(v: SeasonView, n: number): { game: Game; result: Result }[] {
  const out: { game: Game; result: Result }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const result = v.resultOf(v.games[i]);
    if (!result) break;
    out.unshift({ game: v.games[i], result });
  }
  return out;
}
