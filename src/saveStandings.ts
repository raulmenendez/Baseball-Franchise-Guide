import type { Franchise } from './types';
import { myTeam } from './league';
import { gameKey, type Game } from './schedule';

/**
 * Your league's W-L: the last standings read from a photo, plus the results you noted since
 * the photo (each of your games counts for you and for the rival). Undefined while no photo was read.
 */
export function saveRows(f: Franchise, myGames: Game[]): Record<string, [number, number]> | undefined {
  const snap = f.saveStandings;
  if (!snap || !Object.keys(snap.rows).length) return undefined;
  const me = myTeam(f);
  if (!me) return snap.rows;
  const rows: Record<string, [number, number]> = Object.fromEntries(Object.entries(snap.rows).map(([k, v]) => [k, [v[0], v[1]] as [number, number]]));
  // Which of your games the photo already holds: your W+L there is how many you had played
  // (a photo taken after that day's game already counts it). Without your row, go by its day.
  const mine = snap.rows[me.abbr];
  const played = mine ? mine[0] + mine[1] : null;
  myGames.forEach((g, i) => {
    if (played !== null ? i < played : snap.date && g.date < snap.date) return;
    const r = f.results?.[gameKey(g)];
    if (!r || r[0] === r[1]) return;
    const won = r[0] > r[1];
    if (rows[me.abbr]) rows[me.abbr][won ? 0 : 1]++;
    if (rows[g.rival]) rows[g.rival][won ? 1 : 0]++;
  });
  return rows;
}
