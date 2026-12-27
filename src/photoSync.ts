/**
 * «Sincroniza con fotos»: reads photos of your save on the device (Tesseract OCR, free, nothing
 * is uploaded) and tells which screen each one is: standings, results of your games or a roster.
 */
import { DEFAULT_PREP, greenShare, lightness, loadImage, prepScale, recognizeNames, recognizeRegion, recognizeTable, type OcrWord } from './ocr';
import { hasBothLeagues, looksLikeBracket, readBracket, type BracketRead } from './bracketPhoto';
import { playoffsOf, saveSeeds } from './playoffs';
import { saveRows } from './saveStandings';
import { looksLikeGames, readDayGames, type DayGames } from './gamesScreen';
import { looksLikeBox, readBoxScore, type BoxRead } from './boxScorePhoto';
import { readRoster, type OcrRow } from './rosterOcr';
import { readLineupsScreen, type LineupsScreen } from './lineupsScreen';
import { matchPlayer, teamOfNames } from './players';
import { teamsOf, myTeam, nickname, type LeagueTeam } from './league';
import { inSeason, ownCalendar } from './mySchedule';
import { gameKey, type Game } from './schedule';
import { FREE_AGENT, type Franchise } from './types';
import { t } from './i18n';

export type PhotoKind = 'standings' | 'results' | 'calendar' | 'roster' | 'playoffs' | 'league' | 'box';

/** ok: the W-L agrees with the PCT read beside it · unchecked: no PCT, but the games played look right · check: something doesn't add up. */
export type ReadStatus = 'ok' | 'unchecked' | 'check';
export interface StandRow { abbr: string; w: number; l: number; include: boolean; status?: ReadStatus; pct?: number; suggestion?: { w: number; l: number } }
export interface ResultRow { key: string; game?: Game; date: string; rival: string; mine: number; theirs: number; include: boolean; raw: string; /** The W/L of the square doesn't match the score read: look at it. */ check?: boolean }

/** A game for your calendar, from the second season on: new, or not as you have it. Played ones bring their result, yours first. */
export interface GameRow { date: string; rival: string; away: boolean; result?: [number, number]; include: boolean; /** Not read clearly */ check: boolean; /** What your calendar has that day */ was?: Game }

export interface PhotoRead {
  kind: PhotoKind | null;
  text: string;
  standings: StandRow[];
  results: ResultRow[];
  /** Games for your calendar, from the second season on */
  schedule?: GameRow[];
  /** Games of your calendar that the photo confirms */
  known?: number;
  roster: OcrRow[];
  /** Team whose roster it seems to be (a team name in the photo), if any */
  rosterTeam?: string;
  /** The game's Lineups or Starting Rotation screen: an order to keep, besides the players */
  lineups?: LineupsScreen;
  /** The playoff bracket */
  bracket?: BracketRead;
  /** Every game of a day */
  league?: DayGames;
  /** Batters or pitchers of a team in a game */
  box?: BoxRead;
}

const letters = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ');

/** Names the game may show for a team: full name, nickname, city, abbreviation. */
function namesOf(t: LeagueTeam) {
  return [t.name, nickname(t), t.abbr].map((x) => letters(x).trim()).filter(Boolean);
}

/** Smallest edit distance between `needle` and any piece of `hay` (Sellers): tolerates OCR typos. */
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

/**
 * Which team a line is about: the longest name it contains (abbreviations must be whole words).
 * Long names allow one OCR typo (two from 10 letters): "Mariners" read as "Marinars".
 */
export function matchTeam(line: string, teams: LeagueTeam[]): LeagueTeam | undefined {
  const hay = ` ${letters(line).replace(/\s+/g, ' ')} `;
  const flat = hay.replace(/\s/g, '');
  let best: { t: LeagueTeam; len: number; dist: number } | undefined;
  for (const t of teams) {
    for (const n of namesOf(t)) {
      const short = n.length <= 3;
      let dist = (short ? hay.includes(` ${n} `) : hay.includes(n)) ? 0 : Infinity;
      const needle = n.replace(/\s/g, '');
      if (dist && !short && needle.length >= 6) {
        const d = fuzzyFind(flat, needle);
        if (d <= (needle.length >= 10 ? 2 : 1)) dist = d;
      }
      if (dist === Infinity) continue;
      if (!best || dist < best.dist || (dist === best.dist && n.length > best.len)) best = { t, len: n.length, dist };
    }
  }
  return best?.t;
}

