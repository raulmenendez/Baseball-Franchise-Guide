/** Your league told as the front page of a newspaper: its stories, the strongest teams and the closest races, made from what your save knows. */
import { lastSeries, seriesRun, splitSeries, type Result } from './gameSeries';
import { lastOnes, recordIn, runs, type Played } from './gameStory';
import { MIN_GAMES } from './headline';
import { tx } from './i18n';
import { LEAGUES, myTeam, nickname, teamsOf, type LeagueTeam } from './league';
import { isWhole, ownCalendar } from './mySchedule';
import { cap, divisionName, gapText, ordinal, pctOf, placeLine, placeOf, placeWord, playedBy, shortDivision, wlo, word, type WL } from './newsWords';
import { progress, tracks, type Track } from './progress';
import { byPct, gamesBehind, placesOf, playoffPlaces, savePower } from './realLeague';
import { compareWithReal, weekBefore } from './saveStandings';
import { OPENING_DAY, gameKey, shortDate, type Schedule } from './schedule';
import { isFirstSeason, teamsRead } from './season';
import { nextSpecial } from './special';
import type { Franchise } from './types';

export interface Story { abbr: string; title: string; text: string; /** Wins in your save and in real life after the same games, when the story is about that */ versus?: [number, number] }
export interface PowerRow { abbr: string; place: number; /** Places up (+) or down (−) in about a week; missing when there is nothing to compare with */ move?: number; why: string }
export interface Race { id: string; title: string; text: string; rows: { abbr: string; w: number; l: number; /** Games behind the first of the list; below zero, ahead */ gb: number; out?: boolean }[] }
export interface LeagueStory {
  lead?: Story;
  /** About your team */
  mine?: Story;
  more: Story[];
  power: PowerRow[];
  /** The closest first; yours goes ahead when it is close */
  races: Race[];
  /** How each division has moved, yours first */
  tracks: Track[];
  /** Day of the standings the arrows compare with */
  since?: string;
  /** Teams without a record yet */
  missing: LeagueTeam[];
  /** Every record is there, but some teams have played too little to tell anything */
  young: boolean;
}

type Row = WL & { abbr: string };
type Kind = 'climb' | 'playoffs' | 'pace' | 'week' | 'roster' | 'real' | 'power' | 'first' | 'runaway' | 'leader' | 'streak' | 'series' | 'rout' | 'bats' | 'shutouts' | 'venue' | 'margin';
/** Something worth telling about a team; `up`: for the better. */
export interface Fact { kind: Kind; up: boolean; score: number; titles: string[]; text: string; versus?: [number, number] }

/** What only a league with the result of every game knows (the real one): see src/realStory.ts. */
export interface KnownLeague {
  facts: (abbr: string) => Fact[];
  /** Its own power ranking, best first, with the games played before a day */
  ranking: (day: string) => { abbr: string; ovr?: number }[];
  why: (abbr: string) => string;
}

/** Teams with a worse record for one to be among the last of its league. */
const FAR_BEHIND = 4;
/** Games over the second that make a division look decided, and the ones that make a race close. */
const CLEAR = 6;
const CLOSE = 2;
/** Games out of the last spot to be still in the race. */
const NEAR = 3;

const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
const teamsWord = (n: number) => (n === 1 ? tx('un equipo', 'one team') : tx(`${word(n)} equipos`, `${word(n)} teams`));
const leagueName = (league: string) => tx(league, league === LEAGUES[0] ? 'American League' : 'National League');
/** «Americana» */
const shortLeague = (league: string) => tx(league.replace('Liga ', ''), leagueName(league));

/** «Siete victorias seguidas» */
const runText = (r: { won: boolean; n: number }) => (r.won ? tx(`${word(r.n)} victorias seguidas`, `${word(r.n)} wins in a row`) : tx(`${word(r.n)} derrotas seguidas`, `${word(r.n)} losses in a row`));

