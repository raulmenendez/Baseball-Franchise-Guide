/** The board of your team: the goal you set for the season, how happy they are with how it goes, and their verdict. It only gives its opinion. */
import { getLang, tx } from './i18n';
import { won } from './gameSeries';
import { runs } from './gameStory';
import { cap, gapText, pctOf, playedBy, wlo, word, type WL } from './newsWords';
import { GAMES, shortDate } from './schedule';
import { inPlayoffs } from './history';
import { addResult, lastResults, recordAt, standingAt, type SeasonView } from './seasonView';
import { YOUNG, isFirstSeason, teamsRead, youngOnes } from './season';
import { placesOf } from './realLeague';
import { teamsOf, myTeam } from './league';
import type { Franchise, GoalId, SeasonGoal, SeasonOutcome } from './types';

/** From the least to the most demanding. `pct`: share of the games to win. */
export const GOALS: { id: GoalId; pct: number }[] = [{ id: 'rebuild', pct: 0.42 }, { id: 'fight', pct: 0.5 }, { id: 'playoffs', pct: 0.54 }, { id: 'title', pct: 0.58 }];
const rankOf = (id: GoalId) => GOALS.findIndex((g) => g.id === id);

export const goalText = (id: GoalId): { title: string; text: string; short: string } => ({
  title: { title: tx('Ganar la Serie Mundial', 'Win the World Series'), text: tx('Todo lo que no sea el título sabrá a poco.', 'Anything short of the title will feel like a letdown.'), short: tx('ganar la Serie Mundial', 'win the World Series') },
  playoffs: { title: tx('Llegar a los playoffs', 'Make the playoffs'), text: tx('Se mira tu distancia con la última plaza.', 'They watch how far you are from the last spot.'), short: tx('llegar a los playoffs', 'make the playoffs') },
  fight: { title: tx('Pelear hasta el final', 'Stay in the race'), text: tx('Seguir con opciones en septiembre.', 'Still be in contention in September.'), short: tx('pelear hasta el final', 'stay in the race') },
  rebuild: { title: tx('Reconstruir', 'Rebuild'), text: tx('Perder pesa menos. Cuentan los jóvenes que tienes en el primer equipo.', 'Losing weighs less. What counts are the young players on your main roster.'), short: tx('reconstruir', 'rebuild') },
}[id]);

/* What the board expects ----------------------------------------------------------- */

/** Place of your roster in the league, when every team's is known and up to date. */
export function rosterRank(f: Franchise, ovrs: Record<string, number>): number | undefined {
  const me = myTeam(f)?.abbr, teams = teamsOf(f);
  if (!me || !teams.every((x) => ovrs[x.abbr]) || !(isFirstSeason(f) || teamsRead(f).size >= teams.length)) return undefined;
  return placesOf(teams.map((x) => ({ abbr: x.abbr, ovr: ovrs[x.abbr] })).sort((a, b) => b.ovr - a.ovr))[me];
}
/** The goal that suits a roster. */
export const expectedGoal = (rank: number | undefined): GoalId | undefined => rank === undefined ? undefined : rank <= 4 ? 'title' : rank <= 13 ? 'playoffs' : rank <= 24 ? 'fight' : 'rebuild';
/** Steps the goal is above (+) or below (−) what the board expected. */
const ambition = (g: SeasonGoal) => { const e = expectedGoal(g.roster); return e ? rankOf(g.id) - rankOf(e) : 0; };
export function goalTag(id: GoalId, expected: GoalId | undefined): string {
  if (!expected) return '';
  const n = rankOf(id) - rankOf(expected);
  return n === 0 ? tx('Lo que espera la directiva', 'What the board expects') : n === 1 ? tx('Ambicioso para tu plantilla', 'Ambitious for your roster') : n > 1 ? tx('Muy ambicioso para tu plantilla', 'Very ambitious for your roster') : '';
}

