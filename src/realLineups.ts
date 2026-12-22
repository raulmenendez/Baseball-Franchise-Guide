import type { Game } from './schedule';
import type { Franchise, Player } from './types';
import { isMine } from './types';
import { DEFAULT_PREP, loadImage, preprocess, recognize } from './ocr';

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

/**
 * Batting orders in the text of a photo of the game's lineup screen: every line that names one of
 * the players of both teams, in the order they appear (by full name, or a surname of 4+ letters
 * with one OCR typo allowed; when two players share a surname, the first initial decides).
 */
export function parseLineupText(text: string, mine: Player[], theirs: Player[]) {
  const all = [...mine.map((p) => ({ p, side: 'mine' as const })), ...theirs.map((p) => ({ p, side: 'theirs' as const }))];
  const out = { mine: [] as string[], theirs: [] as string[] };
  for (const raw of text.split(/\r?\n/)) {
    const line = norm(raw);
    if (line.length < 4) continue;
    let best: { id: string; side: 'mine' | 'theirs'; score: number } | undefined;
    for (const { p, side } of all) {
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
      if (!best || score > best.score) best = { id: p.id, side, score };
    }
    if (best && !out[best.side].includes(best.id) && out[best.side].length < 9) out[best.side].push(best.id);
  }
  return out;
}

export async function readLineupPhoto(file: File, f: Franchise, rivalName: string | undefined, onProgress?: (p: number) => void) {
  const img = await loadImage(file);
  const { text } = await recognize(preprocess(img, DEFAULT_PREP), onProgress);
  const mine = f.players.filter((p) => isMine(p) && !['SP', 'RP', 'CP'].includes(p.primaryPosition));
  const theirs = rivalName ? f.players.filter((p) => p.team === rivalName && !['SP', 'RP', 'CP'].includes(p.primaryPosition)) : [];
  return parseLineupText(text, mine, theirs);
}
