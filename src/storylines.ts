/** The stories of your season that last for weeks: a slump, a hot streak, a trade, a rival you cannot beat. Told series by series, in chapters, only with what your save knows. */
import { getLang, tx } from './i18n';
import { outcomeOf, splitSeries, tally, type GameSeries, type Outcome } from './gameSeries';
import { inSeason } from './history';
import { teamByAbbr } from './league';
import { cap, cityOf, gapText, join, nameOf, pair, pctOf, playedBy, wlo, word, type WL } from './newsWords';
import type { Snapshot } from './saveStandings';
import { shortDate } from './schedule';
import { addResult, recordOfRow, standingIn, tablesAt, type SeasonView, type Standing } from './seasonView';
import type { LogEntry } from './types';

export type Tone = 'ok' | 'bad' | 'plain';
export interface Chapter { date: string; /** Last day, when it covers several games */ to?: string; title: string; text: string; tone: Tone }
export interface Storyline {
  id: string;
  kind: 'slump' | 'streak' | 'trade' | 'rival';
  title: string;
  open: boolean;
  from: string;
  /** Last day, once it is closed */
  to?: string;
  chapters: Chapter[];
  /** Where it stands, in a sentence or two */
  text: string;
  /** What comes next, while it is open */
  next?: string;
  /** How it can end, while it is open */
  ends: { up: boolean; text: string }[];
  /** The rival it is about */
  rival?: string;
}

/** Series lost in a row that open a slump, and series won in a row that close it. */
const SLUMP = 3;
const RECOVERY = 2;
/** Series won in a row that make a streak. */
const STREAK = 4;
/** Series lost to a rival, without winning one, that make it a story. */
const HOODOO = 2;
const RIVALS = 2;
/** Games a trade is followed for, and those at which it is looked back on. */
const TRADE_GAMES = 60;
const LOOK_BACK = [15, 30, TRADE_GAMES];
/** Games before a trade that say how the team was doing. */
const TRADE_BEFORE = 20;
/** Days before a slump whose standings still say where it started. */
const BEFORE = 30;

/** A finished series with all its results. `at`, `end`: places of its first game and of the one after it among your games. */
interface Done { s: GameSeries; w: number; l: number; outcome: Outcome; at: number; end: number; from: string; to: string }
const recordOf = (all: Done[]): WL => all.reduce((r, x) => ({ w: r.w + x.w, l: r.l + x.l }), { w: 0, l: 0 });
const seriesWord = (n: number) => tx(n === 1 ? 'una serie' : `${word(n)} series`, n === 1 ? 'one series' : `${word(n)} series`);
const MONTHS = { es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] };
const monthOf = (iso: string) => MONTHS[getLang()][Number(iso.slice(5, 7)) - 1];

interface Context { v: SeasonView; n: number; /** The regular season is over: so are its stories */ ended: boolean; /** Finished series in a row, cut where a result is missing */ segments: Done[][]; /** No result is missing after the last segment */ live: boolean; name: (abbr: string) => string }

/** The stories of your season after your first `n` games: the open ones first, the closed ones from the latest. */
export function storylines(v: SeasonView, n = v.done): Storyline[] {
  const segments: Done[][] = [[]];
  let at = 0, live = true;
  for (const s of splitSeries(v.games, v.whole)) {
    const start = at, end = at + s.games.length;
    at = end;
    if (start >= n) break;
    // The series being played says nothing yet, unless one of its results is missing.
    const { w, l, known } = tally(s.games.slice(0, n - start), v.resultOf);
    if (!known || !s.sure) {
      live = !known ? false : live;
      if (segments[segments.length - 1].length) segments.push([]);
    } else if (end <= n) {
      live = true;
      // A single game is no series: it neither starts nor stops anything.
      if (s.games.length > 1) segments[segments.length - 1].push({ s, w, l, outcome: outcomeOf({ w, l }), at: start, end, from: s.games[0].date, to: s.games[s.games.length - 1].date });
    }
  }
  live = live && segments[segments.length - 1].length > 0;
  const x: Context = { v, n, live, ended: v.whole && n >= v.games.length, segments: segments.filter((s) => s.length), name: (abbr) => nameOf(v.f, abbr) };
  const all = [...x.segments.flatMap((s, k) => formStories(x, s, k === x.segments.length - 1)), ...tradeStories(x), ...worst(rivalStories(x))];
  const rank = { slump: 0, streak: 0, trade: 1, rival: 2 };
  return [
    ...all.filter((s) => s.open).sort((a, b) => rank[a.kind] - rank[b.kind] || b.chapters.length - a.chapters.length),
    ...all.filter((s) => !s.open).sort((a, b) => b.to!.localeCompare(a.to!)),
  ];
}

