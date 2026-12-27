/** The preview of a game told as news: how the series stands and how each team comes into it, made from what your save knows. */
import { lastSeries, needed, outcomeOf, seriesRun, splitSeries, tally, won, type DoneSeries, type GameSeries, type Result, type ResultOf } from './gameSeries';
import { tx } from './i18n';
import { nickname, type LeagueTeam } from './league';
import { isWhole, ownCalendar } from './mySchedule';
import { cap, cityOf, decimal, games as gamesWord, linesOfRows, lower, nameOf, ordinalWord, pair, pctOf, placeLine, placeOf, playedBy, wlo, word, type WL } from './newsWords';
import { progress } from './progress';
import { realLines } from './realLeague';
import { OPENING_DAY, addDays, gameKey, realResult, record, shortDate, type Game, type Schedule } from './schedule';
import type { Franchise } from './types';

export interface Played { game: Game; result: Result }
export interface TeamForm {
  /** Its last games in a row whose result is known, oldest first */
  games: Played[];
  /** Its last finished series in a row, oldest first */
  series: DoneSeries[];
  /** They are real life's: your save has no results of the other teams */
  real: boolean;
  /** `games` go back to its first game of the season */
  whole: boolean;
}
export interface TeamStory { team?: LeagueTeam; abbr: string; title: string; form: TeamForm; text: string }
/** A game of the series, for its list. `pitchers`: yours first, while it is to be played. */
export interface SeriesGame { game: Game; result?: Result; pitchers?: string; now: boolean }
export interface SeriesPart { title: string; text: string; games: SeriesGame[] }
export interface GameStory { lead: string; series?: SeriesPart; me: TeamStory; rival: TeamStory; /** Your save has no standings to say how the rival is doing in it */ missing: boolean }

/** What the news of a game need to know. */
export interface NewsInput {
  f: Franchise; schedule: Schedule; game: Game; me: LeagueTeam; rival?: LeagueTeam; teams: LeagueTeam[];
  /** Your games of the season, oldest first */
  games: Game[];
  resultOf: (g: Game) => Result | null;
  /** Your standings today */
  rows?: Record<string, [number, number]>;
  /** How the games of the season between both go is already told */
  duelsTold?: boolean;
  /** «Gausman contra Cole», when it is known who pitches */
  pitchers: (g: Game) => string | undefined;
}

/** The last games in a row with a result, oldest first. */
export function lastOnes(games: Game[], resultOf: ResultOf): Played[] {
  const out: Played[] = [];
  for (let i = games.length - 1; i >= 0; i--) {
    const result = resultOf(games[i]);
    if (!result || result[0] === result[1]) break;
    out.unshift({ game: games[i], result });
  }
  return out;
}

interface Run { won: boolean; n: number }
/** The results in a row at the end, and the ones just before them. */
export function runs(list: { result: Result }[]): [Run, Run] {
  const count = (end: number): Run => {
    let n = 0;
    while (end - n >= 0 && won(list[end - n].result) === won(list[end].result)) n++;
    return { won: end >= 0 && won(list[end].result), n };
  };
  const last = count(list.length - 1);
  return [last, count(list.length - 1 - last.n)];
}
export const recordIn = (list: Played[]): WL => record(list.map((x) => x.game), (g) => list.find((x) => x.game === g)!.result);

/* The series ------------------------------------------------------------------------- */

/** Where a series is played: «en Boston», «en casa». */
const placeIn = (f: NewsInput, away: boolean, rival: string) => (away ? tx(`en ${cityOf(f.teams.find((x) => x.abbr === rival), rival)}`, `in ${cityOf(f.teams.find((x) => x.abbr === rival), rival)}`) : tx('en casa', 'at home'));

/** «barrieron la serie», «ganaron dos de los tres partidos»… seen from the team of the games. */
export function seriesResult({ w, l }: WL): string {
  const n = w + l;
  if (!l) return tx(`barrieron la serie (${pair(w, l)})`, `swept the series (${pair(w, l)})`);
  if (!w) return tx(`salieron barridos de la serie (${pair(w, l)})`, `were swept (${pair(w, l)})`);
  if (w === l) return tx(`empataron la serie (${pair(w, l)})`, `split the series (${pair(w, l)})`);
  return w > l ? tx(`ganaron ${word(w)} de los ${word(n)} partidos`, `won ${word(w)} of the ${word(n)} games`) : tx(`solo ganaron ${w === 1 ? 'uno' : word(w)} de los ${word(n)} partidos`, `won only ${word(w)} of the ${word(n)} games`);
}