const pctOf = (w: number, l: number) => (w + l ? Math.round((1000 * w) / (w + l)) : 0);

/** W-L one digit away from what was read whose PCT is the one read. */
function fixWithPct(w: number, l: number, pct: number) {
  const out: { w: number; l: number }[] = [];
  const tryOne = (a: number, b: number) => { if (a + b > 0 && a + b <= 162 && pctOf(a, b) === pct && !out.some((x) => x.w === a && x.l === b)) out.push({ w: a, l: b }); };
  const swaps = (n: number) => { const s = String(n); const r: number[] = []; for (let i = 0; i < s.length; i++) for (let d = 0; d <= 9; d++) r.push(Number(s.slice(0, i) + d + s.slice(i + 1))); return r; };
  for (const a of swaps(w)) tryOne(a, l);
  for (const b of swaps(l)) tryOne(w, b);
  return out;
}

const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : undefined);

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
    const [w, l] = nums;
    if (w + l > 162) continue;
    const m = after.match(/(?:^|\s)[^\d\s]?\.?(\d{3})(?!\d)/g)?.map((x) => x.replace(/\D/g, '')).find((x) => x.length === 3 && Number(x) !== w && Number(x) !== l);
    const pct = after.match(/1[.,]000/) ? 1000 : m ? Number(m) : undefined;
    out.push({ abbr: t.abbr, w, l, include: true, pct });
  }
  // Games played by the teams the PCT confirmed: everyone is about there (a few games apart).
  const confirmed = out.filter((r) => r.pct !== undefined && pctOf(r.w, r.l) === r.pct).map((r) => r.w + r.l);
  const games = median(confirmed) ?? median(out.map((r) => r.w + r.l));
  const near = (w: number, l: number) => games === undefined || Math.abs(w + l - games) <= 4;
  for (const r of out) {
    if (r.pct !== undefined && pctOf(r.w, r.l) === r.pct) r.status = 'ok';
    else if (r.pct !== undefined) {
      const fixes = fixWithPct(r.w, r.l, r.pct).filter((c) => near(c.w, c.l));
      r.status = 'check';
      if (fixes.length) r.suggestion = fixes.sort((a, b) => Math.abs(a.w + a.l - (games ?? 0)) - Math.abs(b.w + b.l - (games ?? 0)))[0];
    } else r.status = near(r.w, r.l) ? 'unchecked' : 'check';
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


const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_ES: Record<string, number> = { ene: 0, abr: 3, ago: 7, dic: 11 };
/** Month of a word like "Jul", "JULY" or "julio" (0–11), allowing one wrong letter. */
function monthOf(word: string): number | null {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length < 3 || w.length > 9) return null;
  const head = w.slice(0, 3);
  if (head in MONTH_ES) return MONTH_ES[head];
  const exact = MONTH_KEYS.indexOf(head);
  if (exact >= 0) return exact;
  if (w.length > 4) return null;
  const close = MONTH_KEYS.filter((m) => [...m].filter((c, i) => c === head[i]).length === 2);
  return close.length === 1 ? MONTH_KEYS.indexOf(close[0]) : null;
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const MONTH_NAMES = [
  ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'],
  ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
];
/**
 * The month (0–11) in the title of a calendar ("NOVEMBER 2026"). One reading may miss the title and
 * the other have it, so it is looked for in both. Whole names go first; short ones must be exact,
 * because the rivals in the squares look like months ("VAN" and "Jan").
 */
function titleMonth(reads: { words: OcrWord[] }[]): number | undefined {
  const all = reads.flatMap((r) => r.words.map((w) => letters(w.text).trim()));
  for (const w of all) for (const names of MONTH_NAMES) if (names.includes(w)) return names.indexOf(w);
  for (const w of all) if (w.length === 3 && (MONTH_KEYS.includes(w) || w in MONTH_ES)) return monthOf(w) ?? undefined;
  return undefined;
}

interface Label { day: string; x: number; y: number; h: number }

/**
 * Day labels of a month grid: "Jul 5" pairs, or bare day numbers when the photo shows the month
 * once in its header ("JULY 2026"); a number is only a label when nothing next to it is a score.
 */
function calendarLabels(words: OcrWord[], year: number, month: number): Label[] {
  const labels: Label[] = [];
  for (let i = 0; i < words.length - 1; i++) {
    const month = monthOf(words[i].text);
    if (month === null || month < 2 || month > 9) continue;
    const next = words[i + 1];
    const n = Number(next.text.replace(/[^\d]/g, ''));
    const h = words[i].y1 - words[i].y0;
    if (!/^\d{1,2}[^\d]?$/.test(next.text) || n < 1 || n > 31) continue;
    if (Math.abs(next.y0 - words[i].y0) > h || next.x0 - words[i].x1 > h * 2.5) continue;
    labels.push({ day: iso(year, month, n), x: words[i].x0, y: words[i].y0, h });
  }
  if (labels.length >= 3) return labels;
  // Bare numbers under a month header.
  const bare: Label[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!/^\d{1,2}$/.test(w.text)) continue;
    const n = Number(w.text);
    if (n < 1 || n > 31) continue;
    const h = w.y1 - w.y0;
    const near = [words[i - 1], words[i + 1]].filter((x) => x && Math.abs(x.y0 - w.y0) < h && Math.min(Math.abs(x.x0 - w.x1), Math.abs(w.x0 - x.x1)) < h);
    if (near.some((x) => /^[-–—:]|^[WLGP]$/i.test(x.text) || /[-–—:]$/.test(x.text))) continue;
    bare.push({ day: iso(year, month, n), x: w.x0, y: w.y0, h });
  }
  // Keep them only when they look like a grid: several rows with growing days.
  const ordered = [...bare].sort((a, b) => a.y - b.y || a.x - b.x);
  const growing = ordered.filter((l, i) => i === 0 || l.day >= ordered[i - 1].day).length;
  return bare.length >= 5 && growing >= bare.length * 0.7 ? bare : [];
}

