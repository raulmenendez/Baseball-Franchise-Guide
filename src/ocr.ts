import { PSM, createWorker, type Worker } from 'tesseract.js';

let workerPromise: Promise<Worker> | null = null;
let progressCb: ((p: number) => void) | null = null;

/** One shared OCR worker. All files are served from /ocr (scripts/copy-ocr.mjs), so it works offline and costs nothing. */
function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    const base = new URL('./ocr/v7/', document.baseURI).href;
    workerPromise = createWorker('eng', 1, {
      workerPath: base + 'worker.min.js',
      corePath: base,
      langPath: base,
      gzip: true,
      logger: (m) => { if (m.status === 'recognizing text' && progressCb) progressCb(m.progress); },
    }).then(async (w) => {
      // Treat the screen as one block of text in rows; keep spaces so columns stay apart.
      await w.setParameters({ preserve_interword_spaces: '1' });
      return w;
    });
  }
  return workerPromise;
}

/** A word read in the photo, with its box (in pixels of the prepared image). */
export interface OcrWord { text: string; x0: number; y0: number; x1: number; y1: number }
export interface OcrResult { text: string; confidence: number; words: OcrWord[] }

/** `sparse`: loose texts here and there, as in a lineup, instead of a table in rows. */
export async function recognize(image: HTMLCanvasElement, onProgress?: (p: number) => void, sparse = false): Promise<OcrResult> {
  const w = await getWorker();
  await w.setParameters({ tessedit_pageseg_mode: sparse ? PSM.SPARSE_TEXT : PSM.SINGLE_BLOCK });
  progressCb = onProgress ?? null;
  const { data } = await w.recognize(image, {}, { text: true, blocks: true });
  progressCb = null;
  const words: OcrWord[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const wd of l.words) words.push({ text: wd.text, ...wd.bbox });
  return { text: data.text, confidence: data.confidence, words };
}

export interface PrepOptions { rotate: 0 | 90 | 180 | 270; cropTop: number; cropBottom: number; cropLeft: number; cropRight: number }
export const DEFAULT_PREP: PrepOptions = { rotate: 0, cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0 };

export function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

/** Scale preprocess() uses for a photo (no crop), to map word boxes back to the photo. */
export const prepScale = (img: HTMLImageElement) => scaleFor(img.naturalWidth);
const scaleFor = (width: number) => Math.min(2400 / width, 2);

