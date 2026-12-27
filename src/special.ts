/** The games that are more than another one: what a win or a loss changes in the standings, the rivalries, and how the season between both goes. The same rules as in the hockey and basketball apps. */
import { needed, splitSeries, tally, won, type Result } from './gameSeries';
import { tx } from './i18n';
import { myTeam, nickname, teamsOf, type LeagueTeam } from './league';
import { isWhole, ownCalendar } from './mySchedule';
import { divisionName, gapText, linesOfRows, pair, playedBy, wlo, word } from './newsWords';
import { allSeries, saveBracket, saveSeeds } from './playoffs';
import { rowsAfter } from './progress';
import { byPct, gamesBehind, playoffPlaces } from './realLeague';
import { GAMES, OPENING_DAY, addDays, gameKey, shortDate, type Game, type Schedule } from './schedule';
import type { Franchise } from './types';

type Rows = Record<string, [number, number]>;
type Kind = 'clinch' | 'eliminated' | 'in' | 'out' | 'first' | 'dethroned' | 'leaders' | 'direct' | 'race' | 'rematch' | 'rivalry' | 'decider' | 'revenge';
/** What a result changes in the standings. */
const STRONG: Kind[] = ['clinch', 'eliminated', 'in', 'out', 'first', 'dethroned'];
interface Reason { kind: Kind; /** On the strip of the game */ label: string; title: string; text: string; /** The headline of the game */ headline?: string }
export interface SpecialGame {
  labels: string[];
  title: string;
  text: string;
  headline?: string;
  /** The headline is what the result changes in the standings: nothing says more about the game */
  strong: boolean;
  /** The text says how the games between both go this season */
  series: boolean;
}

/** Games every team of the league needs before its places mean something. */
const SETTLED = 20;
/** Days after which standings no longer say what a game changes. */
const FRESH = 10;
/** Games that separate two direct rivals, at most. */
const CLOSE = 2;
/** Defeats against a rival before this series, with no win this season, that leave a score to settle. */
const GRUDGE = 3;
/** Reasons told in full; the others would only make it longer. */
const TOLD = 3;

/** Rivalries of the league, with their own name or without one: the current ones of Wikipedia's «Major League Baseball rivalries». */
const RIVALRIES: [string, string, es?: string, en?: string][] = [
  ['NYM', 'NYY', 'la Subway Series', 'the Subway Series'], ['LAA', 'LAD', 'la Freeway Series', 'the Freeway Series'], ['CHC', 'CWS', 'el Crosstown Classic', 'the Crosstown Classic'],
  ['HOU', 'TEX', 'la Lone Star Series', 'the Lone Star Series'], ['ATH', 'SF', 'la Bay Bridge Series', 'the Bay Bridge Series'], ['MIA', 'TB', 'la Citrus Series', 'the Citrus Series'],
  ['CIN', 'CLE', 'la Ohio Cup', 'the Ohio Cup'], ['BAL', 'WSH', 'la Battle of the Beltways', 'the Battle of the Beltways'], ['MIL', 'MIN', 'la Border Battle', 'the Border Battle'],
  ['KC', 'STL', 'la I-70 Series', 'the I-70 Series'], ['SD', 'SEA', 'la Vedder Cup', 'the Vedder Cup'], ['PHI', 'PIT', 'la Keystone Series', 'the Keystone Series'],
  ['CLE', 'DET', 'la Lake Erie Series', 'the Lake Erie Series'], ['CWS', 'DET', 'la Grand Trunk Series', 'the Grand Trunk Series'], ['CWS', 'MIN', 'la Route 12 Series', 'the Route 12 Series'],
  ['PHI', 'WSH', 'la I-95 Series', 'the I-95 Series'], ['CHC', 'MIL', 'la I-94 Series', 'the I-94 Series'], ['MIL', 'STL', 'la Suds Series', 'the Suds Series'], ['CHC', 'STL', 'la I-55 Series', 'the I-55 Series'],
  ['LAD', 'SD', 'la I-5 Series', 'the I-5 Series'],
  ['BOS', 'NYY'], ['BOS', 'TB'], ['HOU', 'SEA'], ['ATH', 'LAA'], ['LAA', 'TEX'], ['HOU', 'NYY'], ['CLE', 'NYY'], ['SEA', 'TOR'], ['ATL', 'NYM'], ['ATL', 'PHI'], ['NYM', 'PHI'],
  ['CIN', 'PIT'], ['LAD', 'SF'], ['ARI', 'LAD'], ['ARI', 'COL'], ['LAD', 'STL'], ['SF', 'STL'], ['HOU', 'LAD'], ['LAD', 'NYY'],
];

