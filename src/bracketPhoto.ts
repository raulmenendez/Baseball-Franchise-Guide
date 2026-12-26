/**
 * Reading the playoff bracket from a photo of your save. There is no photo of the game's own screen to
 * measure yet, so nothing here depends on where each box is: it looks for the names of the teams all over
 * the photo, tells the rounds by the columns they are in (each league may come from its own side, or both
 * from the left) and takes as wins the small number beside each name. What it cannot tell is left for the review.
 */
import { recognizeRegion, type OcrWord } from './ocr';
import { nickname, type LeagueTeam } from './league';
import { LEAGUE_KEYS, SEEDS, buildBracket, leagueName, winsNeeded, type Bracket } from './playoffs';
import type { LeagueKey } from './types';

export interface BracketRead {
  /** Teams by seed, as in the photo ('' = not told). */
  seeds: Record<LeagueKey, string[]>;
  /** Wins of each team by round (index 0 = wild cards); undefined = not read. */
  wins: Record<string, (number | undefined)[]>;
  /** Last round each team is drawn in: it won the ones before. */
  reached: Record<string, number>;
  /** Leagues the photo shows: the game may have a screen for each. */
  leagues: LeagueKey[];
}

/** Other short names a game may use. */
const ALIASES: Record<string, string[]> = {
  ARI: ['AZ'], AZ: ['ARI'], ATH: ['OAK', 'SAC'], CWS: ['CHW'], WSH: ['WAS', 'WSN'], KC: ['KCR'], SD: ['SDP'], SF: ['SFG'], TB: ['TBR'],
};

const upper = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const lettersOf = (s: string) => upper(s).replace(/[^A-Z]/g, '');

