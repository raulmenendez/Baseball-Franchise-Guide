import { t as tr } from './i18n';
import { POSITIONS, type Hand, type Position } from './types';

/** One player row read from a photo, before the user reviews it. */
export interface OcrRow {
  include: boolean;
  name: string;
  pos: Position | '';
  ovr?: number;
  age?: number;
  potential?: string;
  bats?: Hand;
  throws?: Hand;
  salary?: number;
  years?: number;
  raw: string;
  warnings: string[];
}

type NumCol = 'ovr' | 'age' | 'salary' | 'years';

const HEADER_WORDS: Record<string, NumCol | 'pos' | 'name' | 'bt' | 'pot' | 'other'> = {
  POS: 'pos', POSITION: 'pos', NAME: 'name', PLAYER: 'name', OVR: 'ovr', OVERALL: 'ovr', AGE: 'age',
  'B/T': 'bt', BT: 'bt', BIT: 'bt', 'B1T': 'bt', BATS: 'bt', POT: 'pot', POTENTIAL: 'pot', SALARY: 'salary', SAL: 'salary',
  YRS: 'years', YEARS: 'years', CONTRACT: 'salary', NUMBER: 'other', '#': 'other', NO: 'other',
};

const norm = (t: string) => t.toUpperCase().replace(/[^A-Z0-9/$.#]/g, '');

/** Fixes the usual OCR slips in position codes (IB → 1B, S5 → SS, 0F → CF…). */
export function toPosition(token: string): Position | null {
  let t = norm(token).replace(/\.$/, '');
  if (!t || t.length > 2) return null;
  t = t.replace(/^[IL|!]B$/, '1B').replace(/^Z8$|^ZB$/, '2B').replace(/^S5$|^5S$/, 'SS').replace(/^0F$|^GF$/, 'CF')
    .replace(/^D1$|^DI$/, 'DH').replace(/^5P$/, 'SP').replace(/^RF$/, 'RF');
  return (POSITIONS as readonly string[]).includes(t) ? (t as Position) : null;
}

const FIRST_COL_FIXES: Record<string, Position> = { '18': '1B', '28': '2B', '38': '3B', SE: 'SP', SR: 'SP', '5P': 'SP', '8P': 'RP', CE: 'CF', RE: 'RF' };

const handOf = (c: string): Hand | undefined => (c === 'R' ? 'R' : c === 'L' ? 'L' : c === 'S' || c === 'B' ? 'S' : undefined);

function findHeader(lines: string[]) {
  let best = { index: -1, numeric: [] as NumCol[], hasPot: false, score: 0 };
  lines.forEach((line, index) => {
    const kinds = line.split(/\s+/).map((t) => HEADER_WORDS[norm(t)]).filter(Boolean);
    const score = new Set(kinds).size;
    if (score >= 2 && score > best.score) {
      best = {
        index, score,
        numeric: kinds.filter((k): k is NumCol => k === 'ovr' || k === 'age' || k === 'salary' || k === 'years'),
        hasPot: kinds.includes('pot'),
      };
    }
  });
  return best;
}

export function parseRosterText(text: string): OcrRow[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/[|_—–]+/g, ' ').trim()).filter(Boolean);
  const header = findHeader(lines);
  const rows: OcrRow[] = [];

  lines.forEach((line, i) => {
    if (i === header.index) return;
    const tokens = line.split(/\s+/);
    let pos: Position | '' = '';
    let bats: Hand | undefined, throws: Hand | undefined, potential: string | undefined;
    const ints: number[] = [];
    let salary: number | undefined;
    const nameParts: string[] = [];
    let nameDone = false;

    for (const [k, tok] of tokens.entries()) {
      const t = norm(tok);
      // a lone "C" (catcher) is often read as "(", "(o", "O" or "0" at the start of the row
      if (k === 0 && /^[(\[{<]?[cCoO0]?$/.test(tok) && tok.length <= 2) { pos = 'C'; continue; }
      // first column misreads: 18 → 1B, 28 → 2B, 38 → 3B, SE/SR → SP
      if (k === 0 && FIRST_COL_FIXES[t]) { pos = FIRST_COL_FIXES[t]; continue; }
      if (!t) continue;
      if (!pos && !nameParts.length && toPosition(tok)) { pos = toPosition(tok)!; continue; }
      // B/T column: R/R, L/R… OCR often drops the slash or reads it as I, and L as U
      const bt = t.replace(/[I1]/g, '/').replace(/U/g, 'L').match(/^([RLSB])\/?([RL])$/);
      if (bt && t.length <= 3) { bats = handOf(bt[1]); throws = handOf(bt[2]); if (nameParts.length) nameDone = true; continue; }
      if (/^\$?\d+([.,]\d+)?M$|^\$\d/.test(t) || /^\d+[.,]\d+$/.test(tok)) {
        salary = Number(t.replace(/[$M]/g, '').replace(',', '.'));
        if (nameParts.length) nameDone = true;
        continue;
      }
      if (/^\d{1,3}$/.test(t)) { ints.push(Number(t)); if (nameParts.length) nameDone = true; continue; }
      if (header.hasPot && /^[A-D][+-]?$/.test(t) && (nameParts.length || ints.length)) { potential = t; nameDone = true; continue; }
      if (!pos && nameParts.length && toPosition(tok) && tok === tok.toUpperCase()) { pos = toPosition(tok)!; nameDone = true; continue; }
      // a name piece: a word with letters, or an initial like "J."
      const clean = tok.replace(/[^\p{L}.'-]/gu, '');
      if (/^\p{Ll}{1,2}$/u.test(clean)) continue; // OCR crumbs like "o", "oo"
      if (!nameDone && clean.replace(/[.'-]/g, '').length >= 1 && /\p{L}/u.test(clean) && !HEADER_WORDS[t]) nameParts.push(clean);
    }

    const name = nameParts.join(' ').replace(/\s+/g, ' ').trim();
    if (!pos && name.length < 3) return; // noise
    if (!ints.length) return; // menus and titles have no ratings

    const row: OcrRow = { include: true, name, pos, potential, bats, throws, salary, raw: line, warnings: [] };
    assignNumbers(row, ints, header.numeric);
    if (!row.pos) row.warnings.push(tr('Sin posición'));
    if (row.ovr === undefined) row.warnings.push(tr('Sin OVR'));
    if (row.name.length < 3) row.warnings.push(tr('Revisa el nombre'));
    row.include = !!row.pos && row.name.length >= 3;
    rows.push(row);
  });
  return rows;
}

function assignNumbers(row: OcrRow, ints: number[], order: NumCol[]) {
  const intCols = order.filter((c) => c !== 'salary');
  if (intCols.length && ints.length) {
    // header tells us the column order; drop leading jersey numbers if there are extras
    const vals = ints.slice(Math.max(0, ints.length - intCols.length));
    intCols.forEach((c, k) => {
      const v = vals[k];
      if (v === undefined) return;
      if (c === 'ovr' && v >= 30 && v <= 99) row.ovr = v;
      else if (c === 'age' && v >= 16 && v <= 50) row.age = v;
      else if (c === 'years' && v <= 15) row.years = v;
    });
    if (row.ovr !== undefined || row.age !== undefined) return;
  }
  // no header: OVR is the larger plausible rating, age the plausible smaller one
  const ovrs = ints.filter((v) => v >= 40 && v <= 99);
  const ages = ints.filter((v) => v >= 17 && v <= 45);
  if (ovrs.length) row.ovr = Math.max(...ovrs);
  const age = ages.filter((v) => v !== row.ovr);
  if (age.length) row.age = age[0];
}
