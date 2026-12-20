import type { Franchise, Player, Position, Level } from './types';
import { newId } from './storage';
import { defaultTeams } from './league';

// Fictional sample team so the app can be explored without entering data.
const p = (name: string, pos: Position, age: number, ovr: number, salary: number, years: number, extra: Partial<Player> = {}): Player => ({
  id: newId(), name, primaryPosition: pos, secondaryPositions: [], age, overall: ovr, potential: 'B', bats: 'R', throws: 'R',
  level: 'MLB' as Level, contract: { salary, yearsLeft: years, status: 'Firmado' }, ratings: {}, ...extra,
});

export function demoFranchise(): Franchise {
  const now = new Date().toISOString();
  const players: Player[] = [
    p('Álex Ruiz', 'C', 29, 78, 6, 2), p('Bruno Soto', 'C', 34, 65, 3, 1), p('Carlos Díaz', '1B', 31, 84, 22, 4, { bats: 'L' }),
    p('Diego Vega', '2B', 26, 80, 8, 3, { secondaryPositions: ['SS'] }), p('Emilio Mora', 'SS', 33, 70, 15, 1),
    p('Fran Gil', '3B', 28, 82, 11, 2), p('Gabriel Paz', 'LF', 30, 79, 9, 2), p('Héctor Rey', 'CF', 25, 85, 1.2, 5, { potential: 'A', bats: 'S' }),
    p('Iván Luna', 'RF', 27, 77, 5, 2, { bats: 'L' }), p('Saúl Torres', '1B', 29, 72, 2, 1, { secondaryPositions: ['LF'] }),
    p('Kike Ortiz', 'SP', 29, 86, 25, 5), p('Luis Ríos', 'SP', 32, 80, 14, 2), p('Mario León', 'SP', 27, 75, 6, 2, { throws: 'L' }),
    p('Nico Cruz', 'SP', 24, 72, 0.8, 4, { potential: 'A' }), p('Óscar Rojas', 'RP', 30, 74, 4, 2), p('Pablo Mena', 'RP', 35, 76, 6, 1),
    p('Quique Sanz', 'RP', 26, 70, 1, 3), p('Tomás Blanco', 'RP', 28, 71, 1.5, 2, { throws: 'L' }), p('Ulises Prieto', 'RP', 31, 69, 2, 1),
    p('Javi Cano', 'SS', 21, 68, 0.7, 6, { level: 'AAA', potential: 'A' }), p('Raúl Vidal', 'SP', 22, 73, 0.6, 6, { level: 'AA', potential: 'A' }),
    // free agents
    p('Marco Serrano', 'SS', 30, 81, 0, 0, { team: 'FA', contract: { salary: 14, yearsLeft: 0, status: 'Agente libre' } }),
    p('Jorge Alba', 'SP', 34, 79, 0, 0, { team: 'FA', contract: { salary: 9, yearsLeft: 0, status: 'Agente libre' } }),
    p('Rubén Lago', 'RP', 27, 75, 0, 0, { team: 'FA', contract: { salary: 4, yearsLeft: 0, status: 'Agente libre' } }),
    p('Adrián Peña', 'C', 31, 76, 0, 0, { team: 'FA', contract: { salary: 7, yearsLeft: 0, status: 'Agente libre' } }),
    p('Hugo Navas', 'LF', 23, 71, 0, 0, { team: 'FA', potential: 'A', contract: { salary: 1.5, yearsLeft: 0, status: 'Agente libre' } }),
    // other teams
    p('Leo Campos', 'SS', 27, 86, 18, 3, { team: 'Boston Red Sox' }), p('Iker Marín', 'SP', 25, 83, 3, 4, { team: 'Boston Red Sox', potential: 'A' }),
    p('Dani Ferrer', 'C', 28, 82, 9, 2, { team: 'Tampa Bay Rays' }), p('Sergio Roca', 'RP', 29, 80, 5, 2, { team: 'New York Yankees' }),
  ];
  return { id: newId(), name: 'Partida de ejemplo', team: 'Toronto Blue Jays', teams: defaultTeams(), myTeamId: 'tor', currentDate: '2026-05-12', season: 2026, budget: 150, strategy: 'balanced', players, createdAt: now, updatedAt: now };
}