const slot = (r: Result) => (won(r) ? 0 : 1);
const lineOf = (rows: Rows, abbr: string) => ({ w: rows[abbr][0], l: rows[abbr][1] });
/** The rows with one more result of a team, or one fewer. */
const add = (rows: Rows, abbr: string, i: 0 | 1, by = 1): Rows => ({ ...rows, [abbr]: rows[abbr].map((n, k) => (k === i ? n + by : n)) as [number, number] });

/** What the standings of a day say about a league. In a tie `edge` goes ahead (1) or behind (−1). */
function tableOf(rows: Rows, teams: LeagueTeam[], me: LeagueTeam, edge: 0 | 1 | -1 = 0) {
  const lines = linesOfRows(rows).filter((r) => teams.some((x) => x.abbr === r.abbr && x.league === me.league));
  // The app does not know the tiebreakers: only what is true either way is said.
  if (edge) lines.sort((a, b) => edge * (Number(b.abbr === me.abbr) - Number(a.abbr === me.abbr)));
  const place = playoffPlaces(lines, teams, me.league)[me.abbr];
  const division = lines.filter((r) => teams.some((x) => x.abbr === r.abbr && x.division === me.division)).sort(byPct);
  return { inside: !!place, wild: place !== 'div', rank: division.findIndex((r) => r.abbr === me.abbr) + 1 };
}

/** Whether a team already has its playoff place for sure, or can no longer get one. */
function settledPlace(rows: Rows, teams: LeagueTeam[], me: LeagueTeam): 'in' | 'out' | undefined {
  const line = (abbr: string) => { const r = lineOf(rows, abbr); return { now: r.w, most: r.w + Math.max(0, GAMES - playedBy(r)) }; };
  const mine = line(me.abbr);
  const others = teams.filter((x) => x.league === me.league && x.abbr !== me.abbr);
  // Left out: somebody of its division ahead, and three more besides the first of each division.
  const out = (ahead: LeagueTeam[]) => {
    const by = new Map<string, number>();
    for (const x of ahead) by.set(x.division, (by.get(x.division) ?? 0) + 1);
    return by.has(me.division) && [...by.values()].reduce((n, k) => n + k - 1, 0) >= 3;
  };
  if (!out(others.filter((x) => line(x.abbr).most >= mine.now))) return 'in';
  return out(others.filter((x) => line(x.abbr).now > mine.most)) ? 'out' : undefined;
}

interface Input { game: Game; me: LeagueTeam; rival?: LeagueTeam; /** Your games of the season, oldest first */ games: Game[]; resultOf: (g: Game) => Result | null; /** Your standings today */ rows?: Rows }

/** The standings right before a game, when the app knows them and they are recent. */
function rowsBefore(f: Franchise, { game, me, games, resultOf, rows }: Input): { rows: Rows; date: string } | undefined {
  const result = resultOf(game);
  const snap = f.saveStandings?.date;
  if (!result) {
    // With games to play in between, nobody knows how things will stand.
    const today = f.currentDate ?? OPENING_DAY;
    const next = games.find((g) => g.date >= today && !resultOf(g));
    return rows && snap && next === game && game.date <= addDays(snap, FRESH) ? { rows, date: snap } : undefined;
  }
  const latest = !games.slice(games.indexOf(game) + 1).some(resultOf);
  const whole = !ownCalendar(f) || isWhole(games);
  const then = latest ? rows && snap ? { rows, date: snap } : undefined : whole ? rowsAfter(f, me.abbr, games.indexOf(game) + 1) : undefined;
  if (!then || then.date < addDays(game.date, -FRESH) || then.date > addDays(game.date, FRESH) || !then.rows[me.abbr] || !then.rows[game.rival]) return undefined;
  const flip: Result = [result[1], result[0]];
  const before = add(add(then.rows, me.abbr, slot(result), -1), game.rival, slot(flip), -1);
  return [me.abbr, game.rival].some((x) => before[x].some((n) => n < 0)) ? undefined : { rows: before, date: then.date };
}