/** The photo on a canvas at the size it is read, with the crop and the turn you choose when reading a roster by hand. */
function draw(img: HTMLImageElement, o: PrepOptions) {
  const sx = (img.naturalWidth * o.cropLeft) / 100;
  const sy = (img.naturalHeight * o.cropTop) / 100;
  const sw = img.naturalWidth * (1 - (o.cropLeft + o.cropRight) / 100);
  const sh = img.naturalHeight * (1 - (o.cropTop + o.cropBottom) / 100);
  const rotated = o.rotate === 90 || o.rotate === 270;
  const scale = scaleFor(rotated ? sh : sw);
  const c = document.createElement('canvas');
  c.width = Math.round((rotated ? sh : sw) * scale);
  c.height = Math.round((rotated ? sw : sh) * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((o.rotate * Math.PI) / 180);
  ctx.drawImage(img, sx, sy, sw, sh, (-sw * scale) / 2, (-sh * scale) / 2, sw * scale, sh * scale);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return { c, ctx, data: ctx.getImageData(0, 0, c.width, c.height) };
}

/**
 * Prepares a photo of the TV for the OCR exactly as the basketball app does (photoOcr.ts there):
 * up to 2400 px wide, in grey, inverted (the game shows light text on dark) and with the contrast
 * stretched. With `threshold` (0–1, share of the brightest grey), only the brightest pixels become
 * black text on white: it keeps the white letters of a busy screen (photos, logos behind) and
 * drops the rest.
 */
export function preprocess(img: HTMLImageElement, o: PrepOptions, threshold?: number): HTMLCanvasElement {
  const { c, ctx, data } = draw(img, o);
  const px = data.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) {
    const g = 255 - Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
    px[i] = g;
    hist[g]++;
  }
  // Stretch between the 1st and 99th percentile.
  const total = c.width * c.height;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.01; hi--);
  const span = Math.max(1, hi - lo);
  // Inverted grey: 0 is the brightest pixel of the photo.
  const cut = threshold === undefined ? -1 : Math.round(lo + threshold * span);
  for (let i = 0; i < px.length; i += 4) {
    const g = cut >= 0 ? (px[i] <= cut ? 0 : 255) : Math.max(0, Math.min(255, Math.round(((px[i] - lo) * 255) / span)));
    px[i] = px[i + 1] = px[i + 2] = g;
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

/**
 * A second opinion for the photos the basketball reading finds hard (taken at an angle, blurred or
 * with glare): each pixel is compared with the mean around it, so light and dark rows and a lamp on
 * the screen do not matter. On a light background ink is what is darker, on a dark one what is lighter.
 */
export function preprocessLocal(img: HTMLImageElement, o: PrepOptions = DEFAULT_PREP): HTMLCanvasElement {
  const { c, ctx, data } = draw(img, o);
  const W = c.width, H = c.height;
  const px = data.data;
  const gray = new Uint8ClampedArray(W * H);
  // Mostly how bright it looks (white on an orange card), with a bit of the brightest channel for coloured text.
  for (let i = 0, j = 0; i < px.length; i += 4, j++) gray[j] = Math.max(px[i], px[i + 1], px[i + 2]) * 0.2 + (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) * 0.8;
  const integral = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += gray[y * W + x];
      integral[(y + 1) * (W + 1) + x + 1] = integral[y * (W + 1) + x + 1] + row;
    }
  }
  /** Mean of the square of side 2r+1 around a pixel. */
  const mean = (x: number, y: number, r: number) => {
    const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    return (integral[y1 * (W + 1) + x1] - integral[y0 * (W + 1) + x1] - integral[y1 * (W + 1) + x0] + integral[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  };
  const r = Math.max(8, Math.round(Math.max(W, H) / 80));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const around = mean(x, y, r);
      // The pixel with its neighbours: the grain of a dark photo is not ink.
      const g = mean(x, y, 1);
      const ink = around >= 128 ? g < around - 22 : g > around + 22;
      const i = (y * W + x) * 4;
      px[i] = px[i + 1] = px[i + 2] = ink ? 0 : 255;
    }
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

/**
 * The two readings of a table (standings, calendar, roster): the basketball app's, and the second
 * opinion of preprocessLocal(). Boxes are in the same pixels in both.
 */
export async function recognizeTable(img: HTMLImageElement, o: PrepOptions = DEFAULT_PREP, onProgress?: (p: number) => void): Promise<[OcrResult, OcrResult]> {
  const main = await recognize(preprocess(img, o), (p) => onProgress?.(p / 2));
  return [main, await recognize(preprocessLocal(img, o), (p) => onProgress?.(0.5 + p / 2))];
}

/** Shares of the brightest grey kept as text in each reading of names, as in the basketball app. */
const THRESHOLDS = [0.28, 0.16, 0.22];

/**
 * The basketball app's reading of a screen with names all over it (not a table): three readings of
 * loose words, each with its own threshold, because each one reads some words better. The second
 * opinion of preprocessLocal() goes last.
 */
export async function recognizeNames(img: HTMLImageElement, onProgress?: (p: number) => void): Promise<OcrWord[][]> {
  const images = [...THRESHOLDS.map((th) => () => preprocess(img, DEFAULT_PREP, th)), () => preprocessLocal(img)];
  const passes: OcrWord[][] = [];
  for (const [i, image] of images.entries()) passes.push((await recognize(image(), (p) => onProgress?.((i + p) / images.length), true)).words);
  return passes;
}

/**
 * Reads a small region of the photo on its own (a square of the calendar): enlarged, grey,
 * inverted when the panel is dark (each square can be light or dark) and cut at its own threshold.
 * `rect` is in pixels of the photo.
 */
export async function recognizeRegion(img: HTMLImageElement, rect: { x: number; y: number; w: number; h: number }, chars?: string, psm: '6' | '7' | '8' | '10' = '6'): Promise<string> {
  const up = Math.max(1, Math.min(4, 90 / Math.max(1, rect.h * 0.35)));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(rect.w * up));
  c.height = Math.max(1, Math.round(rect.h * up));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, c.width, c.height);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const px = data.data;
  const gray = new Uint8ClampedArray(c.width * c.height);
  const hist = new Array(256).fill(0);
  let sum = 0;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const g = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
    gray[j] = g;
    hist[g]++;
    sum += g;
  }
  // Otsu: the threshold that best splits text from panel.
  let sumB = 0, wB = 0, best = 0, cut = 128;
  for (let tIdx = 0; tIdx < 256; tIdx++) {
    wB += hist[tIdx];
    if (!wB) continue;
    const wF = gray.length - wB;
    if (!wF) break;
    sumB += tIdx * hist[tIdx];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; cut = tIdx; }
  }
  // Text is the smaller part: if most pixels are dark, the panel is dark and the text light.
  const darkPanel = hist.slice(0, cut + 1).reduce((a, b) => a + b, 0) > gray.length / 2;
  for (let j = 0; j < gray.length; j++) {
    const ink = darkPanel ? gray[j] > cut : gray[j] <= cut;
    const v = ink ? 0 : 255;
    px[j * 4] = px[j * 4 + 1] = px[j * 4 + 2] = v;
  }
  ctx.putImageData(data, 0, 0);
  const w = await getWorker();
  await w.setParameters({ tessedit_pageseg_mode: psm as never, tessedit_char_whitelist: chars ?? '' });
  try {
    const { data: out } = await w.recognize(c);
    return out.text;
  } finally {
    await w.setParameters({ tessedit_pageseg_mode: '6' as never, tessedit_char_whitelist: '' });
  }
}

