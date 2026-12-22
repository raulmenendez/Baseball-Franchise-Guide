import type { Franchise } from './types';
import { myTeam } from './league';
import { gameKey, type Game } from './schedule';

/**
 * Your league's W-L: the last standings read from a photo, plus the results you noted since
 * that day (each of your games counts for you and for the rival). Games before the photo's day
 * are already in it. Undefined while no photo was read.
 */
export function saveRows(f: Franchise, myGames: Game[]): Record<string, [number, number]> | undefined {
  const snap = f.saveStandings;
  if (!snap || !Object.keys(snap.rows).length) return undefined;
  const me = myTeam(f);
  if (!me) return snap.rows;
  const rows: Record<string, [number, number]> = Object.fromEntries(Object.entries(snap.rows).map(([k, v]) => [k, [v[0], v[1]] as [number, number]]));
  for (const g of myGames) {
    if (snap.date && g.date < snap.date) continue;
    const r = f.results?.[gameKey(g)];
    if (!r || r[0] === r[1]) continue;
    const won = r[0] > r[1];
    if (rows[me.abbr]) rows[me.abbr][won ? 0 : 1]++;
    if (rows[g.rival]) rows[g.rival][won ? 1 : 0]++;
  }
  return rows;
}