/** «En los duelos de la temporada mandan los Yankees, 5-2.» After the game, with it. And where the game is in its series. */
function duels(f: Franchise, { game, games, resultOf }: Input, mine: string, them: string) {
  const whole = !ownCalendar(f) || isWhole(games);
  const s = splitSeries(games, whole).find((x) => x.games.includes(game))!;
  const at = s.games.indexOf(game), n = s.games.length;
  const now = tally(s.games.slice(0, at), resultOf);
  const need = needed(n);
  /** The winner takes the series. */
  const decides = s.sure && at > 0 && now.known && now.w === need - 1 && now.l === need - 1;
  const met = games.filter((g) => g.rival === game.rival);
  const before = tally(met.slice(0, met.indexOf(game)), resultOf);
  if (!whole || !before.known) return { text: '', decides, opens: !at, lost: 0 };
  const result = resultOf(game);
  const [w, l] = [before.w + Number(!!result && won(result)), before.l + Number(!!result && !won(result))];
  const earlier = tally(met.slice(0, met.indexOf(s.games[0])), resultOf);
  const lost = earlier.w || before.w ? 0 : earlier.l;
  const last = met.indexOf(game) === met.length - 1;
  const all = tx(met.length === 1 ? 'Es su único duelo de la temporada.' : `Se ven ${met.length} veces esta temporada y este es el primer duelo.`, met.length === 1 ? 'It is their only meeting of the season.' : `They meet ${met.length} times this season and this is the first one.`);
  if (w + l === 0) return { text: all, decides, opens: !at, lost };
  const sc = pair(Math.max(w, l), Math.min(w, l));
  const leader = w > l ? mine : them;
  const text = result && last ? w === l ? tx(`Los duelos de la temporada acaban empatados, ${sc}.`, `The season series ends level at ${sc}.`) : tx(`Los duelos de la temporada acaban ${sc} para los ${leader}.`, `The ${leader} win the season series ${sc}.`)
    : w === l ? tx(`En los duelos de la temporada van empatados, ${sc}.`, `The season series is level at ${sc}.`) : tx(`En los duelos de la temporada mandan los ${leader}, ${sc}.`, `The ${leader} lead the season series ${sc}.`);
  return { text, decides, opens: !at, lost };
}

