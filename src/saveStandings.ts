import type { Franchise } from './types';
import { myTeam } from './league';
import { gameKey, realResult, type Game } from './schedule';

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
  const mine = snap.rows[me.abbr];
  const played = mine ? mine[0] + mine[1] : null;
  myGames.forEach((g, i) => {
    if (played !== null ? i < played : snap.date && g.date < snap.date) return;
    add(g.rival, f.results?.[gameKey(g)], 1);
  });
  return rows;
}

/** Replaces your league's W-L with these rows, as they stand now (they already count every result you noted). */
export function withRows(f: Franchise, rows: Rows): Franchise {
  if (!Object.keys(rows).length) return { ...f, saveStandings: undefined };
  const me = myTeam(f);
  return { ...f, saveStandings: { date: f.currentDate ?? '', rows, ...(me ? { counted: { team: me.abbr, results: { ...(f.results ?? {}) } } } : {}) } };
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