const dates = (s: GameSeries) => {
  const [a, b] = [s.games[0].date, s.games[s.games.length - 1].date];
  return a === b ? tx(`el ${shortDate(a)}`, `on ${shortDate(a)}`) : tx(`del ${shortDate(a)} al ${shortDate(b)}`, `from ${shortDate(a)} to ${shortDate(b)}`);
};

/** What the games played in a series say: the runs and how close they were. */
export function runsLine(played: Result[], mine: string, them: string): string {
  if (played.length < 2) return '';
  const [a, b] = [played.reduce((n, r) => n + r[0], 0), played.reduce((n, r) => n + r[1], 0)];
  const tight = played.filter((r) => Math.abs(r[0] - r[1]) === 1).length;
  const sum = a === b ? tx(`En carreras van igualados (${pair(a, b)}).`, `They are level on runs (${pair(a, b)}).`)
    : tx(`En carreras mandan los ${a > b ? mine : them}, ${pair(Math.max(a, b), Math.min(a, b))}.`, `The ${a > b ? mine : them} lead ${pair(Math.max(a, b), Math.min(a, b))} in runs.`);
  return tight >= 2 ? `${sum} ${tx(`${tight === played.length ? `Los ${word(tight)}` : cap(word(tight))} partidos se decidieron por una sola carrera.`, `${tight === played.length ? `All ${word(tight)}` : cap(word(tight))} games were decided by a single run.`)}` : sum;
}

/** The games between both teams this season before a day, when all of them have their result. */
export function meetings(x: NewsInput, before: string): WL | undefined {
  if (ownCalendar(x.f) && !isWhole(x.games)) return undefined;
  const met = x.games.filter((g) => g.rival === x.game.rival && g.date < before);
  const { w, l, known } = tally(met, x.resultOf);
  return met.length && known ? { w, l } : undefined;
}
export function meetingsLine(r: WL | undefined, mine: string, them: string): string {
  if (!r || playedBy(r) < 2) return '';
  if (r.w === r.l) return tx(`En toda la temporada van ${wlo(r)} entre ellos.`, `They are ${wlo(r)} against each other this season.`);
  return tx(`En los duelos de la temporada mandan los ${r.w > r.l ? mine : them}, ${pair(Math.max(r.w, r.l), Math.min(r.w, r.l))}.`, `The ${r.w > r.l ? mine : them} lead the season series ${pair(Math.max(r.w, r.l), Math.min(r.w, r.l))}.`);
}

/** The games of a series one by one. */
export function seriesGames(x: NewsInput, s: GameSeries): SeriesGame[] {
  return s.games.map((game) => {
    const result = x.resultOf(game) ?? undefined;
    return { game, result, pitchers: result ? undefined : x.pitchers(game), now: gameKey(game) === gameKey(x.game) };
  });
}

