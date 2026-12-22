/**
 * «Sincroniza con fotos»: reads photos of your save on the device (Tesseract OCR, free, nothing
 * is uploaded) and tells which screen each one is: standings, results of your games or a roster.
 */
import { DEFAULT_PREP, loadImage, preprocess, recognize } from './ocr';
import { parseRosterText, type OcrRow } from './rosterOcr';
import { teamsOf, myTeam, nickname, type LeagueTeam } from './league';
import { gameKey, type Game } from './schedule';
import type { Franchise } from './types';

export type PhotoKind = 'standings' | 'results' | 'roster';

export interface StandRow { abbr: string; w: number; l: number; include: boolean }
export interface ResultRow { key: string; game?: Game; date: string; rival: string; mine: number; theirs: number; include: boolean; raw: string }

export interface PhotoRead {
  kind: PhotoKind | null;
  text: string;
  standings: StandRow[];
  results: ResultRow[];
  roster: OcrRow[];
  /** Team whose roster it seems to be (a team name in the photo), if any */
  rosterTeam?: string;
}

const letters = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ');

/** Names the game may show for a team: full name, nickname, city, abbreviation. */
function namesOf(t: LeagueTeam) {
  return [t.name, nickname(t), t.abbr].map((x) => letters(x).trim()).filter(Boolean);
}

/** Which team a line is about: the longest name it contains (abbreviations must be whole words). */
export function matchTeam(line: string, teams: LeagueTeam[]): LeagueTeam | undefined {
  const hay = ` ${letters(line).replace(/\s+/g, ' ')} `;
  let best: { t: LeagueTeam; len: number } | undefined;
  for (const t of teams) {
    for (const n of namesOf(t)) {
      const short = n.length <= 3;
      const found = short ? hay.includes(` ${n} `) : hay.includes(n);
      if (found && (!best || n.length > best.len)) best = { t, len: n.length };
    }
  }
  // "Sox", "New York" alone are ambiguous: only full names or nicknames longer than the city count
  return best?.t;
}

/** Standings rows: a team and its W-L (checked with the PCT when it is there). */
export function parseStandings(text: string, teams: LeagueTeam[]): StandRow[] {
  const out: StandRow[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const t = matchTeam(raw, teams);
    if (!t || out.some((r) => r.abbr === t.abbr)) continue;
    // team names carry no digits, so every number in the line is a column (W, L, PCT, GB…)
    // numbers after the team name are the columns (W, L, PCT, GB…); a rank before it is skipped
    const low = raw.toLowerCase();
    const at = Math.max(...[nickname(t), t.name, t.abbr].map((n) => { const i = low.lastIndexOf(n.toLowerCase()); return i >= 0 ? i + n.length : -1; }));
    const after = raw.slice(Math.max(0, at)).replace(/(?<=\d)[Oo]|[Oo](?=\d)/g, '0');
    const nums = [...after.matchAll(/(?<![.\d])(\d{1,3})(?![.\d])/g)].map((m) => Number(m[1])).filter((n) => n <= 162);
    if (nums.length < 2) continue;
    let [w, l] = nums;
    const pct = after.match(/\.(\d{3})/);
    if (pct && w + l > 0) {
      const p = Number(pct[1]) / 1000;
      // one digit misread: try the W that matches the PCT
      if (Math.abs(w / (w + l) - p) > 0.006) {
        const fixed = Math.round((p * l) / (1 - p));
        if (Number.isFinite(fixed) && fixed >= 0 && fixed <= 162 && Math.abs(fixed / (fixed + l) - p) < 0.003) w = fixed;
      }
    }
    if (w + l > 162) continue;
    out.push({ abbr: t.abbr, w, l, include: true });
  }
  return out;
}

const MONTHS: Record<string, number> = { jan: 1, ene: 1, feb: 2, mar: 3, apr: 4, abr: 4, may: 5, jun: 6, jul: 7, aug: 8, ago: 8, sep: 9, oct: 10 };

function dateIn(line: string, year: number): string | undefined {
  const pad = (n: number) => String(n).padStart(2, '0');
  const slash = line.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (slash) {
    const m = Number(slash[1]), d = Number(slash[2]);
    if (m >= 3 && m <= 10 && d >= 1 && d <= 31) return `${year}-${pad(m)}-${pad(d)}`;
  }
  const words = line.toLowerCase().match(/\b([a-z]{3})[a-z]*\.?\s+(\d{1,2})\b|\b(\d{1,2})\s+([a-z]{3})[a-z]*\b/);
  if (words) {
    const mon = MONTHS[words[1] ?? words[4]];
    const d = Number(words[2] ?? words[3]);
    if (mon && d >= 1 && d <= 31) return `${year}-${pad(mon)}-${pad(d)}`;
  }
  return undefined;
}

/** Results of your games: lines like "W 5-3", "L 2-6", "G 4-1" (with a date or rival when shown). */
export function parseResults(text: string, f: Franchise, games: Game[]): ResultRow[] {
  const teams = teamsOf(f);
  const me = myTeam(f);
  const out: ResultRow[] = [];
  const taken = new Set<string>();
  const results = f.results ?? {};
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.replace(/[Oo](?=\d)/g, '0').match(/\b([WLGP])\s*[,.]?\s*(\d{1,2})\s*[-–—:]\s*(\d{1,2})\b/i);
    if (!m) continue;
    const won = /[WG]/i.test(m[1]);
    const x = Number(m[2]), y = Number(m[3]);
    if (x === y) continue;
    const mine = won ? Math.max(x, y) : Math.min(x, y);
    const theirs = won ? Math.min(x, y) : Math.max(x, y);
    const date = dateIn(raw, f.season || 2026);
    const rival = matchTeam(raw.replace(m[0], ' '), teams.filter((t) => t.abbr !== me?.abbr));
    const open = (g: Game) => !taken.has(gameKey(g));
    let game = date ? games.find((g) => g.date === date && open(g) && (!rival || g.rival === rival.abbr)) : undefined;
    if (!game && rival) game = games.find((g) => g.rival === rival.abbr && open(g) && !results[gameKey(g)]);
    if (!game && !rival && !date) game = games.find((g) => open(g) && !results[gameKey(g)]);
    if (game) taken.add(gameKey(game));
    out.push({
      key: game ? gameKey(game) : `${out.length}-${raw}`, game, date: game?.date ?? date ?? '', rival: game?.rival ?? rival?.abbr ?? '?',
      mine, theirs, include: !!game, raw,
    });
  }
  return out;
}

/** Reads one photo and guesses which screen it is. */
export async function readSyncPhoto(file: File, f: Franchise, games: Game[], onProgress?: (p: number) => void): Promise<PhotoRead> {
  const img = await loadImage(file);
  const { text } = await recognize(preprocess(img, DEFAULT_PREP), onProgress);
  const teams = teamsOf(f);
  const standings = parseStandings(text, teams);
  const results = parseResults(text, f, games);
  const roster = parseRosterText(text).filter((r) => r.pos && r.name.length >= 3);
  let kind: PhotoKind | null = null;
  if (standings.length >= 4 && standings.length >= roster.length) kind = 'standings';
  else if (results.length >= 2 || (results.length === 1 && roster.length < 3)) kind = 'results';
  else if (roster.length >= 3) kind = 'roster';
  // A roster screen usually names its team in the header
  const header = text.split(/\r?\n/).slice(0, 6).join(' ');
  const rosterTeam = kind === 'roster' ? matchTeam(header, teams)?.name : undefined;
  return { kind, text, standings, results, roster, rosterTeam };
}
