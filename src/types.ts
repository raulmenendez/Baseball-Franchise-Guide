export const POSITIONS = ['SP', 'RP', 'CP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'] as const;
export type Position = (typeof POSITIONS)[number];

export const LEVELS = ['MLB', 'AAA', 'AA', 'A+', 'A', 'Rookie'] as const;
export type Level = (typeof LEVELS)[number];

export const CONTRACT_STATUSES = ['Firmado', 'Arbitraje', 'Pre-arbitraje', 'Opción', 'Agente libre'] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export type Hand = 'R' | 'L' | 'S';

/** Ratings shown in MLB The Show player cards. All optional: fill in what you have. */
export interface Ratings {
  // Hitting
  contactR?: number;
  contactL?: number;
  powerR?: number;
  powerL?: number;
  vision?: number;
  discipline?: number;
  clutch?: number;
  // Fielding / running
  fielding?: number;
  armStrength?: number;
  armAccuracy?: number;
  reaction?: number;
  speed?: number;
  stealing?: number;
  // Pitching
  stamina?: number;
  hPer9?: number;
  kPer9?: number;
  bbPer9?: number;
  hrPer9?: number;
  pitchingClutch?: number;
  velocity?: number;
  control?: number;
  pitchBreak?: number;
}

export interface Contract {
  /** Annual salary in millions of dollars */
  salary: number;
  yearsLeft: number;
  status: ContractStatus;
}

export interface Player {
  id: string;
  name: string;
  primaryPosition: Position;
  secondaryPositions: Position[];
  age: number;
  overall: number;
  potential?: string; // A, B, C, D in the game
  bats: Hand;
  throws: Hand;
  level: Level;
  contract: Contract;
  ratings: Ratings;
  notes?: string;
}

export interface Franchise {
  id: string;
  name: string;
  team: string;
  season: number;
  /** Team payroll budget in millions */
  budget?: number;
  players: Player[];
  createdAt: string;
  updatedAt: string;
}

export const RATING_GROUPS: { title: string; fields: { key: keyof Ratings; label: string }[] }[] = [
  {
    title: 'Bateo',
    fields: [
      { key: 'contactR', label: 'Contacto vs D' },
      { key: 'contactL', label: 'Contacto vs Z' },
      { key: 'powerR', label: 'Potencia vs D' },
      { key: 'powerL', label: 'Potencia vs Z' },
      { key: 'vision', label: 'Visión' },
      { key: 'discipline', label: 'Disciplina' },
      { key: 'clutch', label: 'Clutch' },
    ],
  },
  {
    title: 'Defensa y velocidad',
    fields: [
      { key: 'fielding', label: 'Fildeo' },
      { key: 'armStrength', label: 'Fuerza brazo' },
      { key: 'armAccuracy', label: 'Precisión brazo' },
      { key: 'reaction', label: 'Reacción' },
      { key: 'speed', label: 'Velocidad' },
      { key: 'stealing', label: 'Robo' },
    ],
  },
  {
    title: 'Pitcheo',
    fields: [
      { key: 'stamina', label: 'Resistencia' },
      { key: 'hPer9', label: 'H/9' },
      { key: 'kPer9', label: 'K/9' },
      { key: 'bbPer9', label: 'BB/9' },
      { key: 'hrPer9', label: 'HR/9' },
      { key: 'pitchingClutch', label: 'Clutch pitcheo' },
      { key: 'velocity', label: 'Velocidad lanz.' },
      { key: 'control', label: 'Control' },
      { key: 'pitchBreak', label: 'Quiebre' },
    ],
  },
];

export const isPitcher = (p: Position) => p === 'SP' || p === 'RP' || p === 'CP';