/** Heights, in pixels, at which each figure is read: one size alone leaves some blank. */
const FIGURE_SIZES = [30, 42, 60, 36, 50];

/**
 * A number alone in its cell (light on a dark panel): each figure is found by its ink and read on its
 * own at several sizes, so «11» is never taken for «1». `figure`: height of a figure in the photo.
 * `sure`: most of the sizes read every figure and agree.
 */
export async function recognizeNumber(img: HTMLImageElement, rect: { x: number; y: number; w: number; h: number }, figure: number): Promise<{ n?: number; sure: boolean }> {
  const c = document.createElement('canvas');
  const W = (c.width = Math.max(1, Math.round(rect.w)));
  const H = (c.height = Math.max(1, Math.round(rect.h)));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const light = Array.from({ length: W * H }, (_, i) => 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
  const sorted = [...light].sort((a, b) => a - b);
  // The panel is most of the cell; the brightest pixels are the figures.
  const lo = sorted[Math.floor(sorted.length * 0.5)], hi = sorted[Math.floor(sorted.length * 0.985)];
  if (hi - lo < 40) return { sure: false };
  const ink = (x: number, y: number) => light[y * W + x] > (lo + hi) / 2;
  // Columns with ink side by side are a figure, when they are about as tall as one.
  const figures: { x0: number; x1: number }[] = [];
  for (let x = 0, from = -1; x <= W; x++) {
    let count = 0;
    if (x < W) for (let y = 0; y < H; y++) if (ink(x, y)) count++;
    if (count >= 2 && from < 0) from = x;
    if (count >= 2 || from < 0) continue;
    const ys = Array.from({ length: H }, (_, y) => y).filter((y) => { for (let i = from; i < x; i++) if (ink(i, y)) return true; return false; });
    if (ys[ys.length - 1] - ys[0] + 1 >= figure * 0.6) figures.push({ x0: from, x1: x });
    from = -1;
  }
  if (!figures.length || figures.length > 3) return { sure: false };
  /** A bar from side to side low in the figure and, under it, only a stem on the right. */
  const openFour = (x0: number, x1: number) => {
    const rows = Array.from({ length: H }, (_, y) => { const xs = Array.from({ length: x1 - x0 }, (_, i) => i).filter((i) => ink(x0 + i, y)); return xs.length ? [xs[0] / (x1 - x0), (xs[xs.length - 1] + 1) / (x1 - x0)] : null; });
    const top = rows.findIndex(Boolean), bottom = H - 1 - [...rows].reverse().findIndex(Boolean), tall = bottom - top + 1;
    const at = (part: number) => rows[Math.round(top + part * (tall - 1))];
    const foot = at(0.94);
    return x1 - x0 > tall * 0.45 && !!foot && foot[0] > 0.4 && [0.6, 0.65, 0.7, 0.75, 0.8].some((k) => { const r = at(k); return !!r && r[1] - r[0] > 0.85; });
  };
  const w = await getWorker();
  await w.setParameters({ tessedit_pageseg_mode: '7' as never, tessedit_char_whitelist: '0123456789' });
  let text = '';
  let sure = true;
  try {
    for (const { x0, x1 } of figures) {
      const votes = new Map<string, number>();
      for (const size of FIGURE_SIZES) {
        const up = size / figure;
        const pad = 15;
        const d = document.createElement('canvas');
        d.width = Math.round((x1 - x0 + 4) * up) + pad * 2;
        d.height = Math.round(H * up) + pad * 2;
        const g = d.getContext('2d', { willReadFrequently: true })!;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, d.width, d.height);
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, rect.x + x0 - 2, rect.y, x1 - x0 + 4, rect.h, pad, pad, d.width - pad * 2, d.height - pad * 2);
        const data = g.getImageData(pad, pad, d.width - pad * 2, d.height - pad * 2);
        const q = data.data;
        for (let i = 0; i < q.length; i += 4) q[i] = q[i + 1] = q[i + 2] = 0.299 * q[i] + 0.587 * q[i + 1] + 0.114 * q[i + 2] > (lo + hi) / 2 ? 0 : 255;
        g.putImageData(data, pad, pad);
        const read = (await w.recognize(d)).data.text.trim();
        if (/^\d$/.test(read)) votes.set(read, (votes.get(read) ?? 0) + 1);
      }
      const best = [...votes].sort((a, b) => b[1] - a[1])[0];
      // The open «4» of the game means nothing to the reader, but its shape is like no other's.
      if (!best && openFour(x0, x1)) { text += '4'; continue; }
      if (!best) return { sure: false };
      text += best[0];
      sure &&= best[1] >= 2 && votes.size === 1;
    }
  } finally {
    await w.setParameters({ tessedit_pageseg_mode: '6' as never, tessedit_char_whitelist: '' });
  }
  return { n: Number(text), sure };
}