/** Games between two requests, about three series. The last one goes on until the season ends. */
const REQUEST = 10;
const LAST_REQUEST = 150;
/** Games after which the board says how the season is going. */
const EXAMS = [40, 80, 120, GAMES];
/** Games before which the board keeps calm. */
const EARLY = 20;
/** Games to the last playoff spot with which a team is still in the race. */
const IN_RACE = 5;
/** Game up to which the goal can still be changed. */
export const goalLimit = (g: SeasonGoal) => (g.from < EXAMS[0] ? EXAMS[0] : g.from + REQUEST);

/** Young players the board wants to see in a rebuild. */
const ENOUGH_YOUNG = 5;

/* How they feel ----------------------------------------------------------------- */

export type Mood = 1 | 2 | 3 | 4 | 5;
export const moodName = (m: Mood) => [tx('Al límite', 'At the limit'), tx('Preocupada', 'Worried'), tx('Tranquila', 'Calm'), tx('Contenta', 'Happy'), tx('Entusiasmada', 'Thrilled')][m - 1];
export const moodTone = (m: Mood) => (m === 1 ? 'bad' : m === 2 ? 'mid' : 'ok');

export interface Request { wins: number; /** Games it covers */ size: number; /** Games left of it */ left: number; /** Wins so far; missing when a result is */ have?: number; until: string; /** Which exam it ends in, if it does */ exam?: number; started: boolean }
export interface Board { mood: Mood; lead: string; reasons: { up: boolean; text: string }[]; request?: Request }

const winsWord = (n: number) => tx(n === 1 ? 'una victoria' : `${word(n)} victorias`, n === 1 ? 'one win' : `${word(n)} wins`);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Games `from`..`to` (not included) of the request that the game after the number `n` belongs to. */
function blockAt(n: number): { from: number; to: number } {
  const from = Math.min(Math.floor(n / REQUEST) * REQUEST, LAST_REQUEST);
  return { from, to: from === LAST_REQUEST ? GAMES : from + REQUEST };
}

/** Wins noted in the games `from`..`to` (not included); undefined when a result is missing. */
function winsIn(v: SeasonView, from: number, to: number): number | undefined {
  const list = v.games.slice(from, to).map(v.resultOf);
  return list.every(Boolean) ? list.filter((r) => won(r!)).length : undefined;
}

/** Wins the board asks for in some games: the pace of the goal, and one more if you are behind it. */
function asked(v: SeasonView, goal: SeasonGoal, { from, to }: { from: number; to: number }): number {
  const { pct } = GOALS[rankOf(goal.id)];
  const r = recordAt(v, from);
  const behind = pct * playedBy(r) - r.w;
  return clamp(Math.round(pct * (to - from) + clamp(behind / 5, -1, 1)), 3, 8);
}

