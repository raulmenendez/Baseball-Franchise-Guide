/** The box score of your games: what a photo of «Box Score» says, ready to review, where it goes and what the report tells of it. */
import type { BoxRead } from './boxScorePhoto';
import type { ReportPart } from './gameReport';
import type { Result } from './gameSeries';
import { tx } from './i18n';
import { nickname, teamByAbbr, type LeagueTeam } from './league';
import { cap, join, nameOf } from './newsWords';
import { matchPlayer } from './players';
import { gameKey, type Game } from './schedule';
import type { BoxBatter, BoxPitcher, Franchise, GameBox, TeamBox } from './types';

export const COLUMNS = { bat: ['AB', 'R', 'H', 'RBI', 'BB', 'SO'], pitch: ['IP', 'H', 'R', 'ER', 'BB', 'SO'] } as const;
type Extra = 'd2' | 'd3' | 'hr' | 'sb';

/** A row to review: its numbers as written, '' when not read. */
export interface SheetRow { name: string; tag?: string; values: string[]; doubt: boolean[] }
/** A table to review. `day`: «5-30», '' when the photo does not say it. */
export interface BoxSheet { id: string; day: string; team: string; kind: 'bat' | 'pitch'; rows: SheetRow[]; totals: string[]; extras: { kind: Extra; name: string; n: number }[] }

/** Innings as the game writes them («5.2») into outs. */
export const outsOf = (ip: string) => { const m = ip.match(/^(\d{1,2})(?:\.([012]))?$/); return m ? Number(m[1]) * 3 + Number(m[2] ?? 0) : undefined; };
export const inningsOf = (outs: number) => `${Math.floor(outs / 3)}.${outs % 3}`;
const isInnings = (kind: BoxSheet['kind'], c: number) => kind === 'pitch' && c === 0;
const numberOf = (kind: BoxSheet['kind'], c: number, x: string) => (isInnings(kind, c) ? outsOf(x) : /^\d{1,2}$/.test(x) ? Number(x) : undefined);
const written = (kind: BoxSheet['kind'], c: number, n: number | undefined) => (n === undefined ? '' : !isInnings(kind, c) ? String(n) : n % 10 > 2 ? '' : `${Math.floor(n / 10)}.${n % 10}`);

/** Columns whose numbers do not add up to their total, or with one missing. */
export const wrongColumns = (s: BoxSheet): number[] => COLUMNS[s.kind].map((_, c) => c).filter((c) => {
  const list = s.rows.map((r) => numberOf(s.kind, c, r.values[c]));
  return list.some((x) => x === undefined) || list.reduce<number>((a, x) => a + x!, 0) !== numberOf(s.kind, c, s.totals[c]);
});