const med = (xs: number[], fallback: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : fallback);

/**
 * Results in a photo of the season calendar: a month grid where each played day shows W/L and the
 * score. Each score goes to the day of its square (voted by the nearest labels, 7 days a row).
 */
export function parseCalendarWords(words: OcrWord[], year: number, month: number) {
  const labels = calendarLabels(words, year, month);
  if (!labels.length) return { labels: 0, games: [] as { date: string; mine: number; theirs: number; won?: boolean; raw: string }[] };
  const xs = [...new Set(labels.map((l) => l.x))].sort((a, b) => a - b);
  const ys = [...new Set(labels.map((l) => l.y))].sort((a, b) => a - b);
  const gaps = (list: number[], min: number) => list.slice(1).map((v, i) => v - list[i]).filter((g) => g > min);
  const lineH = med(labels.map((l) => l.h), 30);
  const colW = med(gaps(xs, lineH * 2), lineH * 6);
  const rowH = med(gaps(ys, lineH * 1.5), lineH * 4);
  const top = Math.min(...labels.map((l) => l.y));
  const left = Math.min(...labels.map((l) => l.x)) - colW / 2;
  const out = new Map<string, { date: string; mine: number; theirs: number; won?: boolean; raw: string }>();
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.y0 < top || w.x0 < left) continue;
    const m = w.text.replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, '0').match(/^([WLGPwlgp])?[^\d]*(\d{1,2})\s*[-–—~:]\s*(\d{1,2})[^\d]*$/);
    if (!m) continue;
    const a = Number(m[2]), b = Number(m[3]);
    if (a === b || a > 30 || b > 30) continue;
    // W/L stuck to the score or in the word before it.
    const prev = words[i - 1];
    const tag = (m[1] ?? (prev && Math.abs(prev.y0 - w.y0) < lineH && /^[WLGP]$/i.test(prev.text) ? prev.text : '')).toUpperCase();
    const won = tag ? tag === 'W' || tag === 'G' : undefined;
    const mine = won === undefined ? a : won ? Math.max(a, b) : Math.min(a, b);
    const theirs = won === undefined ? b : won ? Math.min(a, b) : Math.max(a, b);
    const near = labels
      .map((l) => ({ l, dist: Math.hypot((w.x0 - l.x) / colW, (w.y0 - l.y - rowH * 0.45) / rowH) }))
      .sort((p, q) => p.dist - q.dist)
      .slice(0, 3);
    const votes = new Map<string, number>();
    for (const { l, dist } of near) {
      const dc = Math.round((w.x0 - l.x) / colW);
      const dr = Math.round((w.y0 - l.y - rowH * 0.45) / rowH);
      const day = addDays(l.day, dr * 7 + dc);
      votes.set(day, (votes.get(day) ?? 0) + 1 / (1 + dist));
    }
    const date = [...votes.entries()].sort((p, q) => q[1] - p[1])[0]?.[0];
    if (date && !out.has(date)) out.set(date, { date, mine, theirs, won, raw: `${tag} ${a}-${b}`.trim() });
  }
  return { labels: labels.length, games: [...out.values()].sort((p, q) => p.date.localeCompare(q.date)) };
}