/** What the board thinks after your first `n` games. */
export function boardAt(v: SeasonView, goal: SeasonGoal, n: number): Board {
  const { pct } = GOALS[rankOf(goal.id)];
  const soft = goal.id === 'rebuild' ? 0.5 : 1;
  const r = recordAt(v, n);
  const total = playedBy(r);
  const factors: { value: number; text: string }[] = [];

  // The whole season so far; the first games count little.
  const pace = (r.w + pct * 20) / (total + 20);
  const heading = Math.round(pctOf(r) * GAMES), needs = Math.round(pct * GAMES);
  factors.push({ value: soft * 260 * (pace - pct), text: total >= EARLY ? tx(`Vas a ritmo de ${heading} victorias; tu objetivo pide unas ${needs}`, `You are on pace for ${heading} wins; your goal takes about ${needs}`) : '' });

  // How it goes lately.
  const last = lastResults(v, n).slice(-10);
  if (last.length >= 5) {
    const rec = last.reduce<WL>((x, y) => addResult(x, y.result), { w: 0, l: 0 });
    const [run] = runs(last);
    const value = soft * 40 * (pctOf(rec) - pct);
    const text = run.n >= 4 && run.won === value > 0
      ? run.won ? tx(`${cap(word(run.n))} victorias seguidas`, `${cap(word(run.n))} wins in a row`) : tx(`${cap(word(run.n))} derrotas seguidas`, `${cap(word(run.n))} losses in a row`)
      : tx(`${wlo(rec)} en los ${word(last.length)} últimos partidos`, `${wlo(rec)} in the last ${word(last.length)} games`);
    factors.push({ value, text });
  }

  const at = standingAt(v, n);
  if (at && goal.id !== 'rebuild') {
    const out = goal.id === 'fight' && at.gap <= IN_RACE ? 0 : -10;
    factors.push({ value: at.inside ? 8 : out, text: at.inside
      ? at.gap ? tx(`En puestos de playoffs, con ${gapText(at.gap)} de margen`, `In a playoff spot, ${gapText(at.gap)} clear`) : tx('En puestos de playoffs, sin margen', 'In a playoff spot, with no room to spare')
      : at.gap ? tx(`Fuera de los playoffs, a ${gapText(at.gap)}`, `Out of the playoffs, ${gapText(at.gap)} back`) : tx('Fuera de los playoffs, igualado con la última plaza', 'Out of the playoffs, level with the last spot') });
  }
  if (goal.id === 'rebuild') {
    const young = goal.young ?? youngOnes(v.f);
    factors.push({ value: young >= ENOUGH_YOUNG ? 14 : -10, text: tx(young === 1 ? `Un jugador de ${YOUNG} años o menos en el primer equipo` : `${cap(young ? word(young) : 'ningún')} jugador${young ? 'es' : ''} de ${YOUNG} años o menos en el primer equipo`, `${cap(young ? word(young) : 'no')} player${young === 1 ? '' : 's'} aged ${YOUNG} or under on the main roster`) });
  }

  // The last request that is over.
  const over = n >= GAMES ? blockAt(LAST_REQUEST) : n >= REQUEST ? blockAt(blockAt(n).from - 1) : undefined;
  if (v.whole && over && goal.from <= over.from) {
    const [have, want] = [winsIn(v, over.from, over.to), asked(v, goal, over)];
    if (have !== undefined) factors.push({ value: have >= want ? 4 : -4, text: have >= want ? tx(`Cumpliste lo último que te pidieron: ${winsWord(have)} de ${word(want)}`, `You did what they last asked: ${winsWord(have)} out of ${word(want)}`) : tx(`No llegaste a lo último que te pidieron: ${winsWord(have)} de ${word(want)}`, `You fell short of what they last asked: ${winsWord(have)} out of ${word(want)}`) });
  }
  const steps = ambition(goal);
  if (steps) factors.push({ value: clamp(steps, -2, 2) * 6, text: steps > 0 ? tx(`Tienen paciencia: tu plantilla es la n.º ${goal.roster} de la liga`, `They are patient: your roster is number ${goal.roster} in the league`) : tx(`Con la plantilla n.º ${goal.roster} de la liga esperaban un objetivo mayor`, `With roster number ${goal.roster} in the league, they expected a bigger goal`) });

  const score = 50 + factors.reduce((x, y) => x + y.value, 0);
  const level = score < 20 ? 1 : score < 40 ? 2 : score < 60 ? 3 : score < 80 ? 4 : 5;
  // Nobody loses their head, for good or bad, over the first games.
  const mood = (total < EARLY ? clamp(level, 2, 4) : level) as Mood;
  const reasons = factors.filter((x) => x.text && Math.abs(x.value) >= 1).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 3)
    .sort((a, b) => Number(a.value > 0) - Number(b.value > 0) || Math.abs(b.value) - Math.abs(a.value)).map((x) => ({ up: x.value > 0, text: x.text }));

  const say = [
    tx('Se les acaba la paciencia: quieren ver un cambio ya.', 'Their patience is running out: they want to see a change now.'),
    tx('No es lo que esperaban y piden una reacción.', 'This is not what they expected, and they want a response.'),
    tx('Confían en el plan, pero no quieren tropiezos.', 'They trust the plan, but want no slip-ups.'),
    tx('Les gusta lo que ven.', 'They like what they see.'),
    tx('Están encantados: la temporada va mejor de lo que pedían.', 'They are delighted: the season is going better than they asked for.'),
  ][mood - 1];
  return {
    mood, reasons, request: requestAt(v, goal, n),
    lead: total ? `${tx(`Llevas un ${wlo(r)}.`, `You are ${wlo(r)}.`)} ${say}` : tx('La temporada empieza y todavía no hay nada que juzgar.', 'The season is starting and there is nothing to judge yet.'),
  };
}

