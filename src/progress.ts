/** How the teams of your save move through the season, from every standings you have read. */
import { tx } from './i18n';
import { LEAGUES, type LeagueTeam } from './league';
import { divisionName, gapText, linesOfRows, nameOf, pctOf, placeOf, placeWord, playedBy, wlo, type WL } from './newsWords';
import { byPct, gamesBehind, playoffPlaces } from './realLeague';
import type { Snapshot } from './saveStandings';
import { addDays, shortDate } from './schedule';
import type { Franchise } from './types';

type Rows = Record<string, [number, number]>;

/** How far back a change is still news, and how recent it can be. */
const FROM = 45;
const TO = 6;
/** Games the two stretches of a season need to compare them, the last one and the one before. */
const STRETCH = 12;
const BEFORE = 20;

/** What a team has done since other standings. `up`: for the better; `size`: how much, to choose among teams. */
export interface Change { text: string; up: boolean; size: number }

const recordOf = (r: [number, number]): WL => ({ w: r[0], l: r[1] });
const minus = (a: [number, number], b: [number, number]): WL | undefined => {
  const r = { w: a[0] - b[0], l: a[1] - b[1] };
  return r.w >= 0 && r.l >= 0 && playedBy(r) > 0 ? r : undefined;
};

/** Every standings you have read this season up to a day, oldest first. */
export const snapshots = (f: Franchise, upTo: string): Snapshot[] => {
  const s = f.saveStandings;
  return s ? [...(s.before ?? []), { date: s.date, rows: s.rows }].filter((x) => x.date && x.date <= upTo) : [];
};

/** The standings right after a game of yours: the ones read when you had played exactly these games. */
export const rowsAfter = (f: Franchise, me: string, games: number): Snapshot | undefined =>
  snapshots(f, '9999').find((x) => x.rows[me] && playedBy(recordOf(x.rows[me])) === games);