/** What a game changes in a series that stands at w-l, with `left` games after it. */
function stakes(w: number, l: number, n: number, left: number, mine: string, them: string): { title: string; text: string } {
  const need = needed(n);
  const at = pair(w, l);
  const [wins, losses] = [w + 1 >= need, l + 1 >= need];
  if (!left && !l) return { title: tx(`Los ${mine}, a por la barrida`, `The ${mine} go for the sweep`), text: tx(`Los ${mine} han ganado ${w === 1 ? 'el anterior' : `los ${word(w)} anteriores`} y buscan la barrida.`, `The ${mine} have won ${w === 1 ? 'the first' : `the first ${word(w)}`} and go for the sweep.`) };
  if (!left && !w) return { title: tx(`Los ${mine}, a evitar la barrida`, `The ${mine} try to avoid the sweep`), text: tx(`Los ${mine} han perdido ${l === 1 ? 'el anterior' : `los ${word(l)} anteriores`} y necesitan ganar para evitar la barrida.`, `The ${mine} have lost ${l === 1 ? 'the first' : `the first ${word(l)}`} and need a win to avoid the sweep.`) };
  const title = tx(`La serie va ${at}`, `The series stands ${at}`);
  if (w >= need) return { title: tx('La serie ya es suya', 'The series is already theirs'), text: tx(`Los ${mine} ya tienen ganada la serie (${at}).`, `The ${mine} have already won the series (${at}).`) };
  if (l >= need) return { title: tx('La serie ya se ha escapado', 'The series is already gone'), text: tx(`Los ${mine} ya han perdido la serie (${at}).`, `The ${mine} have already lost the series (${at}).`) };
  if (wins && losses) return { title: tx('El partido que decide la serie', 'The game that decides the series'), text: tx(`Está empatada ${at}: el que gane este partido se lleva la serie.`, `It is tied ${at}: the winner of this game takes the series.`) };
  if (wins) return { title, text: tx(`Los ${mine} mandan ${at}: si ganan, se llevan la serie${left ? '' : `; si pierden, acaba ${pair(w, l + 1)}`}.`, `The ${mine} lead ${at}: with a win they take the series${left ? '' : `; with a loss it ends ${pair(w, l + 1)}`}.`) };
  if (losses) return { title, text: left ? tx(`Los ${mine} van por detrás ${at}: si pierden, se les escapa la serie.`, `The ${mine} trail ${at}: one more loss and the series is gone.`) : tx(`Los ${mine} van por detrás ${at}: necesitan ganar para empatar la serie.`, `The ${mine} trail ${at}: they need a win to split the series.`) };
  if (w === l) return { title, text: tx(`Está empatada ${at}.`, `It is tied ${at}.`) };
  return { title, text: tx(`Los ${w > l ? mine : them} mandan ${pair(Math.max(w, l), Math.min(w, l))}.`, `The ${w > l ? mine : them} lead ${pair(Math.max(w, l), Math.min(w, l))}.`) };
}

/** The opening and the series: which game of it this is and what it can change. */
function openingOf(x: NewsInput, list: GameSeries[], s: GameSeries): { lead: string; series?: SeriesPart } {
  const { game, resultOf } = x;
  const [mine, them] = [nickname(x.me), nameOf(x.f, game.rival)];
  const i = s.games.indexOf(game), n = s.games.length;
  const where = placeIn(x, s.away, s.rival);
  const earlier = s.games.slice(0, i);
  const { w, l, known } = tally(earlier, resultOf);
  // Their last series, unless there are games between both without a result since.
  const past = list.slice(0, list.indexOf(s)).filter((y) => y.rival === s.rival);
  const latest = past[past.length - 1];
  const before = latest && tally(latest.games, resultOf);
  const wholeCalendar = !ownCalendar(x.f) || isWhole(x.games);
  const last = before?.known && latest.sure ? latest.games.length > 1
    ? tx(`En su última serie, ${dates(latest)} ${placeIn(x, latest.away, latest.rival)}, los ${mine} ${seriesResult(before)}.`, `In their last series, ${dates(latest)} ${placeIn(x, latest.away, latest.rival)}, the ${mine} ${seriesResult(before)}.`)
    : tx(`En su último duelo, ${dates(latest)}, ganaron los ${before.w ? mine : them}.`, `The ${before.w ? mine : them} won their last meeting, ${dates(latest)}.`)
    : !latest && wholeCalendar && !x.duelsTold ? tx('Es la primera vez que se ven esta temporada.', 'They meet for the first time this season.') : '';
  const names = (verb: [string, string], rest: [string, string]) => tx(`Los ${mine} ${verb[0]} a los ${them} ${rest[0]}.`, `The ${mine} ${verb[1]} the ${them} ${rest[1]}.`);
  const row = seriesGames(x, s);
  const season = x.duelsTold ? '' : meetingsLine(meetings(x, i ? game.date : s.games[0].date), mine, them);
  if (!s.sure) {
    const lead = i ? tx(`Los ${mine} y los ${them} vuelven a verse ${where}.`, `The ${mine} and the ${them} meet again ${where}.`) : names(s.away ? ['visitan', 'visit'] : ['reciben', 'host'], s.away ? [where, where] : ['', '']).replace(' .', '.');
    return { lead: [lead, i && known ? tx(`Llevan ${pair(w, l)} en la serie.`, `The series stands ${pair(w, l)}.`) : last].filter(Boolean).join(' '), series: n > 1 ? { title: tx('La serie', 'The series'), text: season, games: row } : undefined };
  }
  if (n === 1) {
    const lead = s.away ? names(['visitan', 'visit'], [`en un partido suelto ${where}`, `for a single game ${where}`]) : names(['reciben', 'host'], ['en un partido suelto', 'for a single game']);
    return { lead: [lead, last].filter(Boolean).join(' ') };
  }
  if (!i) {
    const end = s.games[n - 1].date;
    return {
      lead: [tx(`Los ${mine} y los ${them} empiezan ${where} una serie de ${gamesWord(n)}, hasta el ${shortDate(end)}.`, `The ${mine} and the ${them} open a ${word(n)}-game series ${where}, through ${shortDate(end)}.`), last].filter(Boolean).join(' '),
      series: { title: tx(`Serie de ${gamesWord(n)} ${where}`, `A ${word(n)}-game series ${where}`), text: season, games: row },
    };
  }
  const which = tx(`${cap(ordinalWord(i + 1))} partido de los ${word(n)} que juegan ${where}.`, `${cap(ordinalWord(i + 1))} of their ${word(n)} games ${where}.`);
  if (!known) return { lead: `${which} ${tx('A la serie le faltan resultados por apuntar.', 'Some results of the series are still missing.')}`, series: { title: tx('La serie', 'The series'), text: season, games: row } };
  const what = stakes(w, l, n, n - 1 - i, mine, them);
  const yesterday = earlier[i - 1];
  const r = resultOf(yesterday)!;
  const lastOne = tx(`En el anterior ${won(r) ? 'ganaron' : 'perdieron'} ${pair(r[0], r[1])}.`, `They ${won(r) ? 'won' : 'lost'} the last one ${pair(r[0], r[1])}.`);
  return {
    lead: `${which} ${what.text}`,
    series: { title: what.title, text: [lastOne, runsLine(earlier.map((g) => resultOf(g)!), mine, them), playedBy(meetings(x, game.date) ?? { w: 0, l: 0 }) > i ? season : ''].filter(Boolean).join(' '), games: row },
  };
}