const POSITIONS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH', 'P', 'PH', 'PR'];
/** «Carlos Correa, 38» → his name and 3B. */
function batterText(text: string): { name: string; tag?: string } {
  const [name, rest = ''] = text.split(/\s*[,;]\s*/, 2);
  const pos = rest.toUpperCase().split(/[\s-]+/)[0].replace(/^([123])[8D]$/, '$1B').replace(/^[S5][S5]$/, 'SS');
  return { name: cleanName(name.replace(/^[a-z\d]\s*-\s*/, '')), tag: POSITIONS.includes(pos) ? pos : undefined };
}
/** «Ronel Blanco (L, 2-6)» → his name and L. */
function pitcherText(text: string): { name: string; tag?: string } {
  const m = text.match(/^([^([{]+)(?:[([{]\s*([A-Z]+))?/);
  const dec = m?.[2];
  return { name: cleanName(m?.[1] ?? text), tag: dec && (/^W/.test(dec) ? 'W' : /^H/.test(dec) ? 'HLD' : /^[S5]V?/.test(dec) ? 'SV' : dec === 'L' ? 'L' : undefined) };
}
const cleanName = (x: string) => x.replace(/^[^\p{L}]+|[^\p{L}.]+$/gu, '').replace(/\s+/g, ' ').trim();

/** «HR: Carlos Correa (7), Cam Smith 2 (7)», which may go on in the next line. */
function extrasOf(notes: string[]): BoxSheet['extras'] {
  const KEYS: Record<string, Extra> = { '2B': 'd2', '28': 'd2', '3B': 'd3', '38': 'd3', HR: 'hr', SB: 'sb' };
  const lines: string[] = [];
  for (const x of notes) if (/^\W*[A-Z\d]{2,6}\s*:/.test(x)) lines.push(x); else if (lines.length && /\(\d+\)/.test(x)) lines[lines.length - 1] += ` ${x}`;
  return lines.flatMap((line) => {
    const kind = KEYS[line.match(/([A-Z\d]{2,6})\s*:/)![1]];
    return kind ? [...line.slice(line.indexOf(':') + 1).matchAll(/(\p{L}[\p{L}\s.'-]+?)(?:\s+(\d))?\s*\(\d+\)/gu)].map((m) => ({ kind, name: cleanName(m[1]), n: Number(m[2] ?? 1) })) : [];
  });
}

/** What was read of a table, ready to review: a single number missing in a column comes from its total. */
export function sheetOf(read: BoxRead, f: Franchise, me: string | undefined): BoxSheet {
  const { kind } = read.table;
  const team = read.team ? teamByAbbr(f, read.team) : undefined;
  const own = !team ? [] : f.players.filter((p) => p.team === (team.abbr === me ? undefined : team.name));
  const rows = read.table.rows.map((r): SheetRow => {
    const { name, tag } = kind === 'bat' ? batterText(r.text) : pitcherText(r.text);
    const known = matchPlayer(name, own, own);
    return { name: known?.name ?? name, tag, values: r.values.map((n, c) => written(kind, c, n)), doubt: r.values.map((n, c) => !r.sure[c] || !written(kind, c, n)) };
  });
  const day = read.month && read.day ? `${read.month}-${read.day}` : '';
  const s: BoxSheet = { id: `${read.team ?? '?'}-${kind}`, day, team: read.team ?? '', kind, rows, totals: read.table.totals.map((n, c) => written(kind, c, n)), extras: extrasOf(read.notes) };
  for (const c of wrongColumns(s)) {
    const blank = rows.filter((r) => !r.values[c]);
    // The only one in doubt gives way to the total, when it was read as well as the rest.
    const loose = blank.length ? blank : rows.filter((r) => r.doubt[c]);
    const total = numberOf(kind, c, s.totals[c]);
    if (loose.length !== 1 || total === undefined) continue;
    const left = total - rows.reduce((sum, r) => sum + (r === loose[0] ? 0 : numberOf(kind, c, r.values[c]) ?? 0), 0);
    if (left >= 0 && left <= (isInnings(kind, c) ? 27 : 12)) loose[0].values[c] = isInnings(kind, c) ? inningsOf(left) : String(left);
  }
  return s;
}

/** Another photo of the same table counts when it was read better. One without a day belongs to the last game. */
export function addSheet(prev: BoxSheet[], next: BoxSheet): BoxSheet[] {
  const days = [...new Set(prev.map((x) => x.day))];
  const day = next.day || days[days.length - 1] || '';
  // The first ones may have come without it.
  const list = day ? prev.map((x) => (x.day ? x : { ...x, day })) : prev;
  const sheet = { ...next, day };
  const same = list.find((x) => x.id === sheet.id && x.day === day);
  if (!same) return [...list, sheet];
  return wrongColumns(sheet).length < wrongColumns(same).length ? list.map((x) => (x === same ? sheet : x)) : list;
}

/** Runs of both teams by their tables, yours first: the batters say theirs and the pitchers, the other's. */
export function runsIn(sheets: BoxSheet[], me: string | undefined): [number | undefined, number | undefined] {
  const total = (mine: boolean) => {
    const bat = sheets.find((s) => s.kind === 'bat' && s.team && (s.team === me) === mine);
    const pitch = sheets.find((s) => s.kind === 'pitch' && s.team && (s.team === me) !== mine);
    const read = (s: BoxSheet | undefined, c: number) => (s && !wrongColumns(s).includes(c) ? numberOf(s.kind, c, s.totals[c]) : undefined);
    return read(bat, 1) ?? read(pitch, 2);
  };
  return [total(true), total(false)];
}

/** What the batters of a team and the pitchers of the other should agree on and do not: both tables may add up and be wrong. */
export function clashes(sheets: BoxSheet[]): { bat: BoxSheet; pitch: BoxSheet; what: string[] }[] {
  const PAIRS = [['R', 1, 2], ['H', 2, 1], ['BB', 4, 4], ['SO', 5, 5]] as const;
  return sheets.filter((s) => s.kind === 'bat' && s.team).flatMap((bat) => {
    const pitch = sheets.find((s) => s.kind === 'pitch' && s.team && s.team !== bat.team);
    if (!pitch) return [];
    const what = PAIRS.filter(([, b, p]) => !wrongColumns(bat).includes(b) && !wrongColumns(pitch).includes(p) && bat.totals[b] !== pitch.totals[p]).map(([name]) => name);
    return what.length ? [{ bat, pitch, what }] : [];
  });
}

/** Your games these tables may be of, the likeliest first. */
export function gamesFor(sheets: BoxSheet[], games: Game[], f: Franchise, me: string | undefined): { list: Game[]; sure: boolean } {
  const rival = sheets.map((s) => s.team).find((x) => x && x !== me);
  const [month, day] = (sheets.find((s) => s.day)?.day ?? '').split('-').map(Number);
  const [a, b] = runsIn(sheets, me);
  const today = f.currentDate ?? '9999';
  const scored = games.filter((g) => !rival || g.rival === rival).map((g) => {
    const r = f.results?.[gameKey(g)];
    const on = !!day && Number(g.date.slice(5, 7)) === month && Number(g.date.slice(8)) === day;
    const fits = !!r && r[0] === a && r[1] === b;
    return { g, points: (on ? 8 : 0) + (fits ? 4 : 0) + (r && !fits && a !== undefined && b !== undefined ? -2 : 0) + (g.date <= today ? 1 : 0), on, fits };
  }).sort((x, y) => y.points - x.points || (y.g.date <= today ? y.g.date.localeCompare(x.g.date) : x.g.date.localeCompare(y.g.date)));
  return { list: scored.map((x) => x.g), sure: !!scored[0] && (scored[0].on || (!!rival && scored[0].fits)) };
}

/** Notes the tables in a game; the result too, when it had none. */
export function noteBox(f: Franchise, game: Game, sheets: BoxSheet[], me: string | undefined): Franchise {
  const key = gameKey(game);
  const side = (mine: boolean): TeamBox | undefined => {
    const own = sheets.filter((s) => s.team && (s.team === me) === mine);
    const was = f.boxScores?.[key]?.[mine ? 'mine' : 'theirs'];
    if (!own.length) return was;
    const bat = own.find((s) => s.kind === 'bat'), pitch = own.find((s) => s.kind === 'pitch');
    const out: TeamBox = { ...was };
    if (bat) {
      const rows = bat.rows.map((r): BoxBatter => {
        const [ab, runs, h, rbi, bb, so] = r.values.map(Number);
        return { name: r.name, ...(r.tag ? { pos: r.tag } : {}), ab, r: runs, h, rbi, bb, so };
      });
      const names = rows.map((r, i) => ({ id: String(i), name: r.name }));
      // The same notes are in both photos of the team.
      for (const x of own.flatMap((s) => s.extras)) {
        const who = matchPlayer(x.name, names as never, [])?.id;
        const row = who === undefined ? undefined : rows[Number(who)];
        if (row && (x.kind === 'sb' || x.n <= row.h)) row[x.kind] = Math.max(row[x.kind] ?? 0, x.n);
      }
      out.bat = rows;
    }
    if (pitch) out.pitch = pitch.rows.map((r): BoxPitcher => {
      const [h, runs, er, bb, so] = r.values.slice(1).map(Number);
      return { name: r.name, ...(r.tag ? { dec: r.tag as BoxPitcher['dec'] } : {}), outs: outsOf(r.values[0]) ?? 0, h, r: runs, er, bb, so };
    });
    return out;
  };
  const [mine, theirs] = [side(true), side(false)];
  const box: GameBox = { ...(mine ? { mine } : {}), ...(theirs ? { theirs } : {}) };
  const [a, b] = runsIn(sheets, me);
  const fresh = !f.results?.[key] && a !== undefined && b !== undefined && a !== b;
  return { ...f, boxScores: { ...f.boxScores, [key]: box }, ...(fresh ? { results: { ...f.results, [key]: [a, b] } } : {}) };
}

/* ---- What the report tells ---- */

const surname = (name: string) => { const parts = name.replace(/\s+(Jr|Sr|II|III|IV)\.?$/i, '').split(' '); return parts.length > 1 ? parts.slice(1).join(' ') : name; };
const worth = (b: BoxBatter) => b.h + b.rbi + b.r * 0.5 + (b.d2 ?? 0) * 0.5 + (b.d3 ?? 0) + (b.hr ?? 0) * 2 + (b.sb ?? 0) * 0.3;
const bestOf = (list: BoxBatter[] | undefined) => [...(list ?? [])].sort((a, b) => worth(b) - worth(a)).find((b) => worth(b) >= 3);
const count = (n: number, one: [string, string], many: [string, string]) => (n === 1 ? tx(one[0], one[1]) : `${n} ${tx(many[0], many[1])}`);
const thirds = (outs: number) => `${outs >= 3 || !(outs % 3) ? Math.floor(outs / 3) : ''}${['', '⅓', '⅔'][outs % 3]}`;
const innings = (outs: number) => (outs === 3 ? tx('una entrada', 'one inning') : outs < 3 ? tx(`${thirds(outs)} de entrada`, `${thirds(outs)} of an inning`) : tx(`${thirds(outs)} entradas`, `${thirds(outs)} innings`));
const runsText = (n: number) => count(n, ['una carrera', 'one run'], ['carreras', 'runs']);

/** «1 de 4, con un jonrón y 3 carreras impulsadas» */
function atBat(b: BoxBatter): string {
  const did = [
    b.hr && count(b.hr, ['un jonrón', 'a home run'], ['jonrones', 'home runs']),
    b.d3 && count(b.d3, ['un triple', 'a triple'], ['triples', 'triples']),
    b.d2 && count(b.d2, ['un doble', 'a double'], ['dobles', 'doubles']),
    b.rbi && count(b.rbi, ['una carrera impulsada', 'one RBI'], ['carreras impulsadas', 'RBI']),
    b.sb && count(b.sb, ['una base robada', 'a stolen base'], ['bases robadas', 'stolen bases']),
  ].filter((x): x is string => !!x);
  return `${tx(`${b.h} de ${b.ab}`, `${b.h}-for-${b.ab}`)}${did.length ? tx(`, con ${join(did)}`, ` with ${join(did)}`) : ''}`;
}

/** The hitters and the pitchers of the game, from its box score. */
export function boxParts(f: Franchise, game: Game, result: Result, me: LeagueTeam): ReportPart[] {
  const box = f.boxScores?.[gameKey(game)];
  if (!box) return [];
  const [mine, them] = [nickname(me), nameOf(f, game.rival)];
  const win = result[0] > result[1];
  const parts: ReportPart[] = [];

  const bat = box.mine?.bat;
  const star = bestOf(bat);
  const rivalStar = bestOf(box.theirs?.bat);
  const text: string[] = [];
  if (star) text.push(tx(`${star.name} bateó ${atBat(star)}.`, `${star.name} went ${atBat(star)}.`));
  const next = bestOf(bat?.filter((b) => b !== star));
  if (next) text.push(tx(`${next.name} hizo ${atBat(next)}.`, `${next.name} added a ${atBat(next)}.`));
  const others = (bat ?? []).filter((b) => b.hr && b !== star && b !== next);
  if (others.length) text.push(tx(`También ${others.length === 1 ? 'conectó' : 'conectaron'} jonrón ${join(others.map((b) => b.name))}.`, `${join(others.map((b) => b.name))} also homered.`));
  const cold = (bat ?? []).filter((b) => !b.h && b.ab >= 4 && b.so >= 3).sort((a, b) => b.so - a.so)[0];
  if (cold) text.push(tx(`Mal día para ${cold.name}: 0 de ${cold.ab} y ${cold.so} ponches.`, `A rough day for ${cold.name}: 0-for-${cold.ab} with ${cold.so} strikeouts.`));
  const hits = [bat, box.theirs?.bat].map((list) => list?.reduce((n, b) => n + b.h, 0));
  if (hits[0] !== undefined && hits[1] !== undefined) text.push(hits[0] === hits[1] ? tx(`Los dos equipos sumaron ${count(hits[0], ['un hit', ''], ['hits', ''])}.`, `Both teams had ${count(hits[0], ['', 'one hit'], ['', 'hits'])}.`) : tx(`En hits, ${hits[0]} de los ${mine} y ${hits[1]} de los ${them}.`, `The ${mine} had ${hits[0]} hits and the ${them}, ${hits[1]}.`));
  if (rivalStar) text.push(tx(`Por los ${them}, el mejor fue ${rivalStar.name}: ${atBat(rivalStar)}.`, `For the ${them}, ${rivalStar.name} was the best: ${atBat(rivalStar)}.`));
  if (text.length) parts.push({
    title: star && win && (star.hr ?? 0) >= 2 ? tx(`${star.hr} jonrones de ${surname(star.name)}`, `${star.hr} home runs for ${surname(star.name)}`)
      : star && win && star.rbi >= 3 ? tx(`${surname(star.name)} trajo las carreras`, `${surname(star.name)} drove them in`)
      : star && star.h >= 3 ? tx(`El día de ${surname(star.name)}`, `${surname(star.name)}’s day`)
      : !win && rivalStar && rivalStar.rbi >= 3 ? tx(`${surname(rivalStar.name)} hizo el daño`, `${surname(rivalStar.name)} did the damage`) : tx('Con el bate', 'At the plate'),
    text: text.join(' '),
  });

  const pitch = box.mine?.pitch;
  const lines: string[] = [];
  const did = (p: BoxPitcher) => tx(`${innings(p.outs)}, con ${count(p.so, ['un ponche', ''], ['ponches', ''])} y ${p.r ? `${runsText(p.r)} ${p.r === 1 ? 'permitida' : 'permitidas'}` : 'sin permitir carreras'}`, `${innings(p.outs)}, with ${count(p.so, ['', 'one strikeout'], ['', 'strikeouts'])} and ${p.r ? runsText(p.r) : 'no runs'} allowed`);
  const decided = (p: BoxPitcher) => (p.dec === 'W' ? tx(', y se llevó la victoria', ', and got the win') : p.dec === 'L' ? tx(', y cargó con la derrota', ', and took the loss') : '');
  if (pitch?.length) {
    const [first, ...pen] = pitch;
    lines.push(tx(`${first.name} abrió y lanzó ${did(first)}${decided(first)}.`, `${first.name} started and threw ${did(first)}${decided(first)}.`));
    if (pen.length) {
      const [outs, r] = [pen.reduce((n, p) => n + p.outs, 0), pen.reduce((n, p) => n + p.r, 0)];
      lines.push(r ? tx(`El bullpen permitió ${runsText(r)} en ${innings(outs)}.`, `The bullpen allowed ${runsText(r)} in ${innings(outs)}.`) : tx(`El bullpen no permitió carreras en ${innings(outs)}.`, `The bullpen did not allow a run in ${innings(outs)}.`));
    }
    for (const p of pen) if (p.dec === 'W' || p.dec === 'L') lines.push(p.dec === 'W' ? tx(`La victoria fue para ${p.name}.`, `${p.name} got the win.`) : tx(`La derrota fue para ${p.name}.`, `${p.name} took the loss.`));
    const saved = pen.find((p) => p.dec === 'SV');
    if (saved) lines.push(tx(`${saved.name} salvó el partido.`, `${saved.name} got the save.`));
  }
  const theirs = box.theirs?.pitch?.[0];
  if (theirs) lines.push(tx(`Por los ${them}, ${theirs.name} lanzó ${did(theirs)}${decided(theirs)}.`, `For the ${them}, ${theirs.name} threw ${did(theirs)}${decided(theirs)}.`));
  if (lines.length) {
    const [first, ...pen] = pitch ?? [];
    parts.push({
      title: first && first.so >= 8 ? tx(`${first.so} ponches de ${surname(first.name)}`, `${first.so} strikeouts for ${surname(first.name)}`)
        : pen.length && !pen.some((p) => p.r) && pen.reduce((n, p) => n + p.outs, 0) >= 6 ? tx('El bullpen no falló', 'The bullpen held') : tx('En el montículo', 'On the mound'),
      text: lines.map(cap).join(' '),
    });
  }
  return parts;
}
