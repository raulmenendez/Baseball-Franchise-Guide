import type { Franchise } from './types';
import { savedResult } from './gameday';
import { myTeam, teamsOf } from './league';
import type { WL } from './newsWords';
import { linesOf } from './playoffs';
import { byPct, gamesBehind } from './realLeague';
import { saveRows } from './saveStandings';
import { record, type Game } from './schedule';

export interface TeamLine {
  /** Missing until there is a game to count */
  record?: WL;
  /** Place in the division and games behind its leader: only when the standings of your save have all its teams */
  place?: number;
  behind?: number;
}

/** How your team is doing, for the header: the record of your standings or, without them, of the results you noted. */
export function teamLine(f: Franchise, games: Game[], rows = saveRows(f, games)): TeamLine {
  const me = myTeam(f);
  if (!me) return {};
  const mine = rows?.[me.abbr];
  const rec = mine ? { w: mine[0], l: mine[1] } : record(games, (g) => savedResult(f, g));
  if (!(rec.w + rec.l)) return {};
  const division = teamsOf(f).filter((x) => x.league === me.league && x.division === me.division).map((x) => x.abbr);
  if (!mine || !division.every((x) => rows![x])) return { record: rec };
  // In the order of the rows, which settles the ties.
  const table = linesOf(rows).filter((r) => division.includes(r.abbr)).sort(byPct);
  return { record: rec, place: table.findIndex((r) => r.abbr === me.abbr) + 1, behind: gamesBehind(table[0], rec) };
}
