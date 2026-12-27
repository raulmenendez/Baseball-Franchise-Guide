import { useSyncExternalStore } from 'react';
import { defaultTeams, nickname } from './league';

/**
 * Team logos the player imports from a zip of their own. They stay on this device
 * (IndexedDB) and are never part of the app or the repository. Keyed by team abbreviation.
 */
const DB_NAME = 'bfg-logos';
const STORE = 'logos';
const MAX_LOGO_PX = 128;

let logos: Record<string, string> = {};
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('indexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readAll(): Promise<Record<string, string>> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const out: Record<string, string> = {};
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return;
        out[String(cur.key)] = cur.value as string;
        cur.continue();
      };
      tx.oncomplete = () => { db.close(); resolve(out); };
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return {};
  }
}

async function write(next: Record<string, string>, clear: boolean): Promise<boolean> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      if (clear) store.clear();
      for (const [k, v] of Object.entries(next)) store.put(v, k);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  void readAll().then((l) => {
    logos = l;
    emit();
  });
}

function subscribe(l: () => void) {
  ensureLoaded();
  listeners.add(l);
  return () => listeners.delete(l);
}

/** All imported logos by team abbreviation (empty until the player imports a zip). */
export const useLogos = () => useSyncExternalStore(subscribe, () => logos, () => logos);

export async function saveLogos(add: Record<string, string>): Promise<boolean> {
  if (!(await write(add, false))) return false;
  logos = { ...logos, ...add };
  emit();
  return true;
}

/** Back to the team's colours and abbreviation. */
export async function removeLogo(abbr: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(abbr);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch { /* nothing stored */ }
  logos = Object.fromEntries(Object.entries(logos).filter(([k]) => k !== abbr));
  emit();
}

export async function clearLogos(): Promise<void> {
  await write({}, true);
  logos = {};
  emit();
}

const slugify = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Common alternative names and abbreviations found in logo packs.
const ALIASES: Record<string, string> = {
  'oakland-athletics': 'ATH', 'sacramento-athletics': 'ATH', 'as': 'ATH', 'oak': 'ATH', 'oakland-as': 'ATH', 'las-vegas-athletics': 'ATH',
  'chicago-white-sox': 'CWS', 'chw': 'CWS', 'white-sox': 'CWS',
  'tampa-bay': 'TB', 'tbr': 'TB', 'kcr': 'KC', 'sdp': 'SD', 'sfg': 'SF', 'was': 'WSH', 'wsn': 'WSH', 'az': 'ARI',
  'la-angels': 'LAA', 'anaheim-angels': 'LAA', 'los-angeles-angels-of-anaheim': 'LAA', 'ana': 'LAA',
  'la-dodgers': 'LAD', 'ny-yankees': 'NYY', 'ny-mets': 'NYM', 'st-louis-cardinals': 'STL', 'saint-louis-cardinals': 'STL',
  'cleveland-indians': 'CLE', 'florida-marlins': 'MIA', 'tampa-bay-devil-rays': 'TB', 'dbacks': 'ARI', 'd-backs': 'ARI',
};

let nameIndex: Record<string, string> | null = null;
function teamIndex() {
  if (nameIndex) return nameIndex;
  const idx: Record<string, string> = { ...ALIASES };
  for (const t of defaultTeams()) {
    idx[slugify(t.name)] = t.abbr;
    idx[slugify(nickname(t))] = t.abbr;
    idx[slugify(t.abbr)] = t.abbr;
    if (t.city) idx[slugify(`${t.city} ${nickname(t)}`)] = t.abbr;
  }
  return (nameIndex = idx);
}

/** Team abbreviation for a logo file name ("new-york-yankees.png", "yankees.png", "NYY.png", "logos/mlb_nyy_logo.png"). */
export function teamFromFilename(name: string): string | null {
  const idx = teamIndex();
  let base = slugify(name.split('/').pop()!.replace(/\.[^.]+$/, ''));
  base = base.replace(/-(19|20)\d{2}(-(19|20)?\d{2}|-present)?$/, '');
  if (idx[base]) return idx[base];
  const trimmed = base.replace(/^(mlb|logo|team)-+/, '').replace(/-+(logo|primary|primary-logo|cap|icon)$/, '');
  return idx[trimmed] ?? null;
}

/** An image as the app stores it: a small square PNG. */
export function blobToLogoDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_LOGO_PX / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round((img.width || MAX_LOGO_PX) * scale));
      const h = Math.max(1, Math.round((img.height || MAX_LOGO_PX) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = MAX_LOGO_PX;
      canvas.height = MAX_LOGO_PX;
      const ctx = canvas.getContext('2d');
      URL.revokeObjectURL(url);
      if (!ctx) return reject(new Error('canvas'));
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, (MAX_LOGO_PX - w) / 2, (MAX_LOGO_PX - h) / 2, w, h);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

export interface LogoImportResult { imported: number; skipped: string[]; error?: string }

/** Reads every image of a zip whose file name matches a team. */
export async function importLogosFromZip(file: File): Promise<{ logos: Record<string, string>; result: LogoImportResult }> {
  const { BlobReader, ZipReader, BlobWriter } = await import('@zip.js/zip.js');
  const reader = new ZipReader(new BlobReader(file));
  const entries = await reader.getEntries();
  const out: Record<string, string> = {};
  const skipped: string[] = [];
  for (const entry of entries) {
    if (entry.directory || !entry.getData) continue;
    const name = entry.filename;
    const base = name.split('/').pop() ?? '';
    if (name.startsWith('__MACOSX') || base.startsWith('.')) continue;
    if (!/\.(png|jpe?g|gif|svg|webp)$/i.test(name)) { skipped.push(base); continue; }
    const abbr = teamFromFilename(name);
    if (!abbr) { skipped.push(base); continue; }
    try {
      const raw = await entry.getData(new BlobWriter(/\.svg$/i.test(name) ? 'image/svg+xml' : undefined));
      out[abbr] = await blobToLogoDataUrl(raw);
    } catch {
      skipped.push(base);
    }
  }
  await reader.close();
  return { logos: out, result: { imported: Object.keys(out).length, skipped } };
}