/** What a game changes in the standings, before it is played or once it is. */
function stakes(before: Rows, teams: LeagueTeam[], me: LeagueTeam, rival: LeagueTeam, result: Result | null): Reason[] {
  const [mine, them] = [nickname(me), nickname(rival)];
  const win = add(add(before, me.abbr, 0), rival.abbr, 1);
  const loss = add(add(before, me.abbr, 1), rival.abbr, 0);
  const real = result && add(add(before, me.abbr, slot(result)), rival.abbr, slot([result[1], result[0]]));
  const now = tableOf(before, teams, me);
  const [up, down] = [tableOf(win, teams, me, -1), tableOf(loss, teams, me, 1)];
  const after = real ? tableOf(real, teams, me) : undefined;
  const goal = result && won(result);
  const have = wlo(lineOf(before, me.abbr));
  const div = divisionName(me);
  const out: Reason[] = [];
  const place = settledPlace(before, teams, me);
  const label = tx('Playoffs en juego', 'Playoffs at stake');

  if (!place && settledPlace(win, teams, me) === 'in') {
    const did = real && settledPlace(real, teams, me) === 'in';
    if (!real) out.push({ kind: 'clinch', label, title: tx('Una victoria vale los playoffs', 'A win is worth the playoffs'), text: tx('Si ganan, se clasifican matemáticamente para los playoffs.', 'If they win, they clinch a playoff spot.'), headline: tx(`Los ${mine}, a una victoria de los playoffs`, `The ${mine} are one win away from the playoffs`) });
    else if (did) out.push({ kind: 'clinch', label, title: tx('Clasificados para los playoffs', 'Into the playoffs'), text: tx('Ya nadie puede quitarles su plaza de playoffs.', 'Nobody can take their playoff spot away now.'), headline: goal ? tx(`Los ${mine} ganan a los ${them} y ya están en los playoffs`, `The ${mine} beat the ${them} and clinch a playoff spot`) : undefined });
    else out.push({ kind: 'clinch', label, title: tx('La clasificación tendrá que esperar', 'The playoffs will have to wait'), text: tx('Una victoria les habría asegurado los playoffs.', 'A win would have clinched a playoff spot.') });
  } else if (!place && settledPlace(loss, teams, me) === 'out') {
    if (!real) out.push({ kind: 'eliminated', label, title: tx('Ganar o despedirse de los playoffs', 'Win or say goodbye to the playoffs'), text: tx('Si pierden, se quedan matemáticamente fuera de los playoffs.', 'If they lose, they are out of the playoffs for good.'), headline: tx(`Los ${mine} se juegan ante los ${them} seguir vivos`, `The ${mine} play the ${them} to stay alive`) });
    else if (settledPlace(real, teams, me) === 'out') out.push({ kind: 'eliminated', label, title: tx('Adiós a los playoffs', 'No playoffs this year'), text: tx('Ya no pueden alcanzar los puestos de playoffs.', 'They can no longer reach a playoff spot.'), headline: tx(`Los ${mine} caen ante los ${them} y se quedan sin playoffs`, `The ${mine} lose to the ${them} and miss the playoffs`) });
    else out.push({ kind: 'eliminated', label, title: tx('Siguen vivos', 'Still alive'), text: tx('Una derrota los habría dejado fuera de los playoffs.', 'A loss would have knocked them out of the playoffs.'), headline: goal ? tx(`Los ${mine} ganan a los ${them} y siguen vivos`, `The ${mine} beat the ${them} and stay alive`) : undefined });
  }

  if (!out.length && place !== 'in' && !now.inside && up.inside) {
    if (!after) out.push({ kind: 'in', label, title: tx('Una victoria los mete en playoffs', 'A win puts them in a playoff spot'), text: tx(`Están fuera de los puestos de playoffs, con ${have}, y ganando entrarían, a falta de los demás resultados del día.`, `They are out of the playoff places, with ${have}, and a win would put them in, pending the other results of the day.`), headline: tx(`Los ${mine} pueden meterse en playoffs si ganan a los ${them}`, `The ${mine} can move into a playoff spot by beating the ${them}`) });
    else if (after.inside) out.push({ kind: 'in', label, title: tx('Se meten en puestos de playoffs', 'Into a playoff spot'), text: tx('Llegaban fuera de los puestos de playoffs y con este resultado entran.', 'They came in out of the playoff places and this result puts them in.'), headline: goal ? tx(`Los ${mine} ganan a los ${them} y se meten en puestos de playoffs`, `The ${mine} beat the ${them} and move into a playoff spot`) : undefined });
    else out.push({ kind: 'in', label, title: tx('Se quedan a las puertas', 'So close to a playoff spot'), text: tx('Una victoria los habría metido en puestos de playoffs; siguen fuera.', 'A win would have put them in a playoff spot; they stay out.'), headline: tx(`Los ${mine} caen ante los ${them} y siguen fuera de los playoffs`, `The ${mine} lose to the ${them} and stay out of the playoff places`) });
  } else if (!out.length && place !== 'in' && now.inside && !down.inside) {
    if (!after) out.push({ kind: 'out', label, title: tx('Una derrota los saca de los playoffs', 'A loss drops them out of the playoffs'), text: tx(`Están en puestos de playoffs, con ${have}, pero perdiendo saldrían, a falta de los demás resultados del día.`, `They are in a playoff spot, with ${have}, but a loss would drop them out, pending the other results of the day.`), headline: tx(`Los ${mine} defienden ante los ${them} su plaza de playoffs`, `The ${mine} defend their playoff spot against the ${them}`) });
    else if (!after.inside) out.push({ kind: 'out', label, title: tx('Salen de los puestos de playoffs', 'Out of the playoff places'), text: tx('Llegaban en puestos de playoffs y con este resultado salen.', 'They came in holding a playoff spot and this result drops them out.'), headline: tx(`Los ${mine} caen ante los ${them} y salen de los puestos de playoffs`, `The ${mine} lose to the ${them} and drop out of the playoff places`) });
    else out.push({ kind: 'out', label, title: tx('Salvan su plaza de playoffs', 'They keep their playoff spot'), text: tx('Una derrota los habría sacado de los puestos de playoffs.', 'A loss would have dropped them out of the playoff places.'), headline: goal ? tx(`Los ${mine} ganan a los ${them} y conservan su plaza de playoffs`, `The ${mine} beat the ${them} and hold on to their playoff spot`) : undefined });
  }

  const top = tx('Liderato en juego', 'First place at stake');
  if (now.rank > 1 && up.rank === 1) {
    if (!after) out.push({ kind: 'first', label: top, title: tx('A una victoria del liderato', 'One win away from first place'), text: tx(`Si ganan, se ponen líderes de la ${div}, a falta de los demás resultados del día.`, `If they win, they take first place in the ${div}, pending the other results of the day.`), headline: tx(`Los ${mine} buscan ante los ${them} el liderato de la ${div}`, `The ${mine} play the ${them} for first place in the ${div}`) });
    else if (after.rank === 1) out.push({ kind: 'first', label: top, title: tx(`Nuevos líderes de la ${div}`, `New leaders of the ${div}`), text: tx(`Con este resultado se ponen líderes de la ${div}.`, `This result puts them first in the ${div}.`), headline: goal ? tx(`Los ${mine} ganan a los ${them} y se ponen líderes de la ${div}`, `The ${mine} beat the ${them} and take first place in the ${div}`) : undefined });
    else out.push({ kind: 'first', label: top, title: tx('El liderato se escapa', 'First place slips away'), text: tx(`Una victoria los habría puesto líderes de la ${div}.`, `A win would have put them first in the ${div}.`) });
  } else if (now.rank === 1 && down.rank > 1) {
    if (!after) out.push({ kind: 'dethroned', label: top, title: tx('El liderato está en juego', 'First place is at stake'), text: tx(`Son líderes de la ${div}, pero perdiendo dejarían de serlo.`, `They lead the ${div}, but a loss would cost them first place.`), headline: tx(`Los ${mine} defienden ante los ${them} el liderato de la ${div}`, `The ${mine} defend first place in the ${div} against the ${them}`) });
    else if (after.rank > 1) out.push({ kind: 'dethroned', label: top, title: tx('Pierden el liderato', 'First place is gone'), text: tx(`Con este resultado dejan de ser líderes de la ${div}.`, `This result costs them first place in the ${div}.`), headline: tx(`Los ${mine} caen ante los ${them} y pierden el liderato de la ${div}`, `The ${mine} lose to the ${them} and drop from first place in the ${div}`) });
    else out.push({ kind: 'dethroned', label: top, title: tx('Conservan el liderato', 'Still in first place'), text: tx(`Una derrota les habría costado el liderato de la ${div}.`, `A loss would have cost them first place in the ${div}.`) });
  }
  return out;
}