/** One letter changed, missing or added. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
}

function namesByTeam(teams: LeagueTeam[]) {
  const cities = teams.map((x) => lettersOf(x.city ?? ''));
  return teams.map((team, i) => ({
    abbr: team.abbr,
    short: [team.abbr, ...(ALIASES[team.abbr] ?? [])],
    // A city with two teams does not tell which one.
    long: [nickname(team), team.name, cities.filter((c) => c === cities[i]).length === 1 ? team.city ?? '' : ''].map(lettersOf).filter((n) => n.length >= 4),
  }));
}

interface Hit { abbr: string; box: OcrWord; left?: number; right?: number }

const centre = (b: OcrWord) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, h: b.y1 - b.y0 });
const onLine = (a: OcrWord, b: OcrWord) => Math.abs(centre(a).y - centre(b).y) < Math.max(centre(a).h, centre(b).h) * 0.6;
const join = (ws: OcrWord[]): OcrWord => ({
  text: ws.map((w) => w.text).join(' '), x0: Math.min(...ws.map((w) => w.x0)), y0: Math.min(...ws.map((w) => w.y0)), x1: Math.max(...ws.map((w) => w.x1)), y1: Math.max(...ws.map((w) => w.y1)),
});

const DIGIT: Record<string, string> = { O: '0', o: '0', l: '1', I: '1', '|': '1' };
/** A number on its own: a seed («(4)», «#4») or some wins. */
function numberIn(text: string): number | undefined {
  const s = text.replace(/[()[\]{}#.,:]/g, '');
  const n = s in DIGIT ? DIGIT[s] : s;
  return /^[0-6]$/.test(n) ? Number(n) : undefined;
}

/** Every place where the name of a team is, with the numbers beside it. */
function findTeams(reads: OcrWord[][], teams: LeagueTeam[]): Hit[] {
  const names = namesByTeam(teams);
  const teamOf = (text: string): string | undefined => {
    const s = lettersOf(text);
    if (s.length < 2) return undefined;
    // Short names come in capitals: «Sd» or «at» are not a team.
    if (s.length <= 3) return text.replace(/[^A-Za-z]/g, '') === s ? names.find((n) => n.short.includes(s))?.abbr : undefined;
    return (names.find((n) => n.long.includes(s)) ?? (s.length >= 6 ? names.find((n) => n.long.some((l) => l.length >= 6 && near(s, l))) : undefined))?.abbr;
  };
  const hits: Hit[] = [];
  for (const words of reads) {
    const sorted = [...words].sort((a, b) => a.x0 - b.x0);
    for (const w of sorted) {
      // «Red Sox», «New York Yankees»: the words that follow on the same line.
      const run = [w];
      for (const next of sorted) {
        const last = run[run.length - 1];
        if (run.length < 3 && next.x0 >= last.x1 - 2 && next.x0 - last.x1 < centre(last).h && onLine(last, next) && lettersOf(next.text)) run.push(next);
      }
      for (let n = run.length; n > 0; n--) {
        const box = join(run.slice(0, n));
        const abbr = teamOf(box.text);
        if (!abbr) continue;
        const old = hits.find((h) => h.abbr === abbr && onLine(h.box, box) && box.x0 < h.box.x1 && box.x1 > h.box.x0);
        // The digits may come in the same word: «4BOS», «BOS2».
        const [, before, after] = box.text.match(/^\W*(\d?).*?(\d?)\W*$/) ?? [];
        const hit = old ?? { abbr, box };
        if (before) hit.left ??= Number(before);
        if (after) hit.right ??= Number(after);
        if (!old) hits.push(hit);
        break;
      }
    }
  }
  for (const words of reads) {
    for (const w of words) {
      const n = numberIn(w.text);
      if (n === undefined) continue;
      const gap = (h: Hit) => Math.max(w.x0 - h.box.x1, h.box.x0 - w.x1);
      const mine = hits.filter((h) => onLine(h.box, w) && gap(h) < centre(h.box).h * 8).sort((a, b) => gap(a) - gap(b))[0];
      if (!mine) continue;
      if (centre(w).x < centre(mine.box).x) mine.left ??= n;
      else mine.right ??= n;
    }
  }
  return hits;
}

const isLeft = (from: 1 | -1) => (from === 1 ? 'left' : 'right');

interface Side { league: LeagueKey; hits: (Hit & { round: number })[]; seedAt?: 'left' | 'right' }

/** The rounds of a league by the columns its teams are in. */
function sideOf(league: LeagueKey, hits: Hit[], from: 1 | -1, width: number): Side {
  const sorted = [...hits].sort((a, b) => from * (centre(a.box).x - centre(b.box).x));
  const widths = sorted.map((h) => h.box.x1 - h.box.x0).sort((a, b) => a - b);
  const split = Math.max(width * 0.04, widths[widths.length >> 1] * 0.8);
  const columns: Hit[][] = [];
  let last = -Infinity;
  for (const h of sorted) {
    const x = from * centre(h.box).x;
    if (x - last > split) columns.push([]);
    columns[columns.length - 1].push(h);
    last = x;
  }
  // The best two seeds start in the second round, even when they are drawn in the first column.
  const first = new Set(columns[0]?.map((h) => h.abbr));
  const seen: Record<string, number> = {};
  const out: Side['hits'] = [];
  columns.forEach((column, i) => {
    for (const h of column) {
      if (seen[h.abbr] === i + 1 || i > 3) continue;
      seen[h.abbr] = i + 1;
      out.push({ ...h, round: i + 1 });
    }
  });
  // Wins never go over 4, so a 5 or a 6 gives away the side where the seeds are.
  const share = (k: 'left' | 'right') => out.filter((h) => h[k]! > 4).length;
  const outer = isLeft(from), inner = outer === 'left' ? 'right' : 'left';
  const seedAt = share(outer) && share(outer) >= share(inner) ? outer : share(inner) ? inner : undefined;
  if (first.size > 4) {
    const byes = seedAt ? out.filter((h) => h.round === 1 && h[seedAt]! <= 2).map((h) => h.abbr) : [];
    for (const h of [...out]) {
      if (!byes.includes(h.abbr) || h.round !== 1) continue;
      if (out.some((x) => x.abbr === h.abbr && x.round === 2)) out.splice(out.indexOf(h), 1);
      else h.round = 2;
    }
  }
  return { league, hits: out, seedAt };
}

/** The seeds of a league: the numbers of the photo, the ones your save already has for the same teams, or the usual order of a bracket. */
function seedsOf(side: Side, known: string[]): string[] {
  const seeds: string[] = Array(SEEDS).fill('');
  const inPhoto = [...new Set(side.hits.map((h) => h.abbr))];
  if (side.seedAt) {
    for (const h of side.hits) {
      const n = h[side.seedAt];
      if (n && n <= SEEDS && !seeds[n - 1] && !seeds.includes(h.abbr)) seeds[n - 1] = h.abbr;
    }
  } else if (inPhoto.every((x) => known.includes(x))) return known;
  const missing = inPhoto.filter((x) => !seeds.includes(x));
  // Only one place left for only one team.
  if (missing.length === 1 && seeds.filter((x) => !x).length === 1) seeds[seeds.indexOf('')] = missing[0];
  if (side.seedAt || !missing.length) return seeds;
  const y = (h: Hit) => centre(h.box).y;
  const wild = side.hits.filter((h) => h.round === 1).sort((a, b) => y(a) - y(b)).map((h) => h.abbr);
  const rest = side.hits.filter((h) => h.round === 2 && !wild.includes(h.abbr)).sort((a, b) => y(a) - y(b)).map((h) => h.abbr);
  // From top to bottom: the first seed waits for the 4-5, the second one for the 3-6.
  if (wild.length === 4) [seeds[3], seeds[4], seeds[2], seeds[5]] = wild;
  if (rest.length === 2) [seeds[0], seeds[1]] = rest;
  return seeds;
}

/** A seed the photo does not tell stays as it was in your save. */
const fill = (seeds: string[], known: string[]) => seeds.map((x, i) => x || (known[i] && !seeds.includes(known[i]) ? known[i] : ''));

/** What the words of a photo say of a bracket; null when it does not look like one. */
function parse(reads: OcrWord[][], teams: LeagueTeam[], known: Record<LeagueKey, string[]>, sure: boolean) {
  const hits = findTeams(reads, teams);
  const byLeague = LEAGUE_KEYS.map((k) => hits.filter((h) => teams.find((x) => x.abbr === h.abbr)?.league === leagueName(k)));
  const shown = byLeague.map((l) => new Set(l.map((h) => h.abbr)).size >= 3);
  // Without a word of the playoffs, only a photo with both leagues will do.
  if (!(sure ? shown.some(Boolean) : shown.every(Boolean))) return null;
  // More teams than a bracket has: a calendar, a page of logos…
  if (byLeague.some((l) => new Set(l.map((h) => h.abbr)).size > SEEDS)) return null;
  const width = Math.max(...hits.map((h) => h.box.x1)) - Math.min(...hits.map((h) => h.box.x0));
  const mean = (l: Hit[]) => l.reduce((n, h) => n + centre(h.box).x, 0) / l.length;
  const apart = (mean(byLeague[1]) - mean(byLeague[0])) / width;
  // A league on its own starts on the side with more teams.
  const crowd = (l: Hit[]) => l.reduce((n, h) => n + Math.sign(mean(l) - centre(h.box).x), 0);
  // Each league from its side, or both from the left when they are one above the other.
  const from = (i: number): 1 | -1 => (!shown.every(Boolean) ? (crowd(byLeague[i]) >= 0 ? 1 : -1) : Math.abs(apart) < 0.2 ? 1 : (apart > 0) === (i === 0) ? 1 : -1);
  const sides = LEAGUE_KEYS.map((k, i) => sideOf(k, shown[i] ? byLeague[i] : [], from(i), width));
  if (sides.every((s) => s.hits.every((h) => h.round === 1))) return null;
  // If only one league gives away where the seeds are, the other one has them in the same place.
  const [one, two] = sides;
  const place = (i: number) => sides[i].seedAt && (sides[i].seedAt === isLeft(from(i)) ? 1 : -1);
  if (!one.seedAt && two.seedAt) one.seedAt = isLeft((from(0) * place(1)!) as 1 | -1);
  else if (!two.seedAt && one.seedAt) two.seedAt = isLeft((from(1) * place(0)!) as 1 | -1);
  const told = sides.map((s, i) => (shown[i] ? seedsOf(s, known[s.league]) : []));
  if (!sure && told.some((x) => x.filter(Boolean).length < 4)) return null;
  const seeds = (i: number) => (shown[i] ? fill(told[i], known[LEAGUE_KEYS[i]]) : known[LEAGUE_KEYS[i]]);
  return { sides, seeds: { A: seeds(0), N: seeds(1) } };
}

/** Words that only show up in the playoffs. */
const PLAYOFF_WORDS = /wild ?card|division series|championship series|world series|playoff|post ?season|bracket|\b[AN]L[DC]S\b|comodin|serie mundial|eliminatoria/i;
export const looksLikeBracket = (text: string) => PLAYOFF_WORDS.test(text);
/** Whether a first reading already shows several teams of each league, to go on reading. */
export const hasBothLeagues = (reads: OcrWord[][], teams: LeagueTeam[]) => {
  const seen = new Set(findTeams(reads, teams).map((h) => h.abbr));
  return LEAGUE_KEYS.every((k) => teams.filter((x) => x.league === leagueName(k) && seen.has(x.abbr)).length >= 3);
};

/** The bracket of a photo, reading again on its own each number of wins that is missing. */
export async function readBracket(img: HTMLImageElement, reads: OcrWord[][], scale: number, teams: LeagueTeam[], known: Record<LeagueKey, string[]>, sure: boolean): Promise<BracketRead | null> {
  const found = parse(reads, teams, known, sure);
  if (!found) return null;
  const wins: BracketRead['wins'] = {};
  const reached: BracketRead['reached'] = {};
  for (const { league, hits, seedAt } of found.sides) {
    const side = seedAt === 'left' ? 'right' : seedAt === 'right' ? 'left' : hits.filter((h) => h.right !== undefined).length >= hits.filter((h) => h.left !== undefined).length ? 'right' : 'left';
    for (const h of hits) {
      // The World Series has a drawing of its own: its wins are the number that is not the seed.
      const seed = seedAt && found.seeds[league].indexOf(h.abbr) + 1;
      const lone = seedAt ? (h.left === seed) !== (h.right === seed) && (h.left === seed ? 'right' : 'left') : (h.left === undefined) !== (h.right === undefined) && (h.left === undefined ? 'right' : 'left');
      const at = (h.round === 4 && lone) || side;
      let n = h[at];
      if (n === undefined) {
        const { h: tall } = centre(h.box);
        const w = tall * 5;
        const rect = { x: (at === 'right' ? h.box.x1 + tall * 0.3 : h.box.x0 - tall * 0.3 - w) / scale, y: (h.box.y0 - tall * 0.3) / scale, w: w / scale, h: (tall * 1.6) / scale };
        if (rect.x >= 0 && rect.x + rect.w <= img.naturalWidth) n = numberIn((await recognizeRegion(img, rect, '01234', '7')).trim());
      }
      (wins[h.abbr] ??= [])[h.round - 1] = n !== undefined && n <= winsNeeded(h.round) ? n : undefined;
      reached[h.abbr] = Math.max(reached[h.abbr] ?? 0, h.round);
    }
  }
  return { seeds: found.seeds, wins, reached, leagues: found.sides.filter((s) => s.hits.length).map((s) => s.league) };
}

/** Two photos of the same bracket, one for each league: the last one counts for the teams it shows. */
export const joinReads = (old: BracketRead | null, read: BracketRead): BracketRead => (!old ? read : {
  seeds: { A: (read.leagues.includes('A') ? read : old).seeds.A, N: (read.leagues.includes('N') ? read : old).seeds.N },
  wins: { ...old.wins, ...read.wins }, reached: { ...old.reached, ...read.reached }, leagues: [...new Set([...old.leagues, ...read.leagues])],
});

const pairKey = (key: string, a: string, b: string) => `${key} ${a} ${b}`;
/** Scores corrected in the review, while the same teams meet there. */
export type FixedScores = Record<string, [number, number]>;
export const fixScoreOf = (fixed: FixedScores, s: { key: string; a?: string; b?: string }, score: [number, number]): FixedScores => ({ ...fixed, [pairKey(s.key, s.a!, s.b!)]: score });

/** The bracket with the scores read, and the series to look at: a number missing, or one that does not fit who went through. */
export function bracketOf(read: BracketRead, fixed: FixedScores = {}): { bracket: Bracket; doubtful: string[] } {
  const doubtful: string[] = [];
  const bracket = buildBracket(read.seeds, (key, a, b, round) => {
    const typed = fixed[pairKey(key, a, b)];
    if (typed) return typed;
    const need = winsNeeded(round);
    const [ra, rb] = [read.wins[a]?.[round - 1], read.wins[b]?.[round - 1]];
    let [x, y] = [ra ?? 0, rb ?? 0];
    // Whoever is drawn in the next round won this one.
    const through = (read.reached[a] ?? 0) > round ? 'a' : (read.reached[b] ?? 0) > round ? 'b' : undefined;
    if (through === 'a') [x, y] = [need, Math.min(y, need - 1)];
    if (through === 'b') [x, y] = [Math.min(x, need - 1), need];
    if (x >= need && y >= need) y = need - 1;
    if (ra === undefined || rb === undefined || ra !== x || rb !== y) doubtful.push(key);
    return [x, y];
  });
  return { bracket, doubtful };
}
