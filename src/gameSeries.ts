/** Baseball is played in series: the games in a row against the same rival at the same ballpark. */
import { addDays, type Game } from './schedule';

export type Result = [number, number];
export type ResultOf = (g: Game) => Result | null | undefined;

export interface GameSeries {
  /** Oldest first */
  games: Game[];
  rival: string;
  away: boolean;
  /** All its games are there: a calendar you upload may lack the days before or after them. */
  sure: boolean;
}

/** Days from one game to the next inside a series: more than a day off or a postponed game is another visit. */
const MAX_GAP = 3;

export const won = (r: Result) => r[0] > r[1];

/** Your games as series, oldest first. `whole`: no game of the season is missing in the list. */
export function splitSeries(games: Game[], whole: boolean): GameSeries[] {
  const out: GameSeries[] = [];
  games.forEach((g, i) => {
    const last = games[i - 1];
    const cur = out[out.length - 1];
    if (last && cur.rival === g.rival && cur.away === g.away && g.date <= addDays(last.date, MAX_GAP)) cur.games.push(g);
    else out.push({ games: [g], rival: g.rival, away: g.away, sure: true });
  });
  if (!whole) {
    // Next to a hole of the calendar there may be more games of the same series.
    out.forEach((s, i) => {
      const [before, after] = [out[i - 1]?.games.slice(-1)[0], out[i + 1]?.games[0]];
      const [first, last] = [s.games[0], s.games[s.games.length - 1]];
      s.sure = !!before && !!after && before.date >= addDays(first.date, -MAX_GAP) && after.date <= addDays(last.date, MAX_GAP);
    });
  }
  return out;
}

/** Wins that take a series of n games. */
export const needed = (n: number) => Math.floor(n / 2) + 1;

/** Games won and lost in a list, and whether every one has its result. */
export function tally(games: Game[], resultOf: ResultOf): { w: number; l: number; known: boolean } {
  const results = games.map(resultOf);
  const w = results.filter((r) => r && won(r)).length;
  const l = results.filter((r) => r && !won(r)).length;
  return { w, l, known: w + l === games.length };
}

/** A finished series: games won and lost. A single game is no series. */
export interface DoneSeries { series: GameSeries; w: number; l: number }

/** The last finished series in a row whose results are all known, oldest first. */
export function lastSeries(list: GameSeries[], resultOf: ResultOf): DoneSeries[] {
  const out: DoneSeries[] = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const series = list[i];
    const { w, l, known } = tally(series.games, resultOf);
    if (!known || !series.sure) break;
    if (series.games.length > 1) out.unshift({ series, w, l });
  }
  return out;
}

export type Outcome = 'won' | 'lost' | 'split';
export const outcomeOf = ({ w, l }: { w: number; l: number }): Outcome => (w > l ? 'won' : l > w ? 'lost' : 'split');

/** How the last series went, and how many in a row went that way. */
export function seriesRun(list: DoneSeries[]): { outcome: Outcome; n: number } | undefined {
  const last = list[list.length - 1];
  if (!last) return undefined;
  const outcome = outcomeOf(last);
  let n = 1;
  while (n < list.length && outcomeOf(list[list.length - 1 - n]) === outcome) n++;
  return { outcome, n };
}