function requestAt(v: SeasonView, goal: SeasonGoal, n: number): Request | undefined {
  // Without the whole calendar nobody knows which game is which.
  if (!v.whole || n >= GAMES) return undefined;
  const block = blockAt(n), end = v.games[block.to - 1];
  if (!end) return undefined;
  const exam = EXAMS.indexOf(block.to) + 1;
  return { wins: asked(v, goal, block), size: block.to - block.from, left: block.to - n, have: winsIn(v, block.from, n), until: end.date, exam: exam || undefined, started: n > block.from };
}

const examName = (n: number) => [tx('el primer examen', 'their first review'), tx('el examen de mitad de temporada', 'the mid-season review'), tx('el tercer examen', 'their third review'), tx('el examen final', 'the final review')][n - 1];
const sizeWord = (n: number) => tx(n === 12 ? 'los doce últimos partidos' : `${word(n)} partidos`, n === 12 ? 'the last twelve games' : `${word(n)} games`);

/** «Seis victorias en diez partidos» and what is left of it. */
export function requestText(r: Request): { title: string; text: string } {
  const title = cap(tx(`${winsWord(r.wins)} en ${sizeWord(r.size)}`, `${winsWord(r.wins)} in ${sizeWord(r.size)}`));
  const until = r.exam ? tx(`hasta ${examName(r.exam)}, el ${shortDate(r.until)}`, `up to ${examName(r.exam)} on ${shortDate(r.until)}`) : tx(`hasta el ${shortDate(r.until)}`, `up to ${shortDate(r.until)}`);
  if (!r.started || r.have === undefined) return { title, text: `${cap(until)}.` };
  if (r.have >= r.wins) return { title, text: tx(`Conseguido: ya llevas ${word(r.have)}.`, `Done: you already have ${word(r.have)}.`) };
  const left = tx(r.left === 1 ? 'queda un partido' : `quedan ${word(r.left)} partidos`, r.left === 1 ? 'one game left' : `${word(r.left)} games left`);
  return { title, text: tx(`${r.have ? `Llevas ${word(r.have)}` : 'Aún no llevas ninguna'} y ${left}, ${until}.`, `You have ${r.have ? word(r.have) : 'none'}, with ${left}, ${until}.`) };
}

/** What each exam of the season said, for the ones since you set your goal. */
export const exams = (v: SeasonView, goal: SeasonGoal): { game: number; mood: Mood }[] =>
  !v.whole ? [] : EXAMS.filter((n) => n <= v.done && n > goal.from).map((game) => ({ game, mood: boardAt(v, goal, game).mood }));

/* In the news ------------------------------------------------------------------- */

export interface NewsPart { label: string; title: string; text: string; mood?: Mood }

const haveOf = (have: number, want: number) => tx(`${have ? `Llevan ${word(have)}` : 'Aún no llevan ninguna'} de las ${word(want)} victorias que les pidieron`, `They have ${have ? word(have) : 'none'} of the ${word(want)} wins they were asked for`);