/* How a team comes into it ------------------------------------------------------------ */

const lastTen = (list: Played[]) => recordIn(list.slice(-10));

/** The longest stretch (8 to 10 games) with a single win or a single loss. */
function oddOne(list: Played[]): { won: boolean; n: number } | null {
  for (let n = Math.min(10, list.length); n >= 8; n--) {
    const { w } = recordIn(list.slice(-n));
    if (w === 1 || w === n - 1) return { won: w === 1, n };
  }
  return null;
}

function titleOf(form: TeamForm): string {
  const { games, series } = form;
  if (!games.length) return form.whole ? tx('Empiezan la temporada', 'Their season starts here') : tx('Faltan sus últimos resultados', 'Their latest results are missing');
  const [run, prior] = runs(games);
  const odd = oddOne(games);
  const row = seriesRun(series);
  if (odd && run.n < 6) return odd.won ? tx(`Una victoria en ${word(odd.n)} partidos`, `One win in ${word(odd.n)} games`) : tx(`Solo una derrota en ${word(odd.n)} partidos`, `Just one loss in ${word(odd.n)} games`);
  if (run.n >= 4) return run.won ? tx(`${cap(word(run.n))} victorias seguidas`, `${cap(word(run.n))} wins in a row`) : tx(`${cap(word(run.n))} derrotas seguidas`, `${cap(word(run.n))} losses in a row`);
  if (row && row.n >= 2 && row.outcome !== 'split') return row.outcome === 'won' ? tx(`${cap(word(row.n))} series ganadas seguidas`, `${cap(word(row.n))} series wins in a row`) : tx(`${cap(word(row.n))} series perdidas seguidas`, `${cap(word(row.n))} series losses in a row`);
  if (run.n === 3) return run.won ? tx('Tres victorias seguidas', 'Three wins in a row') : tx('Tres derrotas seguidas', 'Three losses in a row');
  if (prior.n >= 4) return run.won ? tx(`Fin a una racha de ${word(prior.n)} derrotas`, `A ${word(prior.n)}-game losing streak is over`) : tx(`Se acabó la racha de ${word(prior.n)} victorias`, `The ${word(prior.n)}-game winning streak is over`);
  const ten = lastTen(games);
  if (playedBy(ten) >= 8 && pctOf(ten) >= 0.7) return tx('En buen momento', 'In good form');
  if (playedBy(ten) >= 8 && pctOf(ten) <= 0.3) return tx('Les cuesta ganar', 'Wins are hard to come by');
  if (row && row.outcome !== 'split') return row.outcome === 'won' ? tx('Vienen de ganar su serie', 'Coming off a series win') : tx('Vienen de perder su serie', 'Coming off a series loss');
  if (games.length < 5) return run.won ? tx('Ganaron su último partido', 'They won their last game') : tx('Perdieron su último partido', 'They lost their last game');
  return tx('Entre victorias y derrotas', 'Up and down');
}

