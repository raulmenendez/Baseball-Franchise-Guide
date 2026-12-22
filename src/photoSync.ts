/**
 * «Sincroniza con fotos»: reads photos of your save on the device (Tesseract OCR, free, nothing
 * is uploaded) and tells which screen each one is: standings, results of your games or a roster.
 */
import { DEFAULT_PREP, loadImage, preprocess, recognize, type OcrWord } from './ocr';
import { parseRosterText, type OcrRow } from './rosterOcr';
import { teamsOf, myTeam, nickname, type LeagueTeam } from './league';
import { gameKey, type Game } from './schedule';
import type { Franchise } from './types';

export type PhotoKind = 'standings' | 'results' | 'calendar' | 'roster';

/** ok: the W-L agrees with the PCT read beside it · unchecked: no PCT, but the games played look right · check: something doesn't add up. */
export type ReadStatus = 'ok' | 'unchecked' | 'check';
export interface StandRow { abbr: string; w: number; l: number; include: boolean; status?: ReadStatus; pct?: number; suggestion?: { w: number; l: number } }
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

interface Label { day: string; x: number; y: number; h: number }

/**
 * Day labels of a month grid: "Jul 5" pairs, or bare day numbers when the photo shows the month
 * once in its header ("JULY 2026"); a number is only a label when nothing next to it is a score.
 */
function calendarLabels(words: OcrWord[], year: number, fallbackMonth: number): Label[] {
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
  const header = words.map((w) => monthOf(w.text)).find((m) => m !== null && m >= 2 && m <= 9);
  const month = header ?? fallbackMonth;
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
export function parseCalendarWords(words: OcrWord[], year: number, fallbackMonth: number) {
  const labels = calendarLabels(words, year, fallbackMonth);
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

/** Calendar results matched to your games (first game of the day not already taken). */
function calendarResults(found: ReturnType<typeof parseCalendarWords>['games'], games: Game[]): ResultRow[] {
  const taken = new Set<string>();
  return found.map((r, i) => {
    const game = games.find((g) => g.date === r.date && !taken.has(gameKey(g)));
    if (game) taken.add(gameKey(game));
    return { key: game ? gameKey(game) : `cal-${i}-${r.date}`, game, date: r.date, rival: game?.rival ?? '?', mine: r.mine, theirs: r.theirs, include: !!game, raw: `${r.date} ${r.raw}` };
  });
}

/** Reads one photo and guesses which screen it is. */
export async function readSyncPhoto(file: File, f: Franchise, games: Game[], onProgress?: (p: number) => void): Promise<PhotoRead> {
  const img = await loadImage(file);
  const { text, words } = await recognize(preprocess(img, DEFAULT_PREP), onProgress);
  const teams = teamsOf(f);
  const standings = parseStandings(text, teams);
  const day = f.currentDate ?? `${f.season || 2026}-04-01`;
  const cal = parseCalendarWords(words, Number(day.slice(0, 4)) || 2026, Number(day.slice(5, 7)) - 1);
  const roster = parseRosterText(text).filter((r) => r.pos && r.name.length >= 3);
  // A month grid with scores in its squares is the calendar: its results go to the days.
  if (cal.labels >= 5 && cal.games.length >= 1) {
    return { kind: 'calendar', text, standings: [], results: calendarResults(cal.games, games), roster: [] };
  }
  const results = parseResults(text, f, games);
  let kind: PhotoKind | null = null;
  if (standings.length >= 4 && standings.length >= roster.length) kind = 'standings';
  else if (results.length >= 2 || (results.length === 1 && roster.length < 3)) kind = 'results';
  else if (roster.length >= 3) kind = 'roster';
  // A roster screen usually names its team in the header
  const header = text.split(/\r?\n/).slice(0, 6).join(' ');
  const rosterTeam = kind === 'roster' ? matchTeam(header, teams)?.name : undefined;
  return { kind, text, standings, results, roster, rosterTeam };
}