/** What the board has at stake in your next game. `n`: games played before it. */
export function boardBefore(v: SeasonView, goal: SeasonGoal, n: number): NewsPart {
  const b = boardAt(v, goal, n), r = b.request;
  const label = `${tx('La directiva', 'The board')} · ${moodName(b.mood)}`;
  if (!r) return { label, title: tx(`El objetivo: ${goalText(goal.id).short}`, `The goal: ${goalText(goal.id).short}`), text: b.lead };
  const need = r.have === undefined ? undefined : r.wins - r.have;
  const title = need !== undefined && need <= 0 ? tx('Lo que pedían ya está hecho', 'What they asked for is done')
    : need !== undefined && need > r.left ? tx('Lo que pedían ya no es posible', 'What they asked for is out of reach')
    : r.left === 1 ? tx('Último partido para cumplir', 'Last game to deliver') : !r.started ? tx('Un encargo nuevo', 'A new request') : tx('Siguen contando las victorias', 'Still counting the wins');
  const ask = tx(`La directiva pide ${winsWord(r.wins)} en ${sizeWord(r.size)}`, `The board asks for ${winsWord(r.wins)} in ${sizeWord(r.size)}`);
  const text = !r.started ? tx(`${ask}, y este es el primero.`, `${ask}, and this is the first.`)
    : need === undefined ? tx(`${ask}, hasta el ${shortDate(r.until)}.`, `${ask}, up to ${shortDate(r.until)}.`)
    : need <= 0 ? tx(`Pedían ${winsWord(r.wins)} en ${sizeWord(r.size)} y ya llevan ${word(r.have!)}.`, `They asked for ${winsWord(r.wins)} in ${sizeWord(r.size)} and the team has ${word(r.have!)}.`)
    : need > r.left ? tx(`${haveOf(r.have!, r.wins)}, y ya no pueden llegar.`, `${haveOf(r.have!, r.wins)}, and can no longer get there.`)
    : r.left === 1 ? tx(`${haveOf(r.have!, r.wins)}, y este es el último partido.`, `${haveOf(r.have!, r.wins)}, and this is the last game.`)
    : tx(`${haveOf(r.have!, r.wins)}, con este y ${r.left === 2 ? 'otro partido' : `otros ${word(r.left - 1)} partidos`} por jugar.`, `${haveOf(r.have!, r.wins)}, with this and ${r.left === 2 ? 'one more game' : `${word(r.left - 1)} more games`} to play.`);
  return { label, title, text };
}

/** How the board takes a game. `n`: its number, counting it. */
export function boardAfter(v: SeasonView, goal: SeasonGoal, n: number): NewsPart {
  const [was, is] = [boardAt(v, goal, n - 1), boardAt(v, goal, n)];
  const before = was.request;
  const have = before && winsIn(v, blockAt(n - 1).from, n);
  const left = before ? before.left - 1 : 0;
  const texts: string[] = [];
  if (before && have !== undefined) {
    texts.push(have >= before.wins ? tx(`Llevan ${winsWord(have)} y cumplen con las ${word(before.wins)} que les pidieron.`, `They have ${winsWord(have)} and deliver the ${word(before.wins)} they were asked for.`)
      : left === 0 ? tx(`Se quedan en ${have ? winsWord(have) : 'ninguna victoria'} de las ${word(before.wins)} que les pidieron.`, `They end with ${have ? winsWord(have) : 'no wins'} of the ${word(before.wins)} they were asked for.`)
      : tx(`${haveOf(have, before.wins)}, y ${left === 1 ? 'queda un partido' : `quedan ${word(left)} partidos`}.`, `${haveOf(have, before.wins)}, with ${left === 1 ? 'one game' : `${word(left)} games`} left.`));
  }
  if (before?.exam && left === 0) texts.push(tx(`Llega ${examName(before.exam)} y la directiva está ${moodName(is.mood).toLowerCase()}.`, `It is time for ${examName(before.exam)}, and the board is ${moodName(is.mood).toLowerCase()}.`));
  if (!texts.length) texts.push(tx(`El objetivo sigue siendo ${goalText(goal.id).short}.`, `The goal is still to ${goalText(goal.id).short}.`));
  return {
    label: tx('La directiva', 'The board'), mood: is.mood, text: texts.join(' '),
    title: was.mood === is.mood ? tx(`Sigue ${moodName(is.mood).toLowerCase()}`, `Still ${moodName(is.mood).toLowerCase()}`) : getLang() === 'es' ? `De «${moodName(was.mood)}» a «${moodName(is.mood)}»` : `From “${moodName(was.mood)}” to “${moodName(is.mood)}”`,
  };
}

