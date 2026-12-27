import type { Franchise } from './types';
import { myTeam, teamsOf, type LeagueTeam } from './league';
import { byPct } from './realLeague';
import { isWhole, ownCalendar } from './mySchedule';
import { addDays, gameKey, realResult, type Game } from './schedule';

type Rows = Record<string, [number, number]>;

/**
 * Your league's W-L: the last standings read from a photo or typed, plus the results you noted since
 * (each of your games counts for you and for the rival). Undefined while there are no standings.
 */
export function saveRows(f: Franchise, myGames: Game[]): Rows | undefined {
  const snap = f.saveStandings;
  if (!snap || !Object.keys(snap.rows).length) return undefined;
  const me = myTeam(f);
  if (!me) return snap.rows;
  const rows: Rows = Object.fromEntries(Object.entries(snap.rows).map(([k, v]) => [k, [v[0], v[1]] as [number, number]]));
  const add = (rival: string, r: [number, number] | undefined, by: 1 | -1) => {
    if (!r || r[0] === r[1]) return;
    const won = r[0] > r[1];
    const bump = (abbr: string, i: 0 | 1) => { if (rows[abbr]) rows[abbr][i] = Math.max(0, rows[abbr][i] + by); };
    bump(me.abbr, won ? 0 : 1);
    bump(rival, won ? 1 : 0);
  };
  const counted = snap.counted;
  if (counted) {
    if (counted.team !== me.abbr) return rows;
    // The rows say exactly which results they hold: undo those that changed and add the new ones.
    for (const g of myGames) {
      const was = counted.results[gameKey(g)];
      const is = f.results?.[gameKey(g)];
      if (was && is && was[0] > was[1] === is[0] > is[1]) continue;
      add(g.rival, was, -1);
      add(g.rival, is, 1);
    }
    return rows;
  }
  // Which of your games the photo already holds: your W+L there is how many you had played
  // (a photo taken after that day's game already counts it). Without your row, go by its day.
  // With games missing in your calendar there is no counting them: by its day too.
  const mine = !ownCalendar(f) || isWhole(myGames) ? snap.rows[me.abbr] : undefined;
  const played = mine ? mine[0] + mine[1] : null;
  myGames.forEach((g, i) => {
    if (played !== null ? i < played : snap.date && g.date < snap.date) return;
    add(g.rival, f.results?.[gameKey(g)], 1);
  });
  return rows;
}

/* The order of level teams ----------------------------------------------------- */

const pct = ([w, l]: [number, number]) => (w + l ? w / (w + l) : 0);
const tableOf = (rows: Rows, teams: LeagueTeam[], league: string) =>
  Object.entries(rows).filter(([abbr]) => teams.some((x) => x.abbr === abbr && x.league === league)).map(([abbr, [w, l]]) => ({ abbr, w, l })).sort(byPct);

/** Teams of the same league with the same W-L as this one, itself included, in the order of the table. */
export function tiedWith(rows: Rows, teams: LeagueTeam[], abbr: string): { abbrs: string[]; first: number } {
  const league = teams.find((x) => x.abbr === abbr)?.league;
  const mine = rows[abbr];
  if (!league || !mine) return { abbrs: [], first: 0 };
  const table = tableOf(rows, teams, league);
  const level = table.filter((x) => x.w === mine[0] && x.l === mine[1]);
  return { abbrs: level.map((x) => x.abbr), first: table.indexOf(level[0]) + 1 };
}

/**
 * Joins the lists read from several photos (each from top to bottom) into as few as possible: two photos
 * of the same table share teams, or one starts where the other ends. A list is cut where the win % goes
 * up, because another table starts there (a photo by divisions).
 */
