import { SLOTS } from './analysis';
import { abbrOf, movedPlayers, type Move, type MoveIndex } from './moves';
import { norm } from './realLineups';
import type { RosterFile } from './rosters';
import { SEASON_END } from './schedule';
import { FREE_AGENT, isPitcher, type Franchise, type Player, type Position } from './types';

/**
 * How close your league is to the real one, as in the basketball app: the 26 best players of every
 * real team, starters first, and whether the save has them there.
 *
 * The rosters of the app are the ones at the end of the season, so the real team of a player is the
 * one of the file until a move of the winter takes him elsewhere. Having him where he was on the day
 * of your save counts too.
 */
export interface RealPlayer { name: string; pos: Position; ovr: number; starter: boolean }
/** `real`: his team in real life; `now`: where your save has him; `move`: the real move that would take him there */
export interface Gap extends RealPlayer { player: Player; real: string; now: string; move?: Move }
export interface Reality {
  pct: number;
  starters: number; startersOf: number;
  bench: number; benchOf: number;
  gaps: Gap[];
}

const ACTIVE = 26;
const LINEUP: Position[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];

/** The real rosters on a day, best first, with the nine hitters, five starters and the closer marked. */
export function realRosters(file: RosterFile, moves: Move[], day: string): Map<string, RealPlayer[]> {
  const winter = new Map<string, string>();
  for (const m of moves) {
    if (m.d <= SEASON_END || m.d > day) continue;
    for (const [n, , to] of movedPlayers(m)) winter.set(norm(n), to);
  }
  const at = (k: string) => file.fields.indexOf(k);
  const [name, pos, sec, ovr, mlb] = ['name', 'pos', 'sec', 'ovr', 'mlb'].map(at);
  const teams = new Map<string, (RealPlayer & { sec: string[]; minors: boolean })[]>(Object.keys(file.teams).map((x) => [x, []]));
  const add = (rows: RosterFile['freeAgents'], team: string) => {
    for (const r of rows) {
      const n = String(r[name]);
      teams.get(winter.get(norm(n)) ?? team)?.push({
        name: n, pos: r[pos] as Position, ovr: Number(r[ovr] ?? 0), starter: false,
        sec: String(r[sec] ?? '').split(','), minors: r[mlb] === 0,
      });
    }
  };
  for (const [team, rows] of Object.entries(file.teams)) add(rows, team);
  add(file.freeAgents, FREE_AGENT);

  const out = new Map<string, RealPlayer[]>();
  for (const [team, all] of teams) {
    all.sort((a, b) => Number(a.minors) - Number(b.minors) || b.ovr - a.ovr);
    const best = all.slice(0, ACTIVE);
    const mark = (p?: RealPlayer) => { if (p) p.starter = true; };
    for (const x of LINEUP) mark(best.find((p) => !p.starter && !isPitcher(p.pos) && (x === 'DH' || p.pos === x)) ?? best.find((p) => !p.starter && p.sec.includes(x)));
    best.filter((p) => p.pos === 'SP').slice(0, SLOTS.SP).forEach(mark);
    mark(best.find((p) => p.pos === 'CP') ?? best.find((p) => p.pos === 'RP'));
    out.set(team, best.map(({ sec: _s, minors: _m, ...p }) => p).sort((a, b) => Number(b.starter) - Number(a.starter) || b.ovr - a.ovr));
  }
  return out;
}

/** Null when the save has too few of the real players to say anything (made by hand, or from another roster). */
export function compareWithReal(f: Franchise, rosters: Map<string, RealPlayer[]>, moves: Move[], index: MoveIndex, day: string): Reality | null {
  const at = abbrOf(f);
  // The moves still to do that explain a gap, and where each player was before them
  const path = new Map<string, Move[]>();
  for (const m of moves) if (m.d <= day) for (const [n] of movedPlayers(m)) { const k = norm(n); path.set(k, [...(path.get(k) ?? []), m]); }
  const out: Reality = { pct: 0, starters: 0, startersOf: 0, bench: 0, benchOf: 0, gaps: [] };
  for (const [real, list] of rosters) for (const p of list) {
    const player = index.player(p.name);
    if (!player) continue;
    const now = at(player);
    const steps = path.get(norm(p.name)) ?? [];
    const last = steps[steps.length - 1];
    const onDay = last && movedPlayers(last).find(([n]) => norm(n) === norm(p.name))?.[2];
    const ok = now === real || now === onDay;
    if (p.starter) { out.startersOf++; if (ok) out.starters++; } else { out.benchOf++; if (ok) out.bench++; }
    if (!ok) out.gaps.push({ ...p, player, real, now, move: steps.find((m) => index.status(m) === 'pending' && movedPlayers(m).some(([n, , to]) => norm(n) === norm(p.name) && to === real)) });
  }
  const of = out.startersOf + out.benchOf;
  if (of < 200) return null;
  out.pct = Math.floor(((out.starters + out.bench) / of) * 100);
  out.gaps.sort((a, b) => Number(b.starter) - Number(a.starter) || b.ovr - a.ovr);
  return out;
}
