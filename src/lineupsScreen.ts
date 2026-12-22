import { prepScale, recognizeRegion, type OcrWord } from './ocr';
import { toPosition } from './rosterOcr';
import type { Hand, Position } from './types';

/** One row of the game's «Lineups» screen: «2. Otto Lopez [icon] 2B R 86». */
export interface LineupsRow { slot?: number; name: string; pos: Position | ''; bats?: Hand; throws?: Hand; ovr?: number }
/** The «Lineups» screen of a team: the batting order vs right- or left-handers, or the bench. */
/** Also the «Starting Rotation» screen (STARTERS · ENERGY · HAND · OVR), where the hand is the throwing one. */
export interface LineupsScreen { vs: 'RHP' | 'LHP' | null; bench: boolean; dh: boolean; rotation: boolean; rows: LineupsRow[] }

const up = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** «VS RHP DH», «VS LHP», «BENCH»: which list the screen shows. */
export function lineupsTitle(text: string) {
  const t = text.toUpperCase();
  const vs = /VS\.?\s*[RK]HP/.test(t) ? 'RHP' : /VS\.?\s*[L|I1]HP/.test(t) ? 'LHP' : null;
  return { vs, bench: /\bBENCH\b/.test(t), dh: /[RL]HP\s*DH\b/.test(t), rotation: /STARTING\s*R[O0]TATI|\bSTARTERS\b/.test(t) } as const;
}

/**
 * Reads the game's «Lineups» screen. The header (PLAYER · POS · BATS · OVR · ENERGY) gives the
 * columns; the rows are evenly spaced below it, so a row the OCR missed (the selected one has a
 * bright frame) is still read, square by square, like the calendar. Icons between the name and
 * the position (hot, cold, rookie) are left out of the name.
 * `words` come from recognize(preprocess(img)), in that canvas's pixels.
 */
export async function readLineupsScreen(img: HTMLImageElement, words: OcrWord[], text: string, onProgress?: (p: number) => void): Promise<LineupsScreen | null> {
  const title = lineupsTitle(text);
  const s = prepScale(img);
  const W = words.map((w) => ({ t: up(w.text), x0: w.x0 / s, x1: w.x1 / s, y0: w.y0 / s, y1: w.y1 / s }));
  const find = (re: RegExp) => W.filter((w) => re.test(w.t));
  // The header: OVR, with the name column (PLAYER / STARTERS) on the same line.
  let head: { name: (typeof W)[number]; ovr: (typeof W)[number] } | null = null;
  for (const o of find(/^[O0]{0,3}VR$/)) for (const n of find(/^(PLAY|STARTER|RELIEV|PITCH)/)) {
    if (Math.abs(n.y0 - o.y0) < (o.y1 - o.y0) * 1.2 && n.x1 < o.x0 && (!head || o.y0 > head.ovr.y0)) head = { name: n, ovr: o };
  }
  if (!head) return null;
  const hy = (head.ovr.y0 + head.ovr.y1) / 2;
  const hh = head.ovr.y1 - head.ovr.y0;
  const onHead = (re: RegExp) => W.find((w) => re.test(w.t) && Math.abs((w.y0 + w.y1) / 2 - hy) < hh && w.x0 > head!.name.x1 && w.x1 < head!.ovr.x0);
  const posW = onHead(/^P[O0]S$/);
  const handW = onHead(/^(BA[T7I]|HAN)/);
  const energy = onHead(/^ENER/);
  const cx = (w: { x0: number; x1: number }) => (w.x0 + w.x1) / 2;
  const ovrX = cx(head.ovr);
  const firstW = posW ?? handW;
  if (!firstW) return null;
  const posX = cx(firstW);
  const colW = (ovrX - posX) / (posW && handW ? 2 : 1);
  const player = head.name;
  const hasPos = !!posW;

  // Rows: lines under the header with something in the OVR or POS column.
  const below = W.filter((w) => w.y0 > head!.ovr.y1 + hh * 0.3);
  const centers: number[] = [];
  for (const w of below.filter((w) => (Math.abs((w.x0 + w.x1) / 2 - ovrX) < colW * 0.6 && /\d/.test(w.t)) || (Math.abs((w.x0 + w.x1) / 2 - posX) < colW * 0.6 && w.t.length <= 3))) {
    const c = (w.y0 + w.y1) / 2;
    if (!centers.some((x) => Math.abs(x - c) < hh * 0.8)) centers.push(c);
  }
  centers.sort((a, b) => a - b);
  if (centers.length < 3) return null;
  const gaps = centers.slice(1).map((c, i) => c - centers[i]).sort((a, b) => a - b);
  const pitch = gaps[0] * 0.5 + gaps[Math.floor(gaps.length / 2)] * 0.5 > gaps[0] * 1.4 ? gaps[0] : gaps[Math.floor(gaps.length / 2)];
  // Fill gaps of a whole row and the rows above the first one the OCR saw.
  const rows: number[] = [];
  let first = centers[0];
  while (first - pitch > hy + pitch * 0.6) first -= pitch;
  for (let c = first; c <= centers[centers.length - 1] + pitch * 0.3; c += pitch) {
    const near = centers.find((x) => Math.abs(x - c) < pitch * 0.35);
    rows.push(near ?? c);
    if (near) c = near;
  }

  const left = player.x0 - pitch * 1.2;
  const out: LineupsRow[] = [];
  for (const [i, cy] of rows.entries()) {
    onProgress?.(i / rows.length);
    const y = cy - pitch * 0.42, h = pitch * 0.84;
    // The name ends before the icons, about a row's height left of the POS column.
    const right = Math.min(posX - pitch * 1.25, energy && energy.x0 < posX ? energy.x0 - pitch * 1.0 : Infinity);
    const nameRaw = await recognizeRegion(img, { x: left, y, w: right - left, h });
    // Each column on its own and lower than the row: the frame of the selected row and the
    // icons next to the position would spoil a wider cut.
    const cell = (x: number, chars: string) => recognizeRegion(img, { x: x - colW * 0.42, y: cy - pitch * 0.3, w: colW * 0.84, h: pitch * 0.6 }, chars, '7');
    const cells = [
      hasPos ? await cell(posX, 'BCDFHLPRS123') : '',
      handW ? await cell(cx(handW), 'RLS') : '',
      await cell(ovrX, '0123456789'),
    ].map((c) => c.trim() || '-').join(' ');
    // The whole strip too: each read misses a few cells the other gets.
    const strip = await recognizeRegion(img, { x: posX - colW * 0.55, y: cy - pitch * 0.38, w: ovrX - posX + colW * 1.1, h: pitch * 0.76 }, 'BCDFHLPRS0123456789 ');
    const a = parseRow(nameRaw, cells, hasPos);
    const b = parseStrip(strip, hasPos, !!handW);
    const row = a && { ...a, pos: a.pos || b.pos, bats: a.bats ?? b.bats, ovr: a.ovr ?? b.ovr };
    if (row && title.rotation) { row.throws = row.bats; row.bats = undefined; row.pos = 'SP'; }
    if (row && row.name.length >= 4) out.push({ ...row, slot: title.vs || title.rotation ? out.length + 1 : undefined });
  }
  onProgress?.(1);
  return out.length >= 3 ? { ...title, rows: out } : null;
}

