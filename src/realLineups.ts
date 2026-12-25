import type { Game } from './schedule';
import type { Franchise, Guest, Player } from './types';
import { isMine } from './types';
import { readLineupsScreen, type LineupsRow, type LineupsScreen } from './lineupsScreen';
import { guestId, matchPlayer } from './players';
import { DEFAULT_PREP, loadImage, recognizeNames, recognizeTable, type OcrWord } from './ocr';

/** Real batting orders of the 2026 season (scripts/build-lineups.mjs), loaded when game day opens. */
interface LineupFile { built: string; players: Record<string, [string, string]>; games: Record<string, [number, number, number[], number[]]> }

let cache: Promise<LineupFile | null> | null = null;
export function loadLineups(): Promise<LineupFile | null> {
  cache ??= fetch(`${import.meta.env.BASE_URL}data/lineups-2026.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return cache;
}

export interface RealSide { sp?: string; order: { name: string; pos: string }[] }
export interface RealLineup { built: string; mine: RealSide; theirs: RealSide }

/** What the real teams played in this game (or the lineup expected, when the data has it). */
export function realLineup(file: LineupFile, game: Game, me: string): RealLineup | null {
  const key = game.away ? `${game.date}-${me}-${game.rival}-${game.n}` : `${game.date}-${game.rival}-${me}-${game.n}`;
  const g = file.games[key];
  if (!g) return null;
  const [asp, hsp, a, h] = g;
  const name = (id: number) => file.players[id]?.[0];
  const side = (sp: number, ids: number[]): RealSide => ({ sp: sp ? name(sp) : undefined, order: ids.map((id) => ({ name: name(id) ?? '?', pos: file.players[id]?.[1] ?? '' })) });
  const away = side(asp, a), home = side(hsp, h);
  return { built: file.built, mine: game.away ? away : home, theirs: game.away ? home : away };
}

export const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\b(jr|sr|ii|iii|iv)\b/g, ' ').replace(/\s+/g, ' ').trim();

/** The player of your save with this name (real lineups use the same names as the rosters). */
export function findByName(players: Player[], name: string) {
  const n = norm(name);
  return players.find((p) => norm(p.name) === n);
}

/** Keys of a game for the lineups saved from photos. */
export const lineupKey = (g: Game) => `${g.date}-${g.rival}-${g.n}`;

/** Smallest edit distance between `needle` and any piece of `hay`. */
function fuzzyFind(hay: string, needle: string): number {
  const m = needle.length;
  let prev = Array.from({ length: m + 1 }, (_, i) => i);
  let best = prev[m];
  for (let j = 1; j <= hay.length; j++) {
    const cur = [0];
    for (let i = 1; i <= m; i++) cur[i] = Math.min(prev[i] + 1, cur[i - 1] + 1, prev[i - 1] + (needle[i - 1] === hay[j - 1] ? 0 : 1));
    best = Math.min(best, cur[m]);
    prev = cur;
  }
  return best;
}

/** A batting order read from a photo: ids in order, their positions, and who is not in the save. */
export interface OrderRead { ids: string[]; pos: string[]; guests: Record<string, Guest> }
type Side = 'mine' | 'theirs';
const emptyOrder = (): OrderRead => ({ ids: [], pos: [], guests: {} });

/** Words on one line, cut where a wide gap opens, with their box in the photo. */
export interface TextRun { x0: number; x1: number; y: number; h: number; text: string }

/** The player of these a line names: 3 full name, 2 surname, 1 surname with a typo; half more with his initial. */
function playerInLine(line: string, players: Player[]) {
  let best: { p: Player; score: number } | undefined;
  for (const p of players) {
    const full = norm(p.name);
    const parts = full.split(' ');
    const last = parts.slice(1).join(' ') || full;
    let score = -1;
    if (line.includes(full)) score = 3;
    else if (last.length >= 4 && line.includes(last)) score = 2;
    else if (last.length >= 6 && fuzzyFind(line.replace(/ /g, ''), last.replace(/ /g, '')) <= 1) score = 1;
    if (score < 0) continue;
    // Same surname on both teams or twice in one: the initial before it decides.
    if (score < 3 && parts.length > 1 && new RegExp(`\\b${parts[0][0]}\\b|\\b${parts[0]}\\b`).test(line)) score += 0.5;
    if (!best || score > best.score) best = { p, score };
  }
  return best;
}

/** A name as it may be in a line of the lineup: «3 J. Peña SS .271» → «J. Peña». */
function nameIn(text: string): string {
  const words = text.split(/\s+/).map((w) => w.replace(/[^\p{L}.'-]/gu, '')).filter((w) => /^\p{Lu}(\.|[\p{L}'.-]+)$/u.test(w) && !/^([123]B|SS|LF|CF|RF|DH|SP|RP|CP|AVG|OVR|HR|RBI|OPS)$/.test(w));
  const name = words.join(' ');
  return name.replace(/[^\p{L}]/gu, '').length >= 4 ? name : '';
}
const posIn = (text: string) => text.match(/(?:^|\s)(1B|2B|3B|SS|LF|CF|RF|DH|C)(?=\s|$)/)?.[1] ?? '';

/**
 * Batting orders in a photo of the game's lineup screen: the lines that name players of both teams
 * tell where each order is and how far apart its rows are. The rows left between them are batters
 * too, even if your save has them on another team or nowhere; above and below, where there may be
 * headers, only the players your save knows count.
 */
export function parseLineupRuns(runs: TextRun[], mine: Player[], theirs: Player[], all: Player[]): Record<Side, OrderRead> {
  const mineIds = new Set(mine.map((p) => p.id));
  const both = [...mine, ...theirs];
  const hits: Record<Side, { run: TextRun; id: string }[]> = { mine: [], theirs: [] };
  const free: TextRun[] = [];
  for (const run of runs) {
    const line = norm(run.text);
    if (line.length < 4) continue;
    const best = playerInLine(line, both);
    const list = best && hits[mineIds.has(best.p.id) ? 'mine' : 'theirs'];
    if (!best) free.push(run);
    else if (!list!.some((h) => h.id === best.p.id) && list!.length < 9) list!.push({ run, id: best.p.id });
  }
  const orderOf = (side: Side): OrderRead => {
    const out = emptyOrder();
    const add = (id: string, run: TextRun) => { if (!out.ids.includes(id) && out.ids.length < 9) { out.ids.push(id); out.pos.push(posIn(run.text)); } };
    const rows = [...hits[side]].sort((a, b) => a.run.y - b.run.y);
    const gaps = rows.slice(1).map((r, i) => r.run.y - rows[i].run.y).filter((g, i) => g > rows[i].run.h);
    if (rows.length < 3 || !gaps.length) { for (const r of rows) add(r.id, r.run); return out; }
    const pitch = Math.min(...gaps);
    const x0 = Math.min(...rows.map((r) => r.run.x0)), x1 = Math.max(...rows.map((r) => r.run.x1));
    const at = (y: number) => free.find((r) => Math.abs(r.y - y) < pitch * 0.3 && Math.min(r.x1, x1) - Math.max(r.x0, x0) > (r.x1 - r.x0) / 2);
    /** Someone of the save by full name, or initial and surname. */
    const known = (run: TextRun) => { const k = playerInLine(norm(run.text), all); return k && k.score >= 2.5 ? k.p.id : undefined; };
    const above: { run: TextRun; id: string }[] = [];
    let missing = 9 - rows.length;
    const between = rows.slice(1).map((r, i) => {
      const from = rows[i].run.y, n = Math.round((r.run.y - from) / pitch);
      const found: { run: TextRun; id: string }[] = [];
      for (let k = 1; k < n && missing > 0; k++) {
        const run = at(from + ((r.run.y - from) * k) / n);
        const name = run && nameIn(run.text);
        const id = run && (known(run) ?? (name ? guestId(name) : undefined));
        if (id) { found.push({ run, id }); missing--; }
      }
      return found;
    });
    for (let y = rows[0].run.y - pitch; missing > 0; y -= pitch) {
      const run = at(y);
      const id = run && known(run);
      if (!id) break;
      above.unshift({ run, id });
      missing--;
    }
    const below: { run: TextRun; id: string }[] = [];
    for (let y = rows[rows.length - 1].run.y + pitch; missing > 0; y += pitch) {
      const run = at(y);
      const id = run && known(run);
      if (!id) break;
      below.push({ run, id });
      missing--;
    }
    for (const r of [...above, ...rows.flatMap((r, i) => [r, ...(between[i] ?? [])]), ...below]) add(r.id, r.run);
    return out;
  };
  return { mine: orderOf('mine'), theirs: orderOf('theirs') };
}

/**
 * The words of the photo as short runs: words on one line, cut where a wide gap opens. The game
 * shows both lineups side by side, so one line of text holds a batter of each team.
 */
export function wordRuns(words: OcrWord[]): TextRun[] {
  const sorted = [...words].filter((w) => w.text.trim()).sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
  const lines: OcrWord[][] = [];
  for (const w of sorted) {
    const cy = (w.y0 + w.y1) / 2;
    const line = lines.find((l) => { const h = l[0].y1 - l[0].y0; return Math.abs((l[0].y0 + l[0].y1) / 2 - cy) < h * 0.5; });
    if (line) line.push(w); else lines.push([w]);
  }
  const runs: TextRun[] = [];
  for (const l of lines) {
    l.sort((a, b) => a.x0 - b.x0);
    const h = Math.max(...l.map((w) => w.y1 - w.y0));
    let cur: OcrWord[] = [];
    const flush = () => {
      if (cur.length) runs.push({ x0: cur[0].x0, x1: cur[cur.length - 1].x1, y: cur.reduce((a, w) => a + (w.y0 + w.y1) / 2, 0) / cur.length, h, text: cur.map((w) => w.text).join(' ') });
      cur = [];
    };
    for (const w of l) {
      if (cur.length && w.x0 - cur[cur.length - 1].x1 > h * 1.6) flush();
      cur.push(w);
    }
    flush();
  }
  return runs;
}

/** The game's Lineups screen of one team: every row is a batter of that team, whoever has him in your save. */
export function orderFromRows(rows: LineupsRow[], mine: Player[], theirs: Player[], all: Player[], side: Side): Record<Side, OrderRead> {
  const count = (list: Player[]) => rows.filter((r) => matchPlayer(r.name, list, list)).length;
  const a = count(mine), b = count(theirs);
  // Whose it is: the team most of them play for; when the names don't tell, the one on screen.
  const whose: Side = a >= b + 2 ? 'mine' : b >= a + 2 ? 'theirs' : side;
  const own = whose === 'mine' ? mine : theirs;
  const out = emptyOrder();
  for (const r of rows.slice(0, 9)) {
    const p = matchPlayer(r.name, own, all);
    const id = p?.id ?? guestId(r.name);
    if (out.ids.includes(id)) continue;
    out.ids.push(id);
    out.pos.push(r.pos);
    if (!p) out.guests[id] = { bats: r.bats, ovr: r.ovr };
  }
  return { mine: emptyOrder(), theirs: emptyOrder(), [whose]: out };
}

/** A batting order, not the bench or the bullpen: its title says so or, unread, each row has its own position. */
const isOrder = (ls: LineupsScreen) => !ls.bench && !ls.rotation && (!!ls.vs || (ls.rows.length >= 7 && new Set(ls.rows.map((r) => r.pos).filter((p) => p && !['SP', 'RP', 'CP'].includes(p))).size >= 6));

/** `side`: whose order it is when the names in the photo don't tell. */
export async function readLineupPhoto(file: File, f: Franchise, rivalName: string | undefined, side: Side, onProgress?: (p: number) => void) {
  const img = await loadImage(file);
  const bats = (p: Player) => !['SP', 'RP', 'CP'].includes(p.primaryPosition);
  const mine = f.players.filter((p) => isMine(p) && bats(p));
  const theirs = rivalName ? f.players.filter((p) => p.team === rivalName && bats(p)) : [];
  // Two players may share a name: a batter goes before a pitcher.
  const all = [...f.players.filter(bats), ...f.players.filter((p) => !bats(p))];
  return readLineupImage(img, mine, theirs, all, side, onProgress);
}

/**
 * Reads the photo as the basketball app does (the usual reading, then its three readings of loose
 * names) and once more deciding light or dark text area by area, because here the selected batter
 * is a light row on a dark screen. The best reading of each team wins.
 */
export async function readLineupImage(img: HTMLImageElement, mine: Player[], theirs: Player[], all: Player[], side: Side, onProgress?: (p: number) => void) {
  const reads: Record<Side, OrderRead>[] = [];
  const add = (words: OcrWord[]) => { reads.push(parseLineupRuns(wordRuns(words), mine, theirs, all)); };
  const addTable = ({ text, words }: { text: string; words: OcrWord[] }) => {
    add(words);
    // The text line by line has no places, so only the players of both teams can be told in it.
    const lines = text.split(/\r?\n/).map((l, y) => ({ x0: 0, x1: 0, y, h: 1, text: l }));
    reads.push(parseLineupRuns(lines, mine, theirs, all));
  };
  const tables = await recognizeTable(img, DEFAULT_PREP, (p) => onProgress?.(p * 0.4));
  // The game's Lineups screen of one team: its batting order, read row by row.
  for (const { text, words } of tables) if (/\bBAT[S8]\b/i.test(text)) {
    const ls = await readLineupsScreen(img, words, text);
    if (ls) return isOrder(ls) ? orderFromRows(ls.rows, mine, theirs, all, side) : { mine: emptyOrder(), theirs: emptyOrder() };
  }
  tables.forEach(addTable);
  for (const words of await recognizeNames(img, (p) => onProgress?.(0.4 + p * 0.6))) add(words);
  const best = (s: Side) => {
    const own = new Set((s === 'mine' ? mine : theirs).map((p) => p.id));
    const hits = (r: OrderRead) => r.ids.filter((id) => own.has(id)).length;
    return reads.map((r) => r[s]).sort((a, b) => hits(b) - hits(a) || b.ids.length - a.ids.length)[0];
  };
  return { mine: best('mine'), theirs: best('theirs') };
}
