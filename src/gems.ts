import { useEffect, useState } from 'react';
import type { PositionDepth } from './analysis';
import { depthChart } from './analysis';
import { evaluateFit, type Fit } from './market';
import { norm } from './realLineups';
import { isFreeAgent, isMine, isRetired, type Franchise, type Player } from './types';

/**
 * Hidden gems of the real 2026 season, built by scripts/build-gems.mjs: players the game rated low at
 * launch who played like good ones. Each has a line per scouting report from the day he stood out, so
 * the save only sees what the real season had shown by its day.
 */
type Row =
  | [report: number, merit: number, ovr: number, group: 'H', pa: number, avg: string, ops: string, hr: number, sb: number]
  | [report: number, merit: number, ovr: number, group: 'SP' | 'RP', ip: string, era: string, whip: string, so: number, sv: number];
export interface GemFile {
  season: number;
  built: string;
  /** Days of the scouting reports */
  reports: string[];
  /** `start`: overall at launch (null: not in the game yet); `first`: the first one the game gave him */
  gems: { n: string; start: number | null; first: number; log: Row[] }[];
}

let cache: Promise<GemFile | null> | null = null;
let loaded: GemFile | null = null;
export function loadGems(): Promise<GemFile | null> {
  cache ??= fetch(`${import.meta.env.BASE_URL}data/gems-2026.json`)
    .then((r) => (r.ok ? (r.json() as Promise<GemFile>) : null))
    .catch(() => null)
    .then((f) => { if (f) loaded = f; else cache = null; return f; }); // offline the first time: try again later
  return cache;
}

export function useGems(): GemFile | null {
  const [file, setFile] = useState(loaded);
  useEffect(() => {
    let on = true;
    loadGems().then((f) => on && setFile(f));
    return () => { on = false; };
  }, []);
  return file;
}

export interface Gem {
  player: Player;
  /** Day the scout found him */
  found: string;
  /** Overall at launch, null if the game did not have him */
  start: number | null;
  first: number;
  /** Overall his real season deserves in the last report */
  merit: number;
  /** How far his real season is above his overall in your save */
  edge: number;
  row: Row;
  /** He no longer plays above what he was */
  cooled: boolean;
  /** Already a star in your save: a great player, but no longer hidden nor cheap */
  star: boolean;
  fit: Fit;
  /** Overall he adds to your starters; to fill a hole he is measured against a bench player, not an empty spot */
  gain: number;
  score: number;
}

/** From this overall on, a player is a star to everybody. */
const STAR = 85;
/** Still worth going after: neither cooled off nor known to everybody. */
export const isShining = (g: Gem) => !g.cooled && !g.star;

/** Gems the real season had shown by `day`: the most useful for your team first, then the ones who are stars by now and the ones who cooled off. */
export function findGems(f: Franchise, file: GemFile | null, day: string, depth: PositionDepth[] = depthChart(f.players)): Gem[] {
  if (!file || f.season !== file.season) return [];
  const byName = new Map<string, Player>();
  for (const p of f.players) {
    const k = norm(p.name);
    if (!isRetired(p) && p.overall > (byName.get(k)?.overall ?? 0)) byName.set(k, p);
  }
  const out: Gem[] = [];
  for (const g of file.gems) {
    const found = file.reports[g.log[0][0]];
    const player = byName.get(norm(g.n));
    if (!player || found > day) continue;
    const row = g.log.filter((r) => file.reports[r[0]] <= day).pop()!;
    const merit = row[1];
    const cooled = merit < 76 || merit - g.first < 5;
    const fit = evaluateFit(player, f, depth);
    const edge = merit - player.overall;
    const gain = fit.replaces ? fit.gain : Math.min(fit.gain, player.overall - 68);
    const star = player.overall >= STAR;
    const youth = player.age ? Math.max(0, 27 - player.age) : 0;
    // On the field the game uses the overall of your save, so that weighs most; his real season and his age are what is left to gain.
    const score = Math.max(-8, Math.min(12, gain)) + 0.5 * (player.overall - 72) + 0.5 * edge + 0.8 * youth - (cooled ? 200 : star ? 100 : 0);
    out.push({ player, found, start: g.start, first: g.first, merit, edge, row, cooled, star, fit, gain, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** The next report after `day`, or null when the season is over. */
export const nextReport = (file: GemFile, day: string) => file.reports.slice(1).find((d) => d > day) ?? null;

/** Gems of other teams or free who would start for you at a position, best first. */
export const gemsFor = (gems: Gem[], d: PositionDepth) =>
  gems.filter((g) => isShining(g) && !isMine(g.player) && g.gain > 0 && g.fit.position === d.position);

export const gemPlace = (p: Player): 'mine' | 'free' | 'others' => (isMine(p) ? 'mine' : isFreeAgent(p) ? 'free' : 'others');

/* What you have already seen, per save and on this device ------------------------- */

const key = (id: string) => `bfg-gems-seen:${id}`;
const SEEN_EVENT = 'bfg-gems-seen';
/** Day of the save when you last looked at the gems */
export function readGemsSeen(id: string): string {
  try { return localStorage.getItem(key(id)) ?? ''; } catch { return ''; }
}
export function markGemsSeen(id: string, day: string) {
  if (readGemsSeen(id) === day) return;
  try { localStorage.setItem(key(id), day); } catch { /* storage full: they will count as new again */ }
  window.dispatchEvent(new Event(SEEN_EVENT));
}
export function useGemsSeen(id: string): string {
  const [seen, setSeen] = useState(() => readGemsSeen(id));
  useEffect(() => {
    const read = () => setSeen(readGemsSeen(id));
    read();
    window.addEventListener(SEEN_EVENT, read);
    return () => window.removeEventListener(SEEN_EVENT, read);
  }, [id]);
  return seen;
}
/** With the scout on: gems found since you last looked. Your own players do not need signing, but it is good to know. */
export const newGems = (f: Franchise, gems: Gem[], seen: string) => (f.scout ? gems.filter((g) => g.found > seen && isShining(g)) : []);
