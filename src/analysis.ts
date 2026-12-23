import { isMine, type Player, type Position } from './types';
import { t } from './i18n';

/** How many first-team roster spots we expect at each position for a healthy depth chart. */
export const SLOTS: Record<Position, number> = {
  SP: 5, RP: 7, CP: 1, C: 2, '1B': 1, '2B': 1, '3B': 1, SS: 1, LF: 1, CF: 1, RF: 1, DH: 1,
};

export const playsPosition = (p: Player, pos: Position) =>
  p.primaryPosition === pos || p.secondaryPositions.includes(pos) ||
  // any position player can DH; any reliever can close
  (pos === 'DH' && !['SP', 'RP', 'CP'].includes(p.primaryPosition)) ||
  (pos === 'CP' && p.primaryPosition === 'RP');

export interface PositionDepth {
  position: Position;
  players: Player[]; // sorted best first, first team then minors
  starters: Player[];
  starterAvg: number | null;
  flags: string[];
}

/** The rosters that come with the app have no contracts (nothing to pay, no years): that is unknown, not about to end. */
const hasContract = (p: Player) => p.contract.salary > 0 || p.contract.yearsLeft > 0;
const expires = (p: Player) => hasContract(p) && p.contract.yearsLeft <= 1;

/** Depth chart of your own team. Pass any roster to simulate moves (signings, trades). */
export const depthChart = (all: Player[]) => teamDepth(all.filter(isMine));

/** Depth chart of the players of one team, whichever it is. */
export function teamDepth(roster: Player[]): PositionDepth[] {
  const order = ['MLB', 'AAA', 'AA', 'A+', 'A', 'Rookie'];
  const positions = Object.keys(SLOTS) as Position[];
  // Players who already start at their own primary position aren't counted as starters elsewhere
  // (a closer can still come from the bullpen).
  const startingAtPrimary = new Set<string>();
  for (const pos of positions) {
    roster
      .filter((p) => p.level === 'MLB' && p.primaryPosition === pos)
      .sort((a, b) => b.overall - a.overall)
      .slice(0, SLOTS[pos])
      .forEach((p) => startingAtPrimary.add(p.id));
  }
  const raw = positions.map((position) => {
    const players = roster
      .filter((p) => playsPosition(p, position))
      // primary position counts a bit more than a secondary one
      .sort((a, b) =>
        order.indexOf(a.level) - order.indexOf(b.level) ||
        b.overall + (b.primaryPosition === position ? 3 : 0) - (a.overall + (a.primaryPosition === position ? 3 : 0))
      );
    const starters = players
      .filter((p) => p.level === 'MLB' && (p.primaryPosition === position || position === 'CP' || !startingAtPrimary.has(p.id)))
      .slice(0, SLOTS[position]);
    // show the starters first, then everyone else in the same order
    players.sort((a, b) => Number(starters.includes(b)) - Number(starters.includes(a)));
    const starterAvg = starters.length ? starters.reduce((s, p) => s + p.overall, 0) / starters.length : null;
    return { position, players, starters, starterAvg, flags: [] as string[] };
  });

  const avgs = raw.map((r) => r.starterAvg).filter((x): x is number => x !== null);
  const teamAvg = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : 0;

  for (const r of raw) {
    const slots = SLOTS[r.position];
    if (r.starters.length < slots) { const n = slots - r.starters.length; r.flags.push(n === 1 ? t('Falta 1 en el primer equipo') : t('Faltan {n} en el primer equipo', { n })); };
    if (r.starterAvg !== null && r.starterAvg < teamAvg - 5) r.flags.push(t('Por debajo del nivel del equipo'));
    if (r.starters.some((p) => p.age >= 33)) r.flags.push(t('Titular veterano (33+)'));
    if (r.starters.some((p) => expires(p) && p.contract.status !== 'Pre-arbitraje'))
      r.flags.push(t('Contrato de titular acaba pronto'));
    const prospect = r.players.find((p) => p.level !== 'MLB' && p.primaryPosition === r.position);
    if (prospect && r.starterAvg !== null && prospect.overall >= r.starterAvg - 3)
      r.flags.push(t('{name} ({level}) está casi listo', { name: prospect.name, level: prospect.level }));
  }
  return raw;
}

/** Numbers of the players of one team. */
export function teamSummary(roster: Player[]) {
  const mlb = roster.filter((p) => p.level === 'MLB');
  const payroll = mlb.reduce((s, p) => s + (p.contract.salary || 0), 0);
  const avgAge = mlb.length ? mlb.reduce((s, p) => s + p.age, 0) / mlb.length : 0;
  const avgOvr = mlb.length ? mlb.reduce((s, p) => s + p.overall, 0) / mlb.length : 0;
  const expiring = mlb.filter(expires).length;
  return { mlbCount: mlb.length, contracts: mlb.some(hasContract), payroll, avgAge, avgOvr, expiring };
}

/** Average OVR of the projected starters, weighted by roster spots: one number for "how good is the team now". */
export function teamStrength(depth: PositionDepth[]): number {
  let sum = 0, n = 0;
  for (const d of depth) {
    if (d.position === 'CP' || d.position === 'DH') continue; // already counted inside RP / hitters
    for (let i = 0; i < SLOTS[d.position]; i++) { sum += d.starters[i]?.overall ?? 50; n++; }
  }
  return n ? sum / n : 0;
}
