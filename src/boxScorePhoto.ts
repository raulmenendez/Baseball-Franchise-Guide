/**
 * «Box Score» of a game, one team at a time: its batters (AB, R, H, RBI, BB, SO), some notes (2B, HR, SB…)
 * and, further down, its pitchers (IP, H, R, ER, BB, SO), each table with its totals. The numbers are in
 * six columns the same distance apart: they say where the rest is. Then every row is found by its ink,
 * from the totals up, and each name and number is read on its own. The totals check what was read.
 */
import { inkBand, prepScale, recognizeLine, recognizeNumber, type OcrWord } from './ocr';
import { matchTeam } from './photoSync';
import type { LeagueTeam } from './league';

/** A row of a table: its text and its six numbers, as the game writes them (innings: 5.2 is 52). */
export interface BoxRow { text: string; values: (number | undefined)[]; sure: boolean[] }
export interface BoxTable { kind: 'bat' | 'pitch'; rows: BoxRow[]; totals: (number | undefined)[] }
export interface BoxRead { team?: string; /** Of the title (1–12, 1–31) */ month?: number; day?: number; table: BoxTable; /** The lines «2B: …», «HR: …» */ notes: string[] }

/** The screen by its name, at the bottom, or by its totals, which no other one has, in one of the readings. */
export const looksLikeBox = (texts: string[]) => texts.some((x) => /\bB[O0Q]X\s+S[CG][O0]R|\bT[O0]TALS\b/i.test(x));

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** «FINAL: MAY 30, 2026» */
export function dateOf(text: string): [number, number] | undefined {
  const m = text.toUpperCase().match(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]{0,6}\.?\s*([0-9OSIL]{1,2})\s*[,.]/);
  const day = m && Number(m[2].replace(/O/g, '0').replace(/S/g, '5').replace(/[IL]/g, '1'));
  return m && day && day >= 1 && day <= 31 ? [MONTHS.indexOf(m[1]) + 1, day] : undefined;
}

interface Point { x: number; y: number }
/** The six columns: where the first one is, the distance between them and how much a row goes down from left to right. */
function columnsOf(points: Point[], width: number): { x: number; step: number; slope: number } | null {
  let best: { x: number; step: number; score: number; list: Point[] } | null = null;
  // Two numbers of the same row, one column apart, are a guess of the columns: the one with more numbers in its place wins.
  for (const a of points) for (const b of points) {
    const step = b.x - a.x;
    if (step < width * 0.04 || step > width * 0.12 || Math.abs(b.y - a.y) > step * 0.08) continue;
    for (let i = 0; i < 5; i++) {
      const x = a.x - i * step;
      // The names go on the left, five columns wide.
      if (x - 4.6 * step < 0) continue;
      const near = points.filter((p) => { const c = Math.round((p.x - x) / step); return c >= 0 && c <= 5 && Math.abs(p.x - x - c * step) < step * 0.07; });
      const filled = new Set(near.map((p) => Math.round((p.x - x) / step))).size;
      const score = near.length * filled;
      if (filled >= 5 && (!best || score > best.score)) best = { x, step, score, list: near };
    }
  }
  if (!best || best.list.length < 12) return null;
  // Settled with every number in its place.
  const cols = [0, 1, 2, 3, 4, 5].map((c) => best!.list.filter((p) => Math.round((p.x - best!.x) / best!.step) === c).map((p) => p.x)).map((xs, c) => ({ c, x: xs.length ? median(xs) : NaN })).filter((p) => !Number.isNaN(p.x));
  const steps = cols.flatMap((p) => cols.flatMap((q) => (q.c > p.c + 2 ? [(q.x - p.x) / (q.c - p.c)] : [])));
  const step = steps.length ? median(steps) : best.step;
  const slopes = best.list.flatMap((p) => best!.list.flatMap((q) => (q.x - p.x > step * 1.5 && Math.abs(q.y - p.y) < step * 0.16 ? [(q.y - p.y) / (q.x - p.x)] : [])));
  return { x: median(cols.map((p) => p.x - p.c * step)), step, slope: slopes.length ? median(slopes) : 0 };
}

/** Sizes of the screen, in columns: from one row to the next, a capital letter and where the names start. */
const ROW = 0.348, CAPITAL = 0.165, NAMES = -5.45;

