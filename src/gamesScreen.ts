/**
 * «MLB Games - 5/30»: every game of a day, in boxes of three columns with the visitors above and the
 * home team below, their runs, hits and errors, and the winning pitcher («W: …») under them. Those
 * «W:» are the easiest to read, so they say where each box is; then each name and number is read on its own.
 */
import { prepScale, recognizeLine, recognizeNumber, type OcrWord } from './ocr';
import { matchTeam } from './photoSync';
import type { LeagueTeam } from './league';

export interface DayGame { away?: string; home?: string; /** Runs of the visitors and of the home team, when they were read */ runs: [number | undefined, number | undefined]; /** Teams and runs read clearly */ sure: boolean }
export interface DayGames { /** Month and day of the title (1–12, 1–31) */ month?: number; day?: number; games: DayGame[] }

/** The title of the screen, or its name at the bottom, in one of the readings. */
export const looksLikeGames = (texts: string[]) => texts.some((x) => /\b[MN]LB\s+GAMES\b|TODAY.?S\s+GAMES/i.test(x));

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** Values in groups of nearby ones, each with its middle, from low to high. */
function groups(values: number[], gap: number): number[] {
  const out: number[][] = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && v - last[last.length - 1] < gap) last.push(v);
    else out.push([v]);
  }
  return out.map(median);
}

export async function readDayGames(img: HTMLImageElement, reads: { text: string; words: OcrWord[] }[], teams: LeagueTeam[], onProgress?: (p: number) => void): Promise<DayGames | null> {
  const title = reads.flatMap((r) => { const m = r.text.match(/GA\w{2,3}S?\s*[-–—~]*\s*(\d{1,2})\s*\/\s*(\d{1,2})/i); return m ? [[Number(m[1]), Number(m[2])]] : []; }).find(([m, d]) => m >= 1 && m <= 12 && d >= 1 && d <= 31);
  // In pixels of the photo, like the ones that read a piece of it.
  const scale = prepScale(img);
  const find = (re: RegExp) => reads.flatMap((r) => r.words.filter((w) => re.test(w.text)).map((w) => ({ x: w.x0 / scale, y: (w.y0 + w.y1) / 2 / scale, h: (w.y1 - w.y0) / scale })));
  const clear = find(/^[WwV]{1,3}\s*:/);
  if (!clear.length) return null;
  // The box of a word may take the height of its line: the lowest ones are the real ones.
  const h = Math.min(...clear.map((m) => m.h));
  const columns = groups(clear.map((m) => m.x), h * 8);
  const steps = columns.slice(1).map((x, i) => x - columns[i]);
  // From one column to the next. A single one: from the size of the letters.
  const wide = steps.length ? Math.min(...steps) : h * 25;
  // «W» with its colon lost may also be the initial of a pitcher: it only counts at the start of a column.
  const marks = [...clear, ...find(/^W{1,2}w?[.;A-Z]{0,2}$/).filter((m) => columns.some((x) => Math.abs(m.x - x) < h * 4))];
  // A photo taken with the TV turned: how much a row goes down from left to right.
  const slopes = marks.flatMap((a) => marks.flatMap((b) => (b.x - a.x > wide * 0.7 && Math.abs(b.y - a.y) < wide * 0.15 ? [(b.y - a.y) / (b.x - a.x)] : [])));
  const slope = slopes.length ? median(slopes) : 0;
  const level = (m: { x: number; y: number }) => m.y - slope * (m.x - columns[0]);
  const rows = groups(marks.map(level), wide * 0.15);
  const middle = median(rows);
  // Each box where its own «W:» was read; if it was not, where its row and column say.
  const boxes = rows.flatMap((y) => columns.map((x) => {
    const own = marks.filter((m) => Math.abs(m.x - x) < wide * 0.2 && Math.abs(level(m) - y) < wide * 0.08);
    return { read: own.length > 0, x: own.length ? median(own.map((m) => m.x)) : x - slope * (y - middle), y: own.length ? median(own.map((m) => m.y)) : y + slope * (x - columns[0]) };
  }));
  const games: DayGame[] = [];
  let done = 0;
  for (const box of boxes) {
    const side = async (up: number) => {
      const rect = (from: number, to: number, tall: number) => ({ x: box.x + from * wide, y: box.y - up * wide + slope * ((from + to) / 2) * wide - (tall / 2) * wide, w: (to - from) * wide, h: tall * wide });
      const name = (await recognizeLine(img, rect(0.083, 0.42, 0.062), 0.045 * wide)).map((x) => matchTeam(x, teams)?.abbr).find(Boolean);
      if (!name) return { sure: false };
      const runs = await recognizeNumber(img, rect(0.595, 0.675, 0.062), 0.045 * wide);
      return { name, runs: runs.n, sure: runs.sure };
    };
    const away = await side(0.16);
    const home = await side(0.09);
    onProgress?.(++done / boxes.length);
    if (!away.name && !home.name) continue;
    games.push({ away: away.name, home: home.name, runs: [away.runs, home.runs], sure: away.sure && home.sure && away.name !== home.name && away.runs !== home.runs });
  }
  return games.length ? { month: title?.[0], day: title?.[1], games } : null;
}