function joinLists(lists: string[][], rows: Rows): string[][] {
  const at = (abbr: string) => pct(rows[abbr]);
  const last = (run: string[]) => run[run.length - 1];
  const runs: string[][] = [];
  for (const list of lists) {
    let run: string[] = [];
    for (const abbr of list) {
      if (run.length && at(abbr) > at(last(run))) { runs.push(run); run = []; }
      run.push(abbr);
    }
    if (run.length) runs.push(run);
  }
  runs.sort((a, b) => at(b[0]) - at(a[0]) || at(last(b)) - at(last(a)));
  const out: string[][] = [];
  for (const run of runs) {
    const into = out.find((o) => run.some((x) => o.includes(x)) || at(last(o)) >= at(run[0]));
    if (!into) { out.push([...run]); continue; }
    // Each new team goes right after the one above it in its photo (or before the first one they share).
    let i = into.indexOf(run.find((x) => into.includes(x)) ?? '');
    if (i < 0) i = into.length;
    for (const x of run) {
      const known = into.indexOf(x);
      if (known < 0) into.splice(i++, 0, x); else i = known + 1;
    }
  }
  return out;
}

/**
 * The rows in the order of the table, with the level teams as in these lists (each from top to bottom: a
 * photo of the table, or the order you set). Teams in no list keep the order they had.
 */
export function placed(rows: Rows, teams: LeagueTeam[], lists: string[][] = []): Rows {
  const out: Rows = {};
  for (const league of new Set(teams.map((x) => x.league))) {
    const order = tableOf(rows, teams, league).map((x) => x.abbr);
    for (const list of joinLists(lists.map((l) => l.filter((x) => order.includes(x))), rows)) {
      // Within each group of level teams, those in the list take the places they had among them, in its order.
      const groups = new Map<string, string[]>();
      for (const x of list) groups.set(rows[x].join('-'), [...(groups.get(rows[x].join('-')) ?? []), x]);
      for (const group of groups.values()) {
        const spots = group.map((x) => order.indexOf(x)).sort((a, b) => a - b);
        group.forEach((x, i) => { order[spots[i]] = x; });
      }
    }
    for (const x of order) out[x] = rows[x];
  }
  return { ...out, ...rows };
}

/** Days between two standings to compare them. */
const WEEK = 5;
export type Snapshot = { date: string; rows: Rows };

/** The standings of the season before new ones, of this day, take their place: the ones there were join the older ones. */
export function olderStandings(f: Franchise, date: string): Snapshot[] | undefined {
  const snap = f.saveStandings;
  // Read twice on the same day, only the last ones count.
  const list = [...(snap?.before ?? []), ...(snap?.date ? [{ date: snap.date, rows: snap.rows }] : [])].filter((x) => x.date !== date);
  const byDay = new Map(list.map((x) => [x.date, x]));
  return byDay.size ? [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)) : undefined;
}

/** Your standings of about a week before the last ones, if you had noted them. */
export function weekBefore(f: Franchise): Snapshot | undefined {
  const { date, before } = f.saveStandings ?? {};
  return date && before ? before.filter((x) => x.date <= addDays(date, -WEEK)).pop() : undefined;
}

/** Replaces your league's W-L with these rows, as they stand now (they already count every result you noted). `lists`: order of the level teams, see `placed`. */
export function withRows(f: Franchise, rows: Rows, lists: string[][] = []): Franchise {
  if (!Object.keys(rows).length) return { ...f, saveStandings: undefined };
  const me = myTeam(f);
  return { ...f, saveStandings: { date: f.currentDate ?? '', rows: placed(rows, teamsOf(f), lists), before: olderStandings(f, f.currentDate ?? ''), ...(me ? { counted: { team: me.abbr, results: { ...(f.results ?? {}) } } } : {}) } };
}

export interface RealCompare {
  /** Real W-L after the same number of games (or all real games played, if fewer). */
  real: { w: number; l: number };
  /** Real life has fewer games than your save: the ± is scaled to your games. */
  partial: boolean;
  /** Your wins above (+) or below (−) the real team's. */
  diff: number;
}

/** A team of your league next to the same team in real life, after the same number of games. */
export function compareWithReal([w, l]: [number, number], realGames: Game[] | undefined): RealCompare | null {
  const n = w + l;
  const played = (realGames ?? []).map(realResult).filter((r): r is [number, number] => !!r).slice(0, n);
  if (!played.length) return null;
  const rw = played.filter(([a, b]) => a > b).length;
  const partial = played.length < n;
  return { real: { w: rw, l: played.length - rw }, partial, diff: partial ? Math.round(w - (rw / played.length) * n) : w - rw };
}
