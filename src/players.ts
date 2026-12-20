import type { Player } from './types';

/** Adds incoming players, updating the ones that already exist (matched by name). */
export function mergeByName(current: Player[], incoming: Player[]): Player[] {
  const key = (p: Player) => p.name.trim().toLowerCase();
  const map = new Map(current.map((p) => [key(p), p]));
  for (const p of incoming) {
    const old = map.get(key(p));
    map.set(key(p), old ? { ...old, ...p, id: old.id, ratings: { ...old.ratings, ...p.ratings }, notes: p.notes ?? old.notes } : p);
  }
  return [...map.values()];
}

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Finds the existing player whose name is a near match for a (possibly misread) name. */
export function closestPlayer(name: string, players: Player[]): Player | undefined {
  const n = name.trim().toLowerCase();
  let best: { p: Player; d: number } | undefined;
  for (const p of players) {
    const d = distance(n, p.name.trim().toLowerCase());
    if (d <= Math.max(2, Math.round(n.length * 0.15)) && (!best || d < best.d)) best = { p, d };
  }
  return best?.p;
}