/** How their last series went, or their last game while they have not finished one. */
function lastLine(f: Franchise, x: NewsInput, form: TeamForm): string {
  const s = form.series[form.series.length - 1];
  const at = (away: boolean, rival: string) => (away ? tx(`en ${cityOf(x.teams.find((y) => y.abbr === rival), rival)}`, `in ${cityOf(x.teams.find((y) => y.abbr === rival), rival)}`) : tx(`en casa ante los ${nameOf(f, rival)}`, `at home against the ${nameOf(f, rival)}`));
  if (s) {
    const score = pair(s.w, s.l);
    const verb = { won: s.l ? tx('la ganaron', 'they won') : tx('la ganaron entera', 'they swept'), lost: s.w ? tx('la perdieron', 'they lost') : tx('la perdieron entera', 'they were swept in'), split: tx('la empataron', 'they split') }[outcomeOf(s)];
    return tx(`Su última serie, ${at(s.series.away, s.series.rival)}, ${verb} ${score}.`, `Their last series, ${at(s.series.away, s.series.rival)}, ${verb} ${score}.`);
  }
  const last = form.games[form.games.length - 1];
  if (!last) return '';
  return tx(`Su último partido fue una ${won(last.result) ? 'victoria' : 'derrota'} ${at(last.game.away, last.game.rival)} (${pair(...last.result)}).`, `Their last game was a ${won(last.result) ? 'win' : 'loss'} ${at(last.game.away, last.game.rival)} (${pair(...last.result)}).`);
}

/** Runs of their last games against the ones before, or how many ended by one run. */
function trendLine({ games }: TeamForm): string {
  const last = games.slice(-6), rest = games.slice(0, -6);
  if (last.length < 6) return '';
  const tight = last.filter((x) => Math.abs(x.result[0] - x.result[1]) === 1).length;
  if (tight >= 4) return tx(`${cap(word(tight))} de sus seis últimos partidos se decidieron por una carrera.`, `${cap(word(tight))} of their last six games were decided by one run.`);
  if (rest.length < 10) return '';
  const mean = (list: Played[], i: 0 | 1) => list.reduce((n, x) => n + x.result[i], 0) / list.length;
  const change = ([0, 1] as const).map((i) => mean(last, i) - mean(rest, i));
  const i = Math.abs(change[0]) >= Math.abs(change[1]) ? 0 : 1;
  if (Math.abs(change[i]) < 2) return '';
  const [now, was] = [decimal(mean(last, i)), decimal(mean(rest, i))];
  return i ? tx(`Reciben ${now} carreras por partido en los seis últimos; antes, ${was}.`, `They allow ${now} runs a game over their last six; before that, ${was}.`)
    : tx(`Anotan ${now} carreras por partido en los seis últimos; antes, ${was}.`, `They score ${now} runs a game over their last six; before that, ${was}.`);
}

/** Home record if they play at home, away record if not, when it says something. */
function venueLine(form: TeamForm, home: boolean): string {
  const list = form.games.filter((x) => x.game.away !== home);
  const r = recordIn(list);
  const pct = pctOf(r);
  // Only the whole season says how they do at home or away.
  if (!form.whole || playedBy(r) < 10 || (pct > 0.4 && pct < 0.6)) return '';
  if (home) return pct >= 0.6 ? tx(`En casa son fuertes (${wlo(r)}).`, `They are strong at home (${wlo(r)}).`) : tx(`En casa les cuesta (${wlo(r)}).`, `They struggle at home (${wlo(r)}).`);
  return pct >= 0.6 ? tx(`Fuera de casa se manejan bien (${wlo(r)}).`, `They travel well (${wlo(r)}).`) : tx(`Fuera de casa les cuesta (${wlo(r)}).`, `They struggle on the road (${wlo(r)}).`);
}

function hurtLine(f: Franchise, team: LeagueTeam | undefined, mine: boolean): string {
  const hurt = f.players.filter((x) => f.injured?.[x.id] && (mine ? !x.team : team && x.team === team.name)).sort((a, b) => b.overall - a.overall).slice(0, 3).map((x) => x.name);
  return hurt.length ? tx(`Baja por lesión: ${hurt.join(', ')}.`, `Out injured: ${hurt.join(', ')}.`) : '';
}