const LOOKALIKE: Record<string, string[]> = { '8': ['6', '3', '0', '9'], '6': ['8', '5'], '5': ['6', '3'], '3': ['8', '5'], '0': ['8', '6'], '9': ['8', '0'], '1': ['7', '4'], '7': ['1'], '4': ['1'] };
/** A score that agrees with the W/L of its square, one misread digit away from what was read. */
export function fixScore(mine: number, theirs: number, won: boolean): [number, number] {
  const ok = (m: number, t: number) => m !== t && m <= 30 && t <= 30 && won === m > t;
  // "11" read as "1": the number that is 1 gets its other 1 back.
  if (mine === 1 && ok(11, theirs)) return [11, theirs];
  if (theirs === 1 && ok(mine, 11)) return [mine, 11];
  const swaps = (n: number) => { const s = String(n); const out: number[] = []; for (let i = 0; i < s.length; i++) for (const d of LOOKALIKE[s[i]] ?? []) out.push(Number(s.slice(0, i) + d + s.slice(i + 1))); return out; };
  for (const t of swaps(theirs)) if (ok(mine, t)) return [mine, t];
  for (const m of swaps(mine)) if (ok(m, theirs)) return [m, theirs];
  if (ok(Number(`1${mine}`), theirs)) return [Number(`1${mine}`), theirs];
  if (ok(mine, Number(`1${theirs}`))) return [mine, Number(`1${theirs}`)];
  return [mine, theirs];
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAYS_ES = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
/** Day of the week of a header word ("SUNDAY", "SUN", "Domingo"), allowing an OCR typo. */
function weekdayOf(word: string): number | null {
  const w = letters(word).replace(/\s/g, '');
  if (w.length < 3) return null;
  for (const list of [WEEKDAYS, WEEKDAYS_ES]) {
    const i = list.findIndex((d) => d === w || (w.length >= 6 && fuzzyFind(w, d) <= 1 && Math.abs(w.length - d.length) <= 1) || (w.length === 3 && d.startsWith(w)));
    if (i >= 0) return i;
  }
  return null;
}

/** Other ways the abbreviation of a team may be written. */
const ALIASES: Record<string, string> = { AZ: 'ARI', TBR: 'TB', KCR: 'KC', SDP: 'SD', SFG: 'SF', WAS: 'WSH', CHW: 'CWS', OAK: 'ATH' };

/** The rival written in a square («@NYY 5-3»). `near`: a team one letter away from what was read. */
export function rivalIn(text: string, abbrs: string[]): { rival: string; at: boolean; near: boolean } | null {
  for (const [, at, word] of text.toUpperCase().matchAll(/(@?)\s*([A-Z]{2,3})(?![A-Z])/g)) {
    const rival = abbrs.includes(word) ? word : ALIASES[word];
    if (rival && abbrs.includes(rival)) return { rival, at: !!at, near: false };
    const near = word.length < 3 ? [] : abbrs.filter((x) => x.length === 3 && [...x].filter((c, i) => c !== word[i]).length === 1);
    if (near.length === 1) return { rival: near[0], at: !!at, near: true };
  }
  return null;
}

/** A square of the calendar with its rival, played or not. */
export interface CalendarSquare { day: number; date: string; rival: string; away: boolean; sure: boolean; result?: [number, number] }

/**
 * The game's season calendar: a header with the seven days of the week over a month grid whose
 * squares may be light (away) or dark (home). The words of the whole photo give the grid (the
 * weekday header, the month, the footer under it); then each square is read on its own, with the
 * contrast of that square, for its rival and score (your runs first, as the game shows them).
 */
export async function readCalendarGrid(img: HTMLImageElement, words: OcrWord[], year: number, month: number, onProgress?: (p: number) => void, /** Teams that may be the rival */ abbrs: string[] = []) {
  const heads = words.map((w) => ({ w, d: weekdayOf(w.text) })).filter((x): x is { w: OcrWord; d: number } => x.d !== null);
  // The header row: the weekday words that sit on about the same line.
  const rowY = med(heads.map((x) => x.w.y0), 0);
  const row = heads.filter((x) => Math.abs(x.w.y0 - rowY) < (x.w.y1 - x.w.y0) * 1.5);
  const cols = new Map<number, OcrWord>();
  for (const x of row) if (!cols.has(x.d)) cols.set(x.d, x.w);
  if (cols.size < 5) return null;
  const centers = [...cols.entries()].map(([d, w]) => ({ d, cx: (w.x0 + w.x1) / 2 })).sort((a, b) => a.d - b.d);
  // Column width from the header (a straight line through the centres).
  const n = centers.length;
  const mx = centers.reduce((a, c) => a + c.d, 0) / n, my = centers.reduce((a, c) => a + c.cx, 0) / n;
  const colW = centers.reduce((a, c) => a + (c.d - mx) * (c.cx - my), 0) / centers.reduce((a, c) => a + (c.d - mx) ** 2, 0);
  const x0 = my - mx * colW - colW / 2;
  const headBottom = med(row.map((x) => x.w.y1), rowY);
  const lineH = med(row.map((x) => x.w.y1 - x.w.y0), 20);

  // The year is the season's (OCR often reads 2026 as 2028).
  const yr = year;
  const first = new Date(Date.UTC(yr, month, 1)).getUTCDay();
  const days = new Date(Date.UTC(yr, month + 1, 0)).getUTCDate();
  // The game always draws five weeks: a month that would need six (May 2026) leaves its last days out.
  const rows = Math.min(5, Math.ceil((first + days) / 7));
  // The grid ends where the footer starts ("Regular Season"…), or after square-ish rows.
  const top = headBottom + lineH * 0.4;
  // The squares are about half as tall as wide; the footer bar ("Regular Season") confirms it.
  const guess = colW * 0.51;
  const footer = words
    .filter((w) => w.y0 > top + guess * (rows - 0.5) && w.y0 < top + guess * (rows + 1.5) && /^(regular|season|temporada|next|phase|fase)/i.test(w.text))
    .sort((a, b) => a.y0 - b.y0)[0];
  const fromFooter = footer ? (footer.y0 - lineH * 0.6 - top) / rows : 0;
  const rowH = fromFooter && Math.abs(fromFooter - guess) < guess * 0.2 ? fromFooter : guess;

  const scale = prepScale(img);
  const squares: (CalendarSquare & { at: boolean; light: number })[] = [];
  const found: { day: number; date: string; mine: number; theirs: number; won?: boolean; raw: string; check?: boolean; doubt?: boolean }[] = [];
  let done = 0;
  // Every square is read where the month says it is; the day number printed in its corner then
  // checks the grid (a photo at an angle can shift it by a column or a row).
  const offsets: number[] = [];
  for (let day = 1; day <= days; day++) {
    const idx = first + day - 1;
    const r = Math.floor(idx / 7), c = idx % 7;
    if (r >= rows) break;
    const label = { x: (x0 + c * colW + colW * 0.02) / scale, y: (top + r * rowH + rowH * 0.04) / scale, w: (colW * 0.22) / scale, h: (rowH * 0.3) / scale };
    const n = Number((await recognizeRegion(img, label, '0123456789')).replace(/\D/g, '').slice(0, 2));
    if (n >= 1 && n <= 31) offsets.push(n - day);
    // The lower middle of the square: rival and score (the day number and W/L sit in the corners).
    const rect = { x: (x0 + c * colW + colW * 0.15) / scale, y: (top + r * rowH + rowH * 0.3) / scale, w: (colW * 0.7) / scale, h: (rowH * 0.62) / scale };
    const text = await recognizeRegion(img, rect, '@ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-');
    onProgress?.(++done / days);
    const who = rivalIn(text, abbrs);
    if (who) squares.push({ day, date: iso(yr, month, day), rival: who.rival, away: who.at, at: who.at, sure: !who.near, light: lightness(img, rect) });
    const m = text.replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, '0').match(/(\d{1,2})\s*-\s*(\d{1,2})/);
    if (!m) continue;
    const a = Number(m[1]), b = Number(m[2]);
    if (a === b || a > 30 || b > 30) continue;
    // The W triangle in the top-right corner is green, the L one grey: it checks the score.
    const corner = { x: (x0 + (c + 1) * colW - colW * 0.13) / scale, y: (top + r * rowH + rowH * 0.03) / scale, w: (colW * 0.1) / scale, h: (rowH * 0.2) / scale };
    const won = greenShare(img, corner) > 0.12;
    let [mine, theirs] = [a, b];
    // When the W/L says otherwise, one digit was misread: a lost "1" (11 read as 1), or one of
    // the usual look-alikes (8/6, 8/3, 5/6…). Take the smallest change that agrees with the W/L.
    if (won !== mine > theirs) [mine, theirs] = fixScore(mine, theirs, won);
    found.push({ day, date: iso(yr, month, day), mine, theirs, won, raw: text.replace(/\s+/g, ' ').trim(), check: won !== a > b, doubt: won !== mine > theirs });
    if (who) { squares[squares.length - 1].result = [mine, theirs]; if (won !== a > b) squares[squares.length - 1].sure = false; }
  }
  // Away games have a light square and an @, and home games a dark one: each clue checks the other.
  const tone = (away: boolean) => med(squares.filter((s) => s.at === away).map((s) => s.light), NaN);
  const [lightAway, darkHome] = [tone(true), tone(false)];
  if (lightAway - darkHome > 40) for (const s of squares) {
    s.away = s.light > (lightAway + darkHome) / 2;
    if (s.away !== s.at) s.sure = false;
  }
  // The shift most day numbers agree on (0 when the grid was right).
  const votes = new Map<number, number>();
  for (const o of offsets) votes.set(o, (votes.get(o) ?? 0) + 1);
  const [shift, count] = [...votes.entries()].sort((p, q) => q[1] - p[1])[0] ?? [0, 0];
  if (shift !== 0 && count >= 3 && count >= offsets.length / 2) {
    for (const g of [...found, ...squares]) g.date = iso(yr, month, g.day + shift);
    const inMonth = (g: { day: number }) => g.day + shift >= 1 && g.day + shift <= days;
    return { month, shift, games: found.filter(inMonth), squares: squares.filter(inMonth) };
  }
  return { month, shift: 0, games: found, squares };
}