/** `rows`: the standings of `day`; what they are compared with was read before it. */
export function progress(f: Franchise, teams: LeagueTeam[], rows: Rows | undefined, day: string) {
  const old = rows ? snapshots(f, addDays(day, -TO)).filter((x) => x.date >= addDays(day, -FROM)) : [];
  const teamOf = (abbr: string) => teams.find((x) => x.abbr === abbr);
  const spot = (r: Rows, abbr: string) => placeOf(teams, teamOf(abbr), linesOfRows(r));
  const inside = (r: Rows, abbr: string): boolean | undefined => {
    const league = teamOf(abbr)?.league;
    const all = teams.filter((x) => x.league === league);
    // The first weeks say little about who gets into the playoffs.
    if (!league || !all.every((x) => r[x.abbr] && playedBy(recordOf(r[x.abbr])) >= BEFORE)) return undefined;
    return !!playoffPlaces(linesOfRows(r), teams, league)[abbr];
  };

  /** The biggest move in its division: «El 20 may eran últimos de la División Este de la Liga Americana y ahora son segundos, a 2 partidos de los Yankees.» */
  const climb = (abbr: string): Change | undefined => {
    const now = rows && spot(rows, abbr);
    if (!now) return undefined;
    let best: { date: string; rank: number } | undefined;
    for (const x of old) {
      const rank = spot(x.rows, abbr)?.rank;
      if (rank && rank !== now.rank && Math.abs(rank - now.rank) >= Math.abs((best?.rank ?? now.rank) - now.rank)) best = { date: x.date, rank };
    }
    if (!best) return undefined;
    const size = Math.abs(best.rank - now.rank);
    // One place is only news at the top.
    if (size < 2 && now.rank !== 1 && best.rank !== 1) return undefined;
    const div = divisionName(now), them = nameOf(f, now.other);
    const tail = !now.gap ? tx(`, empatados con los ${them}`, `, level with the ${them}`)
      : now.rank === 1 ? tx(`, con ${gapText(now.gap)} de ventaja`, `, ${gapText(now.gap)} clear`) : tx(`, a ${gapText(now.gap)} de los ${them}`, `, ${gapText(now.gap)} behind the ${them}`);
    return {
      up: now.rank < best.rank, size,
      text: tx(`El ${shortDate(best.date)} eran ${placeWord(best.rank, now.size)} de la ${div} y ahora son ${placeWord(now.rank, now.size)}${tail}.`,
        `On ${shortDate(best.date)} they were ${placeWord(best.rank, now.size)} in the ${div} and now they are ${placeWord(now.rank, now.size)}${tail}.`),
    };
  };

  /** Into or out of the playoff places, since the last standings that said the opposite. */
  const playoffs = (abbr: string): Change | undefined => {
    const now = rows && inside(rows, abbr);
    if (now === undefined) return undefined;
    const was = old.filter((x) => inside(x.rows, abbr) === !now).pop();
    if (!was) return undefined;
    const date = shortDate(was.date);
    return {
      up: now, size: 1,
      text: now ? tx(`El ${date} estaban fuera de los puestos de playoffs y ahora están dentro.`, `On ${date} they were out of the playoff places and now they are in.`)
        : tx(`El ${date} estaban en puestos de playoffs y ahora están fuera.`, `On ${date} they were in the playoff places and now they are out.`),
    };
  };

  /** A stretch much better or worse than what came before: «Desde el 29 may llevan un 13-3; antes iban 20-24.» */
  const pace = (abbr: string): Change | undefined => {
    let best: Change | undefined;
    for (const x of old) {
      const [a, b] = [rows![abbr], x.rows[abbr]];
      const since = a && b && minus(a, b);
      if (!since || playedBy(since) < STRETCH || playedBy(recordOf(b)) < BEFORE) continue;
      const diff = pctOf(since) - pctOf(recordOf(b));
      if (Math.abs(diff) < 0.25 || (best && Math.abs(diff) <= best.size)) continue;
      best = {
        up: diff > 0, size: Math.abs(diff),
        text: tx(`Desde el ${shortDate(x.date)} llevan un ${wlo(since)}; antes iban ${wlo(recordOf(b))}.`, `They are ${wlo(since)} since ${shortDate(x.date)}; before that they were ${wlo(recordOf(b))}.`),
      };
    }
    return best;
  };

  /** Its record since the last standings of about a week ago. */
  const lately = (abbr: string): { date: string; record: WL } | undefined => {
    for (const x of [...old].reverse()) {
      const r = rows?.[abbr] && x.rows[abbr] && minus(rows[abbr], x.rows[abbr]);
      if (r && playedBy(r) >= 3) return { date: x.date, record: r };
    }
    return undefined;
  };

  return { climb, playoffs, pace, lately };
}

/** Places of the teams of a division, standings by standings. */
export interface Track { id: string; league: string; division: string; dates: string[]; /** Best first, as they are now */ teams: { abbr: string; places: number[]; wl: [number, number][]; gb: number[] }[] }

/** Games before which the order of a division is mostly chance. */
const SETTLED = 5;

/** How each division has moved, for the ones read whole at least twice. `rows`: your standings today. */
export function tracks(f: Franchise, teams: LeagueTeam[], rows: Rows | undefined, day: string): Track[] {
  const all = snapshots(f, day);
  // Today's have the results you noted since the last photo.
  if (rows && all.length) all[all.length - 1] = { date: all[all.length - 1].date, rows };
  return LEAGUES.flatMap((league) => [...new Set(teams.filter((x) => x.league === league).map((x) => x.division))].flatMap((division) => {
    const own = teams.filter((x) => x.league === league && x.division === division).map((x) => x.abbr);
    const read = all.filter((x) => own.every((a) => x.rows[a] && playedBy(recordOf(x.rows[a])) >= SETTLED))
      .map((x) => ({ date: x.date, list: linesOfRows(x.rows).filter((r) => own.includes(r.abbr)).sort(byPct) }));
    if (read.length < 2 || own.length < 2) return [];
    return [{
      id: `${league} ${division}`, league, division, dates: read.map((x) => x.date),
      teams: read[read.length - 1].list.map(({ abbr }) => {
        const lines = read.map((x) => x.list.find((r) => r.abbr === abbr)!);
        return {
          abbr, places: read.map((x, i) => x.list.indexOf(lines[i]) + 1), wl: lines.map((r): [number, number] => [r.w, r.l]),
          gb: read.map((x, i) => gamesBehind(x.list[0], lines[i])),
        };
      }),
    }];
  }));
}