/** «» 1. Jackson Chourio» + «LF R 86» → a row. */
export function parseRow(nameRaw: string, cells: string, hasPos = true): LineupsRow | null {
  const line = nameRaw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).sort((a, b) => b.replace(/[^\p{L}]/gu, '').length - a.replace(/[^\p{L}]/gu, '').length)[0] ?? '';
  const words = line.replace(/^[^\p{L}]*\d+\s*[.,]\s*/u, '').replace(/^[SIl|]\.\s+(?=\p{L}+\s+\p{L})/u, '').split(/\s+/).map((w) => w.replace(/[^\p{L}.'-]/gu, '')).filter((w) => /\p{L}{2,}|^\p{Lu}\.$/u.test(w));
  // Crumbs of an icon at the end: one or two letters that aren't a suffix.
  while (words.length > 2 && words[words.length - 1].replace(/\./g, '').length <= 2 && !/^(Jr|Sr|II|IV)$/i.test(words[words.length - 1])) words.pop();
  const name = words.join(' ');
  const [p, h, o] = cells.split(/\s+/);
  const pos: Position | '' = hasPos ? toPosition(p) ?? ({ '38': '3B', '28': '2B', '18': '1B', H: 'DH', D: 'DH', '0H': 'DH', OH: 'DH' } as Record<string, Position>)[p] ?? '' : '';
  const bats = /^[RLS]/.test(h ?? '') ? (h[0] as Hand) : undefined;
  const n = Number((o ?? '').replace(/\D/g, '').slice(0, 2));
  const ovr = n >= 40 && n <= 99 ? n : undefined;
  if (!name) return null;
  return { name, pos, bats, ovr };
}

/** «LF R 86», «CFL 81», «3 RF L 75» (an icon's crumb first): the cells of a row read in one go. */
export function parseStrip(strip: string, hasPos: boolean, hasHand: boolean): Pick<LineupsRow, 'pos' | 'bats' | 'ovr'> {
  const t = strip.replace(/\n/g, ' ').trim();
  const m = t.match(/(?:^|\s|\d(?=[A-Z]))(1B|2B|3B|18|28|38|SS|LF|CF|RF|DH|SP|RP|CP|C)(?=\s|[RLS]\b|[RLS]\s|$)/);
  const pos = hasPos && m ? toPosition(m[1]) ?? ({ '18': '1B', '28': '2B', '38': '3B' } as Record<string, Position>)[m[1]] ?? '' : '';
  const rest = m ? t.slice((m.index ?? 0) + m[0].length) : t;
  const hand = hasHand ? rest.match(/(?:^|\s)?([RLS])(?=\s|\d|$)/) : null;
  const nums = [...t.matchAll(/(\d{2})(?!\d)/g)].map((x) => Number(x[1])).filter((n) => n >= 40 && n <= 99);
  return { pos, bats: hand ? (hand[1] as Hand) : undefined, ovr: nums.length ? nums[nums.length - 1] : undefined };
}