/** `rows`: your standings today (see saveRows). `ovrs`: average overall of each team (see teamOvrs). `known`: only for the real league. */
export function leagueStory(f: Franchise, s: Schedule, rows: Record<string, [number, number]> | undefined, ovrs: Record<string, number>, known?: KnownLeague): LeagueStory {
  const teams = teamsOf(f);
  const me = myTeam(f)?.abbr;
  const day = f.currentDate ?? OPENING_DAY;
  const name = (abbr: string) => { const x = teams.find((y) => y.abbr === abbr); return x ? nickname(x) : abbr; };
  // In the order of the table, which settles the ties.
  const table: Row[] = Object.entries(rows ?? {}).filter(([abbr]) => teams.some((x) => x.abbr === abbr)).map(([abbr, [w, l]]) => ({ abbr, w, l })).sort(byPct);
  const rowOf = (abbr: string) => table.find((r) => r.abbr === abbr);
  const missing = teams.filter((x) => !rowOf(x.abbr));
  const old = (list: Row[]) => list.length > 0 && list.every((r) => playedBy(r) >= MIN_GAMES);
  const inLeague = (league: string) => table.filter((r) => teams.some((x) => x.abbr === r.abbr && x.league === league));
  const inDivision = (x: LeagueTeam) => inLeague(x.league).filter((r) => teams.some((y) => y.abbr === r.abbr && y.division === x.division));
  const full = (list: Row[], all: LeagueTeam[]) => list.length === all.length && old(list);
  const wholeLeague = !missing.length && old(table);

  // Only your results are in the save: the other teams' streaks are not known.
  const season = (me && s[me]) || [];
  const past = season.filter((g) => g.date < day || f.results?.[gameKey(g)]);
  const resultOf = (g: (typeof season)[number]): Result | undefined => f.results?.[gameKey(g)];
  const mineLast: Played[] = lastOnes(past, resultOf);

  /* Power ranking ------------------------------------------------------------------ */
  const abbrs = teams.map((x) => x.abbr);
  const ranked: { abbr: string; ovr?: number }[] = known?.ranking(day) ?? savePower(abbrs, rows, ovrs);
  const place = placesOf(ranked);
  const earlier = weekBefore(f);
  const comparable = earlier && abbrs.every((x) => !rows?.[x] === !earlier.rows[x]) ? earlier : undefined;
  const was = comparable ? placesOf(known?.ranking(comparable.date) ?? savePower(abbrs, comparable.rows, ovrs)) : {};
  const moveOf = (abbr: string) => (was[abbr] ? was[abbr] - place[abbr] : undefined);
  const rated = ranked.filter((x) => x.ovr).sort((a, b) => b.ovr! - a.ovr!);
  // From the second season on, only rosters read this season say who is better.
  const current = isFirstSeason(f) || teamsRead(f).size >= teams.length;
  const rosterPlace = current && rated.length === teams.length ? placesOf(rated) : {};

  /** The leader of a division whose teams are all there, and its points over the second. */
  const leads = new Map<string, number>();
  const divisions = LEAGUES.flatMap((league) => [...new Set(teams.filter((x) => x.league === league).map((x) => x.division))].map((division) => {
    const all = teams.filter((x) => x.league === league && x.division === division);
    const list = inDivision(all[0]);
    if (all.length > 1 && full(list, all)) leads.set(list[0].abbr, gamesBehind(list[0], list[1]));
    return { league, division, all, list };
  }));

  const moves = progress(f, teams, rows, day);

  /** How the team did since the standings of a week ago. */
  const week = (abbr: string): WL | undefined => {
    const [a, b] = [comparable?.rows[abbr], rows?.[abbr]];
    if (!a || !b) return undefined;
    const r = { w: b[0] - a[0], l: b[1] - a[1] };
    return playedBy(r) > 0 && r.w >= 0 && r.l >= 0 ? r : undefined;
  };

  /** Your last weeks: the streak, the series and what the standings say. */
  const formLine = (abbr: string): string => {
    const [run] = runs(mineLast);
    const row = seriesRun(lastSeries(splitSeries(season, !ownCalendar(f) || isWhole(season)).filter((x) => x.games[x.games.length - 1].date < day || x.games.every(resultOf)), resultOf));
    const move = moves.playoffs(abbr) ?? moves.pace(abbr);
    const w = week(abbr);
    return [
      mineLast.length && run.n >= 3 ? tx(`Llevan ${runText(run)}.`, `They have ${runText(run)}.`)
        : mineLast.length >= 10 ? tx(`En los 10 últimos llevan un ${wlo(recordIn(mineLast.slice(-10)))}.`, `They are ${wlo(recordIn(mineLast.slice(-10)))} in their last 10.`)
        : w ? tx(`Desde el ${shortDate(comparable!.date)} llevan un ${wlo(w)}.`, `They are ${wlo(w)} since ${shortDate(comparable!.date)}.`) : '',
      row && row.outcome !== 'split' ? row.n >= 2 ? row.outcome === 'won' ? tx(`Han ganado sus ${word(row.n)} últimas series.`, `They have won their last ${word(row.n)} series.`) : tx(`Han perdido sus ${word(row.n)} últimas series.`, `They have lost their last ${word(row.n)} series.`)
        : row.outcome === 'won' ? tx('Ganaron su última serie.', 'They won their last series.') : tx('Perdieron su última serie.', 'They lost their last series.') : '',
      move?.text,
    ].filter(Boolean).join(' ');
  };

  const why = (abbr: string, ovr?: number): string => {
    const r = rowOf(abbr), team = teams.find((x) => x.abbr === abbr), w = week(abbr);
    if (w && playedBy(w) >= 5 && (pctOf(w) >= 0.8 || pctOf(w) <= 0.2)) return tx(`${wlo(w)} desde el ${shortDate(comparable!.date)}`, `${wlo(w)} since ${shortDate(comparable!.date)}`);
    const lead = leads.get(abbr);
    if (lead) return tx(`Líderes de la ${divisionName(team!)}, con ${gapText(lead)} de ventaja`, `${gapText(lead)} clear in the ${divisionName(team!)}`);
    if (known) return known.why(abbr);
    if (rosterPlace[abbr] <= 3) return rosterPlace[abbr] === 1 ? tx('La mejor plantilla de la liga', 'The best roster in the league') : tx(`La ${ordinal(rosterPlace[abbr])} mejor plantilla de la liga`, `The ${ordinal(rosterPlace[abbr])} best roster in the league`);
    const at = placeOf(teams, team, table);
    if (r && at) return tx(`${wlo(r)}, ${placeWord(at.rank, at.size)} de la ${divisionName(at)}`, `${wlo(r)}, ${placeWord(at.rank, at.size)} in the ${divisionName(at)}`);
    return r ? wlo(r) : ovr ? tx(`Media ${ovr.toFixed(1)}`, `Overall ${ovr.toFixed(1)}`) : '';
  };
  const power = ranked.slice(0, 5).map((x, i): PowerRow => ({ abbr: x.abbr, place: i + 1, move: moveOf(x.abbr), why: why(x.abbr, x.ovr) }));

  /* Stories ------------------------------------------------------------------------ */
  // What does not change from one day to the next takes turns, so that the front page is not the same for months.
  const turn = Math.floor(Date.parse(`${day}T12:00:00Z`) / (7 * 864e5));
  const lasting = (abbr: string, kind: Kind, score: number) => score + (hash(`${abbr}${kind}${turn}`) % 5) * 4;

  const factsOf = (r: Row): Fact[] => {
    const { abbr } = r;
    const x = name(abbr);
    const team = teams.find((y) => y.abbr === abbr)!;
    const out: Fact[] = [];
    const add = (kind: Kind, up: boolean, score: number, titles: string[], text: string, versus?: [number, number]) => out.push({ kind, up, score, titles, text, versus });

    const w = week(abbr);
    if (w && playedBy(w) >= 5 && (pctOf(w) >= 0.8 || pctOf(w) <= 0.2)) {
      const up = pctOf(w) > 0.5;
      add('week', up, 30 + 3 * Math.abs(w.w - w.l), up ? [tx(`Nadie para a los ${x}`, `Nobody can stop the ${x}`), tx(`Los ${x} van lanzados`, `The ${x} are flying`)]
        : [tx(`Los ${x}, en caída libre`, `The ${x} are in free fall`), tx(`Los ${x} no levantan cabeza`, `The ${x} can't get going`)],
      tx(`Desde el ${shortDate(comparable!.date)} llevan un ${wlo(w)}.`, `They are ${wlo(w)} since ${shortDate(comparable!.date)}.`));
    }
    if (wholeLeague) {
      const more = table.filter((y) => pctOf(y) > pctOf(r)).length;
      const behind = inLeague(team.league).filter((y) => pctOf(y) < pctOf(r)).length;
      const at = rosterPlace[abbr];
      const last = table.length - more;
      if (at <= 6 && last <= 10 && behind <= FAR_BEHIND) {
        const best = at === 1 ? tx('la mejor plantilla de la liga', 'the best roster in the league') : tx(`la ${ordinal(at)} mejor plantilla de la liga`, `the ${ordinal(at)} best roster in the league`);
        const side = leagueName(team.league);
        add('roster', false, lasting(abbr, 'roster', 36), [tx(`¿Qué les pasa a los ${x}?`, `What is wrong with the ${x}?`), tx(`A los ${x} no les sale nada`, `Nothing works for the ${x}`)],
          behind ? tx(`Tienen ${best}, pero solo ${teamsWord(behind)} de la ${side} ${behind === 1 ? 'va' : 'van'} peor.`, `They have ${best}, but only ${teamsWord(behind)} in the ${side} ${behind === 1 ? 'is' : 'are'} doing worse.`)
            : tx(`Tienen ${best}, pero nadie va peor en la ${side}.`, `They have ${best}, but nobody in the ${side} is doing worse.`));
      }
      if (at >= 24 && more <= 7) {
        add('roster', true, lasting(abbr, 'roster', 34), [tx(`Los ${x} rompen los pronósticos`, `The ${x} are defying the odds`), tx(`Nadie contaba con los ${x}`, `Nobody saw the ${x} coming`)],
          more ? tx(`Su plantilla es la ${ordinal(at)} de la liga, pero solo ${teamsWord(more)} ${more === 1 ? 'va' : 'van'} mejor.`, `Their roster ranks ${ordinal(at)} in the league, but only ${teamsWord(more)} ${more === 1 ? 'is' : 'are'} doing better.`)
            : tx(`Su plantilla es la ${ordinal(at)} de la liga, pero nadie va mejor.`, `Their roster ranks ${ordinal(at)} in the league, but nobody is doing better.`));
      }
      if (r === table[0]) add('leader', true, 8, [tx(`Los ${x} mandan en la liga`, `The ${x} lead the league`)], tx(`Nadie tiene mejor balance: ${wlo(r)}.`, `Nobody has a better record: ${wlo(r)}.`));
    }
    const cmp = isFirstSeason(f) && playedBy(r) >= 30 ? compareWithReal([r.w, r.l], s[abbr]) : null;
    if (cmp && !cmp.partial && Math.abs(cmp.diff) >= Math.max(6, playedBy(r) * 0.1)) {
      const up = cmp.diff > 0;
      add('real', up, lasting(abbr, 'real', 16 + Math.round(200 * Math.abs(cmp.diff) / playedBy(r))), up
        ? [tx(`Los ${x}, la gran sorpresa`, `The ${x} are the big surprise`), tx(`Nadie reconoce a estos ${x}`, `These ${x} are hard to recognise`)]
        : [tx(`¿Qué les pasa a los ${x}?`, `What is wrong with the ${x}?`), tx(`Los ${x}, la gran decepción`, `The ${x} are the big letdown`)],
      tx(`Llevan ${r.w} victorias, ${Math.abs(cmp.diff)} ${up ? 'más' : 'menos'} que los de verdad con los mismos partidos.`, `They have ${r.w} wins, ${Math.abs(cmp.diff)} ${up ? 'more' : 'fewer'} than the real ones after the same games.`),
      [r.w, cmp.real.w]);
    }
    const move = moveOf(abbr);
    if (move && place[abbr] === 1) {
      const before = ranked.find((y) => was[y.abbr] === 1);
      add('first', true, 38, [tx(`Los ${x}, nuevos números uno`, `The ${x} are the new number one`)], tx(`Le quitan el primer puesto del power ranking a los ${name(before!.abbr)}.`, `They take first place in the power ranking from the ${name(before!.abbr)}.`));
    } else if (move && Math.abs(move) >= 4 && wholeLeague) {
      add('power', move > 0, 20 + 2 * Math.abs(move), move > 0 ? [tx(`Los ${x} escalan puestos`, `The ${x} are climbing`)] : [tx(`Los ${x} pierden terreno`, `The ${x} are losing ground`)],
        tx(`En el power ranking ${move > 0 ? 'suben' : 'bajan'} del puesto ${was[abbr]} al ${place[abbr]}.`, `They go from ${was[abbr]} to ${place[abbr]} in the power ranking.`));
    }
    const climb = moves.climb(abbr);
    if (climb && (climb.size >= 2 || leads.has(abbr))) {
      add('climb', climb.up, 26 + 5 * climb.size, climb.up
        ? leads.has(abbr) ? [tx(`Los ${x} asaltan el liderato`, `The ${x} storm into first place`)] : [tx(`La remontada de los ${x}`, `The ${x} are on the way back`), tx(`Los ${x} no dejan de subir`, `The ${x} keep climbing`)]
        : [tx(`Los ${x} se desinflan`, `The ${x} are fading`), tx(`La caída de los ${x}`, `The fall of the ${x}`)], climb.text);
    }
    const cross = moves.playoffs(abbr);
    if (cross) {
      add('playoffs', cross.up, 28, cross.up ? [tx(`Los ${x} se meten en los playoffs`, `The ${x} move into a playoff place`)] : [tx(`Los ${x} se caen de los playoffs`, `The ${x} drop out of the playoff places`)], cross.text);
    }
    const pace = moves.pace(abbr);
    if (pace) {
      add('pace', pace.up, 20 + Math.round(50 * pace.size), pace.up ? [tx(`Los ${x} son otro equipo`, `The ${x} are a different team`), tx(`Los ${x} cambian de marcha`, `The ${x} shift gears`)]
        : [tx(`A los ${x} se les tuerce la temporada`, `The season is turning on the ${x}`), tx(`Los ${x} pierden el rumbo`, `The ${x} lose their way`)], pace.text);
    }
    const lead = leads.get(abbr) ?? 0;
    if (lead >= CLEAR) {
      add('runaway', true, lasting(abbr, 'runaway', 16 + Math.round(lead * 2)), [tx(`Nadie sigue a los ${x}`, `Nobody keeps up with the ${x}`)],
        tx(`Lideran la ${divisionName(team)} con ${gapText(lead)} de ventaja.`, `They lead the ${divisionName(team)} by ${gapText(lead)}.`));
    }
    out.push(...(known?.facts(abbr) ?? []));
    return out.sort((a, b) => b.score - a.score);
  };

  const told = table.filter((r) => r.abbr !== me).map((r) => ({ r, facts: factsOf(r) })).filter((x) => x.facts.length).sort((a, b) => b.facts[0].score - a.facts[0].score);
  const tell = ({ r, facts }: (typeof told)[number], extra: number): Story => {
    const [first, ...rest] = facts;
    // The rest of the story points the same way, or it would contradict its headline.
    // One line about the last weeks is enough, and one about places: two would tell the same with other numbers.
    const about = (k: Kind) => (k === 'week' || k === 'pace' || k === 'streak' || k === 'series' ? 'weeks' : k === 'climb' || k === 'playoffs' ? 'places' : k);
    const also: Fact[] = [];
    for (const x of rest) if (x.up === first.up && x.kind !== 'leader' && ![first, ...also].some((y) => about(y.kind) === about(x.kind))) also.push(x);
    const lines = [first, ...also].slice(0, 1 + extra).map((x) => x.text);
    const at = lines.length < 2 && first.kind !== 'leader' && first.kind !== 'runaway' && first.kind !== 'climb' && placeOf(teams, teams.find((x) => x.abbr === r.abbr), table);
    if (at) lines.push(placeLine(f, at));
    return { abbr: r.abbr, title: first.titles[hash(`${r.abbr}${turn}`) % first.titles.length], text: lines.join(' '), versus: facts.find((x) => x.versus && x.up === first.up && lines.includes(x.text))?.versus };
  };
  const picked: typeof told = [];
  for (const x of told) {
    const same = picked.filter((y) => y.facts[0].kind === x.facts[0].kind && y.facts[0].up === x.facts[0].up).length;
    if (picked.length < 4 && same < 1 + Number(picked.length > 2)) picked.push(x);
  }

  /* Races -------------------------------------------------------------------------- */
  const races: (Race & { gap: number })[] = [];
  const rowsOf = (list: Row[], first: Row) => list.map((r) => ({ abbr: r.abbr, w: r.w, l: r.l, gb: gamesBehind(first, r) }));
  for (const { league, division, all, list } of divisions) {
    if (all.length < 3 || !full(list, all)) continue;
    const [a, b] = list;
    const gap = gamesBehind(a, b);
    const div = shortDivision({ league, division });
    const title = !gap ? tx(`${div}: empate en cabeza`, `${div}: tied at the top`)
      : gap <= CLOSE ? tx(`${div}: ${gapText(gap)} entre los dos primeros`, `${div}: ${gapText(gap)} between the top two`)
        : gap < CLEAR ? tx(`${div}: los ${name(a.abbr)} mandan`, `${div}: the ${name(a.abbr)} lead the way`)
          : tx(`${div}: los ${name(a.abbr)} se escapan`, `${div}: the ${name(a.abbr)} pull away`);
    const text = gap > CLOSE ? tx(`Sacan ${gapText(gap)} a los ${name(b.abbr)}`, `${cap(gapText(gap))} ahead of the ${name(b.abbr)}`) : tx(`Los ${name(b.abbr)} persiguen a los ${name(a.abbr)}`, `The ${name(b.abbr)} are chasing the ${name(a.abbr)}`);
    const mine = list.find((r) => r.abbr === me);
    const shown = list.slice(0, 3);
    races.push({ id: `${league} ${division}`, title, text, gap: gap - (shown.includes(mine!) ? CLOSE : 0), rows: rowsOf(mine && !shown.includes(mine) ? [...shown, mine] : shown, a) });
  }
  let cut: { in: Row; out: Row; league: string; inside: Set<string> } | undefined;
  for (const league of LEAGUES) {
    const list = inLeague(league);
    if (!full(list, teams.filter((x) => x.league === league))) continue;
    const spots = playoffPlaces(list, teams, league);
    const inside = new Set(Object.keys(spots));
    const last = list.filter((r) => spots[r.abbr] === 'wc').pop();
    const outside = list.filter((r) => !inside.has(r.abbr));
    if (!last || !outside.length) continue;
    if (list.some((r) => r.abbr === me)) cut = { in: last, out: outside[0], league, inside };
    const gapOf = (r: Row) => gamesBehind(last, r);
    const near = outside.filter((r) => gapOf(r) <= NEAR).slice(0, 4);
    const shown = near.length ? near : outside.slice(0, 1);
    const end = shown[shown.length - 1];
    const side = shortLeague(league);
    const spread = gapOf(end);
    races.push({
      id: league, gap: gapOf(outside[0]) - (shown.some((r) => r.abbr === me) || last.abbr === me ? CLOSE : 0),
      title: near.length ? tx(`${side}: ${teamsWord(near.length + 1)} por la última plaza`, `${side}: ${teamsWord(near.length + 1)} for the last spot`) : tx(`${side}: la última plaza tiene dueño`, `${side}: the last spot is taken`),
      text: !spread ? tx(`Los ${name(last.abbr)} y los ${name(end.abbr)} están empatados`, `The ${name(last.abbr)} and the ${name(end.abbr)} are level`)
        : tx(`Entre los ${name(last.abbr)} y los ${name(end.abbr)} hay ${gapText(spread)}`, `${cap(gapText(spread))} between the ${name(last.abbr)} and the ${name(end.abbr)}`),
      rows: [...rowsOf([last], last), ...rowsOf(shown, last).map((r) => ({ ...r, out: true }))],
    });
  }
  races.sort((a, b) => a.gap - b.gap);

  const own = teams.find((x) => x.abbr === me);
  const moved = tracks(f, teams, rows, day).sort((a, b) => Number(b.division === own?.division && b.league === own.league) - Number(a.division === own?.division && a.league === own?.league));

  /* Your team ---------------------------------------------------------------------- */
  const mineOf = (): Story | undefined => {
    const r = me ? rowOf(me) : undefined;
    if (!r || !me) return undefined;
    const team = teams.find((x) => x.abbr === me)!;
    const at = placeOf(teams, team, table);
    const line = moves.climb(me)?.text ?? (at ? placeLine(f, at) : '');
    if (!cut) return at ? { abbr: me, title: tx(`Así van los ${name(me)}`, `How the ${name(me)} are doing`), text: [line, formLine(me)].filter(Boolean).join(' ') } : undefined;
    const side = leagueName(cut.league);
    if (!cut.inside.has(me)) {
      const gap = gamesBehind(cut.in, r);
      return {
        abbr: me,
        title: gap > 0 ? tx(`Fuera de los playoffs por ${gapText(gap)}`, `Out of the playoffs by ${gapText(gap)}`) : tx('Fuera de los playoffs por el desempate', 'Out of the playoffs on the tiebreaker'),
        text: [tx(`La última plaza de la ${side} es de los ${name(cut.in.abbr)} (${wlo(cut.in)}).`, `The ${name(cut.in.abbr)} hold the last spot in the ${side} (${wlo(cut.in)}).`), formLine(me)].filter(Boolean).join(' '),
      };
    }
    const margin = gamesBehind(r, cut.out);
    const lead = leads.get(me);
    return {
      abbr: me,
      title: lead !== undefined ? tx(`Líderes de la ${divisionName(team)}`, `Leading the ${divisionName(team)}`)
        : margin > 0 ? tx(`En puestos de playoffs, con ${gapText(margin)} de margen`, `In a playoff spot, ${gapText(margin)} clear`) : tx('En puestos de playoffs, sin margen', 'In a playoff spot, with nothing to spare'),
      text: [lead ? tx(`Van ${wlo(r)} y sacan ${gapText(lead)} al segundo.`, `They are ${wlo(r)}, ${gapText(lead)} ahead of second place.`) : line, tx(`Fuera esperan los ${name(cut.out.abbr)} (${wlo(cut.out)}).`, `The ${name(cut.out.abbr)} are the first team out (${wlo(cut.out)}).`), formLine(me)].filter(Boolean).join(' '),
    };
  };

  /** Your next game goes with your story when it is special. */
  const withNext = (story?: Story): Story | undefined => {
    const next = story && !known && nextSpecial(f, s, rows);
    if (!next) return story;
    const [on, them] = [shortDate(next.game.date), nickname(next.rival)];
    return { ...story, text: `${story.text} ${tx(`El ${on} tienen un partido especial contra los ${them}.`, `On ${on} they play a special game against the ${them}.`)} ${next.special.text}` };
  };

  return {
    lead: picked[0] && tell(picked[0], 2), mine: withNext(mineOf()), more: picked.slice(1).map((x) => tell(x, 1)),
    power, races, tracks: moved, since: comparable?.date, missing, young: !missing.length && !wholeLeague,
  };
}
