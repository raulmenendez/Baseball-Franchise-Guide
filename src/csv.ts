import { t as tr } from './i18n';
import { LEVELS, POSITIONS, CONTRACT_STATUSES, type Hand, type Level, type Player, type Position, type Ratings, type ContractStatus } from './types';
import { newId } from './storage';

/** Column aliases (lower-case, no accents) → field. Spanish and English both accepted. */
const ALIASES: Record<string, string> = {
  nombre: 'name', name: 'name', jugador: 'name', player: 'name',
  pos: 'pos', posicion: 'pos', position: 'pos',
  secundarias: 'secondary', secondary: 'secondary', 'pos2': 'secondary',
  edad: 'age', age: 'age',
  ovr: 'ovr', overall: 'ovr', media: 'ovr', valoracion: 'ovr',
  pot: 'pot', potencial: 'pot', potential: 'pot',
  bats: 'bats', batea: 'bats', b: 'bats',
  throws: 'throws', lanza: 'throws', t: 'throws',
  nivel: 'level', level: 'level',
  salario: 'salary', salary: 'salary', sueldo: 'salary',
  anos: 'years', years: 'years', 'anos restantes': 'years', yrs: 'years',
  contrato: 'status', status: 'status', estado: 'status',
  notas: 'notes', notes: 'notes', equipo: 'team', team: 'team',
  // ratings
  'con r': 'contactR', 'contact r': 'contactR', contactr: 'contactR',
  'con l': 'contactL', 'contact l': 'contactL', contactl: 'contactL',
  'pow r': 'powerR', 'power r': 'powerR', powerr: 'powerR',
  'pow l': 'powerL', 'power l': 'powerL', powerl: 'powerL',
  vis: 'vision', vision: 'vision', disc: 'discipline', discipline: 'discipline', clutch: 'clutch',
  fld: 'fielding', fielding: 'fielding', 'arm str': 'armStrength', 'arm acc': 'armAccuracy',
  reac: 'reaction', reaction: 'reaction', spd: 'speed', speed: 'speed', stl: 'stealing', stealing: 'stealing',
  sta: 'stamina', stamina: 'stamina', 'h/9': 'hPer9', 'k/9': 'kPer9', 'bb/9': 'bbPer9', 'hr/9': 'hrPer9',
  velo: 'velocity', velocity: 'velocity', ctrl: 'control', control: 'control', brk: 'pitchBreak', break: 'pitchBreak',
};

const RATING_KEYS = new Set<string>([
  'contactR', 'contactL', 'powerR', 'powerL', 'vision', 'discipline', 'clutch', 'fielding', 'armStrength',
  'armAccuracy', 'reaction', 'speed', 'stealing', 'stamina', 'hPer9', 'kPer9', 'bbPer9', 'hrPer9',
  'pitchingClutch', 'velocity', 'control', 'pitchBreak',
]);

const norm = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q;
    } else if (c === sep && !q) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const toPos = (s: string): Position | null => {
  const u = s.trim().toUpperCase();
  return (POSITIONS as readonly string[]).includes(u) ? (u as Position) : null;
};
const toHand = (s: string | undefined): Hand => {
  const u = (s || '').trim().toUpperCase();
  return u === 'L' || u === 'Z' ? 'L' : u === 'S' || u === 'A' ? 'S' : 'R';
};
const toNum = (s: string | undefined) => {
  if (!s) return undefined;
  const n = Number(s.replace(/[$M€\s]/gi, '').replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};

const toTeam = (s: string | undefined) => {
  const n = norm(s || '');
  if (!n || ['mi equipo', 'yo', 'mine', 'propio'].includes(n)) return undefined;
  if (['fa', 'agente libre', 'agentes libres', 'libre', 'free agent'].includes(n)) return 'FA';
  return (s || '').trim();
};

export interface CsvResult { players: Player[]; errors: string[]; unknownColumns: string[] }

export function parseRosterCsv(text: string): CsvResult {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { players: [], errors: [tr('Hace falta una fila de cabecera y al menos un jugador.')], unknownColumns: [] };
  const sep = [';', '\t', ','].find((s) => lines[0].includes(s)) ?? ',';
  const header = splitLine(lines[0], sep).map((h) => ALIASES[norm(h)] ?? '');
  const unknownColumns = splitLine(lines[0], sep).filter((_, i) => !header[i]);
  const errors: string[] = [];
  if (!header.includes('name')) errors.push(tr('No encuentro la columna de nombre (Nombre / Name).'));
  if (!header.includes('pos')) errors.push(tr('No encuentro la columna de posición (Pos / Posición).'));
  if (errors.length) return { players: [], errors, unknownColumns };

  const players: Player[] = [];
  lines.slice(1).forEach((line, idx) => {
    const cells = splitLine(line, sep);
    const row: Record<string, string> = {};
    header.forEach((h, i) => { if (h) row[h] = cells[i] ?? ''; });
    const pos = toPos(row.pos);
    if (!row.name || !pos) { errors.push(tr('Fila {n}: falta nombre o posición válida.', { n: idx + 2 })); return; }
    const ratings: Ratings = {};
    for (const [k, v] of Object.entries(row)) if (RATING_KEYS.has(k)) {
      const n = toNum(v); if (n !== undefined) (ratings as Record<string, number>)[k] = n;
    }
    const lvlRaw = norm(row.level || '');
    const lvl = (['primer equipo', 'majors', 'grandes ligas', 'gl'].includes(lvlRaw) ? 'MLB' : (LEVELS as readonly string[]).find((l) => norm(l) === lvlRaw)) as Level | undefined;
    const st = (CONTRACT_STATUSES as readonly string[]).find((l) => norm(l) === norm(row.status || '')) as ContractStatus | undefined;
    players.push({
      id: newId(),
      name: row.name,
      primaryPosition: pos,
      secondaryPositions: (row.secondary || '').split(/[\/|\s]+/).map(toPos).filter((p): p is Position => !!p && p !== pos),
      age: toNum(row.age) ?? 25,
      overall: toNum(row.ovr) ?? 50,
      potential: row.pot?.toUpperCase() || undefined,
      bats: toHand(row.bats),
      throws: toHand(row.throws),
      level: lvl ?? 'MLB',
      contract: { salary: toNum(row.salary) ?? 0, yearsLeft: toNum(row.years) ?? 1, status: st ?? 'Firmado' },
      ratings,
      notes: row.notes || undefined,
      team: toTeam(row.team),
    });
  });
  return { players, errors, unknownColumns };
}

export const CSV_TEMPLATE =
  'Nombre;Pos;Secundarias;Edad;OVR;Pot;Batea;Lanza;Nivel;Salario;Años;Contrato\n' +
  'Juan Pérez;SS;2B/3B;27;82;B;R;R;Primer equipo;12.5;3;Firmado\n' +
  'Mario López;SP;;24;74;A;L;L;AAA;0.7;5;Pre-arbitraje\n';