/** A line of light text on a dark panel, read on its own at two sizes. `figure`: height of its capitals in the photo. */
export async function recognizeLine(img: HTMLImageElement, rect: { x: number; y: number; w: number; h: number }, figure: number, chars = ''): Promise<string[]> {
  const w = await getWorker();
  await w.setParameters({ tessedit_pageseg_mode: '7' as never, tessedit_char_whitelist: chars });
  const out: string[] = [];
  try {
    for (const size of FIGURE_SIZES.slice(0, 2)) {
      const up = size / figure;
      const pad = 15;
      const c = document.createElement('canvas');
      c.width = Math.round(rect.w * up) + pad * 2;
      c.height = Math.round(rect.h * up) + pad * 2;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, pad, pad, c.width - pad * 2, c.height - pad * 2);
      const data = ctx.getImageData(pad, pad, c.width - pad * 2, c.height - pad * 2);
      const px = data.data;
      const light = Array.from({ length: px.length / 4 }, (_, i) => 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
      const sorted = [...light].sort((a, b) => a - b);
      const lo = sorted[Math.floor(sorted.length * 0.5)], hi = sorted[Math.floor(sorted.length * 0.985)];
      light.forEach((v, i) => { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v > (lo + hi) / 2 ? 0 : 255; });
      ctx.putImageData(data, pad, pad);
      out.push((await w.recognize(c)).data.text.trim());
    }
  } finally {
    await w.setParameters({ tessedit_pageseg_mode: '6' as never, tessedit_char_whitelist: '' });
  }
  return out;
}

/**
 * The middle, from top to bottom, of the line of light text nearest to the centre of a piece of the
 * photo; null when it has none. `figure`: height of its capitals. Rules and borders do not count.
 */
export function inkBand(img: HTMLImageElement, rect: { x: number; y: number; w: number; h: number }, figure: number): number | null {
  const c = document.createElement('canvas');
  const W = (c.width = Math.max(1, Math.round(rect.w)));
  const H = (c.height = Math.max(1, Math.round(rect.h)));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const light = Array.from({ length: W * H }, (_, i) => 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
  const sorted = [...light].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.5)], hi = sorted[Math.floor(sorted.length * 0.985)];
  if (hi - lo < 40) return null;
  const bands: { y0: number; y1: number }[] = [];
  for (let y = 0, from = -1; y <= H; y++) {
    let count = 0;
    if (y < H) for (let x = 0; x < W; x++) if (light[y * W + x] > (lo + hi) / 2) count++;
    const text = count >= 2 && count < W * 0.7;
    if (text && from < 0) from = y;
    if (text || from < 0) continue;
    if (y - from >= figure * 0.6 && y - from <= figure * 2) bands.push({ y0: from, y1: y });
    from = -1;
  }
  const mid = bands.map((b) => (b.y0 + b.y1) / 2).sort((a, b) => Math.abs(a - H / 2) - Math.abs(b - H / 2))[0];
  return mid === undefined ? null : rect.y + mid;
}

/** How light a piece of the photo is, from 0 (black) to 255. */
export function lightness(img: HTMLImageElement, rect: { x: number; y: number; w: number; h: number }): number {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, 16, 16);
  const px = ctx.getImageData(0, 0, 16, 16).data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  return sum / 256;
}

/** Share of clearly green pixels in a region of the photo (the W triangle of a calendar square). */
export function greenShare(img: HTMLImageElement, rect: { x: number; y: number; w: number; h: number }): number {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(rect.w));
  c.height = Math.max(1, Math.round(rect.h));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, c.width, c.height);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  let green = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i + 1] > px[i] + 40 && px[i + 1] > px[i + 2] + 15) green++;
  return green / (px.length / 4);
}
