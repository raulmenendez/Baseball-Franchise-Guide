import type { Franchise } from './types';

export interface LeagueTeam {
  id: string;
  /** Shown in the app; can be renamed on the device. */
  name: string;
  abbr: string;
  league: string;
  division: string;
  color?: string;
  color2?: string;
}

export const LEAGUES = ['Liga Americana', 'Liga Nacional'] as const;
export const DIVISIONS = ['Este', 'Central', 'Oeste'] as const;

// Starting structure of the 30-team league (2026 season alignment), with team names in plain text
// and their colours. No logos or official lettering. Names can be changed on each device.
const raw: [string, string, string, string, string, string][] = [
  ['Baltimore Orioles', 'BAL', 'Liga Americana', 'Este', '#DF4601', '#000000'],
  ['Boston Red Sox', 'BOS', 'Liga Americana', 'Este', '#BD3039', '#0C2340'],
  ['New York Yankees', 'NYY', 'Liga Americana', 'Este', '#0C2340', '#C4CED3'],
  ['Tampa Bay Rays', 'TB', 'Liga Americana', 'Este', '#092C5C', '#8FBCE6'],
  ['Toronto Blue Jays', 'TOR', 'Liga Americana', 'Este', '#134A8E', '#E8291C'],
  ['Chicago White Sox', 'CWS', 'Liga Americana', 'Central', '#27251F', '#C4CED4'],
  ['Cleveland Guardians', 'CLE', 'Liga Americana', 'Central', '#00385D', '#E50022'],
  ['Detroit Tigers', 'DET', 'Liga Americana', 'Central', '#0C2340', '#FA4616'],
  ['Kansas City Royals', 'KC', 'Liga Americana', 'Central', '#004687', '#BD9B60'],
  ['Minnesota Twins', 'MIN', 'Liga Americana', 'Central', '#002B5C', '#D31145'],
  ['Houston Astros', 'HOU', 'Liga Americana', 'Oeste', '#002D62', '#EB6E1F'],
  ['Los Angeles Angels', 'LAA', 'Liga Americana', 'Oeste', '#BA0021', '#003263'],
  ['Athletics', 'ATH', 'Liga Americana', 'Oeste', '#003831', '#EFB21E'],
  ['Seattle Mariners', 'SEA', 'Liga Americana', 'Oeste', '#0C2C56', '#005C5C'],
  ['Texas Rangers', 'TEX', 'Liga Americana', 'Oeste', '#003278', '#C0111F'],
  ['Atlanta Braves', 'ATL', 'Liga Nacional', 'Este', '#CE1141', '#13274F'],
  ['Miami Marlins', 'MIA', 'Liga Nacional', 'Este', '#00A3E0', '#EF3340'],
  ['New York Mets', 'NYM', 'Liga Nacional', 'Este', '#002D72', '#FF5910'],
  ['Philadelphia Phillies', 'PHI', 'Liga Nacional', 'Este', '#E81828', '#002D72'],
  ['Washington Nationals', 'WSH', 'Liga Nacional', 'Este', '#AB0003', '#14225A'],
  ['Chicago Cubs', 'CHC', 'Liga Nacional', 'Central', '#0E3386', '#CC3433'],
  ['Cincinnati Reds', 'CIN', 'Liga Nacional', 'Central', '#C6011F', '#000000'],
  ['Milwaukee Brewers', 'MIL', 'Liga Nacional', 'Central', '#12284B', '#FFC52F'],
  ['Pittsburgh Pirates', 'PIT', 'Liga Nacional', 'Central', '#27251F', '#FDB827'],
  ['St. Louis Cardinals', 'STL', 'Liga Nacional', 'Central', '#C41E3A', '#0C2340'],
  ['Arizona Diamondbacks', 'ARI', 'Liga Nacional', 'Oeste', '#A71930', '#E3D4AD'],
  ['Colorado Rockies', 'COL', 'Liga Nacional', 'Oeste', '#333366', '#C4CED4'],
  ['Los Angeles Dodgers', 'LAD', 'Liga Nacional', 'Oeste', '#005A9C', '#EF3E42'],
  ['San Diego Padres', 'SD', 'Liga Nacional', 'Oeste', '#2F241D', '#FFC425'],
  ['San Francisco Giants', 'SF', 'Liga Nacional', 'Oeste', '#FD5A1E', '#27251F'],
];

export const defaultTeams = (): LeagueTeam[] =>
  raw.map(([name, abbr, league, division, color, color2]) => ({ id: abbr.toLowerCase(), name, abbr, league, division, color, color2 }));

/** Colours for a team by name (players store team names). */
export const teamColors = (f: Franchise, name?: string) => {
  const t = teamsOf(f).find((x) => x.name === name) ?? (name === undefined ? myTeam(f) : undefined);
  return t ? { color: t.color ?? '#0b1f3a', color2: t.color2 ?? '#c8102e' } : null;
};

/** Teams of a franchise (older saves get the default league). */
export const teamsOf = (f: Franchise): LeagueTeam[] => f.teams ?? defaultTeams();
export const myTeam = (f: Franchise): LeagueTeam | undefined => teamsOf(f).find((t) => t.id === f.myTeamId);
/** Other teams, for "where is this player" pickers. */
export const rivalTeams = (f: Franchise) => teamsOf(f).filter((t) => t.id !== f.myTeamId);

/** Groups teams as league → division → teams, in display order. */
export function byDivision(teams: LeagueTeam[]) {
  return LEAGUES.map((league) => ({
    league,
    divisions: DIVISIONS.map((division) => ({ division, teams: teams.filter((t) => t.league === league && t.division === division) })),
  }));
}
