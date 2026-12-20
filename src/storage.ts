import type { Franchise } from './types';

const KEY = 'mlb-franchise-companion:v1';

export function loadFranchises(): Franchise[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Franchise[]) : [];
  } catch {
    return [];
  }
}

export function saveFranchises(list: Franchise[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