/** Of the rivals still to beat, only the ones with the most series won over you. */
function worst(all: Storyline[]): Storyline[] {
  const open = all.filter((s) => s.open).sort((a, b) => b.chapters.length - a.chapters.length).slice(0, RIVALS);
  return all.filter((s) => !s.open || open.includes(s));
}

/** «Sigue el 12 may contra los Rays», the next game after the ones played. */
function continues({ v, n, name }: Context): string | undefined {
  const game = v.games[n];
  if (!game) return undefined;
  return tx(`Sigue el ${shortDate(game.date)} contra los ${name(game.rival)}`, `Goes on ${shortDate(game.date)} against the ${name(game.rival)}`);
}
/** «los Rays (1-2) y los Yankees (0-3)» */
const rivalsOf = (x: Context, all: Done[]) => join(all.map((d) => tx(`los ${x.name(d.s.rival)} (${pair(d.w, d.l)})`, `the ${x.name(d.s.rival)} (${pair(d.w, d.l)})`)));

/** «Ganan la serie a los Rays fuera de casa (2-1).» */
function line(x: Context, d: Done): string {
  const name = x.name(d.s.rival), at = d.s.away ? tx(' fuera de casa', ' on the road') : tx(' en casa', ' at home'), sc = pair(d.w, d.l);
  const sweep = d.outcome === 'won' ? !d.l : d.outcome === 'lost' && !d.w;
  if (d.outcome === 'split') return tx(`Empatan la serie con los ${name}${at} (${sc}).`, `They split the series with the ${name}${at} (${sc}).`);
  if (sweep) return d.w ? tx(`Barren a los ${name}${at} (${sc}).`, `They sweep the ${name}${at} (${sc}).`) : tx(`Los ${name} los barren${at} (${sc}).`, `The ${name} sweep them${at} (${sc}).`);
  return d.outcome === 'won' ? tx(`Ganan la serie a los ${name}${at} (${sc}).`, `They win the series against the ${name}${at} (${sc}).`) : tx(`Pierden la serie con los ${name}${at} (${sc}).`, `They lose the series to the ${name}${at} (${sc}).`);
}

/* Slumps and streaks -------------------------------------------------------------- */

/** `last`: nothing is missing after these series, so what is open still is. */
function formStories(x: Context, items: Done[], last: boolean): Storyline[] {
  const out: Storyline[] = [];
  const live = !x.ended && last && x.live;
  let at = 0;
  while (at < items.length) {
    const { outcome } = items[at];
    let end = at;
    while (end + 1 < items.length && items[end + 1].outcome === outcome) end++;
    const size = end - at + 1;
    if (outcome === 'won' && size >= STREAK) {
      const next = items[end + 1];
      out.push(streakStory(x, items.slice(at, end + 1), next, live && !next));
      at = end + 1;
    } else if (outcome === 'lost' && size >= SLUMP) {
      // A slump lasts until two series won in a row, however long it takes to get there.
      let close = end + 1, run = 0;
      for (; close < items.length && run < RECOVERY; close++) run = items[close].outcome === 'won' ? run + 1 : 0;
      const over = run >= RECOVERY;
      out.push(slumpStory(x, items[at - 1], items.slice(at, close), over, live && !over));
      // The series that close it may be the start of a streak.
      at = over ? close - RECOVERY : close;
    } else at = end + 1;
  }
  return out;
}