export async function readBoxScore(img: HTMLImageElement, reads: { text: string; words: OcrWord[] }[], teams: LeagueTeam[], onProgress?: (p: number) => void): Promise<BoxRead | null> {
  const scale = prepScale(img);
  const words = reads.flatMap((r) => r.words.map((w) => ({ text: w.text, x: (w.x0 + w.x1) / 2 / scale, y: (w.y0 + w.y1) / 2 / scale })));
  const grid = columnsOf(words.filter((w) => /^\d{1,2}$/.test(w.text)), img.naturalWidth);
  if (!grid) return null;
  const { x: x0, step } = grid;
  const figure = CAPITAL * step;
  const totalsAt = words.filter((w) => /^T[O0]TALS$/i.test(w.text));
  // Down to the last row with numbers, which is the totals when their word was not read.
  const inside = words.filter((w) => /^\d{1,2}$/.test(w.text) && [0, 1, 2, 3, 4, 5].some((c) => Math.abs(w.x - x0 - c * step) < step * 0.07));
  const levels = inside.map((w) => w.y - grid.slope * (w.x - x0));
  const lowest = Math.max(...levels.filter((y) => levels.filter((z) => Math.abs(z - y) < step * 0.1).length >= 3));
  const start = totalsAt.length ? Math.max(...totalsAt.map((w) => w.y + grid.slope * (x0 - w.x))) : lowest;
  if (!Number.isFinite(start)) return null;

  /** The middle of a row near `y`, in the names and in the numbers: a photo from a side does not keep them level. */
  const rowAt = (y: number, slope: number) => {
    const find = (from: number, to: number): Point | null => {
      const mid = (from + to) / 2;
      const at = y + slope * mid * step;
      const band = inkBand(img, { x: x0 + from * step, y: at - 0.26 * step, w: (to - from) * step, h: 0.52 * step }, figure);
      return band === null ? null : { x: mid * step, y: band };
    };
    return { name: find(NAMES, NAMES + 1), first: find(-0.2, 0.2), last: find(4.8, 5.2) };
  };
  interface Row { y: number; slope: number; left: number }
  const trace = (y: number, slope: number): Row | null => {
    const r = rowAt(y, slope);
    if (!r.name && !r.first) return null;
    const at = r.first?.y ?? r.name!.y - slope * r.name!.x;
    const s = r.first && r.last ? (r.last.y - r.first.y) / (r.last.x - r.first.x) : slope;
    return { y: at, slope: Math.abs(s - slope) < 0.03 ? s : slope, left: r.name ? r.name.y : at + slope * NAMES * step };
  };
  const nameOf = (r: Row, to = -0.35) => {
    const tilt = Math.abs(r.left - r.y) * (to - NAMES) / -NAMES;
    const h = 0.29 * step + tilt * 0.5;
    const mid = r.left + ((r.y - r.left) * (to - NAMES)) / -NAMES / 2;
    return recognizeLine(img, { x: x0 + (NAMES - 0.1) * step, y: mid - h / 2, w: (to - NAMES + 0.1) * step, h }, figure);
  };
  const cell = (r: Row, c: number) => {
    const w = c === 0 ? 0.56 : 0.5;
    return recognizeNumber(img, { x: x0 + (c - w / 2) * step, y: r.y + r.slope * c * step - 0.13 * step, w: w * step, h: 0.26 * step }, figure);
  };

  const totals: Row = trace(start, grid.slope) ?? { y: start, slope: grid.slope, left: start + grid.slope * NAMES * step };
  const rows: BoxRow[] = [];
  const total = await Promise.all([0, 1, 2, 3, 4, 5].map((c) => cell(totals, c)));
  let team: LeagueTeam | undefined;
  let kind: 'bat' | 'pitch' | undefined;
  let header: Row | undefined;
  let prev = totals;
  for (let i = 0; i < 25 && !header; i++) {
    const y = prev.y - ROW * step;
    if (y < 0) break;
    const row = trace(y, prev.slope);
    if (!row) break;
    prev = row;
    const [a, b] = await nameOf(row);
    const heads = rows.length ? (await recognizeLine(img, { x: x0 - 0.25 * step, y: row.y - 0.14 * step, w: 0.5 * step, h: 0.28 * step }, figure, 'ABIP0123456789.'))[0] : '';
    // The header: the nickname of the team, alone, and letters over the first column.
    const named = [a, b].map((x) => (/[,(]/.test(x) ? undefined : matchTeam(x, teams))).find(Boolean);
    if (rows.length && (/^[A-Z]{2}$/.test(heads) || (named && !/^\d/.test(heads)))) {
      header = row;
      team = named;
      kind = /P|I/.test(heads) ? 'pitch' : /[AB]/.test(heads) ? 'bat' : undefined;
      break;
    }
    const cells = await Promise.all([0, 1, 2, 3, 4, 5].map((c) => cell(row, c)));
    // Names with no numbers beside them are not a row of the table any more.
    if (cells.filter((x) => x.n !== undefined).length < 2) break;
    rows.unshift({ text: best(a, b), values: cells.map((x) => x.n), sure: cells.map((x) => x.sure) });
    onProgress?.(Math.min(0.8, rows.length / 14));
  }
  if (rows.length < 1) return null;
  // Without its header, the innings give it away: thirds of an inning, and their total is three figures or eight and nine innings.
  kind ??= rows.some((r) => /,\s*(C|P|DH|PH|PR|[123]B|SS|[LCR]F)\b/.test(r.text)) ? 'bat' : 'pitch';

  /* The notes: under the batters, or over the pitchers when the screen is scrolled down. */
  const notes: string[] = [];
  const lines = async (from: Row, way: 1 | -1) => {
    let at = from.left, blank = 0;
    for (let i = 0; i < 14 && blank < 4; i++) {
      at += way * ROW * step;
      if (at < 0 || at > img.naturalHeight - 0.2 * step) break;
      const band = inkBand(img, { x: x0 + NAMES * step, y: at - 0.2 * step, w: step, h: 0.4 * step }, figure);
      if (band === null) { blank++; continue; }
      at = band;
      blank = 0;
      const h = 0.32 * step;
      const w = Math.min(img.naturalWidth - (x0 + (NAMES - 0.1) * step), -NAMES * step + 5.9 * step);
      const text = best(...(await recognizeLine(img, { x: x0 + (NAMES - 0.1) * step, y: at + (from.slope * w) / 2 - h / 2, w, h }, figure) as [string, string]));
      if (/^\W*(BATT?ING|BASE\s?RUNN?ING|FIELDING|PITCHING)\W*$/i.test(text)) { if (way < 0 && /^\W*BATT/i.test(text)) break; continue; }
      if (way > 0) notes.push(text); else notes.unshift(text);
    }
  };
  if (kind === 'bat') await lines(totals, 1);
  else if (header) await lines(header, -1);

  const title = reads.map((r) => r.text.split(/\r?\n/).slice(0, 8));
  const date = title.flat().map(dateOf).find(Boolean) ?? await titleDate();
  /** The title is over the panel, always in the same place from its first row. */
  async function titleDate(): Promise<[number, number] | undefined> {
    const from = kind === 'bat' ? header && header.left - 1.2 * step : totals.left - 6.1 * step;
    if (from === undefined) return undefined;
    for (const off of [0, -0.12, 0.12, -0.25, 0.25]) {
      const y = from + off * step - 0.16 * step;
      if (y < 0) continue;
      for (const text of await recognizeLine(img, { x: x0 + (NAMES - 0.6) * step, y, w: 2.2 * step, h: 0.32 * step }, figure)) { const d = dateOf(text); if (d) return d; }
    }
    return undefined;
  }
  // The big name of the title, when the one of the table was not read.
  team ??= title.flat().map((l) => matchTeam(l, teams)).find(Boolean);
  onProgress?.(1);
  return { team: team?.abbr, month: date?.[0], day: date?.[1], table: { kind, rows, totals: total.map((x) => x.n) }, notes };
}

/** Of the two readings of a line, the one with fewer odd characters. */
function best(a: string, b: string): string {
  const odd = (s: string) => (s.match(/[^\p{L}\d\s,.:()'-]/gu)?.length ?? 0) * 2 + (s.match(/\p{Ll}\p{Lu}|\p{L}\d|\d\p{L}/gu)?.length ?? 0) + (s.length < 4 ? 5 : 0);
  return odd(b) < odd(a) ? b : a;
}
