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
  /** City shown above the nickname */
  city?: string;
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
  raw.map(([name, abbr, league, division, color, color2]) => ({ id: abbr.toLowerCase(), name, abbr, league, division, color, color2, city: CITIES[abbr] }));

const CITIES: Record<string, string> = { BAL: 'Baltimore', BOS: 'Boston', NYY: 'New York', TB: 'Tampa Bay', TOR: 'Toronto', CWS: 'Chicago', CLE: 'Cleveland', DET: 'Detroit', KC: 'Kansas City', MIN: 'Minnesota', HOU: 'Houston', LAA: 'Los Angeles', ATH: 'Sacramento', SEA: 'Seattle', TEX: 'Texas', ATL: 'Atlanta', MIA: 'Miami', NYM: 'New York', PHI: 'Philadelphia', WSH: 'Washington', CHC: 'Chicago', CIN: 'Cincinnati', MIL: 'Milwaukee', PIT: 'Pittsburgh', STL: 'St. Louis', ARI: 'Arizona', COL: 'Colorado', LAD: 'Los Angeles', SD: 'San Diego', SF: 'San Francisco' };

/** Nickname without the city ("Blue Jays"), or the whole name if it was renamed. */
export const nickname = (t: LeagueTeam) => (t.city && t.name.startsWith(t.city + ' ') ? t.name.slice(t.city.length + 1) : t.name);
export const teamByAbbr = (f: Franchise, abbr: string) => teamsOf(f).find((t) => t.abbr === abbr);

/** Colours for a team by name (players store team names). */
export const teamColors = (f: Franchise, name?: string) => {
  const t = teamsOf(f).find((x) => x.name === name) ?? (name === undefined ? myTeam(f) : undefined);
  return t ? { color: t.color ?? '#0b1f3a', color2: t.color2 ?? '#c8102e' } : null;
};

/** Teams of a franchise (older saves get the default league). */
export const teamsOf = (f: Franchise): LeagueTeam[] => (f.teams ? f.teams.map((t) => (t.city ? t : { ...t, city: CITIES[t.abbr] })) : defaultTeams());
export const myTeam = (f: Franchise): LeagueTeam | undefined => teamsOf(f).find((t) => t.id === f.myTeamId);
/** Other teams, for "where is this player" pickers. */
export const rivalTeams = (f: Franchise) => teamsOf(f).filter((t) => t.id !== f.myTeamId);

/** You now run another team of this save: your players stay with your old team and the new one's become yours. */
export function switchTeam(f: Franchise, team: LeagueTeam): Franchise {
  if (f.myTeamId === team.id) return f;
  const old = myTeam(f);
  const swap = (name: string | undefined) => (name === team.name ? undefined : name ?? old?.name);
  return {
    ...f,
    teams: teamsOf(f),
    myTeamId: team.id,
    team: team.name,
    name: f.name === f.team ? team.name : f.name,
    players: f.players.map((p) => ({ ...p, team: swap(p.team) })),
    // Where the players of the real moves came from follows the same change, so they can still be undone.
    moves: f.moves && Object.fromEntries(Object.entries(f.moves).map(([id, m]) => [id, m.prev
      ? { ...m, prev: Object.fromEntries(Object.entries(m.prev).map(([p, was]) => [p, swap(was ?? undefined) ?? null])) } : m])),
    myLineups: f.otherLineups?.[team.id],
    otherLineups: old ? { ...f.otherLineups, [old.id]: f.myLineups } : f.otherLineups,
  };
}

/** Groups teams as league → division → teams, in display order. */
export function byDivision(teams: LeagueTeam[]) {
  return LEAGUES.map((league) => ({
    league,
    divisions: DIVISIONS.map((division) => ({ division, teams: teams.filter((t) => t.league === league && t.division === division) })),
  }));
}