function streakStory(x: Context, items: Done[], next: Done | undefined, open: boolean): Storyline {
  const n = items.length, from = items[0].from, last = items[n - 1], r = recordOf(items);
  const chapters: Chapter[] = [
    { date: from, to: items[0].to, tone: 'ok', title: tx('Empieza la racha', 'The streak begins'), text: line(x, items[0]) },
    { date: items[1].from, to: last.to, tone: 'ok', title: tx(`Y ya son ${word(n)} series seguidas`, `That makes ${word(n)} series in a row`), text: tx(`Ganan también a ${rivalsOf(x, items.slice(1))}.`, `They also beat ${rivalsOf(x, items.slice(1))}.`) },
  ];
  const standing = placeAround(x, from, last.to);
  const top = standing?.leader ? tx(', y son líderes de su división', ', and lead their division') : '';
  if (next) chapters.push({ date: next.from, to: next.to, tone: next.outcome === 'lost' ? 'bad' : 'plain', title: tx('Se acabó la racha', 'The streak is over'), text: line(x, next) });
  return {
    id: `streak-${from}`, kind: 'streak', open, from, to: open ? undefined : (next ?? last).to, chapters,
    title: open ? tx(`${cap(word(n))} series ganadas y sumando`, `${cap(word(n))} series won and counting`) : tx(`Aquellas ${word(n)} series seguidas`, `Those ${word(n)} series in a row`),
    text: open ? tx(`Llevan un ${wlo(r)} en ${word(n)} series, todas ganadas${top}.`, `They are ${wlo(r)} over ${word(n)} series, all of them won${top}.`)
      : next ? tx(`Ganaron ${seriesWord(n)} seguidas (${wlo(r)}) hasta que los frenaron los ${x.name(next.s.rival)}.`, `They won ${seriesWord(n)} in a row (${wlo(r)}) until the ${x.name(next.s.rival)} stopped them.`) : tx(`Ganaron ${seriesWord(n)} seguidas (${wlo(r)}).`, `They won ${seriesWord(n)} in a row (${wlo(r)}).`),
    next: open ? continues(x) : undefined,
    ends: open ? [{ up: false, text: tx('La primera serie que no ganen cierra la racha', 'The first series they do not win ends the streak') }] : [],
  };
}

function slumpStory(x: Context, before: Done | undefined, items: Done[], over: boolean, open: boolean): Storyline {
  const from = items[0].from, last = items[items.length - 1].to;
  const chapters: Chapter[] = [];
  if (before?.outcome === 'won') chapters.push({ date: before.from, to: before.to, tone: 'ok', title: tx('La última alegría', 'The last good days'), text: line(x, before) });
  // Series in a row that end the same way make one chapter.
  const groups: Done[][] = [];
  for (const item of items) {
    const g = groups[groups.length - 1];
    if (g && g[0].outcome === item.outcome) g.push(item); else groups.push([item]);
  }
  groups.forEach((g, i) => {
    const { outcome } = g[0], n = g.length;
    const end = i === groups.length - 1 && over;
    const many = n > 1;
    chapters.push({
      date: g[0].from, to: g[n - 1].to, tone: outcome === 'won' ? 'ok' : outcome === 'lost' ? 'bad' : 'plain',
      title: end ? tx('Salen del pozo', 'Out of the hole') : outcome === 'won' ? tx('Un respiro', 'A breather')
        : outcome === 'split' ? tx('Ni para delante ni para atrás', 'Neither forward nor back')
        : many ? tx(`${cap(word(n))} series perdidas seguidas`, `${cap(word(n))} series lost in a row`) : tx('Vuelven a caer', 'They fall again'),
      text: !many ? line(x, g[0]) : outcome === 'won' ? tx(`Ganan a ${rivalsOf(x, g)}.`, `They beat ${rivalsOf(x, g)}.`)
        : outcome === 'split' ? tx(`Empatan con ${rivalsOf(x, g)}.`, `They split with ${rivalsOf(x, g)}.`) : tx(`Caen ante ${rivalsOf(x, g)}.`, `They lose to ${rivalsOf(x, g)}.`),
    });
  });

  // Where they were when it began, and what the standings read since then say.
  // Standings belong to your last game before them, whatever the day you read them.
  const tables = tablesAt(x.v, x.n).flatMap((y) => { const s = standingIn(x.v, y); return s ? [{ ...s, date: gameDay(x, y) }] : []; });
  const start = tables.filter((s) => s.date < from && days(s.date, from) <= BEFORE).pop();
  const since = tables.filter((s) => s.date >= from && s.date <= (open ? '9999' : last));
  let inside = start?.inside;
  for (const s of since) {
    if (inside !== undefined && s.inside !== inside) chapters.push({ date: s.date, tone: s.inside ? 'ok' : 'bad', title: s.inside ? tx('Vuelven a los puestos de playoffs', 'Back in a playoff spot') : tx('Fuera de los playoffs', 'Out of the playoff places'), text: placeText(s) });
    inside = s.inside;
  }
  chapters.sort((a, b) => (a.to ?? a.date).localeCompare(b.to ?? b.date));
  const fell = start?.inside && since.some((s) => !s.inside);
  // The games of the series being played count too.
  const r = open ? x.v.games.slice(items[0].at, x.n).reduce<WL>((y, g) => { const z = x.v.resultOf(g); return z ? addResult(y, z) : y; }, { w: 0, l: 0 }) : recordOf(items);
  return {
    id: `slump-${from}`, kind: 'slump', open, from, to: open ? undefined : last, chapters,
    title: fell ? (start.rank === 1 || start.leader ? tx('Del liderato a quedarse fuera', 'From first place to the outside') : tx('De los playoffs a quedarse fuera', 'From a playoff spot to the outside')) : tx(`El bache de ${monthOf(from)}`, `The ${monthOf(from)} slump`),
    text: over ? tx(`Empezó con ${word(groups[0].length)} series perdidas seguidas y acabó en remontada, con dos ganadas.`, `It began with ${word(groups[0].length)} series lost in a row and ended in a comeback, with two series won.`)
      : open ? tx(`Llevan un ${wlo(r)} desde el ${shortDate(from)}.`, `They are ${wlo(r)} since ${shortDate(from)}.`) : tx(`Fueron ${wlo(r)} entre el ${shortDate(from)} y el ${shortDate(last)}.`, `They went ${wlo(r)} between ${shortDate(from)} and ${shortDate(last)}.`),
    next: open ? continues(x) : undefined,
    ends: open ? [
      { up: true, text: items[items.length - 1].outcome === 'won' ? tx('Si ganan también la próxima serie, se cierra como una remontada', 'If they win the next series too, it closes as a comeback') : tx('Con dos series ganadas seguidas se cierra como una remontada', 'Two series won in a row close it as a comeback') },
      { up: false, text: tx('Mientras no lleguen, cada serie perdida la alarga', 'Until then, every series lost makes it longer') },
    ] : [],
  };
}

