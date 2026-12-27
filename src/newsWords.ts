/** Words the news share: numbers, places and names, in both languages. */
import { getLang, t, tx } from './i18n';
import { nickname, teamByAbbr, type LeagueTeam } from './league';
import { byPct, gamesBehind } from './realLeague';
import { MIN_GAMES } from './headline';
import type { Franchise } from './types';

export interface WL { w: number; l: number }
export type Line = WL & { abbr: string };

const WORDS = {
  es: ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'],
  en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
};
const ORDINALS = {
  es: ['', 'primer', 'segundo', 'tercer', 'cuarto', 'quinto', 'sexto', 'séptimo'],
  en: ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'],
};
const PLACES = {
  es: ['', 'líderes', 'segundos', 'terceros', 'cuartos', 'quintos'],
  en: ['', 'first', 'second', 'third', 'fourth', 'fifth'],
};
export const word = (n: number) => WORDS[getLang()][n] ?? String(n);
/** «segundo» partido */
export const ordinalWord = (n: number) => ORDINALS[getLang()][n] ?? tx(`${n}.º`, `number ${n}`);
export const ordinal = (n: number) => (getLang() === 'es' ? `${n}.ª` : `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`);
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const lower = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
/** Two numbers that never break in two lines. */
export const pair = (a: number, b: number) => `${a}\u2011${b}`;
export const wlo = (r: WL) => pair(r.w, r.l);
export const pctOf = (r: WL) => (r.w + r.l ? r.w / (r.w + r.l) : 0);
export const playedBy = (r: WL) => r.w + r.l;
/** One decimal, with the comma of Spanish. */
export const decimal = (n: number) => tx(n.toFixed(1).replace('.', ','), n.toFixed(1));
export const join = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')}${tx(' y ', ' and ')}${list[list.length - 1]}`);
export const games = (n: number) => tx(n === 1 ? 'un partido' : `${word(n)} partidos`, n === 1 ? 'one game' : `${word(n)} games`);

/** Games between two teams of a table: «medio partido», «3½ partidos». */
export function gapText(n: number): string {
  if (n === 0.5) return tx('medio partido', 'half a game');
  if (n === 1) return tx('un partido', 'one game');
  const text = `${Math.floor(n)}${n % 1 ? '½' : ''}`;
  return tx(`${text} partidos`, `${text} games`);
}

const CITIES_ES: Record<string, string> = { 'New York': 'Nueva York', Philadelphia: 'Filadelfia', 'Los Angeles': 'Los Ángeles' };
export const cityOf = (team: LeagueTeam | undefined, abbr: string) => {
  const city = team?.city ?? team?.name ?? abbr;
  return tx(CITIES_ES[city] ?? city, city);
};
export const nameOf = (f: Franchise, abbr: string) => { const team = teamByAbbr(f, abbr); return team ? nickname(team) : abbr; };

/** «División Este de la Liga Americana» */
export const divisionName = (x: { league: string; division: string }) => tx(`División ${x.division} de la ${x.league}`, `${t(x.league)} ${t(x.division)}`);
/** «Americana Este» */
export const shortDivision = (x: { league: string; division: string }) => tx(`${x.league.replace('Liga ', '')} ${x.division}`, `${x.league === 'Liga Americana' ? 'AL' : 'NL'} ${t(x.division)}`);

export interface Place { rank: number; size: number; league: string; division: string; wl: WL; /** Next one in the table: the second for a leader, the leader for the rest, and the games between both */ other: string; gap: number }
/** Place in its division, once every team of it has played enough. Level teams go in the order of the rows. */
export function placeOf(teams: LeagueTeam[], team: LeagueTeam | undefined, rows: Line[]): Place | undefined {
  if (!team) return undefined;
  const own = teams.filter((x) => x.league === team.league && x.division === team.division);
  const list = rows.filter((r) => own.some((x) => x.abbr === r.abbr) && playedBy(r) >= MIN_GAMES).sort(byPct);
  const at = list.findIndex((r) => r.abbr === team.abbr);
  if (list.length < own.length || at < 0 || own.length < 2) return undefined;
  const other = list[at ? 0 : 1];
  return { rank: at + 1, size: own.length, league: team.league, division: team.division, wl: list[at], other: other.abbr, gap: Math.abs(gamesBehind(list[0], list[at || 1])) };
}
/** «segundos», «últimos» */
export const placeWord = (rank: number, size: number) => (rank === size ? tx('últimos', 'last') : PLACES[getLang()][rank] ?? tx(`${rank}.º`, `number ${rank}`));

/** «Son segundos de la División Este de la Liga Americana (25-19), a 2½ partidos de los Yankees.» */
export function placeLine(f: Franchise, p: Place, real = false): string {
  const them = nameOf(f, p.other);
  const tail = p.rank === 1
    ? p.gap ? tx(`, con ${gapText(p.gap)} de ventaja sobre los ${them}`, `, ${gapText(p.gap)} ahead of the ${them}`) : tx(`, empatados con los ${them}`, `, level with the ${them}`)
    : p.gap ? tx(`, a ${gapText(p.gap)} de los ${them}`, `, ${gapText(p.gap)} behind the ${them}`) : tx(`, empatados con los ${them}`, `, level with the ${them}`);
  return cap(tx(`${real ? 'en la vida real ' : ''}son ${placeWord(p.rank, p.size)} de la ${divisionName(p)} (${wlo(p.wl)})${tail}.`,
    `${real ? 'in real life ' : ''}they are ${placeWord(p.rank, p.size)} in the ${divisionName(p)} (${wlo(p.wl)})${tail}.`));
}
export const linesOfRows = (rows: Record<string, [number, number]>): Line[] => Object.entries(rows).map(([abbr, [w, l]]) => ({ abbr, w, l }));
