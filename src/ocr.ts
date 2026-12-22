import { createWorker, type Worker } from 'tesseract.js';

let workerPromise: Promise<Worker> | null = null;
let progressCb: ((p: number) => void) | null = null;

/** One shared OCR worker. All files are served from /ocr, so it works offline and costs nothing. */
function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    const base = new URL('./ocr/', document.baseURI).href;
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

export async function recognize(image: HTMLCanvasElement, onProgress?: (p: number) => void): Promise<OcrResult> {
  const w = await getWorker();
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

/**
 * Prepares a photo of a TV/monitor for OCR: crop, rotate, scale, grayscale, invert light-on-dark
 * screens (the game UI is mostly white text on dark panels) and stretch contrast.
 */
export function preprocess(img: HTMLImageElement, o: PrepOptions): HTMLCanvasElement {
  const sx = (img.naturalWidth * o.cropLeft) / 100;
  const sy = (img.naturalHeight * o.cropTop) / 100;
  const sw = img.naturalWidth * (1 - (o.cropLeft + o.cropRight) / 100);
  const sh = img.naturalHeight * (1 - (o.cropTop + o.cropBottom) / 100);
  // Tesseract likes text ~30px tall; scaling photos to ~2000px wide is a good middle ground.
  const scale = Math.min(3, 2000 / Math.max(sw, sh));
  const rotated = o.rotate === 90 || o.rotate === 270;
  const c = document.createElement('canvas');
  c.width = Math.round((rotated ? sh : sw) * scale);
  c.height = Math.round((rotated ? sw : sh) * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((o.rotate * Math.PI) / 180);
  ctx.drawImage(img, sx, sy, sw, sh, (-sw * scale) / 2, (-sh * scale) / 2, sw * scale, sh * scale);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const data = ctx.getImageData(0, 0, c.width, c.height);
  const px = data.data;
  const gray = new Uint8ClampedArray(c.width * c.height);
  let sum = 0;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    // max channel keeps coloured text (team colours, red/green numbers) readable
    const g = Math.max(px[i], px[i + 1], px[i + 2]) * 0.6 + (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) * 0.4;
    gray[j] = g;
    sum += g;
  }
  // Light text on dark panels (the game UI) → invert so text ends up dark on light.
  if (sum / gray.length < 128) for (let j = 0; j < gray.length; j++) gray[j] = 255 - gray[j];
  // Adaptive threshold: compare each pixel with the mean of its neighbourhood, so striped rows,
  // gradients and glare from the TV don't hide text the way a single global threshold would.
  const W = c.width, H = c.height;
  const integral = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += gray[y * W + x];
      integral[(y + 1) * (W + 1) + x + 1] = integral[y * (W + 1) + x + 1] + row;
    }
  }
  const r = Math.max(8, Math.round(Math.max(W, H) / 60));
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
      const area = (x1 - x0) * (y1 - y0);
      const total = integral[y1 * (W + 1) + x1] - integral[y0 * (W + 1) + x1] - integral[y1 * (W + 1) + x0] + integral[y0 * (W + 1) + x0];
      const v = gray[y * W + x] < (total / area) * 0.85 ? 0 : 255;
      const i = (y * W + x) * 4;
      px[i] = px[i + 1] = px[i + 2] = v;
    }
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

/**
 * Like preprocess(), but decides light or dark text area by area: the game mixes dark rows with
 * light ones (the selected batter, a highlighted team), and one rule for the whole photo loses
 * the text of the others. Each pixel is compared with the mean around it: on a light background
 * ink is what is darker, on a dark one what is lighter.
 */
export function preprocessLocal(img: HTMLImageElement): HTMLCanvasElement {
  const scale = prepScale(img);
  const c = document.createElement('canvas');
  const W = (c.width = Math.round(img.naturalWidth * scale));
  const H = (c.height = Math.round(img.naturalHeight * scale));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, W, H);
  const data = ctx.getImageData(0, 0, W, H);
  const px = data.data;
  const gray = new Uint8ClampedArray(W * H);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) gray[j] = Math.max(px[i], px[i + 1], px[i + 2]) * 0.6 + (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) * 0.4;
  const integral = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += gray[y * W + x];
      integral[(y + 1) * (W + 1) + x + 1] = integral[y * (W + 1) + x + 1] + row;
    }
  }
  const r = Math.max(8, Math.round(Math.max(W, H) / 80));
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
      const mean = (integral[y1 * (W + 1) + x1] - integral[y0 * (W + 1) + x1] - integral[y1 * (W + 1) + x0] + integral[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const g = gray[y * W + x];
      const ink = mean >= 128 ? g < mean - 28 : g > mean + 28;
      const i = (y * W + x) * 4;
      px[i] = px[i + 1] = px[i + 2] = ink ? 0 : 255;
    }
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

/** Scale preprocess() uses for a photo (no crop), to map word boxes back to the photo. */
export const prepScale = (img: HTMLImageElement) => Math.min(3, 2000 / Math.max(img.naturalWidth, img.naturalHeight));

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
