import type { Guest, Player } from './types';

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

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\b(jr|sr|ii|iii|iv)\b/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * The player of the save a name read from a photo is: same name (accents and Jr. aside), first
 * among `first` (your team), then anyone; else the nearest spelling.
 */
export function matchPlayer(name: string, first: Player[], all: Player[]): Player | undefined {
  const n = plain(name);
  if (!n) return undefined;
  const exact = (list: Player[]) => list.find((p) => plain(p.name) === n);
  const near = (list: Player[]) => {
    let best: { p: Player; d: number } | undefined;
    for (const p of list) {
      const d = distance(n, plain(p.name));
      if (d <= Math.max(1, Math.round(n.length * 0.15)) && (!best || d < best.d)) best = { p, d };
    }
    return best?.p;
  };
  return exact(first) ?? exact(all) ?? near(first) ?? near(all);
}

/** Id of a player who is not in your save: just the name a photo showed or you typed. */
export const guestId = (name: string) => `guest:${name.trim()}`;
export const isGuestId = (id: string) => id.startsWith('guest:');

/**
 * The player a lineup or a game's starter points to. One who was not in your save is looked up
 * by name, in case he is by now; if not, he is his name and what the photo showed of him.
 */
export function playerOf(players: Player[], id: string, pos = '', guest?: Guest): Player | undefined {
  if (!isGuestId(id)) return players.find((p) => p.id === id);
  const name = id.slice('guest:'.length);
  return players.find((p) => plain(p.name) === plain(name)) ?? {
    id, name, primaryPosition: pos as Player['primaryPosition'], secondaryPositions: [], age: 0, overall: guest?.ovr ?? 0, bats: guest?.bats ?? 'R', throws: 'R',
    level: 'MLB', contract: { salary: 0, yearsLeft: 0, status: 'Firmado' }, ratings: {},
  };
}

/**
 * Whose roster a photo is when it does not say it: the team most of its players are on, by name
 * ('' for yours, 'FA' for the free agents). Undefined when it is not clear.
 */
export function teamOfNames(names: string[], all: Player[]): string | undefined {
  const byName = new Map(all.map((p) => [plain(p.name), p]));
  const votes = new Map<string, number>();
  let known = 0;
  for (const n of names) {
    const p = byName.get(plain(n));
    if (!p) continue;
    known++;
    votes.set(p.team ?? '', (votes.get(p.team ?? '') ?? 0) + 1);
  }
  const [team, n] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  return n >= 3 && n > known / 2 ? team : undefined;
}