/** Calendar results matched to your games (first game of the day not already taken). */
function calendarResults(found: { date: string; mine: number; theirs: number; raw: string; check?: boolean; doubt?: boolean }[], games: Game[]): ResultRow[] {
  const taken = new Set<string>();
  return found.map((r, i) => {
    // The game keeps the original schedule: a real game moved by rain (to a doubleheader) is
    // still on its first day there. Then take the nearest open game, within 3 days, against the
    // rival named in the square when it was read.
    const days = (d: string) => Math.abs(Date.parse(d) - Date.parse(r.date)) / 864e5;
    const named = (g: Game) => new RegExp(`\\b${g.rival === 'ARI' ? '(ARI|AZ)' : g.rival}\\b`).test(r.raw.toUpperCase());
    const game = games.find((g) => g.date === r.date && !taken.has(gameKey(g)))
      ?? games.filter((g) => !taken.has(gameKey(g)) && days(g.date) <= 3)
        .sort((a, b) => Number(named(b)) - Number(named(a)) || days(a.date) - days(b.date))[0];
    if (game) taken.add(gameKey(game));
    const check = 'check' in r && !!r.check;
    return { key: game ? gameKey(game) : `cal-${i}-${r.date}`, game, date: r.date, rival: game?.rival ?? '?', mine: r.mine, theirs: r.theirs, include: !!game && !r.doubt, raw: `${r.date} ${r.raw}`, check };
  });
}