const gameDay = ({ v }: Context, y: Snapshot) => (v.whole && v.games[playedBy(recordOfRow(y.rows[v.me.abbr])) - 1]?.date) || y.date;
const days = (a: string, b: string) => (new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 864e5;
function placeAround(x: Context, from: string, to: string): Standing | undefined {
  const y = tablesAt(x.v, x.n).filter((s) => s.date >= from && days(to, s.date) <= 3).pop();
  return y && standingIn(x.v, y);
}
const placeText = (s: Standing) => s.inside
  ? s.gap ? tx(`Tienen ${gapText(s.gap)} de margen.`, `They are ${gapText(s.gap)} clear.`) : tx('Entran sin margen, igualados con el siguiente.', 'They get in with no room to spare.')
  : s.gap ? tx(`Están a ${gapText(s.gap)} de la última plaza.`, `They are ${gapText(s.gap)} from the last spot.`) : tx('Están igualados con la última plaza.', 'They are level with the last spot.');

/* Trades --------------------------------------------------------------------------- */

const lastName = (name: string) => name.split(' ').slice(1).join(' ') || name;

function tradeStories(x: Context): Storyline[] {
  const { v, n } = x, me = v.me.abbr;
  const ovr = (id: string) => v.f.players.find((p) => p.id === id)?.overall ?? 0;
  const mine = (v.f.log ?? []).filter((e) => e.kind === 'trade' && inSeason(v.f.season)(e) && e.players.some((p) => p.from === me || p.to === me));
  const recordIn = (from: number, to: number): WL | undefined => {
    const list = v.games.slice(from, to).map(v.resultOf);
    return list.every(Boolean) ? list.reduce<WL>((r, y) => addResult(r, y!), { w: 0, l: 0 }) : undefined;
  };
  const stories = mine.flatMap((e: LogEntry): (Storyline & { value: number })[] => {
    // The games of the day of the trade come after it: you make it before playing.
    const first = v.games.findIndex((g) => g.date >= e.d);
    if (first < 0 || first > n || (first === n && n < v.done)) return [];
    const gone = e.players.filter((p) => p.from === me), came = e.players.filter((p) => p.to === me);
    const best = (list: typeof gone) => [...list].sort((a, b) => ovr(b.id) - ovr(a.id))[0];
    const star = best([...gone, ...came]);
    const partner = best(gone)?.to ?? best(came)!.from;
    const team = x.name(partner);
    const names = (list: typeof gone) => listNames(list.map((p) => p.name));
    const was = first >= TRADE_BEFORE ? recordIn(0, first) : undefined;
    const now = n > first ? recordIn(first, n) : undefined;
    const chapters: Chapter[] = [{
      date: e.d, tone: 'plain', title: tx('El traspaso', 'The trade'),
      text: gone.length && came.length ? tx(`${names(gone)} a los ${team}, a cambio de ${names(came)}.`, `${names(gone)} to the ${team} for ${names(came)}.`)
        : gone.length ? tx(`${names(gone)} a los ${team}.`, `${names(gone)} to the ${team}.`) : tx(`Llega ${names(came)} desde los ${team}.`, `${names(came)} in from the ${team}.`),
    }];
    for (const k of LOOK_BACK) {
      const r = first + k <= n && now ? recordIn(first, first + k) : undefined;
      if (!r) break;
      const better = was ? pctOf(r) >= pctOf(was) : pctOf(r) >= 0.5;
      chapters.push({ date: v.games[first + k - 1].date, tone: better ? 'ok' : 'bad', title: tx(`${k} partidos después`, `${k} games later`), text: tx(`Llevan un ${wlo(r)}${was ? `; antes iban ${wlo(was)}` : ''}.`, `They are ${wlo(r)}${was ? `; before it they were ${wlo(was)}` : ''}.`) });
    }
    // Meeting the other team is part of the story.
    const left = gone.filter((p) => v.f.players.find((y) => y.id === p.id)?.team === teamByAbbr(v.f, partner)?.name);
    const met = x.segments.flat().filter((d) => d.s.rival === partner && d.at >= first);
    met.forEach((d, k) => chapters.push({ date: d.from, to: d.to, tone: d.outcome === 'won' ? 'ok' : d.outcome === 'lost' ? 'bad' : 'plain', title: k ? tx(`Otra vez los ${team}`, `The ${team} again`) : left.length ? tx(`El reencuentro con ${lastName(best(left).name)}`, `Facing ${lastName(best(left).name)}`) : tx(`Cara a cara con los ${team}`, `Face to face with the ${team}`), text: line(x, d) }));
    chapters.sort((a, b) => (a.to ?? a.date).localeCompare(b.to ?? b.date));
    const meeting = v.games.slice(n).find((g) => g.rival === partner);
    const open = !x.ended && (n - first < TRADE_GAMES || (!!meeting && !met.length));
    const who = left.length ? lastName(best(left).name) : '';
    return [{
      id: `trade-${e.id}`, kind: 'trade', open, from: e.d, to: open ? undefined : v.games[n - 1]?.date ?? e.d, chapters, rival: partner, value: Math.max(...e.players.map((p) => ovr(p.id))),
      title: gone.length && came.length ? tx(`${lastName(best(came).name)} por ${lastName(best(gone).name)}`, `${lastName(best(came).name)} for ${lastName(best(gone).name)}`) : tx(`El traspaso de ${lastName(star.name)}`, `The ${lastName(star.name)} trade`),
      text: now ? tx(`Desde el traspaso, el equipo va ${wlo(now)}.${was ? ` Antes iba ${wlo(was)}.` : ''}`, `Since the trade the team is ${wlo(now)}.${was ? ` Before it, ${wlo(was)}.` : ''}`) : chapters[0].text,
      next: !open ? undefined : meeting && !met.length ? (who
        ? meeting.away ? tx(`Sigue el ${shortDate(meeting.date)}: visitan a los ${team} de ${who}`, `Goes on ${shortDate(meeting.date)}: they visit ${who}'s ${team}`) : tx(`Sigue el ${shortDate(meeting.date)}: ${who} vuelve con los ${team}`, `Goes on ${shortDate(meeting.date)}: ${who} is back with the ${team}`)
        : tx(`Sigue el ${shortDate(meeting.date)} contra los ${team}`, `Goes on ${shortDate(meeting.date)} against the ${team}`))
        : continues(x),
      ends: [],
    }];
  });
  // Only the trades that move the needle: the two with the best players.
  return stories.sort((a, b) => b.value - a.value).slice(0, 2).map(({ value: _, ...s }) => s);
}
const listNames = (names: string[]) => (names.length > 3 ? `${names.slice(0, 2).join(', ')} ${tx(`y ${word(names.length - 2)} más`, `and ${word(names.length - 2)} more`)}` : join(names));

/* Rivals --------------------------------------------------------------------------- */

function rivalStories(x: Context): Storyline[] {
  const { v, n } = x;
  const done = x.segments.flat();
  return [...new Set(done.map((d) => d.s.rival))].flatMap((rival): Storyline[] => {
    if (!v.games.slice(0, n).filter((g) => g.rival === rival).every(v.resultOf)) return [];
    const met = done.filter((d) => d.s.rival === rival);
    const first = met.findIndex((d) => d.outcome === 'won');
    const settled = first >= 0;
    const story = settled ? met.slice(0, first + 1) : met;
    const lost = story.filter((d) => d.outcome === 'lost').length;
    if (lost < HOODOO) return [];
    const name = x.name(rival), next = v.games.slice(n).find((g) => g.rival === rival);
    // In the later seasons, a calendar with gaps does not say whether they meet again.
    const open = !settled && !x.ended && (!!next || !v.whole);
    // Two series and no more are too few to call it a jinx.
    if (!settled && !open && lost <= HOODOO) return [];
    const r = recordOf(met.slice(0, settled ? first : undefined));
    const where = next && (next.away ? tx(`en ${cityOf(teamByAbbr(v.f, rival), rival)}`, `in ${cityOf(teamByAbbr(v.f, rival), rival)}`) : tx('en casa', 'at home'));
    let losses = 0;
    const count = settled ? first : met.length;
    return [{
      id: `rival-${rival}`, kind: 'rival', open, from: story[0].from, to: open ? undefined : story[story.length - 1].to, rival,
      title: settled ? tx(`Cuenta saldada con los ${name}`, `Even with the ${name}`) : tx(`Los ${name} se les atragantan`, `They cannot beat the ${name}`),
      chapters: story.map((d) => {
        if (d.outcome === 'lost') losses++;
        const title = d.outcome === 'won' ? tx('Por fin', 'At last') : d.outcome === 'split' ? tx('Una serie empatada', 'A series split')
          : losses === 1 ? tx('El primer golpe', 'The first blow') : losses === 2 ? tx('Otra serie perdida', 'Another series lost') : tx(`Y ya son ${word(losses)} series perdidas`, `That makes ${word(losses)} series lost`);
        return { date: d.from, to: d.to, tone: d.outcome === 'won' ? 'ok' : d.outcome === 'lost' ? 'bad' : 'plain', title, text: line(x, d) };
      }),
      text: settled ? tx(`Les ganaron una serie después de ${word(count)} sin conseguirlo (${wlo(r)}).`, `They won a series after ${word(count)} without one (${wlo(r)}).`)
        : open ? tx(`Llevan ${seriesWord(count)} contra ellos esta temporada y no han ganado ninguna (${wlo(r)}).`, `They have played them in ${seriesWord(count)} this season and won none (${wlo(r)}).`) : tx(`Jugaron ${seriesWord(count)} contra ellos y no ganaron ninguna (${wlo(r)}).`, `They played them in ${seriesWord(count)} and won none (${wlo(r)}).`),
      next: open && next ? tx(`Sigue el ${shortDate(next.date)} ${where}`, `Goes on ${shortDate(next.date)} ${where}`) : undefined,
      ends: open ? [{ up: true, text: tx('Ganarles una serie salda la cuenta', 'Winning a series against them settles the score') }] : [],
    }];
  });
}

/* In the news ---------------------------------------------------------------------- */

export interface StoryNews { label: string; title: string; text: string }
const withEnd = (s: Storyline) => `${s.text}${s.ends[0] ? ` ${s.ends[0].text}.` : ''}`;

/** The open story a game to come belongs to. `n`: games played before it. */
export function storyBefore(v: SeasonView, n: number): StoryNews | undefined {
  const game = v.games[n];
  const open = storylines(v, n).filter((s) => s.open);
  const s = open.find((y) => y.rival && y.rival === game?.rival) ?? open.find((y) => y.kind === 'slump' || y.kind === 'streak');
  return s && { label: `${tx('La trama · Capítulo', 'The story · Chapter')} ${s.chapters.length + 1}`, title: s.title, text: withEnd(s) };
}

/** The chapter that a game you played adds to a story, when a series ends with it. `n`: its number, counting it. */
export function storyAfter(v: SeasonView, n: number): StoryNews | undefined {
  const game = v.games[n - 1];
  if (!game) return undefined;
  const chapterOf = (s: Storyline) => s.chapters.map((c) => c.to ?? c.date).lastIndexOf(game.date);
  // Of a doubleheader, only the second game can end the series.
  const fresh = v.games[n]?.date === game.date ? [] : storylines(v, n).filter((s) => chapterOf(s) >= 0);
  // A story that ends today comes first, then the one about this rival.
  const s = fresh.find((y) => !y.open) ?? fresh.find((y) => y.rival === game.rival) ?? fresh[0];
  if (!s) return undefined;
  const k = chapterOf(s);
  return { label: `${s.title} · ${tx('Capítulo', 'Chapter')} ${k + 1}`, title: s.chapters[k].title, text: withEnd(s) };
}
