import { useEffect, useMemo, useState } from 'react';
import { myTeam } from './league';
import { GAMES, SEASON, addDays, keyDates, loadSchedule, type Game, type Schedule } from './schedule';
import type { Franchise } from './types';

/**
 * Your games from the second season of the save on. The first one plays the real schedule; the later ones
 * are made up by the game, so you upload them (photos of its calendar) or add them by hand. They are kept
 * in `franchise.schedule`, by team and day: «DET» at home, «@DET» away, «DETx2» for a doubleheader.
 */

/** The rival of a day, whether you are away and whether you play twice. */
export interface Matchup { rival: string; away: boolean; twice?: boolean }
const write = (g: Matchup) => (g.away ? '@' : '') + g.rival + (g.twice ? 'x2' : '');
const read = (s: string): Matchup => ({ rival: s.replace('@', '').replace('x2', ''), away: s.startsWith('@'), twice: s.endsWith('x2') });

/** From this season on the calendar is the one of your save. */
export const ownCalendar = (f: Franchise) => f.season > SEASON;

/** The games you have uploaded for this season; only yours, because the calendar of the game shows no others. */
export function scheduleOf(f: Franchise): Schedule {
  const me = myTeam(f)?.abbr;
  const days = Object.entries((me && f.schedule?.[me]) || {}).sort(([a], [b]) => a.localeCompare(b));
  if (!me || !days.length) return {};
  return {
    [me]: days.flatMap(([date, s]) => {
      const { rival, away, twice } = read(s);
      return (twice ? [1, 2] : [1]).map((n): Game => ({ date, rival, away, runs: null, rivalRuns: null, n }));
    }),
  };
}

/** The schedule of the season being played: the real one in the first, yours in the later ones. Null while it loads. */
export function useSchedule(f: Franchise): Schedule | null {
  const own = ownCalendar(f);
  const [real, setReal] = useState<Schedule | null>(null);
  useEffect(() => {
    if (own) return;
    let on = true;
    loadSchedule().then((s) => on && setReal(s));
    return () => { on = false; };
  }, [own]);
  const mine = useMemo(() => scheduleOf(f), [f.schedule, f.myTeamId, f.teams]); // eslint-disable-line react-hooks/exhaustive-deps
  return own ? mine : real;
}

/** All the games of the season are there. */
export const isWhole = (games: Game[]) => games.length >= GAMES;

/** Adds, changes or removes (null) days of your calendar. The results you noted for a day go with its games. */
export function putGames(f: Franchise, changes: Record<string, Matchup | null>): Franchise {
  const me = myTeam(f)?.abbr;
  if (!me) return f;
  const days = { ...f.schedule?.[me] };
  const results = { ...f.results };
  for (const [date, now] of Object.entries(changes)) {
    const was = days[date] && read(days[date]);
    if (now) days[date] = write(now); else delete days[date];
    if (!was) continue;
    for (const n of [1, 2]) {
      const old = `${date}-${was.rival}-${n}`, kept = results[old];
      delete results[old];
      if (kept && now && (n === 1 || now.twice)) results[`${date}-${now.rival}-${n}`] = kept;
    }
  }
  return { ...f, schedule: { ...f.schedule, [me]: days }, results };
}

/** Is this day in the regular season? Its dates are approximate after the first one, so a week around it is a maybe (null). */
export function inSeason(season: number, date: string): boolean | null {
  const at = (label: string) => keyDates(season).find((k) => k.label === label)!.date;
  if (date >= at('Inicio') && date <= at('Fin')) return true;
  return date >= addDays(at('Inicio'), -7) && date <= addDays(at('Fin'), 7) ? null : false;
}

/** Months of the regular season («2027-04») with how many of your games each one has. */
export function monthsOf(season: number, games: Game[]): { month: string; games: number }[] {
  return [3, 4, 5, 6, 7, 8, 9].map((m) => {
    const month = `${season}-${String(m).padStart(2, '0')}`;
    return { month, games: games.filter((g) => g.date.startsWith(month)).length };
  });
}
