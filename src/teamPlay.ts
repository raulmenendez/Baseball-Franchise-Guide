/** How your team plays in your save: what goes with your wins and your losses, and what to try (Agenda → Tu juego). As in the Hockey app. */
import { splitSeries } from './gameSeries';
import { myTeam, teamByAbbr } from './league';
import { isWhole } from './mySchedule';
import { playerOf } from './players';
import { lineupKey } from './realLineups';
import { addDays, gameKey, type Game } from './schedule';
import type { Franchise, Hand } from './types';

export interface WL { w: number; l: number }
export interface PlayedGame {
  date: string; score: [number, number];
  /** Missing when the game is not in your calendar */
  away?: boolean;
  /** First game of a series of two or more; missing when the series is not sure */
  opener?: boolean;
  /** You have played every day for a week, this one included */
  tired?: boolean;
  /** Against a team of your division */
  division?: boolean;
  /** Hand of the rival starter, only when you noted him */
  hand?: Hand;
}

/** The regular season games with a result in your save, oldest first. `games`: the calendar of your team. */
export function playedGames(f: Franchise, games: Game[]): PlayedGame[] {
  const me = myTeam(f);
  const byKey = new Map(games.map((g) => [gameKey(g), g]));
  const days = new Set(games.map((g) => g.date));
  const openers = new Map(splitSeries(games, isWhole(games)).filter((s) => s.sure && s.games.length > 1).flatMap((s) => s.games.map((g, i): [string, boolean] => [gameKey(g), i === 0])));
  return Object.entries(f.results ?? {})
    .filter(([, r]) => r[0] !== r[1])
    .map(([key, score]): PlayedGame => {
      const [date, g] = [key.slice(0, 10), byKey.get(key)];
      if (!g) return { date, score };
      const rival = teamByAbbr(f, g.rival);
      const pitcher = f.starters?.[lineupKey(g)]?.theirs;
      return {
        date, score, away: g.away, opener: openers.get(key), tired: [1, 2, 3, 4, 5, 6].every((n) => days.has(addDays(date, -n))),
        division: me && rival ? rival.league === me.league && rival.division === me.division : undefined,
        // A pitcher who is not in your save has no known hand.
        hand: pitcher && !pitcher.startsWith('guest:') ? playerOf(f.players, pitcher, 'SP')?.throws : undefined,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function recordOf(list: PlayedGame[]): WL {
  const w = list.filter((g) => g.score[0] > g.score[1]).length;
  return { w, l: list.length - w };
}
const played = (r: WL) => r.w + r.l;
const pct = (r: WL) => r.w / played(r);

export type AdviceId = 'venue' | 'close' | 'opener' | 'rest' | 'division' | 'hand';
export interface PlayAdvice {
  id: AdviceId;
  /** The first group is the one that usually does better; `reversed` when yours is the other way round */
  groups: [WL, WL];
  reversed: boolean;
}

/** Fewer games than this on one side say nothing. */
const MIN_GROUP = 4;
/** How far apart both groups must be for the games they have: with few games, only a big gap counts. */
const MIN_WEIGHT = 1.2;
const SHOWN = 3;

/** What separates your good games from the bad ones, the clearest first. */
export function playAdvice(list: PlayedGame[]): PlayAdvice[] {
  const out: (PlayAdvice & { weight: number })[] = [];
  /** `side`: whether a game goes in the first group; undefined = in neither. `both`: worth telling also when it is the other way round. */
  const add = (id: AdviceId, side: (g: PlayedGame) => boolean | undefined, both = false) => {
    const groups: [WL, WL] = [recordOf(list.filter((g) => side(g) === true)), recordOf(list.filter((g) => side(g) === false))];
    const [n, m] = groups.map(played);
    if (Math.min(n, m) < MIN_GROUP) return;
    const gap = pct(groups[0]) - pct(groups[1]);
    const weight = Math.abs(gap) / Math.sqrt(0.25 * (1 / n + 1 / m));
    if (weight < MIN_WEIGHT || (gap < 0 && !both)) return;
    out.push({ id, groups, reversed: gap < 0, weight });
  };
  const not = (x: boolean | undefined) => (x === undefined ? undefined : !x);
  add('venue', (g) => not(g.away), true);
  add('close', (g) => Math.abs(g.score[0] - g.score[1]) > 1);
  add('opener', (g) => not(g.opener), true);
  add('rest', (g) => not(g.tired));
  add('division', (g) => not(g.division));
  add('hand', (g) => (g.hand === 'R' || g.hand === 'L' ? g.hand === 'R' : undefined), true);
  return out.sort((a, b) => b.weight - a.weight).slice(0, SHOWN).map(({ weight: _weight, ...x }) => x);
}