/** Why a game of yours is special, or undefined when it is just another one. Of the regular season: in the playoffs every game is. */
export function specialGame(f: Franchise, x: Input): SpecialGame | undefined {
  const { game, me, rival, resultOf } = x;
  if (!rival) return undefined;
  const teams = teamsOf(f);
  const [mine, them] = [nickname(me), nickname(rival)];
  const result = resultOf(game);
  const series = duels(f, x, mine, them);
  const reasons: Reason[] = [];
  const table = rowsBefore(f, x);
  const ready = (league: string) => table && teams.filter((y) => y.league === league).every((y) => table.rows[y.abbr] && playedBy(lineOf(table.rows, y.abbr)) >= SETTLED);
  let dated = false;
  if (table && ready(me.league) && ready(rival.league)) {
    reasons.push(...stakes(table.rows, teams, me, rival, result));
    const [a, b] = [tableOf(table.rows, teams, me), tableOf(table.rows, teams, rival)];
    const gap = gamesBehind(lineOf(table.rows, me.abbr), lineOf(table.rows, rival.abbr));
    const n = Math.abs(gap);
    const past = Boolean(result);
    const apart = n ? tx(`${past ? 'Llegaban' : 'Llegan'} separados por ${gapText(n)}, con los ${gap > 0 ? mine : them} por delante.`, `They ${past ? 'came' : 'come'} in ${gapText(n)} apart, with the ${gap > 0 ? mine : them} ahead.`) : tx(`${past ? 'Llegaban' : 'Llegan'} empatados.`, `They ${past ? 'came' : 'come'} in level.`);
    if (me.league === rival.league && me.division === rival.division) {
      const div = divisionName(me);
      if (n <= CLOSE) reasons.push({ kind: 'direct', label: tx('Rival directo', 'Direct rival'), title: tx(`Duelo directo en la ${div}`, `A direct duel in the ${div}`), text: tx(`Son rivales directos en la ${div}. ${apart}`, `They are direct rivals in the ${div}. ${apart}`), headline: tx(`Los ${mine} y los ${them}, cara a cara en la ${div}`, `The ${mine} and the ${them}, face to face in the ${div}`) });
    } else if (a.rank === 1 && b.rank === 1) {
      reasons.push({ kind: 'leaders', label: tx('Duelo de líderes', 'Leaders meet'), title: tx('Duelo entre líderes', 'The leaders meet'), text: tx(past ? 'Los dos llegaban como líderes de su división.' : 'Los dos son líderes de su división.', past ? 'Both came in leading their division.' : 'Both lead their division.') });
    } else if (me.league === rival.league && n <= CLOSE && a.wild && b.wild && (a.inside || b.inside)) {
      reasons.push({ kind: 'race', label: tx('Rival directo', 'Direct rival'), title: tx('Rivales por la misma plaza', 'After the same spot'), text: tx(`Los dos pelean por un comodín. ${apart}`, `Both are after a wild card. ${apart}`), headline: tx(`Los ${mine} y los ${them}, a por la misma plaza de playoffs`, `The ${mine} and the ${them} are after the same playoff spot`) });
    }
    dated = reasons.length > 0 && !result && table.date < addDays(game.date, -1);
  }

  // Who knocked out whom in the last playoffs.
  const old = f.past?.find((p) => p.season === f.season - 1);
  const bracket = old?.playoffs && (old.team ?? me.abbr) === me.abbr ? saveBracket(old.playoffs, saveSeeds(old.playoffs, old.saveStandings?.rows, teams)) : undefined;
  const met = bracket && allSeries(bracket).find((y) => y.winner && [y.a, y.b].includes(me.abbr) && [y.a, y.b].includes(game.rival));
  if (met) {
    const through = met.winner === me.abbr;
    const sc = `${Math.max(met.x, met.y)}\u2011${Math.min(met.x, met.y)}`;
    const [w, l] = through ? [mine, them] : [them, mine];
    reasons.push({ kind: 'rematch', label: tx('Reencuentro de playoffs', 'Playoff rematch'), title: tx('Se vieron en los últimos playoffs', 'They met in the last playoffs'), text: tx(`Los ${w} eliminaron a los ${l} en los últimos playoffs (${sc}).`, `The ${w} knocked the ${l} out of the last playoffs (${sc}).`), headline: tx(`Los ${mine} y los ${them} se reencuentran tras los últimos playoffs`, `The ${mine} and the ${them} meet again after the last playoffs`) });
  }
  const classic = RIVALRIES.find((r) => r.includes(me.abbr) && r.includes(game.rival));
  if (classic) {
    const [, , es, en] = classic;
    reasons.push(es && en
      ? { kind: 'rivalry', label: tx(es.replace(/^(la|el) /, ''), en.replace(/^the /, '')), title: tx(`Es ${es}`, `It is ${en}`), text: tx(`Es ${es}, una de las rivalidades con nombre propio de la liga.`, `It is ${en}, one of the rivalries of the league with a name of its own.`), headline: tx(`Los ${mine} y los ${them} juegan ${es}`, `The ${mine} and the ${them} play ${en}`) }
      : { kind: 'rivalry', label: tx('Rivalidad', 'Rivalry'), title: tx('Una rivalidad de siempre', 'An old rivalry'), text: tx(`El duelo entre los ${mine} y los ${them} es una de las rivalidades de la liga.`, `The ${mine} against the ${them} is one of the rivalries of the league.`), headline: tx(`Los ${mine} y los ${them} reviven su rivalidad`, `The ${mine} and the ${them} renew their rivalry`) });
  }
  if (series.lost >= GRUDGE) {
    const n = series.lost;
    reasons.push({ kind: 'revenge', label: tx('Cuentas pendientes', 'A score to settle'), title: result && won(result) ? tx('Cuenta saldada', 'The score is settled') : tx('Hay cuentas pendientes', 'A score to settle'), text: result ? tx(`Los ${mine} llegaron a esta serie sin haber ganado a los ${them} esta temporada, tras ${word(n)} derrotas.`, `The ${mine} came into this series without a win over the ${them} this season, after ${word(n)} losses.`) : tx(`Los ${mine} no han ganado todavía a los ${them} esta temporada: perdieron los ${word(n)} partidos de antes de esta serie.`, `The ${mine} have yet to beat the ${them} this season: they lost the ${word(n)} games before this series.`), headline: tx(`Los ${mine} tienen cuentas pendientes con los ${them}`, `The ${mine} have a score to settle with the ${them}`) });
  }
  if (series.decides) reasons.push({ kind: 'decider', label: tx('Decide la serie', 'Series decider'), title: tx('El partido que decide la serie', 'The game that decides the series'), text: '' });
  const changes = reasons.some((r) => STRONG.includes(r.kind));
  // A rivalry lasts the whole series: it is told when it opens and when a game decides it, not every day.
  // Nor does deciding a series make a game special on its own: it happens too often.
  if (!changes && (!reasons.some((r) => r.kind !== 'decider') || !(series.opens || series.decides))) return undefined;

  const first = reasons.find((r) => r.kind !== 'decider')!;
  const strong = STRONG.includes(first.kind);
  const told = reasons.slice(0, TOLD);
  return {
    labels: [...new Set(reasons.map((r) => r.label))].slice(0, TOLD), title: first.title, strong, series: Boolean(series.text),
    // Once it is played, only what it changed is news.
    headline: result && !strong ? undefined : first.headline,
    text: [...told.map((r) => r.text), series.text, dated ? tx(`Con la clasificación del ${shortDate(table!.date)}.`, `By the standings of ${shortDate(table!.date)}.`) : ''].filter(Boolean).join(' '),
  };
}

/** Your next game, when it is special. */
export function nextSpecial(f: Franchise, s: Schedule, rows: Rows | undefined): { game: Game; rival: LeagueTeam; special: SpecialGame } | undefined {
  const me = myTeam(f);
  const games = (me && s[me.abbr]) || [];
  const resultOf = (g: Game) => f.results?.[gameKey(g)] ?? null;
  const game = games.find((g) => g.date >= (f.currentDate ?? OPENING_DAY) && !resultOf(g));
  const rival = game && teamsOf(f).find((x) => x.abbr === game.rival);
  const special = me && game && rival && specialGame(f, { game, me, rival, games, resultOf, rows });
  return special ? { game, rival, special } : undefined;
}