export function gameStory(x: NewsInput): GameStory {
  const { f, schedule, game, me, rival, teams, rows, resultOf } = x;
  const day = f.currentDate ?? OPENING_DAY;
  const own = ownCalendar(f);
  const list = splitSeries(x.games, !own || isWhole(x.games));
  const s = list.find((y) => y.games.includes(game))!;
  const at = x.games.indexOf(game);
  // Looking at a game further ahead, the ones in between are still to be played.
  const open = (g: Game) => g.date >= day && !resultOf(g);
  const past = x.games.slice(0, at).filter((g) => !open(g));
  const done = list.slice(0, list.indexOf(s)).filter((y) => !y.games.some(open));
  const mineGames = lastOnes(past, resultOf);
  const mine: TeamForm = { games: mineGames, series: lastSeries(done, resultOf), real: false, whole: (!own || isWhole(x.games)) && mineGames.length === past.length };
  // Your save has no results of the other teams: real life's, before this series, and only while its calendar is yours.
  const theirGames = own ? [] : (schedule[game.rival] ?? []).filter((g) => g.date < s.games[0].date && realResult(g));
  const theirs: TeamForm = { games: lastOnes(theirGames, realResult), series: own ? [] : lastSeries(splitSeries(theirGames, true), realResult), real: true, whole: !own };
  const moves = progress(f, teams, rows, day);

  const story = (isMine: boolean): TeamStory => {
    const form = isMine ? mine : theirs;
    const [team, abbr] = isMine ? [me, me.abbr] : [rival, game.rival];
    const saved = rows && placeOf(teams, team, linesOfRows(rows));
    const place = saved ?? (isMine || own ? undefined : placeOf(teams, team, realLines(schedule, game.date)));
    const real = form.real && form.games.length > 0;
    const lately = isMine ? undefined : moves.lately(abbr);
    const climb = saved && moves.climb(abbr);
    const pace = moves.pace(abbr);
    const wl = rows?.[abbr];
    const title = real ? tx(`En la vida real, ${lower(titleOf(form))}`, `In real life, ${lower(titleOf(form))}`)
      : !isMine && lately ? tx(`Un ${wlo(lately.record)} desde el ${shortDate(lately.date)}`, `${wlo(lately.record)} since ${shortDate(lately.date)}`)
      : !isMine && wl && wl[0] + wl[1] ? tx(`Llegan con un ${pair(...wl)}`, `They come in at ${pair(...wl)}`)
      : titleOf(form);
    const ten = lastTen(form.games);
    const row = seriesRun(form.series);
    const text = [
      lastLine(f, x, form),
      row && row.n >= 3 && row.outcome !== 'split' && runs(form.games)[0].n >= 4 ? tx(`Son ya ${word(row.n)} series seguidas ${row.outcome === 'won' ? 'ganadas' : 'perdidas'}.`, `That makes ${word(row.n)} series in a row ${row.outcome === 'won' ? 'won' : 'lost'}.`) : '',
      form.games.length >= 10 ? tx(`Llevan ${wlo(ten)} en los 10 últimos partidos.`, `They are ${wlo(ten)} in their last 10 games.`) : '',
      trendLine(form),
      venueLine(form, isMine !== game.away),
      lately && real ? tx(`En tu partida, desde el ${shortDate(lately.date)} llevan un ${wlo(lately.record)}.`, `In your save they are ${wlo(lately.record)} since ${shortDate(lately.date)}.`) : '',
      climb ? climb.text : place ? saved && real ? tx(`En tu partida ${lower(placeLine(f, place))}`, `In your save ${lower(placeLine(f, place))}`) : placeLine(f, place, !saved) : '',
      moves.playoffs(abbr)?.text ?? '',
      pace && !lately ? pace.text : '',
      hurtLine(f, team, isMine),
    ];
    return { team, abbr, form, title, text: text.filter(Boolean).join(' ') };
  };
  const { lead, series } = openingOf(x, list, s);
  return { lead, series, me: story(true), rival: story(false), missing: !rows };
}

/** Days without a game right after a day, up to a week. */
export function daysOff(games: Game[], from: string): number {
  const next = games.find((g) => g.date > from);
  if (!next) return 0;
  let n = 0;
  while (n < 7 && addDays(from, n + 1) < next.date) n++;
  return n;
}
