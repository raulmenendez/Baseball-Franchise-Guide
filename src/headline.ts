import { t } from './i18n';
import { needed } from './gameSeries';
import type { Game } from './schedule';
import type { Player } from './types';

/** The story of a game in one line, as in the basketball app. */
interface HeadlineInput {
  /** Team names as shown («Blue Jays») */
  me: string;
  them: string;
  game: Game;
  /** Your result, once noted */
  result: [number, number] | null;
  /** Your games of the season before this one, oldest first, with your results */
  before: { game: Game; result: [number, number] | null }[];
  /** It closes the series between both teams */
  last: boolean;
  /** Starting pitchers */
  mySp?: Player;
  theirSp?: Player;
  /** Places in your standings; left out while a division is half empty or the season is young */
  mine?: Standing;
  theirs?: Standing;
  /** What makes the game special (see src/special.ts) */
  special?: { headline?: string; strong: boolean };
  /** The series up to this game: games won and lost, how many it has and how many are left after this one; left out when something of it is not known */
  series?: { w: number; l: number; n: number; left: number };
}
export interface Standing { league: string; division: string; rank: number }

/** Games a team needs before its place means something. */
export const MIN_GAMES = 10;

const won = (r: [number, number]) => r[0] > r[1];

/** Results in a row up to the last game (0 when it has no result noted). */
export function streakOf(list: HeadlineInput['before']): { won: boolean; n: number } {
  const last = list[list.length - 1]?.result;
  if (!last) return { won: false, n: 0 };
  let n = 0;
  for (let i = list.length - 1; i >= 0 && list[i].result && won(list[i].result!) === won(last); i--) n++;
  return { won: won(last), n };
}

/** Wins in the series so far, when you have won every game of it (0 otherwise). */
function sweepSoFar({ game, before }: HeadlineInput): number {
  let n = 0;
  for (let i = before.length - 1; i >= 0 && before[i].game.rival === game.rival && before[i].game.away === game.away; i--) {
    const r = before[i].result;
    if (!r || !won(r)) return 0;
    n++;
  }
  return n;
}

const surname = (p: Player) => p.name.split(' ').slice(1).join(' ') || p.name;

/** A game already played: who won, where, and the run it leaves. */
function playedHeadline(x: HeadlineInput): string {
  const { me, them, game, before, last } = x;
  const run = streakOf(before);
  const win = won(x.result!);
  if (win && last && sweepSoFar(x) >= 2) return t('Los {me} barren a los {them}', { me, them });
  const taken = x.series && x.series.n > 1 && (win ? x.series.w : x.series.l) + 1 === needed(x.series.n);
  if (taken && (win ? x.series!.l : x.series!.w)) return win ? t('Los {me} se llevan la serie ante los {them}', { me, them }) : t('Los {me} pierden la serie ante los {them}', { me, them });
  if (run.n >= 2 && run.won === win) return win ? t('Los {me} ganan a los {them} y suman {n} victorias seguidas', { me, them, n: run.n + 1 }) : t('Los {me} caen ante los {them} y suman {n} derrotas seguidas', { me, them, n: run.n + 1 });
  if (!win && run.won && run.n >= 4) return t('Los {them} cortan la racha de {n} victorias de los {me}', { me, them, n: run.n });
  if (win && !run.won && run.n >= 3) return t('Los {me} ganan a los {them} y cortan una racha de {n} derrotas', { me, them, n: run.n });
  if (win) return game.away ? t('Los {me} ganan en el campo de los {them}', { me, them }) : t('Los {me} ganan en casa a los {them}', { me, them });
  return game.away ? t('Los {me} caen en el campo de los {them}', { me, them }) : t('Los {me} caen en casa ante los {them}', { me, them });
}

/** The most telling thing your save knows about a game. */
export function gameHeadline(x: HeadlineInput): string {
  const { me, them, game, before, last, mySp, theirSp, mine, theirs } = x;
  if (x.special?.strong && x.special.headline) return x.special.headline;
  if (x.result) return playedHeadline(x);
  const run = streakOf(before);
  const place = (s: Standing) => `${t(s.league)} ${t(s.division)}`;
  if (run.won && run.n >= 5) return t('Los {me} buscan ante los {them} su {n}.ª victoria seguida', { me, them, n: run.n + 1 });
  if (mine && theirs) {
    const rivals = mine.league === theirs.league && mine.division === theirs.division;
    if (rivals && mine.rank <= 2 && theirs.rank <= 2) return t('Los {me} y los {them} se juegan el liderato de la {div}', { me, them, div: place(mine) });
    if (!rivals && mine.rank === 1 && theirs.rank === 1) return t('Los {me} contra los {them}: duelo entre líderes de división', { me, them });
  }
  if (x.special?.headline) return x.special.headline;
  if (!run.won && run.n >= 3) return t('Los {me} quieren cortar ante los {them} una racha de {n} derrotas', { me, them, n: run.n });
  if (last && sweepSoFar(x) >= 2) return t('Los {me} van a por la barrida ante los {them}', { me, them });
  const { series } = x;
  if (series && series.n > 1 && series.w === needed(series.n) - 1 && series.l === series.w && series.w) return t('Los {me} y los {them} deciden la serie', { me, them });
  if (series && series.l >= 2 && !series.w && !series.left) return t('Los {me} quieren evitar la barrida ante los {them}', { me, them });
  const met = before.filter((b) => b.game.rival === game.rival && b.result);
  if (met.length && !won(met[met.length - 1].result!)) return t('Los {me} buscan la revancha ante los {them}', { me, them });
  if (theirs?.rank === 1) return game.away ? t('Los {me} visitan a los {them}, líderes de la {div}', { me, them, div: place(theirs) }) : t('Los {me} reciben a los {them}, líderes de la {div}', { me, them, div: place(theirs) });
  if (mySp && theirSp) return game.away ? t('{a} visita a {b} y los {them}', { a: surname(mySp), b: surname(theirSp), them }) : t('{a} recibe a {b} y los {them}', { a: surname(mySp), b: surname(theirSp), them });
  return game.away ? t('Los {me} visitan a los {them}', { me, them }) : t('Los {me} reciben a los {them}', { me, them });
}
