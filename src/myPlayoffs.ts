import type { Franchise } from './types';
import { myTeam, teamsOf } from './league';
import {
  SEEDS, allSeries, countedGames, gamesBetween, homeField, homePattern, leagueName, nextGameDay, playoffsEnd, playoffsOf, playoffsStart, saveBracket, saveSeeds, seriesOfTeam,
  type Bracket, type Series,
} from './playoffs';
import { isWhole, ownCalendar } from './mySchedule';
import { OPENING_DAY, addDays, gameKey, type Game } from './schedule';
import type { LeagueKey } from './types';
import { t } from './i18n';

/** A game of your playoffs: which one of its series it is and how the series was before it, yours first. */
export interface PlayoffSpot {
  series: Series; n: number; before: [number, number];
  /** A later game than the next one: nobody knows how the series will be, or whether it will be played (maybe). */
  ahead?: 'sure' | 'maybe';
}

/** A game still to come of your current series: a proposed day, not noted yet. */
export interface UpcomingGame {
  n: number;
  date: string;
  /** Not until the rival is known. */
  game?: Game;
  /** It is played whatever happens in the ones before; otherwise only if the series gets there. */
  sure: boolean;
}

/** Where your team is in its playoffs, as in the basketball app. */
export interface PlayoffRun {
  /**
   * unknown: the standings do not say who plays whom yet · missed: out of the playoffs ·
   * playing: a series going on · waiting: for your next rival · out: eliminated · champion.
   */
  stage: 'unknown' | 'missed' | 'playing' | 'waiting' | 'out' | 'champion';
  league: LeagueKey;
  /** Your series by round (index 0 = wild cards), up to the current one; none in the first round when you rest in it. */
  path: (Series | undefined)[];
  /** The current series, or the last one you played. */
  series?: Series;
  rival?: string;
  /** Games won in it, yours first. */
  score: [number, number];
  /** Series still going on whose winner will be your next rival (or lead to it). */
  feeders: Series[];
}

/** Your team's playoffs as games, for the Agenda and Game Day: the ones you noted in the bracket and the next one. */
export interface MyPlayoffs {
  bracket: Bracket;
  run: PlayoffRun;
  /** Whether you are at home in each game of a series of yours, by the format (undefined when it is not known). */
  homeIn: (s: Series) => (boolean | undefined)[];
  games: Game[];
  spots: Record<string, PlayoffSpot>;
  results: Record<string, [number, number]>;
  /** Your next game, while your series is on. */
  next?: Game;
  /** The games still to come of your current series, `next` included; also while you wait for your rival. */
  upcoming: UpcomingGame[];
  /** W-L of a team in these playoffs, every round added up. */
  recordOf: (abbr: string) => [number, number];
}

type Rows = Parameters<typeof saveSeeds>[1];

/** W-L of a team in this bracket, every round added up. */
export function playoffRecord(b: Bracket, abbr: string): [number, number] {
  const total: [number, number] = [0, 0];
  for (const s of allSeries(b)) {
    if (s.a !== abbr && s.b !== abbr) continue;
    const mine = s.a === abbr;
    total[0] += mine ? s.x : s.y;
    total[1] += mine ? s.y : s.x;
  }
  return total;
}

const placeOf = (s: Series) => Number(s.key[2]);

/** Series going on that decide the teams of this one. */
export function feedersOf(s: Series, b: Bracket): Series[] {
  if (s.round === 1) return [];
  const from = s.round === 4 ? [b.rounds.A[2][0], b.rounds.N[2][0]] : s.round === 3 ? b.rounds[s.league!][1] : [b.rounds[s.league!][0][placeOf(s)]];
  return from.flatMap((x) => (x.winner ? [] : x.a && x.b ? [x] : feedersOf(x, b)));
}

/** The series the winner of this one goes to. */
export const seriesAfter = (s: Series, b: Bracket): Series | undefined =>
  s.round === 4 ? undefined : s.round === 3 ? b.final : b.rounds[s.league!][s.round][s.round === 1 ? placeOf(s) : 0];

/** The games left of a series from its next one on: a day after another, or two when they travel. */
function gamesToCome(s: Series, first: string, home: (boolean | undefined)[], rival: string | undefined, season: number): UpcomingGame[] {
  const list: UpcomingGame[] = [];
  const hosts = homePattern(s.round);
  let date = first;
  for (let i = s.x + s.y; i < home.length && (!list.length || date <= playoffsEnd(season)); i++) {
    list.push({ n: i + 1, date, game: rival ? { date, rival, away: home[i] === false, runs: null, rivalRuns: null, n: 1 } : undefined, sure: i < s.need + Math.min(s.x, s.y) });
    date = addDays(date, hosts[i + 1] === hosts[i] ? 1 : 2);
  }
  return list;
}

export function playoffRun(b: Bracket, me: string, league: LeagueKey, seeds: string[]): PlayoffRun {
  const s = seriesOfTeam(b, me);
  const base = { league, path: [], score: [0, 0] as [number, number], feeders: [] };
  if (!s) return { ...base, stage: seeds.filter(Boolean).length < SEEDS ? 'unknown' : 'missed' };
  const path = [1, 2, 3, 4].map((round) => allSeries(b).find((x) => x.round === round && (x.a === me || x.b === me)));
  const rival = s.a === me ? s.b : s.a;
  if (!rival) return { ...base, path, series: s, stage: 'waiting', feeders: feedersOf(s, b) };
  const shared = { ...base, path, series: s, rival, score: (s.a === me ? [s.x, s.y] : [s.y, s.x]) as [number, number] };
  if (s.winner) return { ...shared, stage: s.winner === me ? 'champion' : 'out' };
  const after = seriesAfter(s, b);
  return { ...shared, stage: 'playing', feeders: after ? feedersOf(after, b).filter((x) => x.key !== s.key) : [] };
}