/** Games read for your calendar, from the second season on: only the ones it does not have yet, or has in another way. */
function calendarRows(found: CalendarSquare[], f: Franchise, games: Game[]): GameRow[] {
  return found.flatMap((r) => {
    const was = games.find((g) => g.date === r.date);
    if (was && r.rival === was.rival && r.away === was.away) return [];
    // Spring training is not in your season.
    const counts = inSeason(f.season, r.date);
    if (counts === false) return [];
    return [{ date: r.date, rival: r.rival, away: r.away, result: r.result, check: !r.sure, include: !!counts, was }];
  });
}

const TRUST: Record<ReadStatus, number> = { ok: 2, unchecked: 1, check: 0 };
/** The standings of the two readings of a photo: each team from the one that adds up, the first when both do. */
function mergeStandings(a: StandRow[], b: StandRow[]): StandRow[] {
  const trust = (r: StandRow) => TRUST[r.status ?? 'check'];
  const out = a.map((r) => { const o = b.find((x) => x.abbr === r.abbr); return o && trust(o) > trust(r) ? o : r; });
  // A team only the second one has goes below the one above it there: the order of the photo settles the ties.
  b.forEach((r, i) => {
    if (!out.some((x) => x.abbr === r.abbr)) out.splice(i ? out.findIndex((x) => x.abbr === b[i - 1].abbr) + 1 : 0, 0, r);
  });
  return out;
}
/** A table of teams, not a calendar: its title says so, or it has teams whose numbers add up, which a grid of days never has. */
const isStandings = (rows: StandRow[], text: string) => /\bstandings\b|\bclasificaci/i.test(text) || rows.filter((r) => r.status === 'ok').length >= 4;