/* The verdict ------------------------------------------------------------------- */

export interface Verdict { title: string; text: string; exams: { game: number; mood: Mood }[] }

/** What the board says of a season that is over; undefined until you say how it ended. `rival`: name of the team of your last series. */
export function verdictOf(v: SeasonView, goal: SeasonGoal, o: SeasonOutcome, rival: string | undefined): Verdict | undefined {
  if (!o.result) return undefined;
  const list = exams(v, goal);
  const r: WL | undefined = o.w === undefined ? undefined : { w: o.w, l: o.l ?? 0 };
  const inside = inPlayoffs(o.result);
  const last = standingAt(v, v.done);
  const young = goal.young ?? youngOnes(v.f);
  const met = goal.id === 'title' ? o.result === 'champion' : goal.id === 'playoffs' ? inside
    : goal.id === 'fight' ? inside || (last ? last.gap <= IN_RACE : !!r && pctOf(r) >= 0.5) : inside || young >= ENOUGH_YOUNG;
  const beyond = o.result === 'champion' ? goal.id !== 'title' : goal.id === 'playoffs' ? o.result === 'final' || o.result === 'league' : goal.id !== 'title' && inside;
  const title = beyond ? tx('Mucho más de lo que pedían', 'Far more than they asked for')
    : met ? list.some((x) => x.mood <= 2) ? tx('Objetivo cumplido, con susto', 'Goal met, after a scare') : tx('Objetivo cumplido', 'Goal met')
    : goal.id === 'title' && o.result === 'final' ? tx('A un paso del objetivo', 'One step from the goal') : tx('Objetivo sin cumplir', 'Goal missed');
  const score = o.score && `${Math.max(...o.score)}\u2011${Math.min(...o.score)}`;
  const round = { final: tx('en la Serie Mundial', 'in the World Series'), league: tx('en la final de liga', 'in the League Championship Series'), division: tx('en la serie divisional', 'in the Division Series'), wild: tx('en la ronda de comodines', 'in the Wild Card Series') } as Record<string, string>;
  return {
    title, exams: list,
    text: [
      goal.roster ? tx(`Tu objetivo era ${goalText(goal.id).short}, con la plantilla n.º ${goal.roster} de la liga.`, `Your goal was to ${goalText(goal.id).short}, with roster number ${goal.roster} in the league.`) : tx(`Tu objetivo era ${goalText(goal.id).short}.`, `Your goal was to ${goalText(goal.id).short}.`),
      r ? tx(`Acabaste con ${r.w} victorias (${wlo(r)}).`, `You finished with ${r.w} wins (${wlo(r)}).`) : '',
      o.result === 'champion' ? tx('Y ganaste la Serie Mundial.', 'And you won the World Series.') : o.result === 'out' ? tx('Te quedaste sin playoffs.', 'You missed the playoffs.')
        : rival ? tx(`Los ${rival} te eliminaron ${round[o.result]}${score ? ` (${score})` : ''}.`, `The ${rival} knocked you out ${round[o.result]}${score ? ` (${score})` : ''}.`) : tx(`Caíste ${round[o.result]}.`, `You went out ${round[o.result]}.`),
      goal.id === 'rebuild' ? tx(`Cerraste con ${young === 1 ? 'un jugador' : `${young} jugadores`} de ${YOUNG} años o menos en el primer equipo.`, `You ended with ${young === 1 ? 'one player' : `${young} players`} aged ${YOUNG} or under on the main roster.`) : '',
    ].filter(Boolean).join(' '),
  };
}