/**
 * The regular season is over for your team: the day of the save is in the playoffs, or your last game before them has its result.
 * While you are still uploading your calendar, its last game is only the last one uploaded.
 */
export function inPostseason(f: Franchise, games: Game[]): boolean {
  const day = f.currentDate ?? OPENING_DAY;
  if (day >= playoffsStart(f.season)) return true;
  if (ownCalendar(f) && !isWhole(games)) return false;
  const last = games[games.length - 1];
  return !!last && last.date <= day && !!f.results?.[gameKey(last)];
}

/** Null until the playoffs begin in your save. `season`: your games of the regular season. */
export function myPlayoffs(f: Franchise, rows: Rows, season: Game[]): MyPlayoffs | null {
  const team = myTeam(f);
  const me = team?.abbr;
  if (!me || !inPostseason(f, season)) return null;
  const saved = playoffsOf(f);
  const seeds = saveSeeds(saved, rows, teamsOf(f));
  const bracket = saveBracket(saved, seeds);
  const league: LeagueKey = team.league === leagueName('N') ? 'N' : 'A';
  const homeIn = (s: Series) => {
    const host = homeField(s, bracket, rows);
    return homePattern(s.round).map((x) => (host === undefined ? undefined : x === (host === me)));
  };
  const out: MyPlayoffs = { bracket, run: playoffRun(bracket, me, league, seeds[league]), homeIn, games: [], spots: {}, results: {}, upcoming: [], recordOf: (abbr) => playoffRecord(bracket, abbr) };
  const add = (game: Game, spot: PlayoffSpot) => { out.games.push(game); out.spots[gameKey(game)] = spot; };
  const counted = { ...saved, games: countedGames(bracket, saved) };
  const { stage, series } = out.run;
  // The days of the next round, before its rival is known
  if (stage === 'waiting') out.upcoming = gamesToCome(series!, nextGameDay(counted, f.season, me, '', series!.round, f.currentDate), homePattern(series!.round).map(() => undefined), undefined, f.season);
  const mine = allSeries(bracket).filter((s) => s.a && s.b && (s.a === me || s.b === me)).sort((a, b) => a.round - b.round);
  for (const s of mine) {
    const rival = s.a === me ? s.b! : s.a!;
    const before: [number, number] = [0, 0];
    for (const g of gamesBetween(saved, me, rival)) {
      const game: Game = { date: g.date, rival, away: g.away, runs: null, rivalRuns: null, n: 1 };
      add(game, { series: s, n: before[0] + before[1] + 1, before: [...before] });
      out.results[gameKey(game)] = [g.runs, g.rivalRuns];
      before[g.runs > g.rivalRuns ? 0 : 1]++;
    }
    if (s.winner) continue;
    // Not from the games: the score of the series may be typed.
    const score: [number, number] = s.a === me ? [s.x, s.y] : [s.y, s.x];
    out.upcoming = gamesToCome(s, nextGameDay(counted, f.season, me, rival, s.round, f.currentDate), homeIn(s), rival, f.season);
    out.next = out.upcoming[0]?.game;
    if (out.next) add(out.next, { series: s, n: out.upcoming[0].n, before: score });
  }
  return out;
}

/** The story of a playoff game, from how its series stands. `short`: on the header of the game, where the teams are named right under it. */
export function playoffHeadline({ me, them, spot, result, away, short }: { me: string; them: string; spot: PlayoffSpot; result: [number, number] | null; away: boolean; short?: boolean }): string {
  const need = spot.series.need;
  const last = spot.series.round === 4;
  const [w, l] = spot.before;
  if (spot.ahead) return spot.ahead === 'maybe' ? t('Partido {n}, si hace falta', { n: spot.n }) : t('Partido {n} de la serie', { n: spot.n });
  if (result) {
    const win = result[0] > result[1];
    const [a, b] = win ? [w + 1, l] : [w, l + 1];
    if (a >= need) return last ? t('Los {me}, campeones', { me }) : t('Los {me} pasan de ronda', { me });
    if (b >= need) return last ? t('Los {me} pierden la final', { me }) : t('Los {me}, eliminados', { me });
    return win ? t('Los {me} dejan la serie {a}-{b}', { me, a, b }) : t('Los {me} caen y la serie va {a}-{b}', { me, a, b });
  }
  const say = (long: string, brief: string) => t(short ? brief : long, { me, them, w, l });
  if (w === need - 1 && l === need - 1) return say('Los {me} y los {them} se lo juegan todo a un partido', 'Todo se decide en un partido');
  if (w === need - 1) return last ? say('Los {me}, a una victoria del título', 'A una victoria del título') : say('Los {me}, a una victoria de eliminar a los {them}', 'A una victoria de pasar de ronda');
  if (l === need - 1) return say('Los {me} ganan o se van a casa ante los {them}', 'Ganar o despedirse');
  if (w + l === 0) return last ? say('Los {me} y los {them} se juegan el título', 'El título, en juego') : away ? say('Los {me} abren la serie en el campo de los {them}', 'La serie empieza fuera de casa') : say('Los {me} abren la serie en casa ante los {them}', 'La serie empieza en casa');
  if (w === l) return say('Los {me} y los {them}, empatados {w}-{l}', 'La serie, empatada {w}-{l}');
  return w > l ? say('Los {me} mandan {w}-{l} ante los {them}', 'Los {me} mandan {w}-{l}') : say('Los {me} van por detrás ({w}-{l}) ante los {them}', 'Los {me} pierden {w}-{l}');
}