/** Reads one photo and guesses which screen it is. */
export async function readSyncPhoto(file: File, f: Franchise, games: Game[], onProgress?: (p: number) => void): Promise<PhotoRead> {
  const img = await loadImage(file);
  const reads = await recognizeTable(img, DEFAULT_PREP, (p) => onProgress?.(p * 0.5));
  const teams = teamsOf(f);
  // Every game of a day, yours among them.
  if (looksLikeGames(reads.map((r) => r.text))) {
    const league = await readDayGames(img, reads, teams, (p) => onProgress?.(0.5 + p * 0.5));
    if (league) return { kind: 'league', text: reads[0].text, standings: [], results: [], roster: [], league };
  }
  // The batters or the pitchers of a team in a game.
  if (looksLikeBox(reads.map((r) => r.text))) {
    const box = await readBoxScore(img, reads, teams, (p) => onProgress?.(0.5 + p * 0.5));
    if (box) return { kind: 'box', text: reads[0].text, standings: [], results: [], roster: [], box };
  }
  // The game's Lineups / Starting Rotation screen (PLAYER · POS · BATS · OVR or STARTERS · HAND · OVR).
  for (const { text, words } of reads) if (/\b(BAT[S8]|HAND)\b/i.test(text) && /[O0]VR|ENERGY/i.test(text)) {
    const ls = await readLineupsScreen(img, words, text, (p) => onProgress?.(0.5 + p * 0.5));
    if (ls) {
      const roster: OcrRow[] = ls.rows.map((r) => ({
        include: true, name: r.name, pos: r.pos, ovr: r.ovr, bats: r.bats, throws: r.throws, raw: [r.slot ? `${r.slot}.` : '', r.name, r.pos, r.bats ?? r.throws ?? '', r.ovr ?? ''].join(' ').trim(),
        warnings: r.ovr === undefined ? [t('Sin OVR')] : [],
      }));
      return { kind: 'roster', text, standings: [], results: [], roster, rosterTeam: myTeam(f)?.name, lineups: ls };
    }
  }
  const standings = mergeStandings(parseStandings(reads[0].text, teams), parseStandings(reads[1].text, teams));
  const { rows, text } = readRoster([reads[0].text, reads[1].text]);
  const day = f.currentDate ?? `${f.season || 2026}-04-01`;
  // The game's calendar screen (weekday header over a month grid): read square by square.
  // Its footer has a «Standings» button, so the days of the week weigh more than that word.
  const weekdays = Math.max(...reads.map((r) => new Set(r.words.map((w) => weekdayOf(w.text)).filter((d) => d !== null)).size));
  const table = weekdays < 5 && isStandings(standings, reads.map((r) => r.text).join('\n'));
  const year = Number(day.slice(0, 4)) || 2026, month = titleMonth(reads) ?? Number(day.slice(5, 7)) - 1;
  const later = ownCalendar(f), me = myTeam(f)?.abbr;
  for (const { words } of table ? [] : reads) {
    const grid = await readCalendarGrid(img, words, later ? f.season : year, month, (p) => onProgress?.(0.5 + p * 0.5), later ? teams.map((x) => x.abbr).filter((x) => x !== me) : []);
    if (later && grid && grid.squares.length + grid.games.length >= 3) {
      const schedule = calendarRows(grid.squares, f, games);
      const known = grid.squares.filter((s) => !schedule.some((r) => r.date === s.date) && games.some((g) => g.date === s.date)).length;
      // The results of the new games go with them.
      const results = calendarResults(grid.games.filter((r) => games.some((g) => g.date === r.date) && !schedule.some((x) => x.date === r.date)), games);
      return { kind: 'calendar', text, standings: [], results, roster: [], schedule, known };
    }
    if (!later && grid?.games.length) return { kind: 'calendar', text, standings: [], results: calendarResults(grid.games, games), roster: [] };
  }
  // The playoff bracket: teams all over the photo, not rows.
  const bracketPhoto = async (sure: boolean): Promise<PhotoRead | null> => {
    const names = await recognizeNames(img, (p) => onProgress?.(0.5 + p * 0.5));
    const bracket = await readBracket(img, [...names, ...reads.map((r) => r.words)], prepScale(img), teams, saveSeeds(playoffsOf(f), saveRows(f, games), teams), sure);
    return bracket && { kind: 'playoffs', text, standings: [], results: [], roster: [], bracket };
  };
  const sure = looksLikeBracket(reads.map((r) => r.text).join('\n'));
  if (!table && sure) {
    const read = await bracketPhoto(true);
    if (read) return read;
  }
  const [calA, calB] = reads.map((r) => parseCalendarWords(r.words, year, month));
  const cal = calB.games.length > calA.games.length ? calB : calA;
  // Contracts and free agency screens may leave the position out: a player you already have needs none.
  const roster = rows.filter((r) => r.name.length >= 3 && (r.pos || matchPlayer(r.name, [], f.players))).map((r) => ({ ...r, include: true }));
  // A month grid with scores in its squares is the calendar: its results go to the days.
  if (!table && cal.labels >= 5 && cal.games.length >= 1) {
    return { kind: 'calendar', text, standings: [], results: calendarResults(cal.games, games), roster: [] };
  }
  const [resA, resB] = reads.map((r) => parseResults(r.text, f, games));
  const results = resB.length > resA.length ? resB : resA;
  let kind: PhotoKind | null = null;
  if (standings.length >= 4 && standings.length >= roster.length) kind = 'standings';
  else if (results.length >= 2 || (results.length === 1 && roster.length < 3)) kind = 'results';
  else if (roster.length >= 3) kind = 'roster';
  if (!kind && !sure && hasBothLeagues(reads.map((r) => r.words), teams)) {
    const read = await bracketPhoto(false);
    if (read) return read;
  }
  // A roster screen usually names its team in the header
  const header = text.split(/\r?\n/).slice(0, 6).join(' ');
  // or belongs to the free agents; if not, the names tell.
  const byNames = kind === 'roster' ? teamOfNames(roster.map((r) => r.name), f.players) : undefined;
  const rosterTeam = kind !== 'roster' ? undefined : /free\s*agen|agentes?\s+libres?/i.test(header) ? FREE_AGENT
    : matchTeam(header, teams)?.name ?? (byNames === '' ? myTeam(f)?.name : byNames);
  return { kind, text, standings, results, roster, rosterTeam };
}
